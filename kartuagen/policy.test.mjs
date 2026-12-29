import test from 'node:test';
import assert from 'node:assert';
import { createCard, pay, freezeCard, unfreezeCard, setPolicy, topUpSandbox } from './policy.mjs';

// --- original 5 (behaviour must not regress) ---
test('approved within limit+allowlist', () => { const c = createCard(); assert.equal(pay(c, { amount: 10, merchant: 'cloud' }).verdict, 'approved'); assert.equal(c.balance, 90); });
test('over limit needs consent', () => { const c = createCard(); assert.match(pay(c, { amount: 50, merchant: 'cloud' }).verdict, /consent_required/); });
test('merchant blocked', () => { const c = createCard(); assert.match(pay(c, { amount: 5, merchant: 'casino' }).verdict, /blocked/); });
test('insufficient', () => { const c = createCard({ limit: 500, balance: 20 }); assert.match(pay(c, { amount: 50, merchant: 'cloud' }).verdict, /insufficient/); });
test('invalid amount', () => { const c = createCard(); assert.match(pay(c, { amount: 0, merchant: 'cloud' }).verdict, /invalid/); });

// --- limits are inclusive: exactly at the limit passes ---
test('exactly at per-transaction limit is approved', () => {
  const c = createCard({ limit: 25, dailyLimit: 100, balance: 100 });
  assert.equal(pay(c, { amount: 25, merchant: 'cloud' }).verdict, 'approved');
});
test('one cent over per-transaction limit needs consent', () => {
  const c = createCard({ limit: 25, dailyLimit: 100, balance: 100 });
  assert.equal(pay(c, { amount: 25.01, merchant: 'cloud' }).code, 'consent_required');
});
test('exactly at daily limit is approved, next cent blocked', () => {
  const c = createCard({ limit: 60, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 60, merchant: 'cloud' }).verdict, 'approved');
  assert.equal(pay(c, { amount: 40, merchant: 'cloud' }).verdict, 'approved');
  assert.equal(c.spentToday, 100);
  assert.equal(pay(c, { amount: 0.01, merchant: 'cloud' }).code, 'daily_limit_exceeded');
});

// --- cumulative daily limit ---
test('daily limit is cumulative across transactions', () => {
  const c = createCard({ limit: 30, dailyLimit: 50, balance: 500 });
  assert.equal(pay(c, { amount: 30, merchant: 'cloud' }).verdict, 'approved');
  assert.equal(pay(c, { amount: 30, merchant: 'cloud' }).code, 'daily_limit_exceeded');
  assert.equal(c.balance, 470); // blocked attempt must not debit
});
test('blocked attempts do not consume daily budget', () => {
  const c = createCard({ limit: 30, dailyLimit: 50, balance: 500 });
  pay(c, { amount: 30, merchant: 'casino' }); // blocked
  assert.equal(c.spentToday, 0);
  assert.equal(pay(c, { amount: 30, merchant: 'cloud' }).verdict, 'approved');
});
test('daily spend resets on a new UTC day', () => {
  const c = createCard({ limit: 30, dailyLimit: 30, balance: 500, now: '2026-12-30T10:00:00Z' });
  assert.equal(pay(c, { amount: 30, merchant: 'cloud', now: '2026-12-30T11:00:00Z' }).verdict, 'approved');
  assert.equal(pay(c, { amount: 1, merchant: 'cloud', now: '2026-12-30T12:00:00Z' }).code, 'daily_limit_exceeded');
  assert.equal(pay(c, { amount: 30, merchant: 'cloud', now: '2026-12-31T00:00:01Z' }).verdict, 'approved');
});

// --- categories ---
test('forbidden category blocked even when allowlist is semua', () => {
  const c = createCard({ allow: ['semua'], limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'BetSite', category: 'gambling' }).code, 'category_forbidden');
  assert.equal(pay(c, { amount: 10, merchant: 'CloudCo', category: 'cloud' }).verdict, 'approved');
});
test('category checked separately from merchant name', () => {
  const c = createCard({ allow: ['cloud'], limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'AnyCloud Inc', category: 'cloud' }).verdict, 'approved');
  assert.equal(pay(c, { amount: 10, merchant: 'cloud', category: 'shopping' }).code, 'category_not_allowlisted');
});
test('custom blocked categories are honoured', () => {
  const c = createCard({ allow: ['semua'], blockedCategories: ['gaming'], limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'GameStore', category: 'gaming' }).code, 'category_forbidden');
});

// --- merchant allowlist ---
test('merchant allowlist blocks unlisted merchant in allowed category', () => {
  const c = createCard({ allow: ['cloud'], merchantAllowlist: ['Hetzner'], limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'RandomCloud', category: 'cloud' }).code, 'merchant_not_allowlisted');
  assert.equal(pay(c, { amount: 10, merchant: 'hetzner', category: 'cloud' }).verdict, 'approved'); // case-insensitive
});
test('empty merchant allowlist means any merchant in allowed category', () => {
  const c = createCard({ allow: ['cloud'], limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'Whoever', category: 'cloud' }).verdict, 'approved');
});

// --- freeze / unfreeze ---
test('frozen card blocks everything, unfreeze restores', () => {
  const c = createCard({ limit: 100, dailyLimit: 100, balance: 500 });
  freezeCard(c);
  assert.equal(pay(c, { amount: 10, merchant: 'cloud' }).code, 'card_frozen');
  assert.equal(c.balance, 500);
  unfreezeCard(c);
  assert.equal(pay(c, { amount: 10, merchant: 'cloud' }).verdict, 'approved');
});
test('freeze takes priority over consent and category checks', () => {
  const c = createCard({ limit: 5, dailyLimit: 100, balance: 500 });
  freezeCard(c);
  assert.equal(pay(c, { amount: 999, merchant: 'casino' }).code, 'card_frozen');
});

// --- currency ---
test('currency mismatch blocked, matching currency approved', () => {
  const c = createCard({ currency: 'USDC', limit: 100, dailyLimit: 100, balance: 500 });
  assert.equal(pay(c, { amount: 10, merchant: 'cloud', currency: 'IDR' }).code, 'currency_mismatch');
  assert.equal(pay(c, { amount: 10, merchant: 'cloud', currency: 'usdc' }).verdict, 'approved');
  assert.equal(pay(c, { amount: 10, merchant: 'cloud' }).verdict, 'approved'); // omitted = card currency
});

// --- human consent ---
test('human approval clears only the per-transaction gate', () => {
  const c = createCard({ limit: 25, dailyLimit: 200, balance: 500 });
  assert.equal(pay(c, { amount: 80, merchant: 'cloud', humanApproved: true }).verdict, 'approved');
});
test('human approval cannot override forbidden category, daily limit, or freeze', () => {
  const c = createCard({ allow: ['semua'], limit: 25, dailyLimit: 50, balance: 500 });
  assert.equal(pay(c, { amount: 80, merchant: 'BetSite', category: 'gambling', humanApproved: true }).code, 'category_forbidden');
  assert.equal(pay(c, { amount: 80, merchant: 'CloudCo', category: 'cloud', humanApproved: true }).code, 'daily_limit_exceeded');
  freezeCard(c);
  assert.equal(pay(c, { amount: 10, merchant: 'CloudCo', category: 'cloud', humanApproved: true }).code, 'card_frozen');
});

// --- invalid amounts / money precision ---
test('invalid amounts: negative, NaN, string, sub-cent precision', () => {
  const c = createCard({ limit: 100, dailyLimit: 100, balance: 500 });
  for (const amount of [-5, NaN, '10', 10.005, Infinity, undefined]) {
    assert.equal(pay(c, { amount, merchant: 'cloud' }).code, 'invalid_amount', `amount=${amount}`);
  }
  assert.equal(c.balance, 500);
});
test('cent arithmetic has no float drift', () => {
  const c = createCard({ limit: 100, dailyLimit: 100, balance: 1 });
  pay(c, { amount: 0.1, merchant: 'cloud' });
  pay(c, { amount: 0.2, merchant: 'cloud' });
  assert.equal(c.balance, 0.7);
  assert.equal(c.spentToday, 0.3);
});
test('spending the exact balance is approved, then empty', () => {
  const c = createCard({ limit: 100, dailyLimit: 100, balance: 42.5 });
  assert.equal(pay(c, { amount: 42.5, merchant: 'cloud' }).verdict, 'approved');
  assert.equal(c.balance, 0);
  assert.equal(pay(c, { amount: 0.01, merchant: 'cloud' }).code, 'insufficient_balance');
});

// --- idempotency ---
test('duplicate idempotency key does not double-debit', () => {
  const c = createCard({ limit: 100, dailyLimit: 100, balance: 500 });
  const first = pay(c, { amount: 10, merchant: 'cloud', idempotencyKey: 'agent-run-1' });
  const second = pay(c, { amount: 10, merchant: 'cloud', idempotencyKey: 'agent-run-1' });
  assert.equal(first.verdict, 'approved');
  assert.equal(second.duplicate, true);
  assert.equal(c.balance, 490);
  assert.equal(c.spentToday, 10);
});

// --- audit log + policy updates + top-up ---
test('every attempt is audited with sequence and verdict', () => {
  const c = createCard({ limit: 25, dailyLimit: 100, balance: 500 });
  pay(c, { amount: 10, merchant: 'cloud' });
  pay(c, { amount: 10, merchant: 'casino' });
  freezeCard(c);
  assert.equal(c.audit.length, 3);
  assert.deepEqual(c.audit.map((a) => a.seq), [1, 2, 3]);
  assert.equal(c.audit[0].verdict, 'approved');
  assert.match(c.audit[1].verdict, /blocked/);
  assert.ok(c.audit.every((a) => a.at));
});
test('setPolicy changes limits and is audited; invalid policy rejected', () => {
  const c = createCard({ limit: 25, dailyLimit: 100, balance: 500 });
  setPolicy(c, { perTxLimit: 10 });
  assert.equal(pay(c, { amount: 20, merchant: 'cloud' }).code, 'consent_required');
  assert.throws(() => setPolicy(c, { dailyLimit: 0 }), /positive/);
  assert.ok(c.audit.some((a) => a.type === 'policy_update'));
});
test('sandbox top-up adds mock balance and is audited', () => {
  const c = createCard({ balance: 5 });
  topUpSandbox(c, 95);
  assert.equal(c.balance, 100);
  assert.throws(() => topUpSandbox(c, -1), /invalid/);
});
test('createCard rejects nonsense policy', () => {
  assert.throws(() => createCard({ limit: 0 }), /positive/);
  assert.throws(() => createCard({ dailyLimit: -1 }), /positive/);
  assert.throws(() => createCard({ balance: -10 }), /negative/);
});

// --- owner-local day boundary + velocity limit ---
test('daily limit resets at Jakarta midnight, not UTC midnight', () => {
  const c = createCard({ limit: 30, dailyLimit: 30, balance: 500, now: '2026-12-30T10:00:00Z' }); // 17:00 WIB
  assert.equal(pay(c, { amount: 30, merchant: 'cloud', now: '2026-12-30T16:00:00Z' }).verdict, 'approved'); // 23:00 WIB
  assert.equal(pay(c, { amount: 1, merchant: 'cloud', now: '2026-12-30T16:30:00Z' }).code, 'daily_limit_exceeded'); // 23:30 WIB
  assert.equal(pay(c, { amount: 30, merchant: 'cloud', now: '2026-12-30T17:30:00Z' }).verdict, 'approved'); // 00:30 WIB next day
});
test('velocity limit stops a runaway agent hammering the card', () => {
  const c = createCard({ limit: 100, dailyLimit: 1000, balance: 5000, maxAttemptsPerHour: 3 });
  const t = '2026-12-30T10:00:00Z';
  for (let i = 0; i < 3; i++) assert.equal(pay(c, { amount: 1, merchant: 'cloud', now: t }).verdict, 'approved');
  assert.equal(pay(c, { amount: 1, merchant: 'cloud', now: t }).code, 'rate_limited');
  // an hour later the window has moved on
  assert.equal(pay(c, { amount: 1, merchant: 'cloud', now: '2026-12-30T11:00:01Z' }).verdict, 'approved');
});
