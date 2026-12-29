# KartuAgen × Vibed sandbox — integration runbook

Status today (2026-12-30): `adapter.mjs` is mapped to the verified
sandbox API docs and covered by mock-fetch tests (`adapter.test.mjs`,
no network). It has **not** yet been run against the real sandbox —
that takes one test key and the steps below. Nothing here uses real
money: test keys start with a fake $1,000 balance, `livemode: false`,
card ids `pp_test_…`.

Verified API facts (browser-checked 2026-12-30):
base URL `https://vibed.cards/api/v1`; auth
`Authorization: Bearer vbd_test_…`; **Idempotency-Key required on every
POST** (the adapter generates a unique one per POST); test keys are
created in the dashboard under **API keys → Create test key**.

## The moment a test key exists — exact steps

1. In the Vibed dashboard: **API keys → Create test key**. Confirm the
   key starts with `vbd_test_`. If it does not, stop — the adapter
   refuses non-test keys by design, and we never run against live mode
   for this hackathon.
2. Put the key in your shell environment only. Never paste it in chat,
   code, git, screenshots, or the submission. Env var names:
   - `VIBED_TEST_API_KEY` — the test key (required)
   - `VIBED_TEST_CARD_EMAIL` — cardholder email for the proof card (required)
   - `VIBED_TEST_CARD_NAME` — optional, defaults to `KartuAgen Agent` (max 50 chars)
   - `VIBED_API_BASE_URL` — optional override; leave unset for the real sandbox
3. Run the proof (one command, saves judge evidence as JSON):

   ```bash
   cd workspace/your_files/hackathons/vibed-cards
   VIBED_TEST_API_KEY=<from dashboard> VIBED_TEST_CARD_EMAIL=<your email> \
     node prove-sandbox.mjs > sandbox-evidence.json
   ```

   Without `VIBED_TEST_API_KEY` the script exits with an error and makes
   zero network calls — it will not fake evidence in mock mode.
4. Sanity-check `sandbox-evidence.json` before sharing: `livemode`
   false everywhere, card id starts `pp_test_`, and grep it for the key
   value to confirm the key is absent (adapter redacts it from errors;
   it is never printed on success either).
5. Optionally `POST /sandbox/reset` (adapter: `resetSandbox()`) to wipe
   sandbox state back to the fake $1,000 before a re-run or a live demo.

## Proof sequence (what the script does, in order)

| # | Step | Call | Expected |
|---|------|------|----------|
| 1 | Balance before | `GET /balance` | fake sandbox balance, `livemode: false` |
| 2 | Issue card | `POST /cards` `{type:"online", email, name, client_ref}` | card id `pp_test_…` |
| 3 | First top-up $50 | `POST /cards/{id}/topup` `{amount:50}` | ok (first top-up must be ≥ $10) |
| 4 | Policy-approved simulate | local `pay()` approved → `POST /sandbox/cards/{id}/transactions` `{amount_usd:12.5, merchant:"AMAZON", outcome:"approved"}` | approved; this is the only verdict ever forwarded |
| 5 | Policy block, zero network | local `pay()` on gambling attempt | `blocked: category forbidden`, `forwardedToIssuer: false`, **no API call made** (proven by counting mock fetch in tests) |
| 6 | Freeze | `POST /cards/{id}/freeze` | card frozen issuer-side |
| 7 | Simulate declined | `POST /sandbox/cards/{id}/transactions` `{…, outcome:"declined"}` | issuer-side decline while frozen (sandbox harness call, not the agent path) |
| 8 | Balance after | `GET /balance` | reflects top-up/simulated spend |

The local audit log (every attempt, including the blocked one) is
included in the evidence JSON. If step 4's card comes back not-yet-active,
call `activateSandbox(cardId)` (`POST /sandbox/cards/{id}/activate`)
after issue and re-run; record that in the evidence notes.

Troubleshooting, in order: 401 → key wrong or not a test key; 400 on
issue → name over 50 chars, or `standard` card without `phone`
(online cards don't need phone); 400 on first top-up → under $10;
duplicate/idempotency errors → you retried with a reused key (the
adapter never reuses one; check you are not replaying by hand).

## Honest claim wording

Before the proof run succeeds, the submission may only say:

> "KartuAgen's policy engine is built and tested locally (53 tests).
> The Vibed sandbox adapter is implemented against the published
> sandbox API docs — policy-first gating, test-key-only, idempotent
> POSTs — and covered by mock-fetch tests. A live sandbox run is
> pending a test key; no real-money or live-card claim is made."

After `prove-sandbox.mjs` succeeds and the evidence JSON is saved, it
may say (fill in the real values, nothing more):

> "Integrated with the Vibed Cards sandbox on <date>: issued test card
> `pp_test_…` (livemode: false), topped up $50 fake balance, a
> policy-approved $12.50 simulated transaction was approved, a gambling
> attempt was blocked locally with zero API calls, and after freeze the
> sandbox simulator declined. Evidence: sandbox-evidence.json.
> Sandbox only — no real funds, no live cards, no real users yet."

Never claim, at either stage: live cards issued, real money moved,
real users, production readiness, or revenue. Update
`SUBMISSION-NOTE.md` only after the evidence file exists, using the
second wording verbatim with real values.
