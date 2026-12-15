# DeliverLock — Submission Pack

Status: public repository and hosted demo are live. Hackathon submission has not been sent yet.

- Live demo: https://deliverlock-opal.vercel.app/
- Repository: https://github.com/deseti/deliverlock

## Project name

DeliverLock

## Subtitle

Agent Job Escrow on Stellar

## One-line pitch

DeliverLock lets a client hire an AI agent with two locked budgets: a capped x402 tool budget and a reward released only for proven delivery.

## Short description

AI agents can pay for APIs, but spending limits alone do not make a trustworthy job. DeliverLock separates tool money from delivery money inside one job-scoped Soroban contract. The agent session key can pay only an allowlisted x402 provider within per-call and cumulative caps. It cannot touch the reward. After the agent submits a delivery hash and receipt-bundle hash, client approval releases the reward and automatically refunds unused tool budget.

## Full project description

DeliverLock is an agent job escrow for Stellar. Each job is one Soroban contract that acts as both escrow and custom account.

The client funds two separate budgets: a reward for completed work and a capped tool budget for x402 API payments. The agent session key authorizes tool payments through the contract's `__check_auth` policy. That policy checks the signature, job state, deadline, token, recipient allowlist, per-call cap, and cumulative cap before settlement. Over-cap and wrong-recipient payments are rejected.

The reference agent buys two paid datasets through x402, records settlement receipts and response hashes, generates a report, and submits delivery and receipt-bundle hashes on-chain. Client approval releases the reward to the operator and refunds unused tool budget to the client. The contract also supports rejection/resubmission, cancellation before start, claim after the review window, and recovery after expiry.

Verified Stellar testnet demos completed in native testnet XLM and in Circle-issuer testnet USDC through the Built on Stellar public testnet facilitator. The USDC run used a 1 USDC reward, 0.05 USDC tool budget, two 0.01 USDC x402 payments, 0.03 USDC unused refund, final state `Completed`, and final contract balance 0.

Honest scope: the reference agent is deterministic software, not an LLM, and datasets are bundled demo data. The default automated run uses a local self-hosted facilitator and native testnet XLM; separate verified runs settled through the Built on Stellar public testnet facilitator in XLM and Circle-issuer testnet USDC. The USDC was acquired through a Stellar testnet DEX path payment using Friendbot XLM, not claimed from Circle's faucet.

## Problem

Agent payment tools focus on how an agent spends. Real work also needs funded compensation, bounded tool access, proof of delivery, approval, and refund rules. Without that job layer, clients either over-trust an agent wallet or operators work without funded payment.

## Solution

A job-scoped Stellar account that separates:

- **Tool budget:** spendable only through x402 to an allowlisted provider under on-chain caps.
- **Reward:** locked until delivery proof is submitted and approved, or the review window expires.
- **Unused budget:** automatically refunded during settlement.

## Key features

- One Soroban escrow/custom account per job.
- Separate reward and tool-budget accounting.
- x402 exact-scheme tool payments from the contract address.
- Provider allowlist enforced on-chain.
- Per-call and cumulative spend caps enforced in `__check_auth`.
- Delivery hash and receipt-bundle hash stored on-chain.
- Approve, reject/resubmit, cancel, claim-after-review, and expiry-recovery paths.
- Automatic unused-tool-budget refund.
- English dashboard with money flow, timeline, proof, receipts, balances, and explorer links.
- Contract and JavaScript tests, including negative authorization paths.

## Tech stack

- Stellar testnet and Soroban
- Rust contract
- x402 exact scheme on Stellar
- Node.js and Express
- Vanilla HTML/CSS/JavaScript dashboard
- Stellar JavaScript SDK
- Friendbot-funded dedicated testnet accounts

## Verified evidence

### Native testnet XLM, local facilitator

- Contract: `CDNKIW3QEW7O32NBUXPKN4UVY4PY7F3QJ4DK5OOW5QVCNXBSVW7VDLPK`
- Explorer: https://stellar.expert/explorer/testnet/contract/CDNKIW3QEW7O32NBUXPKN4UVY4PY7F3QJ4DK5OOW5QVCNXBSVW7VDLPK
- Fund: `0834511e691c4e4b69b68c651166371db65d52e0015745e0596eb0530c122a67`
- x402 payment 1: `b10e38471fa6e8ee70537659117aedff2d5aabafa6967b07243f293733f7022a`
- x402 payment 2: `ad7ac690188ce096c63470ffb0074cfa7ce88f4b72c48b990f10e7fc9f2f44a9`
- Submit proof: `485c0375096819173dc210dfc5bf24917f9dd6981e52c4f37dafabdae1af9fff`
- Approve and settle: `199b8d4592eaa56144711f82193b807292ef0947b15cb871cea085c96e3d1474`

### Circle testnet USDC, Built on Stellar public facilitator

- Contract: `CCEFWHHECOOSSGOSXBRZIMEDDHWNHH2UTYPDSPWCKBMOHLWLR4ZRHEM5`
- Explorer: https://stellar.expert/explorer/testnet/contract/CCEFWHHECOOSSGOSXBRZIMEDDHWNHH2UTYPDSPWCKBMOHLWLR4ZRHEM5
- Facilitator: `https://channels.openzeppelin.com/x402/testnet`
- USDC issuer: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- USDC SAC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- Fund: `9ce1008a9b08b8344b3562a371bfaf3762cb88b524268087dbe99694208203ac`
- x402 payment 1: `32a95c4c82fc65203434680d64ec56f125ea009abd24753bb85d3c297a0c4b39`
- x402 payment 2: `c330d6f33f1c4e315b8f77671af569856ae0278c6d1a946bd64684cfe4ab513e`
- Submit proof: `849c282cbb8741538ed326eaa746b16c3ac18d91b5b5557e7c4c8b1f82ac088c`
- Approve and settle: `a5545fae35be1b8293abf3eab78dd999dfacbbe671a1b9861552cd331e4c4aa3`
- Evidence: `deployments/testnet-usdc-public-facilitator.json`

- Final state for both runs: `Completed`
- Final contract balance for both runs: `0`
- Tests: 8 contract tests and 10 JavaScript tests passed.

## What is real vs demo

Real: Soroban escrow/custom account, x402 payments, on-chain spend policy, hashes, settlement, refund, and rejection paths on Stellar testnet.

Demo: deterministic reference agent, bundled datasets, and dedicated local demo roles. The default run is local-facilitator XLM; separate evidence verifies public-facilitator XLM and public-facilitator Circle testnet USDC.

Not claimed: LLM output, proprietary data, users, traction, Circle faucet claim, audit, or mainnet readiness.

## Demo video script and shot list

Target length: 60–90 seconds. Record in English. Show the dashboard first, then terminal evidence only briefly.

### 0:00–0:08 — Problem

Visual: DeliverLock hero and verdict card.

Voiceover: “AI agents can pay for APIs, but a spending limit does not prove work was delivered. DeliverLock separates tool money from delivery money.”

### 0:08–0:20 — Locked budgets

Visual: Money-flow cards and tool-budget meter.

Voiceover: “The client locks one XLM for delivery and only 0.05 XLM for tools. The reward cannot be spent by the agent.”

### 0:20–0:38 — x402 tool payments

Visual: Timeline steps for both x402 payments; open one Stellar Expert transaction.

Voiceover: “The reference agent buys two datasets through x402. The payer is the DeliverLock contract itself, and the contract enforces the provider allowlist and caps.”

### 0:38–0:50 — Rejected attempts

Visual: Red guardrail cards for over-cap and wrong-recipient rejection.

Voiceover: “An over-cap payment and a wrong-recipient payment were rejected by the contract policy. Neither settled.”

### 0:50–1:05 — Proof and settlement

Visual: Proof hashes, receipts, report, and approve/settle transaction.

Voiceover: “The agent submits a delivery hash and receipt-bundle hash. Approval releases the reward and refunds the unused 0.03 XLM tool budget.”

### 1:05–1:20 — Honest scope and close

Visual: “What is real, what is demo” panel and contract link.

Voiceover: “This is a testnet MVP with a deterministic reference agent and demo datasets. The escrow, x402 payments, policy, proof, and refund are real on Stellar testnet.”

## Screenshot shot list

1. Desktop hero with completed verdict and four metrics.
2. Money-flow section showing reward vault, tool budget, cap, spend, and refund.
3. Timeline plus rejected-payment guardrails.
4. Proof/receipts and balances section.
5. On-chain evidence table.
6. Mobile hero and money-flow stack.

Local screenshot capture was attempted during polish, but the available headless Chrome binary is blocked by local policy. Capture these after public hosting or with an approved browser tool; do not substitute mock screenshots.

## Pre-publish checklist

- [x] User approved and created the public repository.
- [x] User approved public hosting deployment.
- [ ] User approves hackathon registration.
- [ ] User approves final submission.
- [x] Confirm repository contains no `private/`, `.env`, API keys, or secret keys.
- [x] Confirm `.gitignore` excludes `node_modules/`, `.tools/`, build targets, Wasm, archived evidence, and failure evidence.
- [x] Run JavaScript tests from a clean public checkout (10 passed; contract tests require the documented Rust toolchain).
- [x] Confirm existing verified testnet evidence is the intended submission evidence.
- [ ] Capture real desktop and mobile screenshots from the hosted or local UI.
- [ ] Record the 60–90 second English demo video.
- [x] Verify public Built on Stellar facilitator with a free testnet API key.
- [x] Run Circle testnet USDC after trustline preparation and testnet DEX acquisition.
- [x] Verify repository and live-demo links.
- [x] Confirm all judge-facing text is English only.
- [x] Confirm limitations remain visible and accurate.

## Approval needed next

Public repository and hosted demo are live. Hackathon registration and final submission still need explicit user approval.
