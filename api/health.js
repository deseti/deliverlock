export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).json({
    ok: true,
    product: 'DeliverLock',
    network: 'stellar:testnet',
    mode: 'read-only hosted evidence',
    facilitator: {
      mode: 'http',
      label: 'Built on Stellar public testnet facilitator',
      url: 'https://channels.openzeppelin.com/x402/testnet',
    },
  });
}
