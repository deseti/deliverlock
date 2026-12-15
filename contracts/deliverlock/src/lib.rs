#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype, symbol_short,
    token::TokenClient,
    Address, BytesN, Env, Symbol, TryFromVal, Vec,
};
use soroban_sdk::crypto::Hash;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotInitialized = 1,
    InvalidTerms = 2,
    InvalidState = 3,
    DeadlinePassed = 4,
    DeadlineNotReached = 5,
    ReviewWindowOpen = 6,
    UnauthorizedContext = 7,
    ToolCapExceeded = 8,
    WrongProvider = 9,
    InvalidAmount = 10,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum JobState {
    Unfunded,
    Created,
    Active,
    Submitted,
    Completed,
    Cancelled,
    Recovered,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Job {
    pub client: Address,
    pub operator: Address,
    pub agent_session_public_key: BytesN<32>,
    pub token: Address,
    pub provider: Address,
    pub reward_amount: i128,
    pub tool_budget: i128,
    pub tool_spent: i128,
    pub max_tool_payment: i128,
    pub job_hash: BytesN<32>,
    pub delivery_hash: Option<BytesN<32>>,
    pub receipt_bundle_hash: Option<BytesN<32>>,
    pub rejection_reason_hash: Option<BytesN<32>>,
    pub deadline: u64,
    pub review_window_seconds: u64,
    pub review_deadline: Option<u64>,
    pub state: JobState,
}

#[contracttype]
enum DataKey {
    Job,
}

#[contract]
pub struct DeliverLock;

fn load_job(env: &Env) -> Result<Job, Error> {
    env.storage()
        .instance()
        .get(&DataKey::Job)
        .ok_or(Error::NotInitialized)
}

fn save_job(env: &Env, job: &Job) {
    env.storage().instance().set(&DataKey::Job, job);
    env.storage().instance().extend_ttl(100_000, 200_000);
}

fn transfer(env: &Env, token: &Address, from: &Address, to: &Address, amount: i128) {
    if amount > 0 {
        TokenClient::new(env, token).transfer(from, to, &amount);
    }
}

fn settle_completed(env: &Env, job: &mut Job) {
    let contract = env.current_contract_address();
    let unused_tool_budget = job.tool_budget - job.tool_spent;
    transfer(env, &job.token, &contract, &job.operator, job.reward_amount);
    transfer(env, &job.token, &contract, &job.client, unused_tool_budget);
    job.state = JobState::Completed;
    save_job(env, job);
    env.events().publish(
        (symbol_short!("complete"),),
        (job.reward_amount, unused_tool_budget),
    );
}

#[contractimpl]
impl DeliverLock {
    #[allow(clippy::too_many_arguments)]
    pub fn __constructor(
        env: Env,
        client: Address,
        operator: Address,
        agent_session_public_key: BytesN<32>,
        token: Address,
        provider: Address,
        reward_amount: i128,
        tool_budget: i128,
        max_tool_payment: i128,
        job_hash: BytesN<32>,
        deadline: u64,
        review_window_seconds: u64,
    ) -> Result<(), Error> {
        if reward_amount <= 0
            || tool_budget < 0
            || max_tool_payment <= 0
            || max_tool_payment > tool_budget
            || deadline <= env.ledger().timestamp()
            || review_window_seconds == 0
            || client == operator
            || provider == client
            || provider == operator
        {
            return Err(Error::InvalidTerms);
        }

        let job = Job {
            client,
            operator,
            agent_session_public_key,
            token,
            provider,
            reward_amount,
            tool_budget,
            tool_spent: 0,
            max_tool_payment,
            job_hash,
            delivery_hash: None,
            receipt_bundle_hash: None,
            rejection_reason_hash: None,
            deadline,
            review_window_seconds,
            review_deadline: None,
            state: JobState::Unfunded,
        };
        save_job(&env, &job);
        env.events().publish(
            (symbol_short!("created"),),
            (reward_amount, tool_budget, deadline),
        );
        Ok(())
    }

    pub fn fund(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Unfunded {
            return Err(Error::InvalidState);
        }
        if env.ledger().timestamp() >= job.deadline {
            return Err(Error::DeadlinePassed);
        }
        job.client.require_auth();
        let total = job
            .reward_amount
            .checked_add(job.tool_budget)
            .ok_or(Error::InvalidAmount)?;
        transfer(
            &env,
            &job.token,
            &job.client,
            &env.current_contract_address(),
            total,
        );
        job.state = JobState::Created;
        save_job(&env, &job);
        env.events().publish((symbol_short!("funded"),), total);
        Ok(())
    }

    pub fn accept(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Created {
            return Err(Error::InvalidState);
        }
        if env.ledger().timestamp() >= job.deadline {
            return Err(Error::DeadlinePassed);
        }
        job.operator.require_auth();
        job.state = JobState::Active;
        save_job(&env, &job);
        env.events().publish((symbol_short!("accepted"),), ());
        Ok(())
    }

    pub fn submit_delivery(
        env: Env,
        delivery_hash: BytesN<32>,
        receipt_bundle_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Active {
            return Err(Error::InvalidState);
        }
        let now = env.ledger().timestamp();
        if now >= job.deadline {
            return Err(Error::DeadlinePassed);
        }
        job.operator.require_auth();
        job.delivery_hash = Some(delivery_hash);
        job.receipt_bundle_hash = Some(receipt_bundle_hash);
        job.rejection_reason_hash = None;
        job.review_deadline = Some(now.saturating_add(job.review_window_seconds));
        job.state = JobState::Submitted;
        save_job(&env, &job);
        env.events().publish((symbol_short!("submitted"),), job.tool_spent);
        Ok(())
    }

    pub fn approve(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Submitted {
            return Err(Error::InvalidState);
        }
        job.client.require_auth();
        settle_completed(&env, &mut job);
        Ok(())
    }

    pub fn reject(env: Env, reason_hash: BytesN<32>) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Submitted {
            return Err(Error::InvalidState);
        }
        job.client.require_auth();
        job.rejection_reason_hash = Some(reason_hash);
        job.review_deadline = None;
        job.state = JobState::Active;
        save_job(&env, &job);
        env.events().publish((symbol_short!("rejected"),), ());
        Ok(())
    }

    pub fn cancel_before_start(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Unfunded && job.state != JobState::Created {
            return Err(Error::InvalidState);
        }
        job.client.require_auth();
        if job.state == JobState::Created {
            let total = job.reward_amount + job.tool_budget;
            transfer(
                &env,
                &job.token,
                &env.current_contract_address(),
                &job.client,
                total,
            );
        }
        job.state = JobState::Cancelled;
        save_job(&env, &job);
        env.events().publish((symbol_short!("cancelled"),), ());
        Ok(())
    }

    pub fn claim_after_review(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Submitted {
            return Err(Error::InvalidState);
        }
        let review_deadline = job.review_deadline.ok_or(Error::InvalidState)?;
        if env.ledger().timestamp() < review_deadline {
            return Err(Error::ReviewWindowOpen);
        }
        job.operator.require_auth();
        settle_completed(&env, &mut job);
        Ok(())
    }

    pub fn recover_expired(env: Env) -> Result<(), Error> {
        let mut job = load_job(&env)?;
        if job.state != JobState::Created && job.state != JobState::Active {
            return Err(Error::InvalidState);
        }
        if env.ledger().timestamp() < job.deadline {
            return Err(Error::DeadlineNotReached);
        }
        job.client.require_auth();
        let refund = job.reward_amount + (job.tool_budget - job.tool_spent);
        transfer(
            &env,
            &job.token,
            &env.current_contract_address(),
            &job.client,
            refund,
        );
        job.state = JobState::Recovered;
        save_job(&env, &job);
        env.events().publish((symbol_short!("recovered"),), refund);
        Ok(())
    }

    pub fn get_job(env: Env) -> Result<Job, Error> {
        load_job(&env)
    }

    pub fn refundable_tool_budget(env: Env) -> Result<i128, Error> {
        let job = load_job(&env)?;
        Ok(job.tool_budget - job.tool_spent)
    }
}

#[contractimpl]
impl CustomAccountInterface for DeliverLock {
    type Signature = BytesN<64>;
    type Error = Error;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signature: BytesN<64>,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        let mut job = load_job(&env)?;

        env.crypto().ed25519_verify(
            &job.agent_session_public_key,
            &signature_payload.into(),
            &signature,
        );

        if job.state != JobState::Active {
            return Err(Error::InvalidState);
        }
        if env.ledger().timestamp() >= job.deadline {
            return Err(Error::DeadlinePassed);
        }
        if auth_contexts.len() != 1 {
            return Err(Error::UnauthorizedContext);
        }

        let context = auth_contexts.get(0).ok_or(Error::UnauthorizedContext)?;
        let contract_context = match context {
            Context::Contract(c) => c,
            _ => return Err(Error::UnauthorizedContext),
        };

        if contract_context.contract != job.token
            || contract_context.fn_name != Symbol::new(&env, "transfer")
            || contract_context.args.len() != 3
        {
            return Err(Error::UnauthorizedContext);
        }

        let from = Address::try_from_val(
            &env,
            &contract_context.args.get(0).ok_or(Error::UnauthorizedContext)?,
        )
        .map_err(|_| Error::UnauthorizedContext)?;
        let to = Address::try_from_val(
            &env,
            &contract_context.args.get(1).ok_or(Error::UnauthorizedContext)?,
        )
        .map_err(|_| Error::UnauthorizedContext)?;
        let amount = i128::try_from_val(
            &env,
            &contract_context.args.get(2).ok_or(Error::UnauthorizedContext)?,
        )
        .map_err(|_| Error::UnauthorizedContext)?;

        if from != env.current_contract_address() {
            return Err(Error::UnauthorizedContext);
        }
        if to != job.provider {
            return Err(Error::WrongProvider);
        }
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if amount > job.max_tool_payment
            || job.tool_spent.checked_add(amount).ok_or(Error::ToolCapExceeded)? > job.tool_budget
        {
            return Err(Error::ToolCapExceeded);
        }

        job.tool_spent += amount;
        save_job(&env, &job);
        // Do not emit a contract event here: x402 facilitators validate that
        // the settlement simulation contains only the token transfer event.
        // tool_spent in job state is the accounting evidence.
        Ok(())
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use soroban_sdk::{
        auth::ContractContext,
        testutils::{Address as _, Ledger as _},
        token::{StellarAssetClient, TokenClient},
        vec, IntoVal,
    };

    struct Fixture {
        env: Env,
        client: Address,
        operator: Address,
        provider: Address,
        token: Address,
        job_id: Address,
        signing_key: SigningKey,
    }

    fn fixture() -> Fixture {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);

        let client = Address::generate(&env);
        let operator = Address::generate(&env);
        let provider = Address::generate(&env);
        let issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(issuer);
        let token = sac.address();
        StellarAssetClient::new(&env, &token).mint(&client, &20_000_000);

        let signing_key = SigningKey::from_bytes(&[7; 32]);
        let public_key = BytesN::from_array(&env, &signing_key.verifying_key().to_bytes());
        let job_id = env.register(
            DeliverLock,
            (
                client.clone(),
                operator.clone(),
                public_key,
                token.clone(),
                provider.clone(),
                10_000_000_i128,
                500_000_i128,
                100_000_i128,
                BytesN::from_array(&env, &[1; 32]),
                2_000_u64,
                300_u64,
            ),
        );

        Fixture {
            env,
            client,
            operator,
            provider,
            token,
            job_id,
            signing_key,
        }
    }

    fn funded_active(f: &Fixture) -> DeliverLockClient<'_> {
        let job = DeliverLockClient::new(&f.env, &f.job_id);
        job.fund();
        job.accept();
        job
    }

    fn check_auth(
        f: &Fixture,
        to: Address,
        amount: i128,
    ) -> Result<(), Result<Error, soroban_sdk::InvokeError>> {
        let payload = BytesN::from_array(&f.env, &[9; 32]);
        let signature = BytesN::from_array(
            &f.env,
            &f.signing_key.sign(&payload.to_array()).to_bytes(),
        );
        let contexts = vec![
            &f.env,
            Context::Contract(ContractContext {
                contract: f.token.clone(),
                fn_name: Symbol::new(&f.env, "transfer"),
                args: vec![
                    &f.env,
                    f.job_id.clone().into_val(&f.env),
                    to.into_val(&f.env),
                    amount.into_val(&f.env),
                ],
            }),
        ];
        f.env.try_invoke_contract_check_auth::<Error>(
            &f.job_id,
            &payload,
            signature.into_val(&f.env),
            &contexts,
        )
    }

    fn transfer_context(f: &Fixture, to: Address, amount: i128) -> Context {
        Context::Contract(ContractContext {
            contract: f.token.clone(),
            fn_name: Symbol::new(&f.env, "transfer"),
            args: vec![
                &f.env,
                f.job_id.clone().into_val(&f.env),
                to.into_val(&f.env),
                amount.into_val(&f.env),
            ],
        })
    }

    #[test]
    fn tool_policy_rejects_wrong_signature_extra_context_zero_and_deadline() {
        let f = fixture();
        let _job = funded_active(&f);
        let payload = BytesN::from_array(&f.env, &[9; 32]);
        let wrong_key = SigningKey::from_bytes(&[8; 32]);
        let wrong_signature = BytesN::from_array(
            &f.env,
            &wrong_key.sign(&payload.to_array()).to_bytes(),
        );
        let valid_contexts = vec![&f.env, transfer_context(&f, f.provider.clone(), 100_000)];
        assert!(f
            .env
            .try_invoke_contract_check_auth::<Error>(
                &f.job_id,
                &payload,
                wrong_signature.into_val(&f.env),
                &valid_contexts,
            )
            .is_err());

        let signature = BytesN::from_array(
            &f.env,
            &f.signing_key.sign(&payload.to_array()).to_bytes(),
        );
        let extra_contexts = vec![
            &f.env,
            transfer_context(&f, f.provider.clone(), 100_000),
            transfer_context(&f, f.provider.clone(), 100_000),
        ];
        assert_eq!(
            f.env.try_invoke_contract_check_auth::<Error>(
                &f.job_id,
                &payload,
                signature.clone().into_val(&f.env),
                &extra_contexts,
            ),
            Err(Ok(Error::UnauthorizedContext))
        );
        assert_eq!(
            check_auth(&f, f.provider.clone(), 0),
            Err(Ok(Error::InvalidAmount))
        );

        f.env.ledger().set_timestamp(2_000);
        assert_eq!(
            check_auth(&f, f.provider.clone(), 100_000),
            Err(Ok(Error::DeadlinePassed))
        );
    }

    #[test]
    fn happy_path_releases_reward_and_refunds_unused_tool_budget() {
        let f = fixture();
        let job = funded_active(&f);
        let token = TokenClient::new(&f.env, &f.token);

        assert_eq!(token.balance(&f.job_id), 10_500_000);
        assert_eq!(check_auth(&f, f.provider.clone(), 100_000), Ok(()));
        assert_eq!(check_auth(&f, f.provider.clone(), 100_000), Ok(()));
        // Simulate the two authorized token transfers. Direct check-auth tests
        // update accounting; the token movement itself is covered on testnet.
        token.transfer(&f.job_id, &f.provider, &200_000);

        job.submit_delivery(
            &BytesN::from_array(&f.env, &[2; 32]),
            &BytesN::from_array(&f.env, &[3; 32]),
        );
        job.approve();

        assert_eq!(job.get_job().state, JobState::Completed);
        assert_eq!(token.balance(&f.operator), 10_000_000);
        assert_eq!(token.balance(&f.provider), 200_000);
        assert_eq!(token.balance(&f.client), 9_800_000);
        assert_eq!(token.balance(&f.job_id), 0);
        assert!(job.try_approve().is_err());
    }

    #[test]
    fn tool_policy_rejects_over_cap_wrong_provider_and_cumulative_overspend() {
        let f = fixture();
        let _job = funded_active(&f);
        let stranger = Address::generate(&f.env);

        assert_eq!(
            check_auth(&f, f.provider.clone(), 100_001),
            Err(Ok(Error::ToolCapExceeded))
        );
        assert_eq!(
            check_auth(&f, stranger, 100_000),
            Err(Ok(Error::WrongProvider))
        );
        for _ in 0..5 {
            assert_eq!(check_auth(&f, f.provider.clone(), 100_000), Ok(()));
        }
        assert_eq!(
            check_auth(&f, f.provider.clone(), 1),
            Err(Ok(Error::ToolCapExceeded))
        );
    }

    #[test]
    fn tool_policy_rejects_before_acceptance() {
        let f = fixture();
        let job = DeliverLockClient::new(&f.env, &f.job_id);
        job.fund();
        assert_eq!(
            check_auth(&f, f.provider.clone(), 100_000),
            Err(Ok(Error::InvalidState))
        );
    }

    #[test]
    fn reject_then_resubmit_and_claim_after_review() {
        let f = fixture();
        let job = funded_active(&f);
        job.submit_delivery(
            &BytesN::from_array(&f.env, &[2; 32]),
            &BytesN::from_array(&f.env, &[3; 32]),
        );
        job.reject(&BytesN::from_array(&f.env, &[4; 32]));
        assert_eq!(job.get_job().state, JobState::Active);

        f.env.ledger().set_timestamp(1_100);
        job.submit_delivery(
            &BytesN::from_array(&f.env, &[5; 32]),
            &BytesN::from_array(&f.env, &[6; 32]),
        );
        assert!(job.try_claim_after_review().is_err());
        f.env.ledger().set_timestamp(1_400);
        job.claim_after_review();
        assert_eq!(job.get_job().state, JobState::Completed);
    }

    #[test]
    fn recover_expired_refunds_reward_and_unused_tool_budget() {
        let f = fixture();
        let job = funded_active(&f);
        assert!(job.try_recover_expired().is_err());
        assert_eq!(check_auth(&f, f.provider.clone(), 100_000), Ok(()));
        TokenClient::new(&f.env, &f.token).transfer(&f.job_id, &f.provider, &100_000);

        f.env.ledger().set_timestamp(2_000);
        job.recover_expired();
        assert_eq!(job.get_job().state, JobState::Recovered);
        assert_eq!(TokenClient::new(&f.env, &f.token).balance(&f.client), 19_900_000);
        assert!(job.try_recover_expired().is_err());
    }

    #[test]
    fn cancel_before_start_refunds_everything() {
        let f = fixture();
        let job = DeliverLockClient::new(&f.env, &f.job_id);
        job.fund();
        job.cancel_before_start();
        assert_eq!(job.get_job().state, JobState::Cancelled);
        assert_eq!(TokenClient::new(&f.env, &f.token).balance(&f.client), 20_000_000);
        assert!(job.try_accept().is_err());
    }

    #[test]
    fn double_funding_and_late_submission_fail() {
        let f = fixture();
        let job = funded_active(&f);
        assert!(job.try_fund().is_err());
        f.env.ledger().set_timestamp(2_000);
        assert!(job
            .try_submit_delivery(
                &BytesN::from_array(&f.env, &[2; 32]),
                &BytesN::from_array(&f.env, &[3; 32]),
            )
            .is_err());
    }
}
