import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  Address,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';

export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const RPC_URL = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
export const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const NATIVE_TOKEN_ID = Asset.native().contractId(NETWORK_PASSPHRASE);
export const USDC_TESTNET_TOKEN_ID = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
export const USDC_TESTNET_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
export const server = new rpc.Server(RPC_URL);

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function sha256Bytes(value) {
  return crypto.createHash('sha256').update(value).digest();
}

const DEMO_ROLES = ['client', 'operator', 'provider', 'facilitator', 'agentSession'];

export async function ensureDemoKeys(privateDir) {
  await fs.mkdir(privateDir, { recursive: true, mode: 0o700 });
  await fs.chmod(privateDir, 0o700);
  const file = path.join(privateDir, 'demo-keys.json');
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    await fs.chmod(file, 0o600);
    return { file, keys: hydrateKeys(parsed, file) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const stored = {};
  for (const role of DEMO_ROLES) {
    const kp = Keypair.random();
    stored[role] = { publicKey: kp.publicKey(), secret: kp.secret() };
  }
  const temporaryFile = `${file}.tmp-${process.pid}`;
  await fs.writeFile(temporaryFile, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temporaryFile, file);
  await fs.chmod(file, 0o600);
  return { file, keys: hydrateKeys(stored, file) };
}

function hydrateKeys(stored, file = 'demo keys file') {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    throw new Error(`Invalid ${file}: expected an object keyed by demo role.`);
  }
  return Object.fromEntries(
    DEMO_ROLES.map((role) => {
      const value = stored[role];
      if (!value?.secret || !value?.publicKey) {
        throw new Error(`Invalid ${file}: missing publicKey/secret for role "${role}".`);
      }
      let keypair;
      try {
        keypair = Keypair.fromSecret(value.secret);
      } catch {
        throw new Error(`Invalid ${file}: secret for role "${role}" is not a valid Stellar secret key.`);
      }
      if (keypair.publicKey() !== value.publicKey) {
        throw new Error(`Invalid ${file}: publicKey does not match secret for role "${role}".`);
      }
      return [role, keypair];
    }),
  );
}

export async function friendbotFund(publicKey) {
  const response = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`);
  const body = await response.text();
  if (!response.ok && !body.includes('createAccountAlreadyExist')) {
    throw new Error(`Friendbot failed for ${publicKey}: ${response.status} ${body.slice(0, 300)}`);
  }
  return body;
}

export async function accountExists(publicKey) {
  try {
    await server.getAccount(publicKey);
    return true;
  } catch {
    return false;
  }
}

export async function ensureFunded(keypair) {
  if (!(await accountExists(keypair.publicKey()))) {
    await friendbotFund(keypair.publicKey());
  }
}

export async function horizonAccount(publicKey) {
  const horizon = new Horizon.Server(HORIZON_URL);
  return horizon.loadAccount(publicKey);
}

export function accountBalances(account) {
  return account.balances.map((balance) => ({
    asset:
      balance.asset_type === 'native'
        ? 'XLM'
        : `${balance.asset_code}:${balance.asset_issuer}`,
    balance: balance.balance,
    limit: balance.limit || null,
  }));
}

export async function ensureAssetTrustline(
  keypair,
  { code = 'USDC', issuer = USDC_TESTNET_ISSUER } = {},
) {
  await ensureFunded(keypair);
  const horizon = new Horizon.Server(HORIZON_URL);
  const account = await horizon.loadAccount(keypair.publicKey());
  const existing = account.balances.find(
    (balance) => balance.asset_code === code && balance.asset_issuer === issuer,
  );
  if (existing) {
    return { created: false, txHash: null, balance: existing.balance, limit: existing.limit };
  }

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.changeTrust({
        asset: new Asset(code, issuer),
      }),
    )
    .setTimeout(120)
    .build();
  tx.sign(keypair);
  const result = await horizon.submitTransaction(tx);
  const updated = await horizon.loadAccount(keypair.publicKey());
  const trustline = updated.balances.find(
    (balance) => balance.asset_code === code && balance.asset_issuer === issuer,
  );
  return {
    created: true,
    txHash: result.hash,
    balance: trustline?.balance || '0.0000000',
    limit: trustline?.limit || null,
  };
}

async function buildAndSend(sourceKeypair, operation, { timeoutSeconds = 120 } = {}) {
  const account = await server.getAccount(sourceKeypair.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(timeoutSeconds)
    .build();

  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new Error(`Simulation failed: ${simulation.error}`);
  }
  const prepared = rpc.assembleTransaction(tx, simulation).build();
  prepared.sign(sourceKeypair);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') {
    throw new Error(`Transaction submission failed: ${JSON.stringify(sent)}`);
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (result.status !== 'SUCCESS') {
    throw new Error(`Transaction ${sent.hash} ended with ${result.status}`);
  }
  return { hash: sent.hash, result, simulation };
}

export async function uploadWasm(deployer, wasmPath) {
  const wasm = await fs.readFile(wasmPath);
  const { hash: txHash, result } = await buildAndSend(
    deployer,
    Operation.uploadContractWasm({ wasm }),
  );
  const wasmHash = result.returnValue ? scValToNative(result.returnValue) : null;
  if (!wasmHash) throw new Error('Upload transaction did not return a Wasm hash');
  return { txHash, wasmHash: Buffer.from(wasmHash), wasmHashHex: Buffer.from(wasmHash).toString('hex') };
}

export async function deployDeliverLock(deployer, wasmHash, args) {
  const salt = crypto.randomBytes(32);
  const operation = Operation.createCustomContract({
    address: Address.fromString(deployer.publicKey()),
    wasmHash,
    salt,
    constructorArgs: args,
  });
  const { hash: txHash, result } = await buildAndSend(deployer, operation);
  const contractAddress = scValToNative(result.returnValue);
  if (typeof contractAddress !== 'string' || !contractAddress.startsWith('C')) {
    throw new Error(`Deployment did not return a contract address: ${String(contractAddress)}`);
  }
  return { txHash, contractId: contractAddress };
}

export function jobConstructorArgs({
  client,
  operator,
  agentSessionPublicKey,
  token,
  provider,
  rewardAmount,
  toolBudget,
  maxToolPayment,
  jobHash,
  deadline,
  reviewWindowSeconds,
}) {
  return [
    nativeToScVal(client, { type: 'address' }),
    nativeToScVal(operator, { type: 'address' }),
    nativeToScVal(agentSessionPublicKey, { type: 'bytes' }),
    nativeToScVal(token, { type: 'address' }),
    nativeToScVal(provider, { type: 'address' }),
    nativeToScVal(BigInt(rewardAmount), { type: 'i128' }),
    nativeToScVal(BigInt(toolBudget), { type: 'i128' }),
    nativeToScVal(BigInt(maxToolPayment), { type: 'i128' }),
    nativeToScVal(jobHash, { type: 'bytes' }),
    nativeToScVal(BigInt(deadline), { type: 'u64' }),
    nativeToScVal(BigInt(reviewWindowSeconds), { type: 'u64' }),
  ];
}

export async function invokeContract(sourceKeypair, contractId, method, args = []) {
  const contract = new (await import('@stellar/stellar-sdk')).Contract(contractId);
  const { hash: txHash, result } = await buildAndSend(
    sourceKeypair,
    contract.call(method, ...args),
  );
  return {
    txHash,
    returnValue: result.returnValue ? scValToNative(result.returnValue) : null,
  };
}

export async function readContract(sourcePublicKey, contractId, method, args = []) {
  const account = await server.getAccount(sourcePublicKey);
  const { Contract } = await import('@stellar/stellar-sdk');
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new Error(`Read simulation failed: ${simulation.error}`);
  }
  return simulation.result?.retval ? scValToNative(simulation.result.retval) : null;
}

export async function tokenBalance(sourcePublicKey, tokenId, address) {
  const value = await readContract(sourcePublicKey, tokenId, 'balance', [
    nativeToScVal(address, { type: 'address' }),
  ]);
  return BigInt(value);
}

export function normalizeJob(job) {
  if (!job || typeof job !== 'object') return job;
  const out = {};
  for (const [key, value] of Object.entries(job)) {
    if (typeof value === 'bigint') out[key] = value.toString();
    else if (value instanceof Uint8Array) out[key] = Buffer.from(value).toString('hex');
    else if (Array.isArray(value)) out[key] = value[0] ?? null;
    else out[key] = value;
  }
  return out;
}

export function createDeliverLockSigner({ contractId, sessionKeypair }) {
  const signPayload = async (_preimage, payload) => ({
    signatureScVal: nativeToScVal(sessionKeypair.sign(Buffer.from(payload)), { type: 'bytes' }),
  });

  return {
    address: contractId,
    async signAuthEntry(authEntryXdr, opts = {}) {
      const entry = xdr.SorobanAuthorizationEntry.fromXDR(authEntryXdr, 'base64');
      const latest = await server.getLatestLedger();
      const signed = await authorizeEntry(
        entry,
        signPayload,
        latest.sequence + 100,
        opts.networkPassphrase || NETWORK_PASSPHRASE,
      );
      return {
        signedAuthEntry: signed.toXDR('base64'),
        signerAddress: contractId,
      };
    },
    async authorizeEntry(entry, _signer, validUntilLedgerSeq, networkPassphrase, forAddress) {
      return authorizeEntry(entry, signPayload, validUntilLedgerSeq, networkPassphrase, forAddress);
    },
  };
}

export function explorerTxUrl(txHash) {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function explorerContractUrl(contractId) {
  return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
}

export { hash, nativeToScVal, xdr };
