// Adapter tests — mock fetch only. No network, no real key anywhere:
// the "key" below is a fake test-prefix string used to assert headers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVibedAdapter, createAdapterFromEnv, VibedApiError } from './adapter.mjs';
import { createCard } from './policy.mjs';
import { runProof } from './prove-sandbox.mjs';

const FAKE_TEST_KEY = 'vbd_test_fakefakefake';

function mockFetch(handler = () => ({ id: 'pp_test_123', livemode: false })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const out = handler(url, init, calls.length);
    const status = out?.__status ?? 200;
    const body = out?.__body ?? out;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
  };
  return { calls, fetchImpl };
}

const sandbox = (fetchImpl) => createVibedAdapter({ apiKey: FAKE_TEST_KEY, fetchImpl });

test('mock mode without key: every function local, zero network', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = createVibedAdapter({ fetchImpl });
  assert.equal(a.mode, 'mock');
  assert.equal((await a.issueCard({ email: 'a@b.co', name: 'Agent' })).livemode, false);
  await a.topup('pp_test_x', 50);
  await a.listCards();
  await a.getCard('pp_test_x');
  assert.equal((await a.freeze('pp_test_x')).status, 'frozen');
  assert.equal((await a.unfreeze('pp_test_x')).status, 'active');
  assert.equal((await a.simulateTransaction('pp_test_x', { amountUsd: 5 })).outcome, 'approved');
  assert.equal((await a.balance()).balance, 1000);
  assert.equal(calls.length, 0);
});

test('live or unknown keys are refused; test key accepted', () => {
  assert.throws(() => createVibedAdapter({ apiKey: 'vbd_live_whatever' }), /non-test API key/);
  assert.throws(() => createVibedAdapter({ apiKey: 'sk-random' }), /non-test API key/);
  assert.equal(sandbox(async () => {}).mode, 'sandbox');
  // error must not echo the refused key
  try { createVibedAdapter({ apiKey: 'vbd_live_secretvalue' }); assert.fail(); }
  catch (e) { assert.ok(!e.message.includes('secretvalue')); }
});

test('issueCard: path, auth + idempotency headers, body shape', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  await a.issueCard({ type: 'online', email: 'a@b.co', name: 'Agent', clientRef: 'ref-1' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://vibed.cards/api/v1/cards');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${FAKE_TEST_KEY}`);
  assert.ok(calls[0].init.headers['Idempotency-Key']);
  assert.deepEqual(JSON.parse(calls[0].init.body),
    { type: 'online', email: 'a@b.co', name: 'Agent', client_ref: 'ref-1' });
});

test('issueCard validation happens before any network', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  await assert.rejects(a.issueCard({ type: 'gold', email: 'a@b.co', name: 'A' }), /type/);
  await assert.rejects(a.issueCard({ email: 'a@b.co', name: 'x'.repeat(51) }), /50/);
  await assert.rejects(a.issueCard({ type: 'standard', email: 'a@b.co', name: 'A' }), /phone/);
  await assert.rejects(a.issueCard({ email: 'nope', name: 'A' }), /email/);
  assert.equal(calls.length, 0);
});

test('topup: path/body, first-topup $10 floor enforced locally', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  await a.topup('pp_test_123', 50, { isFirstTopup: true });
  assert.equal(calls[0].url, 'https://vibed.cards/api/v1/cards/pp_test_123/topup');
  assert.deepEqual(JSON.parse(calls[0].init.body), { amount: 50 });
  await assert.rejects(a.topup('pp_test_123', 5, { isFirstTopup: true }), /\$10/);
  await assert.rejects(a.topup('pp_test_123', -1), /positive/);
  assert.equal(calls.length, 1);
});

test('GETs: listCards client_ref, getCard reveal, balance; no idempotency header', async () => {
  const { calls, fetchImpl } = mockFetch(() => ({ ok: true }));
  const a = sandbox(fetchImpl);
  await a.listCards({ clientRef: 'ref 1' });
  await a.getCard('pp_test_123', { reveal: true });
  await a.balance();
  assert.equal(calls[0].url, 'https://vibed.cards/api/v1/cards?client_ref=ref%201');
  assert.equal(calls[1].url, 'https://vibed.cards/api/v1/cards/pp_test_123?reveal=true');
  assert.equal(calls[2].url, 'https://vibed.cards/api/v1/balance');
  for (const c of calls) {
    assert.equal(c.init.method, 'GET');
    assert.equal(c.init.headers['Idempotency-Key'], undefined);
    assert.equal(c.init.headers.Authorization, `Bearer ${FAKE_TEST_KEY}`);
  }
});

test('freeze/unfreeze paths', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  await a.freeze('pp_test_123');
  await a.unfreeze('pp_test_123');
  assert.equal(calls[0].url, 'https://vibed.cards/api/v1/cards/pp_test_123/freeze');
  assert.equal(calls[1].url, 'https://vibed.cards/api/v1/cards/pp_test_123/unfreeze');
});

test('simulateTransaction body maps to sandbox simulator shape', async () => {
  const { calls, fetchImpl } = mockFetch(() => ({ status: 'declined' }));
  const a = sandbox(fetchImpl);
  const r = await a.simulateTransaction('pp_test_123',
    { amountUsd: 12.5, merchant: 'AMAZON', outcome: 'declined' });
  assert.equal(calls[0].url, 'https://vibed.cards/api/v1/sandbox/cards/pp_test_123/transactions');
  assert.deepEqual(JSON.parse(calls[0].init.body),
    { amount_usd: 12.5, merchant: 'AMAZON', outcome: 'declined' });
  assert.equal(r.outcome, 'declined');
  await assert.rejects(
    a.simulateTransaction('pp_test_123', { amountUsd: 1, outcome: 'maybe' }), /outcome/);
});

test('policy gate: blocked and consent verdicts never fetch', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  const card = createCard({ perTxLimit: 25, dailyLimit: 100, balance: 200, currency: 'USD' });
  const blocked = await a.authorize(card,
    { amount: 10, merchant: 'BetSite', category: 'gambling', currency: 'USD' },
    { issuerCardId: 'pp_test_123' });
  assert.equal(blocked.code, 'category_forbidden');
  assert.equal(blocked.forwardedToIssuer, false);
  const consent = await a.authorize(card,
    { amount: 80, merchant: 'Hetzner', category: 'cloud', currency: 'USD' },
    { issuerCardId: 'pp_test_123' });
  assert.equal(consent.code, 'consent_required');
  assert.equal(consent.forwardedToIssuer, false);
  assert.equal(calls.length, 0);
});

test('policy-approved verdict forwards exactly once as outcome approved', async () => {
  const { calls, fetchImpl } = mockFetch(() => ({ status: 'approved' }));
  const a = sandbox(fetchImpl);
  const card = createCard({ perTxLimit: 25, dailyLimit: 100, balance: 200, currency: 'USD' });
  const r = await a.authorize(card,
    { amount: 12, merchant: 'Hetzner', category: 'cloud', currency: 'USD' },
    { issuerCardId: 'pp_test_123' });
  assert.equal(r.verdict, 'approved');
  assert.equal(r.forwardedToIssuer, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].init.body),
    { amount_usd: 12, merchant: 'Hetzner', outcome: 'approved' });
});

test('simulateTransaction with policyCard: block stays local, approval forces approved outcome', async () => {
  const { calls, fetchImpl } = mockFetch(() => ({}));
  const a = sandbox(fetchImpl);
  const card = createCard({ perTxLimit: 25, dailyLimit: 100, balance: 200, currency: 'USD' });
  const blocked = await a.simulateTransaction('pp_test_123', {
    amountUsd: 10, merchant: 'BetSite', outcome: 'approved', policyCard: card,
    attempt: { amount: 10, merchant: 'BetSite', category: 'gambling', currency: 'USD' },
  });
  assert.equal(blocked.forwardedToIssuer, false);
  assert.equal(calls.length, 0);
  await a.simulateTransaction('pp_test_123', {
    amountUsd: 10, merchant: 'Hetzner', outcome: 'declined', policyCard: card,
    attempt: { amount: 10, merchant: 'Hetzner', category: 'cloud', currency: 'USD' },
  });
  assert.equal(JSON.parse(calls[0].init.body).outcome, 'approved');
});

test('Idempotency-Key is unique per POST', async () => {
  const { calls, fetchImpl } = mockFetch();
  const a = sandbox(fetchImpl);
  await a.freeze('pp_test_123');
  await a.unfreeze('pp_test_123');
  await a.topup('pp_test_123', 20);
  const keys = calls.map((c) => c.init.headers['Idempotency-Key']);
  assert.equal(new Set(keys).size, 3);
});

test('API error surfaces status + body, key redacted even if echoed', async () => {
  const { fetchImpl } = mockFetch(() => ({
    __status: 402, __body: { error: 'insufficient', debug: FAKE_TEST_KEY },
  }));
  const a = sandbox(fetchImpl);
  await assert.rejects(a.topup('pp_test_123', 50), (e) => {
    assert.ok(e instanceof VibedApiError);
    assert.equal(e.status, 402);
    assert.match(e.message, /402/);
    assert.match(e.message, /insufficient/);
    assert.ok(!e.message.includes(FAKE_TEST_KEY));
    return true;
  });
});

test('network failure is wrapped honestly without leaking the key', async () => {
  const a = sandbox(async () => { throw new Error(`boom ${FAKE_TEST_KEY}`); });
  await assert.rejects(a.balance(), (e) => {
    assert.ok(e instanceof VibedApiError);
    assert.match(e.message, /boom/);
    assert.ok(!e.message.includes(FAKE_TEST_KEY));
    return true;
  });
});

test('createAdapterFromEnv: no key = mock, live key refused', () => {
  assert.equal(createAdapterFromEnv({}).mode, 'mock');
  assert.equal(createAdapterFromEnv({ VIBED_TEST_API_KEY: FAKE_TEST_KEY }).mode, 'sandbox');
  assert.throws(() => createAdapterFromEnv({ VIBED_TEST_API_KEY: 'vbd_live_x' }), /non-test/);
});

test('runProof: full judge sequence, policy block adds zero fetches', async () => {
  const { calls, fetchImpl } = mockFetch((url) => {
    if (url.endsWith('/cards')) return { id: 'pp_test_proof', livemode: false };
    if (url.endsWith('/balance')) return { balance: 1000, livemode: false };
    return { ok: true, livemode: false };
  });
  const evidence = await runProof(sandbox(fetchImpl), { email: 'a@b.co' });
  assert.deepEqual(evidence.steps.map((s) => s.step), [
    'balance_before', 'issue', 'topup_first_50', 'policy_approved_simulate',
    'policy_block_no_network', 'freeze', 'simulate_declined_after_freeze', 'balance_after',
  ]);
  // balance, issue, topup, simulate-approved, freeze, simulate-declined, balance
  // = 7 fetches; the policy-block step contributed none.
  assert.equal(calls.length, 7);
  const paths = calls.map((c) => c.url.replace('https://vibed.cards/api/v1', ''));
  assert.deepEqual(paths, [
    '/balance', '/cards', '/cards/pp_test_proof/topup',
    '/sandbox/cards/pp_test_proof/transactions',
    '/cards/pp_test_proof/freeze',
    '/sandbox/cards/pp_test_proof/transactions',
    '/balance',
  ]);
  const block = evidence.steps.find((s) => s.step === 'policy_block_no_network');
  assert.equal(block.forwardedToIssuer, false);
  assert.equal(block.code, 'category_forbidden');
});

test('runProof refuses mock mode instead of faking evidence', async () => {
  const a = createVibedAdapter({ fetchImpl: async () => { throw new Error('must not fetch'); } });
  await assert.rejects(runProof(a, { email: 'a@b.co' }), /refusing to fake/);
});
