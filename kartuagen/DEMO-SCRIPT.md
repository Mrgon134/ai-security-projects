# KartuAgen — 60–90 second demo script

For judges and voters. Simple English. Record the screen while clicking
**"Run 60-second demo script"** on the demo page (`node server.mjs` →
http://localhost:4173), or click each preset manually. Every number below is
what the demo actually does; it is a sandbox/mock, and we say so on screen.

---

**[0:00 — Hook, card visual on screen]**
"AI agents can write code, book servers, buy API credits. But would you give
your agent your real card? One bug, one prompt injection, and it can spend
everything. KartuAgen is a card your agent cannot abuse."

**[0:12 — Create card]**
"The owner sets the policy first: 25 USDC per transaction, 120 per day,
only cloud and AI tools allowed. Gambling is always forbidden. This is a
sandbox demo, no real money."

**[0:25 — Two approvals]**
"The agent pays a 12-dollar cloud bill. Approved. 20 dollars of AI credits.
Approved. Normal work just works."

**[0:35 — Gambling block]**
"Then the agent tries a gambling site. Blocked, category forbidden. The
attempt is written in the audit log. Nothing is hidden from the owner."

**[0:45 — Consent]**
"An 80-dollar purchase is over the limit, so the agent cannot decide alone.
It asks the human. The owner approves, and only then it goes through.
Consent clears the limit gate, never the forbidden list."

**[0:58 — Daily limit + freeze]**
"Now the daily budget is almost used, so the next payment is blocked by the
daily limit. And if anything looks wrong, the owner freezes the card in one
click. Every attempt after that is stopped."

**[1:10 — Proof + close]**
"Under the hood this is a tested policy engine: 36 automated tests covering
limits, freeze, currency, duplicate payments, and a runaway-agent rate
limit. Next step: wire the same verdicts into the Vibed Cards API sandbox,
so Indonesian freelancers can give their agents a USDC card with guardrails.
KartuAgen: agent spending, human rules."

---

## Click map (manual version)

1. Create sandbox card (defaults: limit 25, daily 60 — set daily to 120 for the script).
2. Preset **Cloud server bill** → approved. Preset **AI API credits** → approved.
3. Preset **Gambling site** → blocked: category forbidden.
4. Preset **Big purchase** → consent_required. Click **Owner: approve and retry** → approved.
5. Custom attempt 20 USDC Hetzner/cloud → blocked: daily limit exceeded.
6. **Freeze card**, then preset **Cloud server bill** → blocked: card frozen.
7. Scroll the audit log: 8 rows, every verdict with balance after.

## Honesty notes for the presenter

- Say "sandbox/mock" out loud; the banner on the page says it too.
- Do not claim a live Vibed integration. Say: "policy engine done and tested,
  Vibed sandbox wiring is the next step with sandbox keys."
- Do not invent users, revenue, or partnerships. The only numbers are the
  demo amounts and the 36 passing tests.
