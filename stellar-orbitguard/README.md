# 🛰️ OrbitGuard — an AI-agent payment firewall on Stellar

**The agent proposes. OrbitGuard decides. Only then does money move.**

AI agents are starting to pay for APIs, data and compute on their own — and
Stellar is built for exactly that kind of fast, cheap payment. But an agent
that holds a wallet key is one prompt injection away from paying an
attacker. OrbitGuard sits between the agent and the wallet: the agent can
*propose* a payment, but a deterministic policy engine must approve it
before a local signer touches Stellar.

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
| Tx hash | `4e33356030e49a5dcb251b6f93549e3fc731d058b39a79db640178e0a52b577e` |
| Explorer | https://stellar.expert/explorer/testnet/tx/4e33356030e49a5dcb251b6f93549e3fc731d058b39a79db640178e0a52b577e |
| Ledger | 6471932, successful |
| Payment | 2.5 XLM, `GDLQBI7I…ZELI2` → `GAC3EULO…OXHRG` (allowlisted vendor) |
| Memo | type `hash`, value = SHA-256 of invoice `INV-20261227145516` (`f65c9653…8586e`) |

In the same run, three malicious agent proposals were **blocked** before
signing (payee swap to an attacker account, 50 XLM amount inflation,
dropped memo binding) and a **replay** of the paid invoice was blocked
afterwards. Full log: [`docs/demo-audit-log.jsonl`](docs/demo-audit-log.jsonl).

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

```
 AI agent (untrusted)                OrbitGuard (trusted, local)
 ────────────────────                ────────────────────────────
 proposes payment  ───────────────►  policy.py   allowlist · caps ·
 (destination, amount,               invoice binding · replay · expiry
  invoice, memo hash)                     │ approve          │ block
                                          ▼                  ▼
                                     stellar_client.py   audit.py
                                     signs + submits     hash-chained
                                     Stellar TESTNET     JSONL log
                                     MEMO_HASH=invoice   (both outcomes)
                                     hash
 web.py: evaluate/audit UI only — no signing surface in the browser.
```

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

## Who is this for?

Teams letting agents spend: API-credit top-ups, data purchases, x402-style
pay-per-call services, agent-to-agent payments on Stellar. The alternative
today is giving the agent a funded hot wallet and hoping the prompt holds.
OrbitGuard gives the agent a *budget with rules* instead of a key — and an
audit trail a finance team can actually read.

## Honest limitations

- **Testnet only, native XLM only.** No USDC/other assets, no Soroban
  contract, no mainnet mode (by design for this version).
- The signer is a local key file (mode 600). Production would use a
  hardware signer, multisig thresholds, or a smart-account policy.
- Policy/invoice authenticity is assumed: invoices must come from a
  trusted issuer; OrbitGuard does not yet verify invoice signatures.
- Single-process, file-based audit log; no multi-agent tenancy, no
  approval workflow for over-cap payments (they are simply blocked).
- The web UI is a local demo surface, not a hosted multi-user product.

## Roadmap

Invoice issuer signatures → USDC support → Soroban policy contract /
smart-account delegation so enforcement is on-chain → human-approval
queue for over-cap requests → x402 payment-gateway adapter.

## License

MIT. Built during the Stellar Hacks: Full Orbit submission period
(Dec 14–29, 2026). AI assistance was used in development; all on-chain
evidence above is real and independently verifiable on Horizon testnet.
