import fs from 'node:fs';
import path from 'node:path';
import { buildHostedState } from './_state.mjs';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const evidencePath = path.join(
      process.cwd(),
      'deployments',
      'testnet-usdc-public-facilitator.json',
    );
    const evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).json(buildHostedState(evidence));
  } catch {
    return res.status(500).json({ error: 'Verified demo evidence is unavailable.' });
  }
}
