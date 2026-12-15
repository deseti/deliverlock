import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  USDC_TESTNET_ISSUER,
  USDC_TESTNET_TOKEN_ID,
  accountBalances,
  ensureAssetTrustline,
  ensureDemoKeys,
  ensureFunded,
  explorerTxUrl,
  horizonAccount,
} from '../app/stellar.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredClientUsdc = '1.0500000';
const { keys } = await ensureDemoKeys(path.join(root, 'private'));
let previousPreparation = null;
try {
  previousPreparation = JSON.parse(
    await fs.readFile(path.join(root, 'deployments/usdc-preparation.json'), 'utf8'),
  );
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const roles = {};
for (const role of ['client', 'operator', 'provider']) {
  await ensureFunded(keys[role]);
  const trustline = await ensureAssetTrustline(keys[role]);
  const account = await horizonAccount(keys[role].publicKey());
  const previousRole = previousPreparation?.roles?.[role];
  const trustlineTx = trustline.txHash || previousRole?.trustlineTx || null;
  roles[role] = {
    address: keys[role].publicKey(),
    trustlineCreated: trustline.created || Boolean(previousRole?.trustlineCreated),
    trustlineTx,
    trustlineTxExplorer: trustlineTx ? explorerTxUrl(trustlineTx) : null,
    balances: accountBalances(account),
  };
}

const clientUsdc = roles.client.balances.find(
  (balance) => balance.asset === `USDC:${USDC_TESTNET_ISSUER}`,
);
const clientUsdcBalance = Number(clientUsdc?.balance || 0);
const ready = clientUsdcBalance >= Number(requiredClientUsdc);

const preparation = {
  product: 'DeliverLock',
  network: 'stellar:testnet',
  generatedAt: new Date().toISOString(),
  asset: {
    symbol: 'USDC (testnet)',
    issuer: USDC_TESTNET_ISSUER,
    tokenId: USDC_TESTNET_TOKEN_ID,
    decimals: 7,
  },
  requiredClientUsdc,
  clientUsdcBalance: clientUsdc?.balance || '0.0000000',
  readyForUsdcDemo: ready,
  manualFaucet: ready
    ? null
    : {
        url: 'https://faucet.circle.com/',
        network: 'Stellar testnet',
        asset: 'USDC',
        recipient: roles.client.address,
        minimumAmount: requiredClientUsdc,
        note: 'Circle faucet requires a manual web/captcha step. Trustlines are already prepared.',
      },
  roles,
};

const outputPath = path.join(root, 'deployments/usdc-preparation.json');
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(preparation, null, 2)}\n`);

console.log(JSON.stringify(preparation, null, 2));
if (!ready) {
  console.log(
    `\nManual step required: fund ${roles.client.address} with at least ${requiredClientUsdc} Circle testnet USDC at https://faucet.circle.com/ (Stellar testnet).`,
  );
}
