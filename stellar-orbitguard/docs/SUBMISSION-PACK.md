# DoraHacks submission pack — Stellar Hacks: Full Orbit

Deadline: **2026-12-29 20:00 UTC** (2026-12-30 03:00 WIB). DoraHacks countdown is official clock.
Rules checked 2026-12-27 at https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules
- Indonesia is NOT in the excluded list (Cuba, Iran, North Korea, Syria,
  Russian-controlled Ukraine, comprehensive US sanctions). 18+ required.
- No AI-use disclosure clause in the official rules; README discloses anyway.
- Requirements: public repo + clear README; runs on Stellar testnet/mainnet
  with contract IDs or tx hashes; run instructions. Demo video optional.
- Judging: Working product 30, Innovation 25, Market fit 25, Code quality 20.
  Judges clone, build, run, and check on-chain references.
- Prizes top 10 in XLM: $3,000 / 2,000 / 1,250 / 1,000 / 750 / 400x5.
- Winner payee only: Didit ID + selfie, W-8BEN, within 14 days of notice.
  Prize sent to a Stellar account the payee controls (test payment possible).

## Title
OrbitGuard — AI-Agent Payment Firewall on Stellar

## One-liner
The agent proposes, OrbitGuard decides: a policy firewall (allowlist, caps,
invoice-hash binding, replay protection) between an AI agent and a Stellar
wallet, with a hash-chained audit log and real testnet execution.

## Description (paste-ready)
AI agents are starting to pay for APIs, data and compute on their own, and
Stellar is built for fast, cheap payments. But an agent holding a wallet
key is one prompt injection away from paying an attacker. OrbitGuard sits
between the agent and the wallet: the agent proposes a payment, and a
deterministic policy engine must approve it before a local signer touches
Stellar.

Checks on every proposal: destination allowlist; exact invoice binding
(payee + amount must match a billing-issued invoice, killing payee-swap
injection and amount inflation); memo-hash binding (the transaction
MEMO_HASH is the SHA-256 of the invoice, verifiable on Horizon);
per-transaction and daily caps; replay protection; invoice expiry; asset
allowlist. Every decision, approved or blocked with all failed rules, goes
into a hash-chained audit log.

Verified live on Stellar testnet: tx
48b6a0c876e2cb5230132e8bc27ada5dfbb9156c08e21fb3fb80f18745af4d75
(2.5 XLM to the allowlisted vendor, memo hash = invoice hash, ledger
6471932). In the same run three malicious proposals were blocked before
signing and a replay of the paid invoice was blocked after. Judges can
reproduce everything with one command: python -m orbitguard demo-live
(creates throwaway testnet accounts, funds via friendbot, no secrets or
env vars needed). 9 unit tests pass offline. The web UI can evaluate and
audit but deliberately cannot sign.

Update 2026-12-27 evening: on-chain enforcement is now live. Soroban
policy contract CDHW6RNU5WFJSWF6KCWXIOU4KI7EWRBQFHRRZSR4X76FD3KUQ235YIQN
(testnet) holds custody of the payment token and enforces allowlist +
10 XLM per-tx cap + invoice-hash binding + replay burn. Legit 2.5 XLM
pay tx cbd9688c7372869d96a9b12b59913d7f5f925f0088527b5d93e59412cbbd8aef;
payee-swap, 50 XLM inflation and replay all reverted live. 4 Rust tests
pass; source in soroban/.

Honest scope: testnet + native XLM only, local key-file signer,
single-key contract admin, invoice signatures are a roadmap item,
stated plainly in the README.

## Tracks / tags
AI Agents, Payments, Developer Tools, Security (pick closest available on
the BUIDL form; theme is open, no required track).

## Links to fill on BUIDL form
- GitHub repo: <PUBLIC REPO URL — see repo plan below>
- Demo / live link: optional; README run instructions + tx hash suffice.
  (Optional boost: 60-90s screen recording of demo-live + web UI.)
- Tx hash: 48b6a0c876e2cb5230132e8bc27ada5dfbb9156c08e21fb3fb80f18745af4d75
- Explorer: https://stellar.expert/explorer/testnet/tx/48b6a0c876e2cb5230132e8bc27ada5dfbb9156c08e21fb3fb80f18745af4d75

## Demo video (done: docs/demo.mp4) — script it follows
1. `python -m orbitguard demo-live` — point at 3 BLOCKED lines (payee
   swap, 50 XLM inflation, dropped memo binding).
2. APPROVED line + tx hash; open explorer link, show memo hash.
3. Replay BLOCKED line; audit chain ok.
4. Web UI: evaluate attacker destination -> BLOCKED with reasons;
   audit table shows the 5 entries.

## Repo plan (NOT yet published)
GitHub connector cannot create repositories. Two routes:
A. Preferred: bowo creates empty public repo `Mrgon134/stellar-orbitguard`
   (one click, no README/gitignore), grants Muse access if prompted;
   Muse pushes this folder as repo root. Cleanest for judges
   (clone -> run), and "only work in submission period" is obvious.
B. Fallback: subfolder `stellar-orbitguard/` inside existing public
   `Mrgon134/ai-security-projects`. Works, but judges clone a bigger repo
   and must cd into the subfolder; README paths still fine.
Either way: verify no secrets in tree (keys live outside repo, audit log
contains only public keys/hashes), then submit BUIDL before deadline.
DoraHacks account: register/sign in as bowo (his step if no account yet).

## Pre-submit checklist
- [ ] Public repo live, README renders, clone-and-run tested from scratch
- [ ] BUIDL created on DoraHacks with title/description/tags/links above
- [ ] Submitted before 2026-12-29 20:00 UTC (aim >= 6h early)
- [ ] If winner notice arrives: payee Didit ID+selfie + W-8BEN within 14
      days; provide Stellar address bowo controls (NOT the testnet demo
      account, NOT an exchange address without correct memo)
