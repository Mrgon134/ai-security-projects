// KartuAgen -> Vibed Cards API sandbox adapter.
//
// Mapped against the verified sandbox docs (browser-checked 2026-12-30):
//   base URL   https://vibed.cards/api/v1
//   auth       Authorization: Bearer vbd_test_...   (test keys only)
//   every POST requires a unique Idempotency-Key header
//   test keys come from dashboard -> API keys -> Create test key,
//   start with a fake $1,000 balance, livemode:false, card ids pp_test_...
//
// Safety rules enforced here, in code, not just in docs:
//   1. Policy first. authorize() runs policy.mjs pay() before anything
//      else; a blocked / consent_required verdict NEVER reaches the
//      network. Only an "approved" verdict is forwarded, and it maps to
//      simulator outcome "approved" — nothing else.
//   2. Mock mode without a key: zero network, clearly fake local data.
//   3. Anti-live-key: any key not starting with "vbd_test_" is refused
//      at construction, so a live key can never be used by accident.
//   4. Errors carry HTTP status + a short body summary, with the API
//      key redacted even if the server echoes it back.
//
// Status honesty: this mapping is written from docs and covered by
// mock-fetch tests (adapter.test.mjs). It has NOT yet been run against
// the real sandbox — that needs a test key; see INTEGRATION.md.
import { createCard, pay } from './policy.mjs';

export const VIBED_SANDBOX_BASE_URL = 'https://vibed.cards/api/v1';
export const TEST_KEY_PREFIX = 'vbd_test_';

export class VibedApiError extends Error {
  constructor(message, { status = null, body = null } = {}) {
    super(message);
    this.name = 'VibedApiError';
    this.status = status;
    this.body = body;
  }
}

function redact(text, apiKey) {
  let out = String(text ?? '');
  if (apiKey) out = out.split(apiKey).join('[redacted]');
  return out.length > 300 ? `${out.slice(0, 300)}…` : out;
}

function requireCardId(cardId) {
  if (!cardId || typeof cardId !== 'string') throw new Error('cardId required');
  return encodeURIComponent(cardId);
}

export function createVibedAdapter({
  apiKey = null,
  baseUrl = VIBED_SANDBOX_BASE_URL,
  fetchImpl = fetch,
} = {}) {
  if (apiKey != null && apiKey !== '' && !String(apiKey).startsWith(TEST_KEY_PREFIX)) {
    // Refuse live/unknown keys outright; never echo the key in the error.
    throw new Error(
      `Refusing non-test API key: sandbox adapter only accepts keys starting with "${TEST_KEY_PREFIX}"`,
    );
  }
  const key = apiKey || null;
  const mode = key ? 'sandbox' : 'mock';
  const root = String(baseUrl).replace(/\/+$/, '');

  async function request(method, path, body) {
    const headers = { Authorization: `Bearer ${key}` };
    const init = { method, headers };
    if (method === 'POST') {
      headers['Idempotency-Key'] = globalThis.crypto.randomUUID();
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body ?? {});
    }
    let res;
    try {
      res = await fetchImpl(`${root}${path}`, init);
    } catch (err) {
      throw new VibedApiError(
        `Vibed sandbox request failed (${method} ${path}): ${redact(err?.message ?? err, key)}`,
      );
    }
    const text = typeof res.text === 'function' ? await res.text() : '';
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!res.ok) {
      const summary = redact(typeof data === 'string' ? data : JSON.stringify(data ?? ''), key);
      throw new VibedApiError(
        `Vibed sandbox API error ${res.status} (${method} ${path}): ${summary}`,
        { status: res.status, body: summary },
      );
    }
    return data ?? {};
  }

  const mockCard = (extra = {}) => ({
    mode, livemode: false, id: 'pp_test_mock_kartuagen', status: 'active', ...extra,
  });

  const adapter = {
    mode,
    baseUrl: root,

    /** POST /cards — type standard|online, name <= 50 chars,
     *  phone required unless type is online. */
    async issueCard({ type = 'online', email, name, clientRef, phone } = {}) {
      if (!['standard', 'online'].includes(type)) {
        throw new Error(`card type must be "standard" or "online", got "${type}"`);
      }
      if (!email || !String(email).includes('@')) throw new Error('valid cardholder email required');
      if (!name || String(name).length > 50) throw new Error('cardholder name required, max 50 chars');
      if (type !== 'online' && !phone) {
        throw new Error('phone required for non-online cards');
      }
      const body = { type, email, name };
      if (clientRef) body.client_ref = clientRef;
      if (phone) body.phone = phone;
      if (mode === 'mock') return mockCard({ type, email, name, client_ref: clientRef ?? null });
      return request('POST', '/cards', body);
    },

    /** POST /cards/{id}/topup — first top-up must be >= $10 (docs). */
    async topup(cardId, amount, { isFirstTopup = false } = {}) {
      const id = requireCardId(cardId);
      if (!(typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) {
        throw new Error('topup amount must be a positive number');
      }
      if (isFirstTopup && amount < 10) {
        throw new Error('first top-up must be at least $10 (sandbox docs)');
      }
      if (mode === 'mock') return mockCard({ id: cardId, topped_up: amount });
      return request('POST', `/cards/${id}/topup`, { amount });
    },

    /** GET /cards (?client_ref=) */
    async listCards({ clientRef } = {}) {
      if (mode === 'mock') return { mode, livemode: false, cards: [mockCard()] };
      const q = clientRef ? `?client_ref=${encodeURIComponent(clientRef)}` : '';
      return request('GET', `/cards${q}`);
    },

    /** GET /cards/{id} (?reveal=true) */
    async getCard(cardId, { reveal = false } = {}) {
      const id = requireCardId(cardId);
      if (mode === 'mock') return mockCard({ id: cardId, revealed: reveal });
      return request('GET', `/cards/${id}${reveal ? '?reveal=true' : ''}`);
    },

    /** POST /cards/{id}/freeze */
    async freeze(cardId) {
      const id = requireCardId(cardId);
      if (mode === 'mock') return mockCard({ id: cardId, status: 'frozen' });
      return request('POST', `/cards/${id}/freeze`, {});
    },

    /** POST /cards/{id}/unfreeze */
    async unfreeze(cardId) {
      const id = requireCardId(cardId);
      if (mode === 'mock') return mockCard({ id: cardId, status: 'active' });
      return request('POST', `/cards/${id}/unfreeze`, {});
    },

    /**
     * POST /sandbox/cards/{id}/transactions — sandbox simulator only.
     * Two ways in:
     *  - policyCard given: policy runs first; blocked/consent verdicts
     *    return locally with ZERO network; approved maps to outcome
     *    "approved" (a caller-supplied outcome is ignored).
     *  - no policyCard: explicit outcome for sandbox proof steps, e.g.
     *    demonstrating the issuer declining a frozen card. This is a
     *    test-harness call, never the agent payment path.
     */
    async simulateTransaction(cardId, {
      amountUsd, amount, merchant = 'AMAZON', outcome = 'approved', policyCard, attempt,
    } = {}) {
      const id = requireCardId(cardId);
      const usd = amountUsd ?? amount;
      if (!(typeof usd === 'number' && Number.isFinite(usd) && usd > 0)) {
        throw new Error('simulateTransaction amountUsd must be a positive number');
      }
      let finalOutcome = outcome;
      if (policyCard) {
        const verdict = pay(policyCard, attempt ?? { amount: usd, merchant });
        if (verdict.verdict !== 'approved') {
          return { ...verdict, forwardedToIssuer: false, simulated: false };
        }
        finalOutcome = 'approved';
      }
      if (!['approved', 'declined'].includes(finalOutcome)) {
        throw new Error(`outcome must be "approved" or "declined", got "${finalOutcome}"`);
      }
      if (mode === 'mock') {
        return { mode, livemode: false, simulated: true, outcome: finalOutcome, amount_usd: usd, merchant };
      }
      const res = await request('POST', `/sandbox/cards/${id}/transactions`, {
        amount_usd: usd, merchant, outcome: finalOutcome,
      });
      return { ...res, simulated: true, outcome: finalOutcome };
    },

    /** GET /balance — fake $1,000 starting balance in sandbox. */
    async balance() {
      if (mode === 'mock') return { mode, livemode: false, balance: 1000, currency: 'USD' };
      return request('GET', '/balance');
    },

    /** POST /sandbox/cards/{id}/activate (if a fresh card needs it). */
    async activateSandbox(cardId) {
      const id = requireCardId(cardId);
      if (mode === 'mock') return mockCard({ id: cardId, status: 'active' });
      return request('POST', `/sandbox/cards/${id}/activate`, {});
    },

    /** POST /sandbox/reset — wipe sandbox state back to fake $1,000. */
    async resetSandbox() {
      if (mode === 'mock') return { mode, livemode: false, reset: true };
      return request('POST', '/sandbox/reset', {});
    },

    /**
     * Issue a policy-guarded card: local policy card always; in sandbox
     * mode also issue the real test card and return its pp_test_ id.
     */
    async issueGuardedCard(policy = {}, issuer = {}) {
      const card = createCard(policy);
      if (mode === 'mock') return { mode, card, issuerCardId: null };
      const issued = await adapter.issueCard({
        name: issuer.name ?? card.name.slice(0, 50),
        ...issuer,
      });
      return { mode, card, issuerCardId: issued.id ?? issued.card?.id ?? null, issued };
    },

    /**
     * The agent payment path: policy first, issuer second.
     * Blocked/consent verdicts never reach the network. Approved
     * verdicts forward to the sandbox simulator as outcome "approved".
     * Note: pay() debits the local policy balance on approval; if the
     * simulator call then errors, the error propagates and the audit
     * log shows the approved attempt for owner reconciliation.
     */
    async authorize(card, attempt, { issuerCardId } = {}) {
      const verdict = pay(card, attempt);
      if (verdict.verdict !== 'approved') return { ...verdict, forwardedToIssuer: false };
      if (mode === 'mock') return { ...verdict, forwardedToIssuer: false, mock: true };
      if (!issuerCardId) {
        throw new Error('authorize in sandbox mode needs issuerCardId (from issueGuardedCard)');
      }
      const simulation = await adapter.simulateTransaction(issuerCardId, {
        amountUsd: attempt.amount,
        merchant: attempt.merchant ?? 'unknown',
        outcome: 'approved',
      });
      return { ...verdict, forwardedToIssuer: true, simulation };
    },
  };
  return adapter;
}

/**
 * Build an adapter from environment variables (names only; the key
 * value itself must never be committed, logged, or pasted in chat):
 *   VIBED_TEST_API_KEY   vbd_test_... from dashboard -> API keys
 *   VIBED_API_BASE_URL   optional override, defaults to the sandbox base
 * No key in env -> mock mode, zero network.
 */
export function createAdapterFromEnv(env = globalThis.process?.env ?? {}) {
  return createVibedAdapter({
    apiKey: env.VIBED_TEST_API_KEY || null,
    baseUrl: env.VIBED_API_BASE_URL || VIBED_SANDBOX_BASE_URL,
  });
}
