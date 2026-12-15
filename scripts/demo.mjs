import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runReferenceAgent } from '../app/agent.mjs';
import {
  createAgentFetch,
  facilitatorMetadata,
  resolveFacilitatorConfig,
} from '../app/x402.mjs';
import { closeServer, parsePort, startServer } from '../app/server.mjs';
import {
  NATIVE_TOKEN_ID,
  deployDeliverLock,
  ensureDemoKeys,
  ensureFunded,
  explorerContractUrl,
  explorerTxUrl,
  invokeContract,
  jobConstructorArgs,
  nativeToScVal,
  normalizeJob,
  readContract,
  sha256Bytes,
  tokenBalance,
  uploadWasm,
} from '../app/stellar.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exitAfter = process.argv.includes('--exit');
const tokenId = String(process.env.DELIVERLOCK_TOKEN_ID || NATIVE_TOKEN_ID).trim();
const assetSymbol = String(process.env.DELIVERLOCK_ASSET_SYMBOL || 'XLM (testnet)').trim();
const facilitatorConfig = resolveFacilitatorConfig();
const port = parsePort(process.env.PORT, 4021);
const rewardAmount = 10_000_000n; // 1.0 token, 7 decimals
const toolBudget = 500_000n; // 0.05
const maxToolPayment = 100_000n; // 0.01
const priceAmount = 100_000n;
const evidencePath = path.resolve(
  root,
  process.env.DELIVERLOCK_EVIDENCE_PATH || 'deployments/testnet-demo.json',
);

if (!/^C[A-Z2-7]{55}$/.test(tokenId)) {
  throw new Error(
    'DELIVERLOCK_TOKEN_ID must be a Stellar contract ID starting with C. ' +
      'Unset it to use native testnet XLM.',
  );
}
if (!assetSymbol) throw new Error('DELIVERLOCK_ASSET_SYMBOL must not be empty.');

async function archivePreviousEvidence() {
  try {
    const previous = await fs.readFile(evidencePath, 'utf8');
    const parsed = JSON.parse(previous);
    if (!parsed.contractId) return null;
    const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
    const archiveDir = path.join(path.dirname(evidencePath), 'archive');
    await fs.mkdir(archiveDir, { recursive: true });
    const archiveBase = path.basename(evidencePath, '.json');
    const archivePath = path.join(archiveDir, `${archiveBase}-${stamp}.json`);
    await fs.writeFile(archivePath, previous.endsWith('\n') ? previous : `${previous}\n`);
    return archivePath;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Could not archive previous evidence before demo: ${error.message}`);
  }
}

async function writeEvidence(state) {
  await fs.mkdir(path.dirname(evidencePath), { recursive: true });
  const temporaryPath = `${evidencePath}.tmp-${process.pid}`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`);
  await fs.rename(temporaryPath, evidencePath);
}

async function writeFailureEvidence(state, error) {
  const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
  const failureBase = path.basename(evidencePath, '.json');
  const failurePath = path.join(
    path.dirname(evidencePath),
    `${failureBase}-failed-${stamp}.json`,
  );
  await fs.mkdir(path.dirname(failurePath), { recursive: true });
  await fs.writeFile(
    failurePath,
    `${JSON.stringify({ ...state, error: error.stack || error.message }, null, 2)}\n`,
  );
  return failurePath;
}

const wasmPath = path.join(root, 'contracts/target/wasm32v1-none/release/deliverlock.wasm');
try {
  await fs.access(wasmPath);
} catch {
  throw new Error(
    'Contract Wasm not found. Run `npm run build:contract` first, or use `npm run demo` which builds it.',
  );
}

const { keys } = await ensureDemoKeys(path.join(root, 'private'));
for (const role of ['client', 'operator', 'provider', 'facilitator']) {
  await ensureFunded(keys[role]);
}

const state = {
  product: 'DeliverLock',
  subtitle: 'Agent Job Escrow on Stellar',
  network: 'stellar:testnet',
  generatedAt: new Date().toISOString(),
  asset: { symbol: assetSymbol, tokenId, decimals: 7 },
  facilitator: facilitatorMetadata(facilitatorConfig),
  addresses: {
    client: keys.client.publicKey(),
    operator: keys.operator.publicKey(),
    provider: keys.provider.publicKey(),
    facilitator: keys.facilitator.publicKey(),
    agentSessionPublicKey: keys.agentSession.publicKey(),
  },
  contractId: null,
  transactions: {},
  negativeTests: {},
  report: null,
};

const { server, baseUrl } = await startServer({
  keys,
  state,
  tokenId,
  priceAmount,
  facilitatorConfig,
  port,
});
console.log(`DeliverLock UI: ${baseUrl}`);
console.log(`Facilitator: ${facilitatorConfig.label}`);

try {
  const upload = await uploadWasm(keys.client, wasmPath);
  state.transactions.uploadWasm = upload.txHash;
  state.wasmHash = upload.wasmHashHex;

  const jobSpec = JSON.stringify({
    title: 'Stellar agent payments brief',
    deliverable: 'Markdown report with two paid dataset citations and payment receipts',
    rewardAmount: rewardAmount.toString(),
    toolBudget: toolBudget.toString(),
    maxToolPayment: maxToolPayment.toString(),
  });
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const deploy = await deployDeliverLock(
    keys.client,
    upload.wasmHash,
    jobConstructorArgs({
      client: keys.client.publicKey(),
      operator: keys.operator.publicKey(),
      agentSessionPublicKey: keys.agentSession.rawPublicKey(),
      token: tokenId,
      provider: keys.provider.publicKey(),
      rewardAmount,
      toolBudget,
      maxToolPayment,
      jobHash: sha256Bytes(jobSpec),
      deadline,
      reviewWindowSeconds: 300,
    }),
  );
  state.contractId = deploy.contractId;
  state.contractExplorer = explorerContractUrl(deploy.contractId);
  state.transactions.deploy = deploy.txHash;
  console.log(`Contract: ${deploy.contractId}`);

  const providerBefore = await tokenBalance(keys.client.publicKey(), tokenId, keys.provider.publicKey());

  state.transactions.fund = (await invokeContract(keys.client, state.contractId, 'fund')).txHash;
  state.transactions.accept = (await invokeContract(keys.operator, state.contractId, 'accept')).txHash;

  const agentResult = await runReferenceAgent({
    baseUrl,
    contractId: state.contractId,
    sessionKeypair: keys.agentSession,
    tokenId,
  });
  state.report = agentResult.report;
  state.receipts = agentResult.receipts;
  state.deliveryHash = agentResult.deliveryHash.toString('hex');
  state.receiptBundleHash = agentResult.receiptBundleHash.toString('hex');
  agentResult.receipts.forEach((receipt, index) => {
    state.transactions[`toolPayment${index + 1}`] = receipt.transaction;
  });

  const fetchWithPayment = createAgentFetch({
    contractId: state.contractId,
    sessionKeypair: keys.agentSession,
    tokenId,
  });
  for (const [name, endpoint] of [
    ['overCap', '/api/research/over-cap'],
    ['wrongRecipient', '/api/research/wrong-recipient'],
  ]) {
    try {
      const response = await fetchWithPayment(`${baseUrl}${endpoint}`);
      const body = await response.text();
      state.negativeTests[name] = {
        endpoint,
        status: response.status,
        rejected: !response.ok,
        body: body.slice(0, 500),
      };
      if (response.ok) throw new Error(`Negative test ${name} unexpectedly succeeded`);
    } catch (error) {
      if (error.message.includes('unexpectedly succeeded')) throw error;
      // The x402 client simulates before creating the payload, so a policy
      // violation can surface here as an auth simulation failure. That is
      // still a rejection by DeliverLock __check_auth, with no settlement.
      state.negativeTests[name] = {
        endpoint,
        status: null,
        rejected: true,
        error: String(error.cause?.message || error.message).slice(0, 500),
      };
    }
  }

  state.transactions.submit = (
    await invokeContract(keys.operator, state.contractId, 'submit_delivery', [
      nativeToScVal(agentResult.deliveryHash, { type: 'bytes' }),
      nativeToScVal(agentResult.receiptBundleHash, { type: 'bytes' }),
    ])
  ).txHash;
  state.transactions.approve = (await invokeContract(keys.client, state.contractId, 'approve')).txHash;

  const job = normalizeJob(await readContract(keys.client.publicKey(), state.contractId, 'get_job'));
  const providerAfter = await tokenBalance(keys.client.publicKey(), tokenId, keys.provider.publicKey());
  const contractAfter = await tokenBalance(keys.client.publicKey(), tokenId, state.contractId);
  state.job = job;
  state.verification = {
    providerDeltaBaseUnits: (providerAfter - providerBefore).toString(),
    contractBalanceBaseUnits: contractAfter.toString(),
    toolSpentBaseUnits: job.tool_spent,
    unusedToolRefundBaseUnits: (toolBudget - BigInt(job.tool_spent)).toString(),
    state: job.state,
  };

  if (job.state !== 'Completed') throw new Error(`Expected Completed job, got ${job.state}`);
  if (providerAfter - providerBefore !== 200_000n) {
    throw new Error('Provider did not receive exactly two tool payments');
  }
  if (contractAfter !== 0n) throw new Error('Contract still holds funds after settlement');

  state.transactionExplorer = Object.fromEntries(
    Object.entries(state.transactions).map(([name, hash]) => [name, hash ? explorerTxUrl(hash) : null]),
  );
  const archivedEvidence = await archivePreviousEvidence();
  if (archivedEvidence) {
    state.previousEvidenceArchive = path.relative(root, archivedEvidence);
  }
  await writeEvidence(state);
  console.log(JSON.stringify(state.verification, null, 2));
  console.log('DeliverLock testnet demo completed successfully.');
} catch (error) {
  const failurePath = await writeFailureEvidence(state, error);
  console.error(`Demo failed. Previous verified evidence was preserved. Failure details: ${failurePath}`);
  throw error;
} finally {
  if (exitAfter) await closeServer(server);
}
