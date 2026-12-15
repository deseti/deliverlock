const $ = (selector) => document.querySelector(selector);

const txMeta = [
  ['fund', 'Fund job', 'Client locks reward and tool budget in the job contract.'],
  ['accept', 'Accept job', 'Operator accepts; the agent session becomes active.'],
  ['toolPayment1', 'x402 tool payment 1', 'Contract pays the allowlisted API provider within policy.'],
  ['toolPayment2', 'x402 tool payment 2', 'Second paid dataset settles from the same capped budget.'],
  ['submit', 'Submit proof', 'Delivery hash and receipt-bundle hash are stored on-chain.'],
  ['approve', 'Approve and settle', 'Reward is released and unused tool budget is refunded.'],
  ['deploy', 'Deploy job contract', 'One Soroban escrow/custom account is created for this job.'],
  ['uploadWasm', 'Upload contract code', 'DeliverLock Wasm is uploaded to Stellar testnet.'],
];

function escapeHtml(value) {
  return String(value ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function short(value, head = 10, tail = 8) {
  const text = String(value || '');
  return text.length > head + tail + 1 ? `${text.slice(0, head)}…${text.slice(-tail)}` : text || '—';
}

function assetLabel(state) {
  return String(state.asset?.symbol || 'testnet asset').replace(/\s*\(testnet\)\s*/i, '');
}

function formatAmount(baseUnits, state, { decimals = 7 } = {}) {
  if (baseUnits == null || baseUnits === '') return '—';
  let value;
  try { value = BigInt(baseUnits); } catch { return String(baseUnits); }
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = absolute / scale;
  const fraction = String(absolute % scale).padStart(decimals, '0').replace(/0+$/, '');
  return `${sign}${whole}${fraction ? `.${fraction}` : ''} ${assetLabel(state)}`;
}

function detailRows(entries) {
  return entries.map(([label, value]) => `
    <div><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>
  `).join('');
}

function copyable(value, label = 'Copy') {
  if (!value) return '—';
  return `<span class="copy-row"><code title="${escapeHtml(value)}">${escapeHtml(short(value, 18, 12))}</code><button class="copy-button" type="button" data-copy="${escapeHtml(value)}" aria-label="${escapeHtml(label)}">${escapeHtml(label)}</button></span>`;
}

function explorerTx(hash) {
  return `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;
}

function render(state) {
  const job = state.job || {};
  const verification = state.verification || {};
  const reward = BigInt(job.reward_amount || 0);
  const toolBudget = BigInt(job.tool_budget || 0);
  const toolSpent = BigInt(job.tool_spent || verification.toolSpentBaseUnits || 0);
  const refund = toolBudget > toolSpent ? toolBudget - toolSpent : 0n;
  const contractBalance = verification.contractBalanceBaseUnits ?? state.balances?.contract;
  const completed = job.state === 'Completed';

  $('#verdict-state').textContent = job.state || 'Not run yet';
  $('#verdict-copy').textContent = completed
    ? 'The agent bought tools within policy, submitted proof, and settlement returned every unused unit.'
    : 'Run the demo to execute the complete funding, tool-payment, proof, and settlement flow.';
  $('#metric-reward').textContent = completed ? formatAmount(reward, state) : '—';
  $('#metric-tools').textContent = formatAmount(toolSpent, state);
  $('#metric-refund').textContent = completed ? formatAmount(refund, state) : '—';
  $('#metric-contract').textContent = formatAmount(contractBalance, state);

  if (state.contractId) {
    const link = $('#contract-link');
    link.href = state.contractExplorer || `https://stellar.expert/explorer/testnet/contract/${state.contractId}`;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'View contract on Stellar Expert';
  }

  $('#flow-total').textContent = formatAmount(reward + toolBudget, state);
  $('#flow-reward').textContent = formatAmount(reward, state);
  $('#flow-tool-budget').textContent = formatAmount(toolBudget, state);
  $('#flow-cap').textContent = formatAmount(job.max_tool_payment, state);
  $('#flow-spent').textContent = formatAmount(toolSpent, state);
  $('#flow-refund').textContent = formatAmount(refund, state);

  const percent = toolBudget > 0n ? Number((toolSpent * 10000n) / toolBudget) / 100 : 0;
  $('#tool-meter-label').textContent = `${formatAmount(toolSpent, state)} of ${formatAmount(toolBudget, state)} (${percent.toFixed(0)}%)`;
  $('#tool-meter').setAttribute('aria-valuenow', String(Math.min(100, Math.max(0, percent))));
  $('#tool-meter-fill').style.width = `${Math.min(100, Math.max(0, percent))}%`;
  $('#tool-meter-note').textContent = `Per-call cap: ${formatAmount(job.max_tool_payment, state)}. Cumulative cap: ${formatAmount(toolBudget, state)}. Provider allowlist is enforced by the contract.`;

  $('#job-meta').innerHTML = state.contractId
    ? `Contract ${copyable(state.contractId, 'Copy contract ID')}<br>Asset: ${escapeHtml(state.asset?.symbol || '—')} · Network: Stellar testnet`
    : 'No contract evidence loaded yet.';

  const transactions = state.transactions || {};
  $('#timeline').innerHTML = txMeta.slice(0, 6).map(([key, title, copy]) => {
    const hash = transactions[key];
    return `<li class="${hash ? 'done' : ''}"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(copy)}</span>${hash ? `<span><a href="${explorerTx(hash)}" target="_blank" rel="noreferrer">${escapeHtml(short(hash, 8, 6))}</a></span>` : '<span>Pending</span>'}</li>`;
  }).join('');

  const negative = state.negativeTests || {};
  $('#over-cap-result').textContent = negative.overCap?.rejected
    ? 'Rejected by DeliverLock authorization policy. No payment settled.'
    : 'No rejection evidence loaded.';
  $('#wrong-recipient-result').textContent = negative.wrongRecipient?.rejected
    ? 'Rejected because the recipient was not the allowlisted provider. No payment settled.'
    : 'No rejection evidence loaded.';

  $('#proof-list').innerHTML = detailRows([
    ['Delivery hash', copyable(job.delivery_hash || state.deliveryHash, 'Copy delivery hash')],
    ['Receipt bundle hash', copyable(job.receipt_bundle_hash || state.receiptBundleHash, 'Copy receipt hash')],
    ['Job terms hash', copyable(job.job_hash, 'Copy job hash')],
    ['Provider', copyable(job.provider || state.addresses?.provider, 'Copy provider address')],
    ['Agent session key', copyable(state.addresses?.agentSessionPublicKey, 'Copy session public key')],
  ]);

  const receipts = state.receipts || [];
  $('#receipt-list').innerHTML = receipts.length ? receipts.map((receipt, index) => `
    <article class="receipt">
      <strong>Paid dataset ${index + 1}: ${escapeHtml(receipt.datasetId || receipt.endpoint || 'x402 response')}</strong>
      <p>Endpoint: <code>${escapeHtml(receipt.endpoint || '—')}</code></p>
      <p>Payer: <code>${escapeHtml(short(receipt.payer, 12, 8))}</code> (DeliverLock contract)</p>
      <p>Response hash: <code>${escapeHtml(short(receipt.responseHash, 14, 10))}</code></p>
      ${receipt.transaction ? `<p><a href="${explorerTx(receipt.transaction)}" target="_blank" rel="noreferrer">View x402 settlement transaction</a></p>` : ''}
    </article>
  `).join('') : '<p class="meta">No x402 receipts loaded.</p>';

  const balances = state.balances || {};
  const addresses = state.addresses || {};
  $('#balances').innerHTML = detailRows([
    ['Client balance', `${escapeHtml(formatAmount(balances.client, state))}<br>${copyable(addresses.client, 'Copy client address')}`],
    ['Operator balance', `${escapeHtml(formatAmount(balances.operator, state))}<br>${copyable(addresses.operator, 'Copy operator address')}`],
    ['Provider balance', `${escapeHtml(formatAmount(balances.provider, state))}<br>${copyable(addresses.provider, 'Copy provider address')}`],
    ['Contract balance', `${escapeHtml(formatAmount(balances.contract ?? contractBalance, state))}<br>${copyable(state.contractId, 'Copy contract ID')}`],
    ['Reward locked', escapeHtml(formatAmount(reward, state))],
    ['Tool budget locked', escapeHtml(formatAmount(toolBudget, state))],
  ]);

  $('#evidence-body').innerHTML = txMeta
    .filter(([key]) => transactions[key])
    .map(([key, title, copy]) => {
      const hash = transactions[key];
      return `<tr><td>${escapeHtml(title)}</td><td>${escapeHtml(copy)}</td><td><a class="hash-link" href="${explorerTx(hash)}" target="_blank" rel="noreferrer">${escapeHtml(short(hash, 14, 10))}</a></td></tr>`;
    }).join('') || '<tr><td colspan="3">No transaction evidence loaded.</td></tr>';

  if (state.report) $('#report').textContent = state.report;

  const facilitator = state.facilitator || {};
  const isUsdc = /USDC/i.test(state.asset?.symbol || '');
  const isPublicFacilitator = facilitator.mode === 'http';
  $('#demo-scope').innerHTML = `<strong>Demo:</strong> deterministic reference agent, bundled datasets, ${escapeHtml(isPublicFacilitator ? (facilitator.label || 'external HTTP facilitator') : 'local self-hosted facilitator')}, and ${escapeHtml(state.asset?.symbol || 'testnet asset')}.`;
  $('#not-claimed').innerHTML = `<strong>Not claimed:</strong> an LLM, proprietary data, users, traction, audit, mainnet readiness${state.hostedDemo?.readOnly ? ', or that this hosted page can start a new job' : ''}.`;
  $('#facilitator-note').textContent = isPublicFacilitator
    ? `Facilitator: ${facilitator.label || 'external HTTP facilitator'} (${facilitator.url || 'configured URL'}). Settlement evidence above shows the actual testnet transactions.${isUsdc ? ' The testnet USDC was acquired through a Stellar testnet DEX path payment using Friendbot XLM, not claimed from Circle’s faucet.' : ''}`
    : 'Facilitator: local self-hosted x402 facilitator with a dedicated testnet fee payer. Separate verified runs also settled through the Built on Stellar public testnet facilitator.';
  if (state.hostedDemo?.readOnly) {
    $('#balances-note').textContent = 'Balances are the verified final snapshot for this completed testnet job. This read-only hosted page holds no keys and cannot start a new job.';
    $('#hosted-note').innerHTML = 'This hosted page is read-only evidence for a completed testnet job. Run a fresh job locally with <code>npm install &amp;&amp; npm run demo</code>.';
  }
}

async function load() {
  const response = await fetch('/api/state', { headers: { accept: 'application/json' } });
  const state = await response.json();
  if (!response.ok) throw new Error(state.error || `State request failed with HTTP ${response.status}`);
  render(state);
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-copy]');
  if (!button) return;
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }
  setTimeout(() => { button.textContent = original; }, 1400);
});

load().catch((error) => {
  $('#verdict-state').textContent = 'Evidence unavailable';
  $('#verdict-state').classList.add('error');
  $('#verdict-copy').textContent = error.message;
  $('#report').textContent = `Could not load demo evidence: ${error.message}`;
});
