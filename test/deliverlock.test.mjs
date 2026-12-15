import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { closeServer, parsePort, startServer } from '../app/server.mjs';
import { buildHostedState } from '../api/_state.mjs';
import {
  NATIVE_TOKEN_ID,
  ensureDemoKeys,
  normalizeJob,
  sha256Hex,
} from '../app/stellar.mjs';
import {
  BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL,
  createLocalFacilitatorClient,
  facilitatorMetadata,
  paymentReceiptFromResponse,
  resolveFacilitatorConfig,
} from '../app/x402.mjs';

test('sha256Hex is deterministic', () => {
  assert.equal(
    sha256Hex('deliverlock'),
    '844884be77d98f70b1d49298ddc8ee5f428915794f5b03db74fe68d8c2998080',
  );
});

test('normalizeJob converts bigint and bytes for JSON', () => {
  assert.deepEqual(
    normalizeJob({ reward_amount: 10n, delivery_hash: new Uint8Array([1, 2]), state: ['Completed'] }),
    { reward_amount: '10', delivery_hash: '0102', state: 'Completed' },
  );
});

test('local facilitator advertises Stellar testnet exact scheme', async () => {
  const facilitator = createLocalFacilitatorClient(Keypair.random());
  const supported = await facilitator.getSupported();
  assert.equal(supported.kinds[0].network, 'stellar:testnet');
  assert.equal(supported.kinds[0].scheme, 'exact');
});

test('facilitator config defaults to local and protects the public endpoint', () => {
  assert.equal(resolveFacilitatorConfig({}).mode, 'local');
  assert.throws(
    () => resolveFacilitatorConfig({ DELIVERLOCK_FACILITATOR_URL: BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL }),
    /requires a free API key/,
  );
  const config = resolveFacilitatorConfig({
    DELIVERLOCK_FACILITATOR_URL: `${BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL}/`,
    DELIVERLOCK_FACILITATOR_API_KEY: 'test-key',
  });
  assert.equal(config.mode, 'http');
  assert.equal(config.publicBuiltOnStellar, true);
  assert.deepEqual(facilitatorMetadata(config), {
    mode: 'http',
    label: 'Built on Stellar public testnet facilitator',
    url: BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL,
    publicBuiltOnStellar: true,
    publicX402Org: false,
    apiKeyConfigured: true,
  });
  assert.throws(
    () => resolveFacilitatorConfig({ DELIVERLOCK_FACILITATOR_URL: 'http://example.com/x402' }),
    /must use HTTPS/,
  );
});

test('facilitator config can read an API key from a private file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deliverlock-facilitator-'));
  const keyFile = path.join(dir, 'api-key.txt');
  try {
    await fs.writeFile(keyFile, 'file-test-key\n', { mode: 0o600 });
    const config = resolveFacilitatorConfig({
      DELIVERLOCK_FACILITATOR_URL: BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL,
      DELIVERLOCK_FACILITATOR_API_KEY_FILE: keyFile,
    });
    assert.equal(config.apiKey, 'file-test-key');
    const x402Org = resolveFacilitatorConfig({
      DELIVERLOCK_FACILITATOR_URL: 'https://x402.org/facilitator',
    });
    assert.equal(x402Org.publicX402Org, true);
    assert.equal(facilitatorMetadata(x402Org).apiKeyConfigured, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('parsePort validates demo server ports', () => {
  assert.equal(parsePort(undefined), 4021);
  assert.equal(parsePort('0'), 0);
  assert.equal(parsePort('4022'), 4022);
  assert.throws(() => parsePort('not-a-port'), /Invalid PORT/);
  assert.throws(() => parsePort('70000'), /Invalid PORT/);
});

test('payment receipt parser handles missing and malformed headers', () => {
  assert.deepEqual(
    paymentReceiptFromResponse(new Response('{}'), '/api/research/test'),
    { endpoint: '/api/research/test', transaction: null, rawHeader: null },
  );
  const malformed = new Response('{}', { headers: { 'payment-response': 'not-base64-json' } });
  assert.equal(paymentReceiptFromResponse(malformed, '/api/research/test').transaction, null);
});

test('ensureDemoKeys creates private keys and rejects mismatched stored keys', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deliverlock-keys-'));
  try {
    const { file, keys } = await ensureDemoKeys(dir);
    assert.equal((await fs.stat(dir)).mode & 0o777, 0o700);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    assert.ok(keys.client.publicKey().startsWith('G'));

    const stored = JSON.parse(await fs.readFile(file, 'utf8'));
    stored.client.publicKey = Keypair.random().publicKey();
    await fs.writeFile(file, JSON.stringify(stored));
    await assert.rejects(() => ensureDemoKeys(dir), /publicKey does not match secret/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('paid API returns 402 before payment and health is public', async () => {
  const keys = {
    client: Keypair.random(),
    operator: Keypair.random(),
    provider: Keypair.random(),
    facilitator: Keypair.random(),
    agentSession: Keypair.random(),
  };
  const { server, baseUrl } = await startServer({
    keys,
    state: { contractId: null, transactions: {} },
    tokenId: NATIVE_TOKEN_ID,
    priceAmount: 100_000n,
    facilitatorConfig: resolveFacilitatorConfig({}),
    port: 0,
  });
  try {
    assert.match(baseUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.facilitator.mode, 'local');
    const paid = await fetch(`${baseUrl}/api/research/stellar-snapshot`);
    assert.equal(paid.status, 402);
  } finally {
    await closeServer(server);
  }
});

test('hosted state exposes verified USDC evidence without key metadata', async () => {
  const evidence = JSON.parse(
    await fs.readFile(new URL('../deployments/testnet-usdc-public-facilitator.json', import.meta.url), 'utf8'),
  );
  const state = buildHostedState(evidence);
  assert.equal(state.job.state, 'Completed');
  assert.match(state.asset.symbol, /USDC/);
  assert.equal(state.facilitator.label, 'Built on Stellar public testnet facilitator');
  assert.equal('apiKeyConfigured' in state.facilitator, false);
  assert.equal(state.receipts.every((receipt) => !('rawHeader' in receipt)), true);
  assert.equal(state.balances.contract, '0');
  assert.equal(state.hostedDemo.readOnly, true);
});
