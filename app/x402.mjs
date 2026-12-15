import fs from 'node:fs';
import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme as ExactStellarFacilitator } from '@x402/stellar/exact/facilitator';
import { ExactStellarScheme as ExactStellarClient } from '@x402/stellar/exact/client';
import { ExactStellarScheme as ExactStellarServer } from '@x402/stellar/exact/server';
import { HTTPFacilitatorClient } from '@x402/core/http';
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from '@x402/fetch';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { createDeliverLockSigner } from './stellar.mjs';

export const STELLAR_TESTNET = 'stellar:testnet';
export const BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL =
  'https://channels.openzeppelin.com/x402/testnet';
export const X402_ORG_FACILITATOR_URL = 'https://x402.org/facilitator';

export function resolveFacilitatorConfig(env = process.env) {
  const url = String(env.DELIVERLOCK_FACILITATOR_URL || '').trim();
  let apiKey = String(env.DELIVERLOCK_FACILITATOR_API_KEY || '').trim();
  const apiKeyFile = String(env.DELIVERLOCK_FACILITATOR_API_KEY_FILE || '').trim();
  if (!apiKey && apiKeyFile) {
    try {
      apiKey = fs.readFileSync(apiKeyFile, 'utf8').trim();
    } catch (error) {
      throw new Error(`Could not read DELIVERLOCK_FACILITATOR_API_KEY_FILE: ${error.message}`);
    }
  }

  if (!url) {
    if (apiKey) {
      throw new Error(
        'DELIVERLOCK_FACILITATOR_API_KEY is set but DELIVERLOCK_FACILITATOR_URL is missing.',
      );
    }
    return {
      mode: 'local',
      label: 'Local self-hosted x402 facilitator',
      url: null,
      apiKey: null,
      publicBuiltOnStellar: false,
      publicX402Org: false,
    };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`DELIVERLOCK_FACILITATOR_URL is not a valid URL: ${url}`);
  }
  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !isLocalhost) {
    throw new Error('DELIVERLOCK_FACILITATOR_URL must use HTTPS unless it points to localhost.');
  }

  const normalizedUrl = url.replace(/\/+$/, '');
  const publicBuiltOnStellar = normalizedUrl === BUILT_ON_STELLAR_TESTNET_FACILITATOR_URL;
  const publicX402Org = normalizedUrl === X402_ORG_FACILITATOR_URL;
  if (publicBuiltOnStellar && !apiKey) {
    throw new Error(
      'The public Built on Stellar testnet facilitator requires a free API key. ' +
        'Generate one at https://channels.openzeppelin.com/testnet/gen and set ' +
        'DELIVERLOCK_FACILITATOR_API_KEY, or unset DELIVERLOCK_FACILITATOR_URL to use the local facilitator.',
    );
  }

  return {
    mode: 'http',
    label: publicBuiltOnStellar
      ? 'Built on Stellar public testnet facilitator'
      : publicX402Org
        ? 'x402.org public testnet facilitator'
        : 'External HTTP x402 facilitator',
    url: normalizedUrl,
    apiKey: apiKey || null,
    publicBuiltOnStellar,
    publicX402Org,
  };
}

export function facilitatorMetadata(config) {
  return {
    mode: config.mode,
    label: config.label,
    url: config.url,
    publicBuiltOnStellar: config.publicBuiltOnStellar,
    publicX402Org: Boolean(config.publicX402Org),
    apiKeyConfigured: Boolean(config.apiKey),
  };
}

export function createLocalFacilitatorClient(
  facilitatorKeypair,
  { maxTransactionFeeStroops = 2_000_000 } = {},
) {
  const signer = createEd25519Signer(facilitatorKeypair.secret(), STELLAR_TESTNET);
  const scheme = new ExactStellarFacilitator([signer], {
    areFeesSponsored: true,
    maxTransactionFeeStroops,
  });

  return {
    scheme,
    async verify(paymentPayload, paymentRequirements) {
      return scheme.verify(paymentPayload, paymentRequirements);
    },
    async settle(paymentPayload, paymentRequirements) {
      return scheme.settle(paymentPayload, paymentRequirements);
    },
    async getSupported() {
      return {
        kinds: [
          {
            x402Version: 2,
            scheme: 'exact',
            network: STELLAR_TESTNET,
            extra: scheme.getExtra(STELLAR_TESTNET),
          },
        ],
        extensions: [],
        signers: { [STELLAR_TESTNET]: scheme.getSigners(STELLAR_TESTNET) },
      };
    },
  };
}

export function createHttpFacilitatorClient(config) {
  const headers = config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : null;
  return new HTTPFacilitatorClient({
    url: config.url,
    timeoutMs: 30_000,
    ...(headers
      ? {
          createAuthHeaders: async () => ({
            verify: headers,
            settle: headers,
            supported: headers,
          }),
        }
      : {}),
  });
}

export function createFacilitatorClient({ facilitatorKeypair, config = resolveFacilitatorConfig() }) {
  return config.mode === 'http'
    ? createHttpFacilitatorClient(config)
    : createLocalFacilitatorClient(facilitatorKeypair);
}

export function createPaidApiMiddleware({
  facilitatorKeypair,
  facilitatorConfig = resolveFacilitatorConfig(),
  providerAddress,
  wrongRecipientAddress,
  tokenId,
  priceAmount,
}) {
  const facilitator = createFacilitatorClient({ facilitatorKeypair, config: facilitatorConfig });
  const resourceServer = new x402ResourceServer(facilitator).register(
    STELLAR_TESTNET,
    new ExactStellarServer(),
  );

  const accepts = {
    scheme: 'exact',
    network: STELLAR_TESTNET,
    payTo: providerAddress,
    price: { asset: tokenId, amount: String(priceAmount) },
    maxTimeoutSeconds: 120,
  };

  const routes = {
    'GET /api/research/stellar-snapshot': {
      accepts,
      description: 'DeliverLock demo dataset: Stellar ecosystem snapshot',
      mimeType: 'application/json',
    },
    'GET /api/research/agent-payments': {
      accepts,
      description: 'DeliverLock demo dataset: agent-payment design notes',
      mimeType: 'application/json',
    },
    'GET /api/research/over-cap': {
      accepts: { ...accepts, price: { asset: tokenId, amount: String(BigInt(priceAmount) * 2n) } },
      description: 'Negative test: price exceeds the job per-call cap',
      mimeType: 'application/json',
    },
    'GET /api/research/wrong-recipient': {
      accepts: { ...accepts, payTo: wrongRecipientAddress },
      description: 'Negative test: recipient is not the allowlisted provider',
      mimeType: 'application/json',
    },
  };

  return paymentMiddleware(routes, resourceServer);
}

export function createAgentFetch({ contractId, sessionKeypair, tokenId }) {
  const signer = createDeliverLockSigner({ contractId, sessionKeypair });
  return wrapFetchWithPaymentFromConfig(fetch, {
    // The DeliverLock contract is the authoritative spend policy. The x402
    // client only needs to opt in to this non-default testnet asset so that
    // over-cap attempts reach __check_auth and are rejected on-chain.
    spendControls: { allowedAssets: [{ network: STELLAR_TESTNET, asset: tokenId }] },
    schemes: [
      {
        network: STELLAR_TESTNET,
        client: new ExactStellarClient(signer),
      },
    ],
  });
}

export function paymentReceiptFromResponse(response, endpoint) {
  const header =
    response.headers.get('payment-response') ||
    response.headers.get('x-payment-response') ||
    response.headers.get('PAYMENT-RESPONSE');
  if (!header) return { endpoint, transaction: null, rawHeader: null };
  try {
    const decoded = decodePaymentResponseHeader(header);
    return { endpoint, ...decoded, rawHeader: header };
  } catch {
    return { endpoint, transaction: null, rawHeader: header };
  }
}
