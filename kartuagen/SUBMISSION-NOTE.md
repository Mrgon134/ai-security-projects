# Vibed submission pack — KartuAgen

Submit route: vibed.cards/hackathon, sign in with application email skyjonay@gmail.com, add live product link (core), repo + note optional, editable until 7 Jan 2027 end of day UTC. Internal target: submit 5 Jan WIB at latest, earlier once live link + sandbox integration proven.
No video upload field: put video link in note and on product page.

## Note draft (paste-ready, update bracketed parts with verified facts only)

KartuAgen — a policy-controlled card for AI agents, built on the Vibed White-label Cards API.

Problem: an AI agent that can spend needs hard limits, not trust. Give it a normal card and one bad tool call can drain the account.

What it does: the owner sets the rules once — per-transaction limit, daily cumulative limit (resets at Jakarta midnight), allowed categories and merchants, forbidden categories that can never be overridden, velocity cap, and instant freeze. The agent never sees the card number. Every attempt is checked against policy first: approved, blocked with a reason, or held for human consent above the threshold. Every decision lands in an audit log.

Judge script (60 seconds): open the live demo, run the built-in demo script. Cloud $12 approved, AI tools $20 approved, gambling blocked by forbidden category, $80 held for consent then owner-approved, next $20 blocked by daily limit, freeze the card and watch the next attempt block. 8 audit rows prove each verdict.

Proof: 36 automated tests green, covering daily-limit reset in WIB, forbidden-category override attempts, freeze, currency checks, velocity, idempotency, and exact-limit approval. [Sandbox integration status: update with verified Vibed sandbox calls once keys are active. Until then say plainly: policy engine and demo run in sandbox/mock mode, adapter ready for Vibed sandbox keys.]

Built solo in Indonesia during the hackathon, AI-assisted. Repo: https://github.com/Mrgon134/ai-security-projects/tree/main/kartuagen
Live demo: [URL]
Video: [URL]

## Checklist before submit
- [ ] Live demo URL opens without login, labelled sandbox/mock honestly
- [ ] Repo kartuagen/ public, README matches demo
- [ ] Sandbox integration claim matches evidence (no claim without a real sandbox call)
- [ ] Note pasted, AI-assisted disclosed, no token launch claim
- [ ] Screenshot confirmation, verify KartuAgen appears in Submitted Projects
- [ ] X post from @MrGon134 sharing demo for legitimate Community Choice votes, no fake engagement
- [ ] Fresh Solana receive-only wallet ready for possible SOL payout, main wallet never signed
