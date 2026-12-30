# AgentSpend Guard — pitch

**One line:** Policy-guarded virtual cards for AI agents: the owner sets the
rules, the agent spends inside them, and every attempt is audited.
Built on Vibed's white-label Cards API (sandbox wiring next), for Indonesian
freelancers and agent builders who earn in USDC.

## Problem

AI agents are becoming buyers: cloud servers, API credits, SaaS seats, data.
Today the owner has two bad options. Give the agent a real card and trust it
completely (one bug or prompt injection can drain it), or approve every
payment by hand and lose the point of automation. Freelancers in Indonesia
feel this twice: they earn in USDC from global clients, but local cards are
hard to get, easy to freeze on foreign transactions, and give no per-agent
controls at all.

## Solution

AgentSpend Guard puts a policy engine in front of a white-label card:

- **Owner policy per card:** per-transaction limit, cumulative daily limit
  (resets at Jakarta midnight), allowed categories, optional merchant
  allowlist, card currency, velocity limit on attempts per hour.
- **Three verdicts, always with a reason:** `approved`,
  `blocked: <reason>`, or `consent_required` when a payment is over the
  per-transaction limit and a human must decide.
- **Forbidden categories** (gambling, adult, cash-advance by default) cannot
  be overridden, not even by allow-all, not even by human consent.
- **Freeze in one click**, effective on the next attempt.
- **Audit log of everything:** approvals, blocks, freezes, policy changes,
  with sequence, timestamp, and balance after. The owner can prove what the
  agent tried and what was stopped.

## Why Solana / Vibed

The users already live on Solana rails: USDC income, fast settlement, no
correspondent-bank delays. Vibed's white-label Cards API is the missing
bridge from that balance to card payments, with sandbox keys to build safely
before real money. AgentSpend Guard is the guardrail layer that makes handing a
card to software acceptable; it brings a new user type (agent owners) to
Solana cards instead of competing as another plain card app. A small top-up
fee inside Vibed's published 0–3% band is the intended business model after
the hackathon (planned, not live).

## Architecture

```
AI agent ──payment attempt──▶ AgentSpend Guard policy engine ──approved only──▶ Vibed Cards API
                                   │  ▲                                      (sandbox next)
                          verdict + audit log
                                   │
                          owner (policy, consent, freeze)
```

- `policy.mjs` — dependency-free policy engine; the single source of truth
  for verdicts. Integer-cent money, sub-cent amounts rejected, idempotency
  keys so a retried agent run cannot double-debit, limits inclusive.
- `adapter.mjs` — Vibed integration interface. Policy first: blocked and
  consent verdicts never reach the network. Without sandbox keys it runs in
  mock mode and makes zero network calls; it refuses to guess endpoint
  shapes before the official docs arrive.
- `server.mjs` — zero-dependency demo server. The page imports the exact
  `policy.mjs` the tests cover, so what judges click is what was verified.
- Tests: **36/36 passing** (`node --test`), covering cumulative daily limits,
  exact-limit boundaries, forbidden categories, merchant allowlists, freeze
  priority, currency mismatch, consent scope, invalid/sub-cent amounts,
  float-drift, idempotency, Jakarta-midnight reset, velocity limiting,
  demo labelling, and the mock adapter never forwarding blocked payments.

## Security stance

- Sandbox/mock only today: no real money, no real card numbers, no deposit,
  and the demo says so on screen.
- Human consent clears only the per-transaction gate; forbidden categories,
  daily limits, and freeze still win.
- In the real issuer flow, category must come from merchant/MCC data
  server-side, never from the agent's own claim. The demo takes category as
  input to show the policy; production mapping is part of the sandbox wiring.
- No keys, tokens, or signing in this codebase. Launch-token intention was
  declared in the application only; nothing has been launched or paid for.

## Roadmap

1. **Now (done):** tested policy engine, offline clickable demo, demo script.
2. **On sandbox keys:** wire `adapter.mjs` to the official Vibed sandbox,
   re-run the identical demo script against it, deploy a public demo link.
3. **Before voting ends (7 Jan):** small real-user pilot with Indonesian
   freelancer/agent-builder testers on the sandbox, publish results honestly,
   ask for community votes.
4. **After:** persistence, multi-agent dashboard, owner consent notifications
   (Telegram/WhatsApp approve/deny), MCC category mapping, then a careful
   real-money pilot only if eligibility and issuer legitimacy check out.

## Disclosure

AI-assisted build (code, tests, and docs produced with an AI coding agent
under the solo builder's direction), disclosed for hackathon transparency.
No users, revenue, or partnerships are claimed; every number in this pitch
comes from the project's own tests and demo.
