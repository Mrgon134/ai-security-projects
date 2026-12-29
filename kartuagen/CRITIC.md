# KartuAgen — honest audit + critic pass (2026-12-30)

## Audit vs a typical cards-API hackathon entry (before this session)

| Dimension | State before | Why it loses |
|---|---|---|
| Live demo | None. A 14-line `policy.mjs`, no UI. | Judges/voters cannot click anything; "policy toy" impression. |
| API integration | Zero. No adapter, no sandbox wiring. | Judging includes depth of Vibed use; nothing to show. |
| UX | None. | No card visual, no verdicts, no story in 10 seconds. |
| Story | One README paragraph: Indonesian freelancers + AI agents. | Good angle, zero proof, no demo narrative. |
| Technical proof | 5 tests; merchant and category conflated; float money; no daily limit, freeze, currency, idempotency, audit timestamps. | Looks like a sketch, not a policy engine. |

**Critic score before:** demo 1/10 · pitch 4/10 · technical 3/10 · win-readiness ~2/10.

## What was built this session

- `server.mjs` — zero-dependency offline demo (`node server.mjs` → http://localhost:4173):
  create a sandbox card (per-tx limit, daily limit, categories, merchant allowlist, currency),
  six agent payment presets + custom attempts, approve/block/consent verdicts with reasons,
  freeze/unfreeze, mock top-up, live audit log, one-click 60-second scripted demo.
  The page imports the exact `policy.mjs` the tests cover. Clearly labelled SANDBOX/MOCK,
  no external requests at all.
- `policy.mjs` — real policy engine: per-transaction consent gate, cumulative daily limit
  resetting at Jakarta midnight, forbidden categories that even `semua` (allow-all) cannot
  override, category allowlist separate from merchant allowlist, freeze, currency check,
  velocity limit (attempts/hour), idempotency keys, integer-cent money (no float drift),
  sub-cent amounts rejected, limits inclusive (exactly-at-limit approves), full audit log.
  Human consent clears only the per-transaction gate, never forbidden/daily/frozen blocks.
- `adapter.mjs` — Vibed integration interface: policy-first, blocked verdicts never reach
  the network, mock mode without keys, refuses to guess endpoint shapes before official docs.
- Tests: **36/36 green** (`node --test`): 31 policy + 5 demo/adapter. Original 5 tests unchanged.
- `DEMO-SCRIPT.md` (60–90s) and `PITCH.md`, numbers only from our own tests/demo.

**Critic score after:** demo 7/10 · pitch 7/10 · technical 7.5/10 · win-readiness ~5.5/10.
The ceiling is not code quality anymore; it is distribution and integration (below).

## Still weak (ranked by damage)

1. **No deployed live link.** Localhost demo does not collect votes. Needs a public URL
   (any static/node host) before voting ends 7 Jan. Not done here: no push/deploy authorised.
2. **No real Vibed sandbox integration.** Adapter is an honest interface, not a call.
   Blocked on sandbox keys + official endpoint docs for accepted teams.
3. **No real users / votes.** Judging rewards usage; community choice needs Vibed accounts.
   Zero users today. Needs a small pilot (e.g. Indonesian freelancer/agent-builder testers
   on the sandbox demo) and a vote ask. Nothing faked.
4. **No video.** Demo script exists; recording it (screen + voiceover) is still open.
5. **In-memory, single card, no auth/persistence.** Reload resets. Fine for sandbox demo,
   not a product. Multi-agent dashboard + persistence is post-sandbox work.
6. **Category is caller-supplied.** Real issuer flow must map merchant/MCC to category
   server-side; an agent must never grade its own homework. Noted in PITCH security section.
7. **Consent is a button, not a push.** Real product needs owner notification (Telegram/WhatsApp)
   with approve/deny; demo simulates the decision point only.
8. **Eligibility/token questions unresolved** (Indonesia eligibility, launch-token intention):
   owned by the browser/rules lane, not this build lane. No token/fee/signing done here.

## Next moves that raise the score most (in order)

1. Deploy demo to a public URL + record the 60–90s video from DEMO-SCRIPT.md.
2. On sandbox keys: wire `adapter.mjs` to official endpoints, re-run the same demo script
   against sandbox, keep policy verdicts identical.
3. Recruit 5–20 real sandbox testers, log their attempts (with consent), ask for votes.
4. Persistence + owner consent notifications if time remains before 7 Jan.
