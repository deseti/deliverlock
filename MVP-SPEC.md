# DeliverLock — Agent Job Escrow on Stellar

## MVP Specification

**Program:** RiseIn Stellar Hacks: Full Orbit  
**Status:** Built and verified on Stellar testnet; polished locally. Hackathon registration, public repository, public hosting, and submission are not authorized yet.  
**Working deadline:** 30 December 2026, 03:00 WIB  
**Network:** Stellar testnet only  
**Cash budget:** Rp0

## 1. Product in one sentence

DeliverLock lets a client hire an AI agent with two separate locked budgets: a capped tool budget the agent can spend on x402 APIs, and a task reward that is released only after the agent submits proof of delivery and the client approves it.

Working tagline:

> Hire AI agents with two locked budgets: one for tools, one for proven delivery.

## 2. Problem

AI agents can already pay for APIs through x402 or MPP, but paying for tools is only half of a real job:

- The client does not want to give an agent unrestricted access to a wallet.
- The agent operator does not want to work before payment is funded.
- The client does not want to release the full payment before seeing the result.
- Tool spending and operator compensation are different kinds of money and should not share one unrestricted balance.
- If the job is cancelled or the tool budget is not fully used, the unused money must return to the client.

Existing agent-wallet products mostly solve spending limits. This MVP focuses on the missing job layer: funded work, bounded tool spending, proof of delivery, approval, release, and refund in one verifiable flow.

## 3. Target users

### Primary user

A business, developer, or individual hiring an AI agent for a bounded digital task, such as:

- market or ecosystem research;
- data collection and summarization;
- monitoring and reporting;
- document analysis;
- API-driven automation.

### Secondary user

An agent operator who wants payment funded before work starts and a clear release rule after delivery.

### Demo user story

A client hires a research agent to produce a short Stellar ecosystem brief. The verified automated demo locks:

- **1 native testnet XLM** as the task reward;
- **0.05 native testnet XLM** as the maximum tool budget.

The agent buys two paid data responses at **0.01 XLM each**, creates the brief, and submits the delivery hash plus payment-receipt bundle. The client approves. The operator receives 1 XLM and the unused 0.03 XLM tool budget returns to the client. A later verified run also completed the same flow in Circle-issuer testnet USDC through the Built on Stellar public testnet facilitator; the USDC was acquired through a Stellar testnet DEX path payment using Friendbot XLM, not claimed from Circle’s faucet.

## 4. MVP scope

The MVP must prove one complete job from funding to settlement on Stellar testnet.

### Must have

1. **Create and fund a job**
   - Client address.
   - Agent operator address.
   - Agent session public key.
   - Task reward.
   - Tool budget cap.
   - Per-call tool spending cap.
   - Allowlisted tool-provider address.
   - Job description hash.
   - Delivery deadline.
   - Review window after submission.

2. **Separate accounting**
   - Reward balance cannot be spent by the agent on tools.
   - Tool balance cannot be claimed as operator compensation.
   - Cumulative tool spending cannot exceed the tool budget.
   - One tool payment cannot exceed the per-call cap.
   - Tool payments can go only to the allowlisted provider in the MVP.

3. **Real x402 tool payment**
   - A paid HTTP endpoint returns `402 Payment Required`.
   - The reference agent pays on Stellar testnet through x402.
   - The endpoint returns data only after settlement.
   - The agent records the transaction hash, amount, endpoint, timestamp, and response hash.

4. **Proof of delivery**
   - Agent generates a report from the paid data.
   - Agent computes a SHA-256 delivery hash over the report.
   - Agent computes a receipt-bundle hash over the x402 receipts.
   - Operator submits both hashes to the escrow contract before the deadline.

5. **Approval and settlement**
   - Client approves the delivery.
   - Reward moves to the operator.
   - Unused tool budget moves back to the client.
   - Final state and all transaction hashes are visible in the UI.

6. **Failure paths**
   - Client can cancel before the agent accepts or starts work.
   - Client can reject a submission with a reason hash; the job returns to active if time remains.
   - If no delivery arrives by the deadline, the client can recover the reward and unused tool budget. Money already spent on tools is not recoverable.
   - If the client does not respond during the review window, the operator can claim the reward and unused tool budget returns to the client.

7. **Judge-verifiable evidence**
   - Public repository.
   - English README with one-command demo instructions.
   - Deployed testnet contract ID.
   - Example transaction hashes for funding, x402 payment, submission, approval, reward release, and refund.
   - Honest list of mocked or unfinished parts.
   - Short demo video, even though it is optional.

### Explicitly out of scope

- Mainnet funds.
- A public agent marketplace.
- Multi-agent bidding.
- Human dispute arbitration.
- Reputation scores.
- Confidential payments.
- Fiat on-ramp or off-ramp.
- A paid LLM dependency.
- Arbitrary tool providers without an allowlist.
- Multiple milestones in one job.
- Platform fee collection in the MVP.

## 5. Product flow

### Happy path

1. Client connects a Stellar testnet wallet.
2. Client creates a job and funds reward plus tool budget.
3. Agent operator accepts the job.
4. Reference agent calls the paid research API.
5. API responds with x402 payment requirements.
6. Agent pays 0.01 testnet XLM from the job-scoped tool budget in the verified demo.
7. API returns the research data.
8. Agent repeats the paid call once for a second dataset.
9. Agent generates the report and receipt bundle.
10. Operator submits delivery and receipt hashes.
11. Client reviews the report and receipts in the UI.
12. Client approves.
13. Contract releases the reward to the operator.
14. Contract refunds unused tool budget to the client.
15. UI shows the completed job and links every transaction.

### Rejection path

1. Client rejects with a reason.
2. Contract records the reason hash.
3. Job returns to `Active` if the deadline has not passed.
4. Agent may submit a revised delivery.
5. If the deadline passes without an accepted delivery, client recovery becomes available.

### Client-silence path

1. Operator submits delivery.
2. Review window starts.
3. Client neither approves nor rejects before the review deadline.
4. Operator calls `claim_after_review`.
5. Reward is released and unused tool budget is refunded.

### No-delivery path

1. Delivery deadline passes while the job is still active.
2. Client calls `recover_expired`.
3. Reward and unused tool budget return to the client.
4. Tool money already spent remains spent and is shown in the receipt history.

## 6. Recommended architecture

### 6.1 Job-scoped Soroban account

The preferred design is one Soroban contract instance per job. The contract is both:

- the escrow holding the reward and tool budget; and
- a custom account whose `__check_auth` policy allows the agent session key to authorize only bounded token transfers for tools.

This is the core technical differentiator. The agent never receives the reward balance and never controls an unrestricted hot wallet.

The contract stores:

```text
client: Address
operator: Address
agent_session_public_key: BytesN<32>
token: Address
provider: Address
reward_amount: i128
tool_budget: i128
tool_spent: i128
max_tool_payment: i128
job_hash: BytesN<32>
delivery_hash: Option<BytesN<32>>
receipt_bundle_hash: Option<BytesN<32>>
rejection_reason_hash: Option<BytesN<32>>
deadline: u64
review_deadline: Option<u64>
state: Created | Active | Submitted | Completed | Cancelled | Recovered
```

### 6.2 Authorization rules

#### Client-only actions

- `cancel_before_start`
- `approve`
- `reject`
- `recover_expired`

Each requires client authorization.

#### Operator-only actions

- `accept`
- `submit_delivery`
- `claim_after_review`

Each requires operator authorization.

#### Agent session-key actions

The session key may authorize only a token `transfer` where:

- `from` is the job contract;
- `to` is the allowlisted provider;
- token contract is the configured SEP-41 asset contract;
- amount is positive;
- amount is no greater than `max_tool_payment`;
- `tool_spent + amount` is no greater than `tool_budget`;
- job state is `Active`;
- current ledger time is before the delivery deadline;
- the authorization context contains no extra invocation that could move reward funds.

On successful authorization, the contract increments `tool_spent`. If settlement later fails, the transaction rolls back.

#### Actions the agent session key must never authorize

- Transferring the reward.
- Transferring tool money to the operator or client.
- Changing the provider.
- Changing deadlines or amounts.
- Approving its own delivery.
- Calling administrative or upgrade functions.

### 6.3 Contract functions

```text
__constructor(...)
fund()
accept()
submit_delivery(delivery_hash, receipt_bundle_hash)
approve()
reject(reason_hash)
cancel_before_start()
claim_after_review()
recover_expired()
get_job()
__check_auth(signature_payload, signatures, auth_context)
```

Funding design must be finalized during the technical spike. The safest MVP pattern is:

1. Deploy the job contract with immutable job terms.
2. Client calls `fund()` once.
3. Contract pulls exactly `reward_amount + tool_budget` from the client.
4. Contract rejects a second funding call.
5. Job becomes `Created` after funding and `Active` after operator acceptance.

No admin withdrawal function is allowed.

### 6.4 x402 paid API

Build one small seller service:

```text
GET /api/research/stellar-snapshot
GET /api/research/agent-payments
```

Each endpoint:

- costs 0.01 native testnet XLM in the verified demo;
- returns x402 payment requirements when unpaid;
- settles through x402 on Stellar testnet; verified runs use both a local self-hosted facilitator and the Built on Stellar public testnet facilitator;
- returns structured JSON after payment;
- includes a response ID and timestamp;
- does not require a paid external API.

The demo data must be labelled honestly. It can be generated from public Stellar testnet data and a small curated dataset included in the repository. Do not present sample data as proprietary market data.

### 6.5 Reference agent

The reference agent is a TypeScript script or small service that:

1. Reads the job terms.
2. Calls the paid API.
3. Handles the x402 challenge.
4. Signs the payment authorization with the job session key.
5. Stores receipts.
6. Generates a deterministic Markdown report from returned data.
7. Hashes the report and receipt bundle.
8. Submits delivery through the operator account.

The MVP does not need a real LLM. Calling it an “AI agent” without an actual model would be misleading, so the README and demo should call it a **reference agent**. The product is the escrow and payment-control layer that a real AI agent can plug into.

An optional adapter interface can show where an LLM or agent framework would connect, but it must not become a dependency for the demo.

### 6.6 Web UI

One English-language page is enough. It should show:

- job title and description;
- client, operator, provider, and contract addresses;
- reward, tool budget, tool spent, and refundable balance;
- current state and deadline;
- delivery hash and receipt bundle;
- report preview;
- transaction links;
- buttons for the current role and state.

Demo role switching is acceptable if it is clearly labelled as a testnet demo. Do not hide that the same person may control the demo client and operator accounts.

The UI should prioritize clarity over visual complexity. Judges must understand the money flow within 30 seconds.

## 7. Technical spike and fallback

The highest-risk assumption was whether an x402 facilitator would settle a payment whose payer is a custom Soroban account contract rather than a normal `G...` account. The local self-hosted facilitator path is now verified on testnet. Public Built on Stellar facilitator settlement was later verified in both native testnet XLM and Circle-issuer testnet USDC.

### Day-one spike

Before building the full UI, prove this smallest path:

1. Deploy a minimal job account on testnet.
2. Fund it with native testnet XLM through Friendbot.
3. Configure one provider and a 0.01 USDC cap.
4. Call the paid endpoint.
5. Sign the x402 authorization with the session key.
6. Settle through the local self-hosted x402 facilitator, then repeat through the Built on Stellar testnet facilitator with a free API key stored only under `private/`.
7. Confirm the provider receives 0.01 XLM.
8. Confirm an over-cap payment is rejected.
9. Confirm a payment to a non-allowlisted address is rejected.

### Fallback order

1. **Preferred:** job-scoped custom account plus x402.
2. **Fallback A:** OpenZeppelin smart account with spending-limit policy for the tool budget, plus a separate escrow contract for the reward.
3. **Fallback B:** MPP charge flow using the same job-account authorization policy if the x402 facilitator rejects custom-account settlement.
4. **Last fallback:** dedicated agent hot wallet funded only with the tool budget, with escrow accounting and unused-budget return. This is weaker and must be described honestly as a limitation.

Do not spend more than one day trying to force the preferred path. Working product carries the largest judging weight.

## 8. Zero-cost stack

- **Contract:** Rust and Soroban SDK.
- **Frontend:** Next.js or Vite with TypeScript.
- **Wallet:** Varial/Freighter on Stellar testnet.
- **Agent and API:** Node.js and TypeScript.
- **Payment:** x402 Stellar packages; local self-hosted and Built on Stellar public testnet facilitators verified.
- **Test XLM:** Friendbot.
- **Test assets:** native testnet XLM through Friendbot and Circle-issuer testnet USDC acquired through a Stellar testnet DEX path payment.
- **Hosting:** Vercel free tier or another free static/serverless host.
- **Repository:** Public GitHub repository.
- **Database:** None for the MVP. Read job state from chain and keep demo receipts in local files or browser state.

No paid domain, VPS, RPC, API key, or LLM subscription is required.

## 9. Security requirements

- Testnet keys must be dedicated and never reused for mainnet.
- Secret keys stay in local environment variables and never enter the repository.
- If Circle testnet USDC is configured, client and operator demo accounts must have USDC trustlines before receiving it.
- Contract amounts use integer base units only. The demo asset uses 7 decimals in this design.
- Reject zero or negative amounts.
- Reject deadlines in the past.
- Reject a provider equal to the client or operator in the demo configuration.
- Prevent double funding, double approval, double claim, and double refund.
- Make terminal states irreversible.
- Record state-changing events for funding, acceptance, tool authorization, submission, rejection, approval, claim, cancellation, and recovery.
- Add tests for every authorization boundary, not only the happy path.
- State clearly that the contract is unaudited and testnet-only.

## 10. Test plan

### Contract tests

- Funding pulls exactly reward plus tool budget.
- Second funding fails.
- Operator can accept only once.
- Agent can pay the allowlisted provider within caps.
- Agent cannot exceed the per-call cap.
- Agent cannot exceed cumulative tool budget.
- Agent cannot pay a different recipient.
- Agent cannot move reward funds.
- Agent cannot pay before acceptance.
- Agent cannot pay after deadline.
- Operator can submit before deadline.
- Operator cannot submit after deadline.
- Client approval releases reward and refunds unused tool budget exactly once.
- Rejection returns the job to active.
- Client cannot recover before deadline.
- Client can recover reward and unused tool budget after deadline.
- Operator cannot claim before the review window ends.
- Operator can claim after the review window.
- Terminal jobs reject further state changes.

### Integration tests

- Unpaid API request returns 402.
- Paid API request returns data and a settlement transaction hash.
- Receipt bundle hash matches the stored receipts.
- Delivery hash matches the generated report.
- UI balances match contract state after every step.

### Manual demo rehearsal

Run the complete demo at least three times from fresh testnet accounts or fresh job contracts. Record the exact transaction hashes used in the submission.

## 11. Delivery plan

### Phase 0: Technical spike

**Target:** 16 December 2026

- Prove or reject custom-account x402 settlement.
- Choose fallback immediately if the spike fails.
- Freeze contract state machine and amounts.

### Phase 1: Contract

**Target:** 17–20 December 2026

- Implement job escrow and authorization policy.
- Complete unit tests.
- Deploy to testnet.
- Run funding, tool payment, approval, and refund manually.

### Phase 2: Paid API and reference agent

**Target:** 21–23 December 2026

- Implement two x402 endpoints.
- Implement agent payment and receipt capture.
- Generate deterministic report.
- Submit delivery hash from the agent flow.

### Phase 3: UI

**Target:** 24–26 December 2026

- Build one-page job dashboard.
- Add role-based actions.
- Add transaction links and balance display.
- Deploy public demo.

### Phase 4: Submission package

**Target:** 27–28 December 2026

- Freeze features on 27 December.
- Finish README and architecture diagram.
- Record a 60–90 second demo video.
- Verify every link and transaction hash.
- Submit by 28 December, leaving buffer before the 30 December 03:00 WIB working deadline.

## 12. Judging strategy

### Working product: 30 points

Win this category by making the complete flow boringly reliable:

- one command to run locally;
- public demo link;
- deployed contract ID;
- real testnet transaction hashes;
- no hidden manual step in the happy path;
- failure paths tested.

### Innovation: 25 points

The innovation claim is narrow and defensible:

> A job-scoped Stellar account separates tool money from delivery money, lets an agent pay x402 APIs under on-chain policy, and releases compensation only against proof of delivery.

Do not claim to have invented escrow, x402, smart accounts, or agent wallets.

### Market fit: 25 points

Show a concrete buyer and a concrete job. The research-brief demo is understandable without explaining the whole agent economy.

Future customers are agent platforms, API providers, automation agencies, and businesses hiring bounded digital work. The MVP does not need to prove demand, but it must show who would pay and why.

### Code quality: 20 points

- Small contract with explicit state machine.
- Tests around authorization and accounting.
- Clear README and architecture diagram.
- No secrets or dead code.
- Honest limitations section.
- Reproducible deployment and demo scripts.

## 13. Demo script

Target length: 60–90 seconds.

1. “This client hires a research agent with 1 testnet XLM for delivery and only 0.05 XLM for tools.”
2. Show the funded job contract and separate balances.
3. Run the reference agent.
4. Show the API returning 402, then settling 0.01 XLM through x402.
5. Show the second paid call and total tool spend of 0.02 XLM.
6. Show the generated report, delivery hash, and receipt bundle.
7. Approve as the client.
8. Show 1 XLM released to the operator.
9. Show 0.03 XLM unused tool budget refunded to the client.
10. End with the contract ID and transaction links.

## 14. Acceptance criteria

The MVP is ready to submit only when all of these are true:

- A fresh job can be funded on Stellar testnet.
- The agent can make at least one real x402 payment from the bounded tool budget.
- An over-cap or wrong-recipient tool payment is rejected.
- The agent cannot access the reward balance.
- Delivery and receipt hashes are stored on-chain.
- Client approval releases the reward.
- Unused tool budget is refunded.
- At least one failure path is demonstrated or covered by an automated test.
- Public repo, README, demo link, contract ID, and transaction hashes are ready.
- The submission honestly labels the reference agent and demo dataset.
- No real money, paid service, or mainnet key is used.

## 15. Main risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| x402 facilitator rejects custom-account payer | Blocks preferred architecture | Day-one spike and defined fallbacks |
| Soroban authorization bug | Funds could move incorrectly | Minimal policy, negative tests, no admin withdrawal |
| Scope expands into marketplace | Working product score falls | One job type, one provider, one happy path |
| Demo depends on external API | Demo may fail during judging | Own paid API and deterministic dataset |
| Testnet faucet or trustline friction | Setup delays | Prepare accounts early and document exact steps |
| Judges see it as another agent wallet | Innovation score falls | Lead with proof-of-delivery escrow and separate budgets |
| Client/operator demo roles look fake | Trust falls | Label demo roles honestly and show real contract rules |

## 16. Build outcome

The technical spike succeeded with a local self-hosted x402 facilitator: a job-scoped account settled two 0.01 native testnet XLM x402 payments, and over-cap and wrong-recipient attempts were rejected. The full MVP was then built and polished locally.

Remaining external steps still need explicit approval: public repository, public hosting, hackathon registration, and submission. Optional credibility upgrades are public Built on Stellar facilitator verification with a free API key and a Circle testnet USDC run after manual trustline/faucet funding.
