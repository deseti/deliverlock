import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePort, startServer } from '../app/server.mjs';
import { resolveFacilitatorConfig } from '../app/x402.mjs';
import { NATIVE_TOKEN_ID, ensureDemoKeys } from '../app/stellar.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { keys } = await ensureDemoKeys(path.join(root, 'private'));
let state = { contractId: null, transactions: {} };
const evidencePath = path.join(root, 'deployments/testnet-demo.json');
try {
  state = JSON.parse(await fs.readFile(evidencePath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw new Error(`Could not read ${evidencePath}: ${error.message}`);
  }
}
const tokenId = process.env.DELIVERLOCK_TOKEN_ID || state.asset?.tokenId || NATIVE_TOKEN_ID;
const facilitatorConfig = resolveFacilitatorConfig();
const { baseUrl } = await startServer({
  keys,
  state,
  tokenId,
  priceAmount: 100_000n,
  facilitatorConfig,
  port: parsePort(process.env.PORT, 4021),
});
console.log(`DeliverLock UI: ${baseUrl}`);
console.log(`Facilitator: ${facilitatorConfig.label}`);
