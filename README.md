# DeliverLock — Agent Job Escrow on Stellar

**Hire AI agents with two locked budgets: one for tools, one for proven delivery.**

DeliverLock separates the money an agent may spend from the money it earns:

- a capped **tool budget** for x402 API payments to one allowlisted provider; and
- a **reward** released only after proof of delivery is submitted and approved, or after the review window expires.

Unused tool budget is refunded automatically during settlement. The job contract itself is the Soroban custom account that authorizes tool payments, so the agent session key cannot move the reward, pay another recipient, exceed the per-call cap, or exceed the cumulative tool budget.

> Status: working Stellar testnet MVP. Unaudited. Do not use with real money.

**Live demo:** https://deliverlock-opal.vercel.app/  
**Repository:** https://github.com/deseti/deliverlock

![DeliverLock architecture](docs/assets/architecture.svg)

## Why this matters

x402 lets agents pay for APIs, but a spending limit alone does not create a trustworthy job. A client still needs to know that:

1. payment for work is funded before the agent starts;
2. tool spending is bounded and cannot consume the reward;
3. delivery is bound to evidence; and
4. unused tool money returns automatically.

DeliverLock is that job layer for Stellar agent payments. It is not another unrestricted agent wallet and it does not claim to have invented escrow, x402, or smart accounts. The contribution is the job-scoped account that combines escrow, x402 spend policy, proof of delivery, approval, and refund in one verifiable flow.

## Verified Stellar testnet demo

The automated demo completed a full job on Stellar testnet with native testnet XLM:

| Item | Value |
| --- | --- |
| Contract | [`CDNKIW3QEW7O32NBUXPKN4UVY4PY7F3QJ4DK5OOW5QVCNXBSVW7VDLPK`](https://stellar.expert/explorer/testnet/contract/CDNKIW3QEW7O32NBUXPKN4UVY4PY7F3QJ4DK5OOW5QVCNXBSVW7VDLPK) |
| Asset | Native testnet XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Reward | 1 XLM |
| Tool budget | 0.05 XLM |
| Per-call cap | 0.01 XLM |
| x402 tool payments | 0.01 + 0.01 XLM |
| Unused tool refund | 0.03 XLM |
| Final state | `Completed` |
| Final contract balance | 0 |

| Step | Transaction |
| --- | --- |
| Upload Wasm | [`6526e17e…e9a3`](https://stellar.expert/explorer/testnet/tx/6526e17e4f7fd7fb3a80fc51d6516716a5e48fae070e907d31bc9d62a6d6e9a3) |
| Deploy job | [`fab6d826…5c86`](https://stellar.expert/explorer/testnet/tx/fab6d82630e5fd2b7049412ce4b0f0a6db7f58277b51053b5810238e7a655c86) |
| Fund | [`0834511e…a67`](https://stellar.expert/explorer/testnet/tx/0834511e691c4e4b69b68c651166371db65d52e0015745e0596eb0530c122a67) |
| Accept | [`fc6c515e…617`](https://stellar.expert/explorer/testnet/tx/fc6c515e44c285bbfee8126d5b7e19ccc9d7c098c24342426ff37a335baf7617) |
| x402 tool payment 1 | [`b10e3847…2a`](https://stellar.expert/explorer/testnet/tx/b10e38471fa6e8ee70537659117aedff2d5aabafa6967b07243f293733f7022a) |
| x402 tool payment 2 | [`ad7ac690…a9`](https://stellar.expert/explorer/testnet/tx/ad7ac690188ce096c63470ffb0074cfa7ce88f4b72c48b990f10e7fc9f2f44a9) |
| Submit delivery | [`485c0375…ff`](https://stellar.expert/explorer/testnet/tx/485c0375096819173dc210dfc5bf24917f9dd6981e52c4f37dafabdae1af9fff) |
| Approve and settle | [`199b8d45…74`](https://stellar.expert/explorer/testnet/tx/199b8d4592eaa56144711f82193b807292ef0947b15cb871cea085c96e3d1474) |

The same run attempted an over-cap x402 payment and a wrong-recipient x402 payment. Both were rejected during authorization simulation with `HostError: Error(Auth, InvalidAction)` and neither settled.

Full public evidence is in [`deployments/testnet-demo.json`](deployments/testnet-demo.json). The previous verified run is archived under `deployments/archive/`.

### Public facilitator and Circle testnet USDC run

DeliverLock was also verified end to end through the **Built on Stellar public testnet facilitator** using **Circle-issuer testnet USDC**:

| Item | Value |
| --- | --- |
| Contract | [`CCEFWHHECOOSSGOSXBRZIMEDDHWNHH2UTYPDSPWCKBMOHLWLR4ZRHEM5`](https://stellar.expert/explorer/testnet/contract/CCEFWHHECOOSSGOSXBRZIMEDDHWNHH2UTYPDSPWCKBMOHLWLR4ZRHEM5) |
| Facilitator | `https://channels.openzeppelin.com/x402/testnet` |
| Asset | Circle testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Issuer | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| Reward | 1 USDC |
| Tool budget | 0.05 USDC |
| x402 tool payments | 0.01 + 0.01 USDC |
| Unused tool refund | 0.03 USDC |
| Final state | `Completed` |
| Final contract balance | 0 |

| Step | Transaction |
| --- | --- |
| Fund | [`9ce1008a…ac`](https://stellar.expert/explorer/testnet/tx/9ce1008a9b08b8344b3562a371bfaf3762cb88b524268087dbe99694208203ac) |
| Accept | [`75ca3657…70`](https://stellar.expert/explorer/testnet/tx/75ca365747368281852b2b9f094959ecb0657551f540eddd379c7c8ad9ecf070) |
| x402 tool payment 1 | [`32a95c4c…39`](https://stellar.expert/explorer/testnet/tx/32a95c4c82fc65203434680d64ec56f125ea009abd24753bb85d3c297a0c4b39) |
| x402 tool payment 2 | [`c330d6f3…3e`](https://stellar.expert/explorer/testnet/tx/c330d6f33f1c4e315b8f77671af569856ae0278c6d1a946bd64684cfe4ab513e) |
| Submit delivery | [`849c282c…8c`](https://stellar.expert/explorer/testnet/tx/849c282cbb8741538ed326eaa746b16c3ac18d91b5b5557e7c4c8b1f82ac088c) |
| Approve and settle | [`a5545fae…a3`](https://stellar.expert/explorer/testnet/tx/a5545fae35be1b8293abf3eab78dd999dfacbbe671a1b9861552cd331e4c4aa3) |

Over-cap and wrong-recipient attempts were again rejected and neither settled. Full evidence is in [`deployments/testnet-usdc-public-facilitator.json`](deployments/testnet-usdc-public-facilitator.json). A separate public-facilitator XLM run is preserved in [`deployments/testnet-xlm-public-facilitator.json`](deployments/testnet-xlm-public-facilitator.json).

The client USDC was acquired through a Stellar testnet DEX path payment using Friendbot XLM, not through a Circle faucet claim. Acquisition evidence is in [`deployments/usdc-acquisition.json`](deployments/usdc-acquisition.json), and trustline preparation evidence is in [`deployments/usdc-preparation.json`](deployments/usdc-preparation.json).

## Exact demo flow

1. The client deploys one DeliverLock contract for one research job.
2. The client funds **1 XLM reward + 0.05 XLM tool budget**.
3. The operator accepts the job.
4. The deterministic reference agent requests two paid datasets.
5. Each unpaid request returns HTTP `402`; the agent pays **0.01 XLM** through x402 from the DeliverLock contract address.
6. The agent records settlement transaction hashes and response hashes, generates a Markdown brief, and hashes the report and receipt bundle.
7. The operator submits the delivery hash and receipt-bundle hash.
8. The client approves.
9. The contract releases **1 XLM** to the operator and refunds **0.03 XLM** unused tool budget to the client.
10. The UI shows the timeline, money flow, proof hashes, receipts, balances, and explorer links.

## Architecture

```mermaid
flowchart LR
  Client -->|fund reward + tool budget| Job[DeliverLock job contract]
  Operator -->|accept + submit hashes| Job
  Agent[Agent session key] -->|x402 authorization| Policy[__check_auth policy]
  Policy -->|only allowlisted provider, within caps| API[Paid x402 API]
  Job --> Policy
  Client -->|approve| Job
  Job -->|reward| Operator
  Job -->|unused tool budget| Client
```

### Contract

[`contracts/deliverlock/src/lib.rs`](contracts/deliverlock/src/lib.rs) implements one contract instance per job. It is both escrow and custom account.

States: `Unfunded → Created → Active → Submitted → Completed`, with `Cancelled` before start and `Recovered` after expiry.

Functions: `fund`, `accept`, `submit_delivery`, `approve`, `reject`, `cancel_before_start`, `claim_after_review`, `recover_expired`, `get_job`, `refundable_tool_budget`, and `__check_auth`.

`__check_auth` verifies an Ed25519 agent-session signature and exactly one token `transfer` context from the job contract to the allowlisted provider within both caps. It increments `tool_spent` during authorization. It intentionally emits no contract event during tool payment because x402 facilitators validate that settlement simulation contains only the token transfer event; `tool_spent` is the accounting evidence.

There is no admin withdrawal or upgrade function.

### Paid API and facilitator

[`app/server.mjs`](app/server.mjs) serves the English one-page UI and two x402-protected demo datasets. Unpaid requests return HTTP 402. The datasets are bundled demo data, honestly labelled in each response; they are not proprietary market data.

The default automated run uses a local, self-hosted x402 facilitator ([`app/x402.mjs`](app/x402.mjs)) with a dedicated testnet fee-payer account. DeliverLock has also settled through the public Built on Stellar testnet facilitator in both native testnet XLM and Circle testnet USDC, as documented above.

Public facilitator support is configurable without changing the contract or agent. Keep the free testnet API key in a private file so it does not appear in shell history or logs:

```bash
DELIVERLOCK_FACILITATOR_URL=https://channels.openzeppelin.com/x402/testnet \
DELIVERLOCK_FACILITATOR_API_KEY_FILE=private/built-on-stellar-testnet-api-key.txt \
DELIVERLOCK_EVIDENCE_PATH=deployments/testnet-xlm-public-facilitator.json \
npm run demo -- --exit
```

Generate the free testnet key at <https://channels.openzeppelin.com/testnet/gen> and store it only under `private/` with mode `600`. If the Built on Stellar URL is set without a key, the demo fails early with setup instructions instead of silently falling back. The public x402.org testnet facilitator at `https://x402.org/facilitator` is also configurable, but the verified public-facilitator evidence above used Built on Stellar.

### Reference agent

[`app/agent.mjs`](app/agent.mjs) is a deterministic reference agent, not an LLM. It calls both paid endpoints through x402 from the DeliverLock contract address, records receipts and response hashes, generates a Markdown report, hashes the report and receipt bundle, and the operator submits those hashes on-chain.

## Run locally

Prerequisites:

- Node.js 22+
- Rust stable with `wasm32v1-none` target
- Stellar CLI 30+ recommended for contract builds. The build script sets `STELLAR_CLI_VERSION=30.0.1` for the Soroban SDK build check when invoking Cargo directly.

```bash
npm install
npm run demo
```

`npm run demo` builds the contract, creates dedicated testnet keys under `private/` if needed, funds demo roles through Friendbot, deploys a fresh job, runs the paid API and reference agent, verifies negative x402 attempts, settles the job, archives previous evidence, writes `deployments/testnet-demo.json`, and serves the UI at <http://127.0.0.1:4021>.

Useful variants:

```bash
npm run demo -- --exit   # verify and exit
npm run server           # serve UI from latest evidence
PORT=4022 npm run server # use another port
```

If the port is busy, the server reports the conflict and suggests another `PORT`. If a demo fails, previous verified evidence is preserved and failure details are written to `deployments/testnet-demo-failed-<timestamp>.json`.

Private keys are stored only in `private/demo-keys.json` with mode `600`; the directory is mode `700`. Never commit or share that directory. These are dedicated testnet keys only.

## Hosted read-only demo

The repository is Vercel-ready. `vercel.json` serves the English UI from `app/public/`, while `api/state.js` returns sanitized evidence from `deployments/testnet-usdc-public-facilitator.json`. The hosted page shows the completed Circle-issuer testnet USDC job settled through the Built on Stellar public testnet facilitator, including money flow, timeline, proof hashes, receipts, final balances, explorer links, and limitations.

The hosted demo is intentionally read-only: it holds no private keys or facilitator API key and cannot start a new job. Use `npm run demo` locally for a fresh testnet job.

## Tests

```bash
npm test
```

This runs JavaScript syntax checks, contract tests, and JS tests.

Current verified result: **8 contract tests passed** and **10 JS tests passed**.

Contract tests cover happy-path settlement, double approval, over-cap, wrong provider, cumulative overspend, wrong session signature, extra authorization context, zero amount, deadline expiry, tool payment before acceptance, reject/resubmit/claim-after-review, early claim, expiry recovery, double recovery, cancel before start, double funding, and late submission.

JS tests cover hashing, job normalization, facilitator configuration, port validation, receipt-header parsing, private-key file validation/permissions, local facilitator metadata, public health, HTTP 402 before payment, and hosted-state secret stripping.

## Security model

- The client authorizes funding, cancellation, approval, rejection, and expiry recovery.
- The operator authorizes acceptance, delivery submission, and claim after the review window.
- The agent session key can authorize only one token transfer at a time, from the job contract, to the allowlisted provider, while the job is active and before the deadline.
- Per-call and cumulative caps are enforced in `__check_auth`, not only in client software.
- Reward funds cannot be spent through the tool-payment path.
- Terminal states reject further settlement.
- There is no admin withdrawal, upgrade path, or hidden platform fee in the MVP.
- Demo secrets are dedicated testnet keys stored locally with restrictive permissions.

This is still an unaudited hackathon MVP. A production version needs independent review, wallet-connect flows, provider discovery, dispute handling, monitoring, and a production facilitator configuration.

## Asset configuration

The automated demo defaults to native testnet XLM because Friendbot funding is fully automatable at zero cash cost. Circle testnet USDC is also verified. Prepare trustlines and check balances with:

```bash
npm run prepare:usdc
```

Circle's public faucet requires a manual web/captcha step. As an automated testnet alternative, the verified run acquired 2 Circle-issuer testnet USDC through a Stellar testnet DEX path payment using Friendbot XLM:

```bash
npm run acquire:usdc:testnet
npm run prepare:usdc
```

Then run the USDC job through the public facilitator with separate evidence:

```bash
DELIVERLOCK_TOKEN_ID=CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA \
DELIVERLOCK_ASSET_SYMBOL='USDC (testnet)' \
DELIVERLOCK_FACILITATOR_URL=https://channels.openzeppelin.com/x402/testnet \
DELIVERLOCK_FACILITATOR_API_KEY_FILE=private/built-on-stellar-testnet-api-key.txt \
DELIVERLOCK_EVIDENCE_PATH=deployments/testnet-usdc-public-facilitator.json \
npm run demo -- --exit
```

The client needs at least 1.05 testnet USDC for the demo terms. Client, operator, and provider classic `G...` accounts need USDC trustlines; `npm run prepare:usdc` creates and records them. The demo never labels XLM as USDC.

## What is real vs demo

| Real in this MVP | Demo or not yet proven |
| --- | --- |
| Soroban escrow/custom account on Stellar testnet | Deterministic reference agent, not an LLM |
| x402 exact-scheme payments from the contract address | Bundled demo datasets, not proprietary data |
| On-chain provider allowlist and spend caps | Dedicated local demo roles, no wallet-connect UI |
| Delivery and receipt hashes stored on-chain | No users, traction, audit, or mainnet deployment |
| Approval, reward release, unused-budget refund | No marketplace, reputation, or dispute arbitration |
| Over-cap and wrong-recipient rejection | Delivery quality is not judged semantically on-chain |
| Built on Stellar public testnet facilitator settlement | Facilitator API key is private and not included |
| Circle-issuer testnet USDC settlement | USDC acquired via testnet DEX, not Circle faucet |

## Roadmap

1. Add wallet-connect client/operator flows.
2. Support multiple allowlisted providers and per-provider caps.
3. Add milestone jobs and structured delivery schemas.
4. Add provider discovery through x402 catalogs.
5. Add dispute/reputation primitives only after the core escrow is reviewed.
6. Complete independent security review before any mainnet consideration.

## Limitations

- Testnet only; unaudited; no mainnet deployment.
- One provider per job in the MVP.
- Deterministic reference agent and bundled demo datasets; no LLM or proprietary data claim.
- Demo roles are local testnet accounts; no marketplace, reputation, dispute arbitration, or multi-provider routing.
- Delivery quality is judged by client approval or review-window expiry; the contract binds payment to hashes, not semantic quality.
- Zero tool budget jobs are rejected by constructor validation because the per-call cap must be positive and no greater than the tool budget.
- The verified USDC was acquired on the Stellar testnet DEX using Friendbot XLM; it was not claimed from Circle's faucet.

## Submission assets

Local submission copy, demo video script, and pre-publish checklist are in [`SUBMISSION.md`](SUBMISSION.md). The original product specification is in [`MVP-SPEC.md`](MVP-SPEC.md).
