// KartuAgen policy engine — SANDBOX/MOCK only.
// No real funds, no real card numbers, no Vibed API call in this module.
// It is the policy layer that would sit in front of a white-label Cards API:
// every agent payment attempt is evaluated here first, and only an
// "approved" verdict would ever be forwarded to the card issuer.
//
// Money handling: amounts are validated to at most 2 decimal places and
// tracked internally in integer cents, so 0.1 + 0.2 style float drift can
// never change a verdict. Public balances are exposed as plain numbers for
// UI convenience.

export const DEFAULT_BLOCKED_CATEGORIES = ['gambling', 'adult', 'cash-advance'];

const toCents = (n) => Math.round(n * 100);
const fromCents = (c) => c / 100;

function isValidAmount(amount) {
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    amount > 0 &&
    // reject sub-cent precision instead of silently rounding money
    Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-9
  );
}

function dayKeyOf(now, timeZone = 'Asia/Jakarta') {
  const d = now instanceof Date ? now : new Date(now ?? Date.now());
  // Daily limits reset at local midnight for the owner (default WIB),
  // not UTC midnight in the middle of their morning.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

let cardSeq = 0;

/**
 * Create a sandbox virtual card guarded by a policy.
 * Legacy fields kept: { name, limit, allow, balance }.
 * New fields: dailyLimit, blockedCategories, merchantAllowlist, currency.
 * `allow` is the category allowlist; the entry 'semua' (Indonesian: all)
 * or '*' allows every category except explicitly blocked ones.
 */
export function createCard({
  name = 'Agent belanja',
  limit = 25,
  perTxLimit,
  dailyLimit = 100,
  allow = ['cloud', 'ai-tools'],
  categories,
  blockedCategories = DEFAULT_BLOCKED_CATEGORIES,
  merchantAllowlist = [],
  balance = 100,
  currency = 'USDC',
  timeZone = 'Asia/Jakarta',
  maxAttemptsPerHour = 60,
  now,
} = {}) {
  const perTx = perTxLimit ?? limit;
  if (!(perTx > 0)) throw new Error('limit must be positive');
  if (!(dailyLimit > 0)) throw new Error('dailyLimit must be positive');
  if (!(balance >= 0)) throw new Error('balance must not be negative');
  if (!currency || typeof currency !== 'string') throw new Error('currency required');

  cardSeq += 1;
  return {
    id: `sandbox_card_${cardSeq}`,
    // Clearly fake display number, never a real PAN.
    displayNumber: '•••• •••• •••• 4242',
    name,
    limit: perTx,
    perTxLimit: perTx,
    dailyLimit,
    allow: [...(categories ?? allow)],
    blockedCategories: [...blockedCategories],
    merchantAllowlist: [...merchantAllowlist],
    balance,
    _balanceCents: toCents(balance),
    _spentTodayCents: 0,
    spentToday: 0,
    currency: currency.toUpperCase(),
    status: 'active', // 'active' | 'frozen'
    timeZone,
    maxAttemptsPerHour,
    dayKey: dayKeyOf(now, timeZone),
    audit: [],
    _seenKeys: new Map(),
    _auditSeq: 0,
  };
}

function logAudit(card, entry, now) {
  card._auditSeq += 1;
  const at = (now instanceof Date ? now : new Date(now ?? Date.now())).toISOString();
  const row = { seq: card._auditSeq, at, ...entry };
  card.audit.push(row);
  return row;
}

function rollDayIfNeeded(card, now) {
  const key = dayKeyOf(now, card.timeZone);
  if (key !== card.dayKey) {
    card.dayKey = key;
    card._spentTodayCents = 0;
    card.spentToday = 0;
    logAudit(card, { type: 'daily_reset', verdict: 'info: daily spend reset', dayKey: key });
  }
}

export function freezeCard(card) {
  if (card.status !== 'frozen') {
    card.status = 'frozen';
    logAudit(card, { type: 'freeze', verdict: 'info: card frozen by owner' });
  }
  return card;
}

export function unfreezeCard(card) {
  if (card.status === 'frozen') {
    card.status = 'active';
    logAudit(card, { type: 'unfreeze', verdict: 'info: card unfrozen by owner' });
  }
  return card;
}

/** Update policy limits/allowlists. Owner action; always audited. */
export function setPolicy(card, patch = {}) {
  const allowed = ['perTxLimit', 'dailyLimit', 'allow', 'blockedCategories', 'merchantAllowlist'];
  const applied = {};
  for (const key of allowed) {
    if (patch[key] === undefined) continue;
    if ((key === 'perTxLimit' || key === 'dailyLimit') && !(patch[key] > 0)) {
      throw new Error(`${key} must be positive`);
    }
    card[key] = Array.isArray(patch[key]) ? [...patch[key]] : patch[key];
    if (key === 'perTxLimit') card.limit = patch[key];
    applied[key] = card[key];
  }
  logAudit(card, { type: 'policy_update', verdict: 'info: policy updated by owner', applied });
  return card;
}

/** Sandbox-only balance top-up so demos can be re-run. Not a deposit. */
export function topUpSandbox(card, amount) {
  if (!isValidAmount(amount)) throw new Error('invalid top-up amount');
  card._balanceCents += toCents(amount);
  card.balance = fromCents(card._balanceCents);
  logAudit(card, { type: 'sandbox_topup', amount, verdict: 'info: sandbox balance topped up (mock)' });
  return card;
}

function result(card, verdict, code) {
  return {
    verdict,
    code,
    balance: card.balance,
    spentToday: card.spentToday,
    remainingDaily: fromCents(Math.max(0, toCents(card.dailyLimit) - card._spentTodayCents)),
    status: card.status,
  };
}

/**
 * Evaluate one agent payment attempt against the card policy.
 * Order matters and is deliberate: validity -> frozen -> currency ->
 * blocked category -> category allowlist -> merchant allowlist ->
 * per-transaction consent -> daily limit -> balance.
 * A human owner may pass humanApproved:true to clear ONLY the
 * per-transaction consent gate; every other block still applies.
 * Exactly-at-limit amounts are approved (limits are inclusive).
 */
export function pay(card, {
  amount,
  merchant = 'unknown',
  category,
  currency,
  humanApproved = false,
  idempotencyKey,
  now,
} = {}) {
  rollDayIfNeeded(card, now);
  // Legacy behaviour: when no category is given, the merchant string is
  // treated as the category (the original 5 tests rely on this).
  const cat = (category ?? merchant ?? '').toString().toLowerCase();
  const merch = (merchant ?? 'unknown').toString();

  if (idempotencyKey && card._seenKeys.has(idempotencyKey)) {
    const prior = card._seenKeys.get(idempotencyKey);
    logAudit(card, {
      type: 'payment_duplicate', amount, merchant: merch, category: cat,
      verdict: `duplicate: idempotency key already processed (${prior.verdict})`,
    });
    return { ...prior, duplicate: true };
  }

  const nowMs = (now instanceof Date ? now : new Date(now ?? Date.now())).getTime();
  const recentAttempts = card.audit.filter(
    (a) => a.type === 'payment' && nowMs - Date.parse(a.at) < 3_600_000,
  ).length;

  let verdict = 'approved';
  let code = 'approved';
  const allowAll = card.allow.includes('semua') || card.allow.includes('*');

  if (card.maxAttemptsPerHour > 0 && recentAttempts >= card.maxAttemptsPerHour) {
    verdict = 'blocked: rate limited (too many attempts this hour)'; code = 'rate_limited';
  } else if (!isValidAmount(amount)) {
    verdict = 'blocked: invalid amount'; code = 'invalid_amount';
  } else if (card.status === 'frozen') {
    verdict = 'blocked: card frozen'; code = 'card_frozen';
  } else if (currency && currency.toUpperCase() !== card.currency) {
    verdict = `blocked: currency mismatch (card is ${card.currency})`; code = 'currency_mismatch';
  } else if (card.blockedCategories.map((c) => c.toLowerCase()).includes(cat)) {
    verdict = 'blocked: category forbidden by policy'; code = 'category_forbidden';
  } else if (!allowAll && !card.allow.map((c) => c.toLowerCase()).includes(cat)) {
    verdict = 'blocked: merchant not allowlisted'; code = 'category_not_allowlisted';
  } else if (
    card.merchantAllowlist.length > 0 &&
    !card.merchantAllowlist.map((m) => m.toLowerCase()).includes(merch.toLowerCase())
  ) {
    verdict = 'blocked: merchant not on merchant allowlist'; code = 'merchant_not_allowlisted';
  } else if (amount > card.perTxLimit && !humanApproved) {
    verdict = 'consent_required: over limit'; code = 'consent_required';
  } else if (card._spentTodayCents + toCents(amount) > toCents(card.dailyLimit)) {
    verdict = 'blocked: daily limit exceeded'; code = 'daily_limit_exceeded';
  } else if (toCents(amount) > card._balanceCents) {
    verdict = 'blocked: insufficient balance'; code = 'insufficient_balance';
  }

  if (verdict === 'approved') {
    card._balanceCents -= toCents(amount);
    card._spentTodayCents += toCents(amount);
    card.balance = fromCents(card._balanceCents);
    card.spentToday = fromCents(card._spentTodayCents);
  }

  logAudit(card, {
    type: 'payment', amount, merchant: merch, category: cat,
    currency: (currency ?? card.currency).toUpperCase(),
    humanApproved: Boolean(humanApproved), verdict, code,
    balanceAfter: card.balance, spentTodayAfter: card.spentToday,
  }, now);

  const out = result(card, verdict, code);
  if (idempotencyKey) card._seenKeys.set(idempotencyKey, out);
  return out;
}
