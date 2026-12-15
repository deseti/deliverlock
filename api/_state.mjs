const FINAL_USDC_BALANCES = {
  client: '9800000',
  operator: '10000000',
  provider: '200000',
  contract: '0',
};

export function buildHostedState(evidence) {
  const facilitator = { ...(evidence.facilitator || {}) };
  delete facilitator.apiKeyConfigured;

  return {
    ...evidence,
    facilitator,
    balances: evidence.balances || FINAL_USDC_BALANCES,
    receipts: (evidence.receipts || []).map(({ rawHeader, ...receipt }) => receipt),
    hostedDemo: {
      readOnly: true,
      evidence: 'deployments/testnet-usdc-public-facilitator.json',
      note: 'Read-only hosted evidence for a completed Stellar testnet job. This page does not start a new job or hold keys.',
    },
  };
}
