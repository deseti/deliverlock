import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPaidApiMiddleware,
  facilitatorMetadata,
  resolveFacilitatorConfig,
} from './x402.mjs';
import { normalizeJob, readContract, tokenBalance } from './stellar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function parsePort(value, fallback = 4021) {
  if (value == null || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(`Invalid PORT "${value}". Use an integer from 0 to 65535.`);
  }
  return port;
}

export function createApp({ keys, state, tokenId, priceAmount, facilitatorConfig }) {
  const resolvedFacilitatorConfig = facilitatorConfig || resolveFacilitatorConfig();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      product: 'DeliverLock',
      network: 'stellar:testnet',
      facilitator: facilitatorMetadata(resolvedFacilitatorConfig),
    });
  });

  app.get('/api/state', async (_req, res) => {
    try {
      const snapshot = {
        ...state,
        facilitator: state.facilitator || facilitatorMetadata(resolvedFacilitatorConfig),
      };
      if (state.contractId) {
        const job = await readContract(keys.client.publicKey(), state.contractId, 'get_job');
        snapshot.job = normalizeJob(job);
        snapshot.balances = {};
        for (const [name, address] of Object.entries({
          client: keys.client.publicKey(),
          operator: keys.operator.publicKey(),
          provider: keys.provider.publicKey(),
          contract: state.contractId,
        })) {
          snapshot.balances[name] = (
            await tokenBalance(keys.client.publicKey(), tokenId, address)
          ).toString();
        }
      }
      res.json(snapshot);
    } catch (error) {
      res.status(500).json({ error: error.message, state });
    }
  });

  app.use(
    createPaidApiMiddleware({
      facilitatorKeypair: keys.facilitator,
      facilitatorConfig: resolvedFacilitatorConfig,
      providerAddress: keys.provider.publicKey(),
      wrongRecipientAddress: keys.operator.publicKey(),
      tokenId,
      priceAmount,
    }),
  );

  app.get('/api/research/stellar-snapshot', (_req, res) => {
    res.json({
      id: 'stellar-snapshot-demo-v1',
      generatedAt: new Date().toISOString(),
      dataNotice: 'Demo dataset bundled with DeliverLock. It is not proprietary market data.',
      findings: [
        'Stellar testnet supports Soroban custom accounts and SEP-41 token transfers.',
        'x402 exact payments authorize one token transfer through a Soroban auth entry.',
        'A job-scoped account can separate tool spending from delivery compensation.',
      ],
    });
  });

  app.get('/api/research/agent-payments', (_req, res) => {
    res.json({
      id: 'agent-payments-demo-v1',
      generatedAt: new Date().toISOString(),
      dataNotice: 'Demo dataset bundled with DeliverLock. It is not proprietary market data.',
      findings: [
        'Spending limits alone do not prove that work was delivered.',
        'Escrow release should bind payment to a delivery hash and receipt bundle.',
        'Unused tool budget should return automatically when the job settles.',
      ],
    });
  });

  app.get('/api/research/over-cap', (_req, res) => {
    res.status(500).json({ error: 'This endpoint should never be reached in the negative test.' });
  });
  app.get('/api/research/wrong-recipient', (_req, res) => {
    res.status(500).json({ error: 'This endpoint should never be reached in the negative test.' });
  });

  return app;
}

export async function startServer(options) {
  const app = createApp(options);
  const requestedPort = parsePort(options.port, 4021);
  const server = await new Promise((resolve, reject) => {
    const candidate = app.listen(requestedPort, '127.0.0.1');
    candidate.once('listening', () => resolve(candidate));
    candidate.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `Port ${requestedPort} is already in use. Stop the other DeliverLock server or run with PORT=${requestedPort + 1}.`,
          ),
        );
      } else {
        reject(error);
      }
    });
  });
  const actualPort = server.address().port;
  return { app, server, port: actualPort, baseUrl: `http://127.0.0.1:${actualPort}` };
}

export function closeServer(server) {
  return new Promise((resolve, reject) => {
    if (!server?.listening) return resolve();
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
