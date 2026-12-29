// One-command sandbox integration proof for judges.
// Run ONLY with a test key in the environment (never paste the key in
// chat, code, or git):
//   VIBED_TEST_API_KEY=... VIBED_TEST_CARD_EMAIL=you@example.com \
//     node prove-sandbox.mjs > sandbox-evidence.json
// Without a key it refuses and makes zero network calls. The adapter
// itself refuses any key not starting with vbd_test_, so this script
// can never touch live mode. Sequence (see INTEGRATION.md):
//   balance -> issue -> topup -> policy-approved simulate ->
//   policy block (zero network) -> freeze -> simulate declined.
import { createCard } from './policy.mjs';
import { createAdapterFromEnv } from './adapter.mjs';

export async function runProof(adapter, { email, name = 'KartuAgen Agent' } = {}) {
  if (adapter.mode !== 'sandbox') {
    throw new Error('runProof needs sandbox mode (set VIBED_TEST_API_KEY); refusing to fake evidence in mock mode');
  }
  if (!email) throw new Error('cardholder email required (VIBED_TEST_CARD_EMAIL)');
  const steps = [];
  const record = (step, detail) => steps.push({ step, ...detail });

  const before = await adapter.balance();
  record('balance_before', { result: before });

  const clientRef = `kartuagen-proof-${Date.now()}`;
  const issued = await adapter.issueCard({ type: 'online', email, name, clientRef });
  const issuerCardId = issued.id ?? issued.card?.id;
  if (!issuerCardId) throw new Error(`issue response carried no card id: ${JSON.stringify(issued).slice(0, 200)}`);
  record('issue', { issuerCardId, clientRef, livemode: issued.livemode ?? false });

  // First top-up must be >= $10 per sandbox docs.
  const topped = await adapter.topup(issuerCardId, 50, { isFirstTopup: true });
  record('topup_first_50', { result: topped });

  const policyCard = createCard({
    name, perTxLimit: 25, dailyLimit: 100, balance: 50,
    allow: ['cloud', 'ai-tools', 'shopping'], currency: 'USD',
  });

  const approved = await adapter.authorize(policyCard,
    { amount: 12.5, merchant: 'AMAZON', category: 'shopping', currency: 'USD' },
    { issuerCardId });
  record('policy_approved_simulate', {
    verdict: approved.verdict, forwardedToIssuer: approved.forwardedToIssuer,
    simulation: approved.simulation,
  });

  // Gambling is forbidden by policy: this must return locally and the
  // adapter must make no network call for it (proven in adapter tests
  // with a counting mock fetch; here the verdict + flag are recorded).
  const blocked = await adapter.authorize(policyCard,
    { amount: 10, merchant: 'BetSite', category: 'gambling', currency: 'USD' },
    { issuerCardId });
  record('policy_block_no_network', {
    verdict: blocked.verdict, code: blocked.code,
    forwardedToIssuer: blocked.forwardedToIssuer,
  });

  const frozen = await adapter.freeze(issuerCardId);
  record('freeze', { result: frozen });

  // Sandbox-harness call (not the agent path): show the issuer side
  // declining while the card is frozen.
  const declined = await adapter.simulateTransaction(issuerCardId, {
    amountUsd: 12.5, merchant: 'AMAZON', outcome: 'declined',
  });
  record('simulate_declined_after_freeze', { result: declined });

  const after = await adapter.balance();
  record('balance_after', { result: after });

  return {
    proof: 'KartuAgen x Vibed sandbox',
    mode: adapter.mode,
    livemode: false,
    issuerCardId,
    auditLog: policyCard.audit,
    steps,
  };
}

if (globalThis.process?.argv?.[1]?.endsWith('prove-sandbox.mjs')) {
  const adapter = createAdapterFromEnv();
  if (adapter.mode !== 'sandbox') {
    console.error('No VIBED_TEST_API_KEY in env: refusing to run. Create a test key in the Vibed dashboard (API keys -> Create test key), export it locally, re-run. Zero network calls made.');
    process.exit(2);
  }
  runProof(adapter, {
    email: process.env.VIBED_TEST_CARD_EMAIL,
    name: process.env.VIBED_TEST_CARD_NAME || undefined,
  }).then(
    (evidence) => console.log(JSON.stringify(evidence, null, 2)),
    (err) => { console.error(`Proof failed: ${err.message}`); process.exit(1); },
  );
}
