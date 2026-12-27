# 🛰️ OrbitGuard — an AI-agent payment firewall on Stellar

**The agent proposes. OrbitGuard decides. Only then does money move.**

AI agents are starting to pay for APIs, data and compute on their own — and
Stellar is built for exactly that kind of fast, cheap payment. But an agent
that holds a wallet key is one prompt injection away from paying an
attacker. OrbitGuard sits between the agent and the wallet: the agent can
*propose* a payment, but a deterministic policy engine must approve it
before a local signer touches Stellar.

## Demo

🎬 **[60-second demo video](docs/demo.mp4)** — real captured
`demo-live` run on Stellar testnet: three malicious agent proposals
blocked, one legit invoice payment executed, replay blocked, audit
chain verified. Poster frame: [`docs/demo-poster.png`](docs/demo-poster.png).

Web UI (evaluate-only, cannot sign) — same policy engine, dry run:

| Payee-swap attack → BLOCKED | Legit invoice → APPROVED |
|---|---|
| ![Web UI blocking a payee-swap proposal](docs/ui-blocked.png) | ![Web UI approving a legit invoice payment](docs/ui-approved.png) |

## What it checks (all rules, every time)

1. **Allowlist** — destination must be a pre-approved vendor account.
2. **Invoice binding** — destination and amount must match a human/billing
   issued invoice exactly (kills payee-swap prompt injection and amount
   inflation).
3. **Memo-hash binding** — the transaction's `MEMO_HASH` is the SHA-256 of
   the canonical invoice, so anyone can verify on Horizon exactly which
   invoice a payment settled.
4. **Per-transaction cap** and **daily cap** + max transactions/day,
   accounted from the audit log.
5. **Replay protection** — an invoice hash that already paid can never
   pay again.
6. **Expiry + asset allowlist** (native XLM in this version).

Every decision — approved *or blocked*, with every failed rule listed — is
appended to a **hash-chained audit log**; editing history breaks the chain.

## Verified on Stellar testnet

A real policy-approved payment executed during development
(2026-12-27, Stellar **testnet**):

| | |
|---|---|
| Tx hash | `48b6a0c876e2cb5230132e8bc27ada5dfbb9156c08e21fb3fb80f18745af4d75` |
| Explorer | https://stellar.expert/explorer/testnet/tx/48b6a0c876e2cb5230132e8bc27ada5dfbb9156c08e21fb3fb80f18745af4d75 |
| Ledger | 6472132, successful |
| Payment | 2.5 XLM, `GDLQBI7I…ZELI2` → `GAC3EULO…OXHRG` (allowlisted vendor) |
| Memo | type `hash`, value = SHA-256 of invoice `INV-20261227151154` (`83c8252f…05354`) |

In the same run, three malicious agent proposals were **blocked** before
signing (payee swap to an attacker account, 50 XLM amount inflation,
dropped memo binding) and a **replay** of the paid invoice was blocked
afterwards. Full log: [`docs/demo-audit-log.jsonl`](docs/demo-audit-log.jsonl).

## On-chain enforcement: Soroban policy contract

The same policy also runs **on-chain with custody** ([`soroban/`](soroban/),
Rust, soroban-sdk 30.1.0, 4 unit tests). The contract holds the payment
token (native XLM SAC), so a violating payment cannot execute at all.
Anyone may call `pay` — the worst a caller can do is trigger the exact
registered payment to the exact allowlisted vendor, once. No withdrawal
path.

Live on Stellar **testnet** (2026-12-27):

| | |
|---|---|
| Contract ID | `CDHW6RNU5WFJSWF6KCWXIOU4KI7EWRBQFHRRZSR4X76FD3KUQ235YIQN` |
| Explorer | https://stellar.expert/explorer/testnet/contract/CDHW6RNU5WFJSWF6KCWXIOU4KI7EWRBQFHRRZSR4X76FD3KUQ235YIQN |
| Policy | allowlist + 10 XLM per-tx cap + invoice-hash binding + replay burn |
| Legit pay tx | `cbd9688c7372869d96a9b12b59913d7f5f925f0088527b5d93e59412cbbd8aef` — 2.5 XLM contract → vendor, ledger 6472549 |
| Blocked live | payee-swap (`NotAllowlisted`), 50 XLM inflation (`OverCap`), replay (`AlreadyPaid`) — all reverted in simulation |

Full tx table + build instructions: [`soroban/README.md`](soroban/README.md).

## Run it (judges: one command)

Requires Python 3.10+ and internet (friendbot + Horizon testnet).

```bash
git clone <this repo> && cd stellar-orbitguard
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

# End-to-end demo: creates throwaway TESTNET accounts (secret stored
# outside the repo, mode 600), funds them via friendbot, blocks 3 bad
# proposals, executes 1 approved payment, blocks the replay.
.venv/bin/python -m orbitguard demo-live

# Tests (9 unit tests, no network)
.venv/bin/python -m unittest discover -s tests -v

# Dry-run a request against a policy
.venv/bin/python -m orbitguard check \
  --policy policy.example.json --request request.example.json

# Verify + print the audit log
.venv/bin/python -m orbitguard audit

# Web UI (evaluate + audit only — it deliberately cannot sign)
.venv/bin/python -m orbitguard serve --port 8765   # http://127.0.0.1:8765
```

No environment variables or secrets are needed. `ORBITGUARD_SECRET_FILE`
can override where the throwaway testnet keys live
(default `~/.local/share/orbitguard/testnet-keys.json`, mode 600, never in
the repo). Re-running `demo-live` reuses those testnet accounts and pays a
fresh invoice each time.

## Architecture

```mermaid
flowchart LR
    subgraph untrusted["Untrusted"]
        A["AI agent<br/>proposes payment<br/>(destination, amount, invoice)"]
    end
    subgraph trusted["OrbitGuard — trusted, local"]
        P["policy.py<br/>allowlist · caps · invoice binding<br/>memo-hash · replay · expiry"]
        S["stellar_client.py<br/>local signer<br/>Stellar TESTNET only"]
        L["audit.py<br/>hash-chained JSONL log<br/>(every decision)"]
        W["web.py<br/>evaluate/audit UI<br/>cannot sign"]
    end
    A -->|"proposal"| P
    P -->|"APPROVED"| S
    P -->|"BLOCKED + reasons"| L
    S -->|"tx hash, MEMO_HASH = invoice SHA-256"| H["Horizon testnet<br/>anyone can verify"]
    S --> L
    W -.->|"dry-run evaluate"| P
    W -.->|"read"| L
```

The trust boundary is the point: the agent never holds a key, the
browser never signs, and the only component that can move money is the
local signer acting on a policy-approved, invoice-bound request.

- `orbitguard/policy.py` — pure, dependency-free policy engine.
- `orbitguard/audit.py` — hash-chained append-only log; also the source
  of truth for daily-cap accounting and replay protection.
- `orbitguard/stellar_client.py` — testnet execution. **Mainnet is refused
  by construction**: Horizon URL and network passphrase are hard-coded to
  testnet; there is no code path that accepts a mainnet passphrase.
  Submit timeouts are handled by polling Horizon for the pre-known tx
  hash instead of blindly retrying (which could double-pay).
- `orbitguard/cli.py` / `web.py` — CLI and stdlib-only web UI.
- Only dependency: `stellar-sdk`. Everything else is Python stdlib.

## Threat model

| Threat | Example | OrbitGuard control | Evidence |
|---|---|---|---|
| Prompt-injection payee swap | Agent is tricked into paying an attacker account instead of the vendor | Invoice binding (destination must equal invoice payee) + allowlist | Blocked in demo run + [`docs/ui-blocked.png`](docs/ui-blocked.png) |
| Amount inflation | Agent pays 50 XLM on a 2.5 XLM invoice | Exact invoice-amount match, per-tx cap, daily cap | Blocked in demo run (all three rules fired) |
| Unbound / deniable payment | Payment with no link to what it settled | `MEMO_HASH` = SHA-256 of canonical invoice, verifiable on Horizon | Memo verified in demo run; dropping it is blocked |
| Replay / double-pay | Same invoice submitted twice (agent retry, attacker resubmit) | Paid-invoice-hash set from audit log; submit timeouts poll Horizon by pre-known tx hash instead of blind retry | Replay blocked in demo run |
| Runaway agent spending | Loop of small payments draining the wallet | Daily cap + max tx/day, accounted from the audit log | `test_daily_cap_blocked` |
| Expired / stale invoice | Paying an old invoice at old terms | Expiry check | `test_expired_invoice_blocked` |
| Audit tampering | Editing history to hide a payment | Hash-chained append-only log; any edit breaks verification | `test_chain_verify_and_tamper_detection` |
| Browser compromise | XSS / malicious page tries to sign | Web UI is evaluate-only; no signing surface in the browser | `web.py` by construction |

Out of scope (honest): a compromised local signer host, forged invoices
from a trusted issuer (invoice signatures are roadmap), and mainnet
asset risk (testnet/native XLM only in this version).

## For judges — criteria mapping

| Criterion | Points | Evidence |
|---|---|---|
| Working product | 30 | Real testnet payment executed + Horizon-verified (tx table above); Soroban policy contract live with custody + legit/blocked invocations; one-command repro `python -m orbitguard demo-live`; [demo video](docs/demo.mp4); UI screenshots above; 9/9 Python + 4/4 Rust tests |
| Innovation | 25 | Deterministic policy firewall between agent and wallet (agent proposes, policy decides), enforced both off-chain and on-chain with custody; invoice-hash `MEMO_HASH` binding makes every payment publicly auditable to its invoice; hash-chained decision log covers blocked attempts too |
| Market fit | 25 | Agent payments (API credits, x402-style pay-per-call, agent-to-agent) need budgets-with-rules, not hot wallets; allowlist/caps/audit are exactly what a finance team asks for |
| Code quality | 20 | Small pure policy engine, stdlib + one dependency (`stellar-sdk`), tests for every rule incl. tamper detection, CI workflow (`.github/workflows/tests.yml`, activates when this folder is a repo root), honest limitations below |

## Who is this for?

Teams letting agents spend: API-credit top-ups, data purchases, x402-style
pay-per-call services, agent-to-agent payments on Stellar. The alternative
today is giving the agent a funded hot wallet and hoping the prompt holds.
OrbitGuard gives the agent a *budget with rules* instead of a key — and an
audit trail a finance team can actually read.

## Honest limitations

- **Testnet only, native XLM only.** No USDC/other assets, no mainnet
  mode (by design for this version). The Soroban contract enforces
  allowlist/cap/invoice/replay on-chain; daily cap + expiry remain in
  the off-chain engine.
- The off-chain signer is a local key file (mode 600) and the contract
  admin is a single throwaway testnet key. Production would use a
  hardware signer, multisig thresholds, or a smart-account policy.
- Policy/invoice authenticity is assumed: invoices must come from a
  trusted issuer; OrbitGuard does not yet verify invoice signatures.
- Single-process, file-based audit log; no multi-agent tenancy, no
  approval workflow for over-cap payments (they are simply blocked).
- The web UI is a local demo surface, not a hosted multi-user product.

## Roadmap

Invoice issuer signatures → USDC support → daily cap + expiry in the
Soroban contract, smart-account delegation → human-approval queue for
over-cap requests → x402 payment-gateway adapter.

## License

MIT. Built during the Stellar Hacks: Full Orbit submission period
(Dec 14–29, 2026). AI assistance was used in development; all on-chain
evidence above is real and independently verifiable on Horizon testnet.
