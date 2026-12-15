import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Asset,
  BASE_FEE,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import {
  HORIZON_URL,
  USDC_TESTNET_ISSUER,
  accountBalances,
  ensureAssetTrustline,
  ensureDemoKeys,
  ensureFunded,
  explorerTxUrl,
  horizonAccount,
} from '../app/stellar.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destinationAmount = process.env.DELIVERLOCK_USDC_ACQUIRE_AMOUNT || '2.0000000';
const sendMax = process.env.DELIVERLOCK_USDC_ACQUIRE_SEND_MAX_XLM || '20.0000000';
const { keys } = await ensureDemoKeys(path.join(root, 'private'));
const client = keys.client;

await ensureFunded(client);
await ensureAssetTrustline(client);

const before = await horizonAccount(client.publicKey());
const beforeUsdc = before.balances.find(
  (balance) => balance.asset_code === 'USDC' && balance.asset_issuer === USDC_TESTNET_ISSUER,
);
console.log(`Client: ${client.publicKey()}`);
console.log(`USDC before: ${beforeUsdc?.balance || '0.0000000'}`);

const horizon = new Horizon.Server(HORIZON_URL);
const tx = new TransactionBuilder(before, {
  fee: BASE_FEE,
  networkPassphrase: Networks.TESTNET,
})
  .addOperation(
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax,
      destination: client.publicKey(),
      destAsset: new Asset('USDC', USDC_TESTNET_ISSUER),
      destAmount: destinationAmount,
      path: [],
    }),
  )
  .setTimeout(120)
  .build();
tx.sign(client);
const result = await horizon.submitTransaction(tx);

const after = await horizonAccount(client.publicKey());
const afterUsdc = after.balances.find(
  (balance) => balance.asset_code === 'USDC' && balance.asset_issuer === USDC_TESTNET_ISSUER,
);
const record = {
  product: 'DeliverLock',
  network: 'stellar:testnet',
  generatedAt: new Date().toISOString(),
  method: 'Stellar testnet DEX path payment using Friendbot XLM',
  note: 'This is Circle-issuer testnet USDC acquired on the testnet DEX, not a Circle faucet claim.',
  client: client.publicKey(),
  asset: {
    code: 'USDC',
    issuer: USDC_TESTNET_ISSUER,
  },
  destinationAmount,
  sendMaxXlm: sendMax,
  usdcBefore: beforeUsdc?.balance || '0.0000000',
  usdcAfter: afterUsdc?.balance || '0.0000000',
  txHash: result.hash,
  txExplorer: explorerTxUrl(result.hash),
  balancesAfter: accountBalances(after),
};

const outputPath = path.join(root, 'deployments/usdc-acquisition.json');
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));
