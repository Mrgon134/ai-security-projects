# AgentShield — Nebius AI Builder Hackathon entry

Secure AI agent gateway: prompt-injection firewall (direct + indirect, stricter
for tool/document/email/web sources), deny-by-default tool authorization with
human approval for high-risk actions, secret redaction, and a tamper-evident
hash-chained audit log. Inference runs **directly on Nebius Token Factory**
(OpenAI-compatible API, `https://api.tokenfactory.nebius.com/v1/`, no
third-party router), satisfying the hackathon technology requirement.

## Run
```bash
python3 agent_shield.py            # mock mode, no key needed
NEBIUS_API_KEY=... python3 agent_shield.py   # live Nebius Token Factory
python3 -m pytest tests/ -q        # or run tests manually
```
Env: `NEBIUS_API_KEY`, `NEBIUS_MODEL` (default `moonshotai/Kimi-K2.6`),
`NEBIUS_BASE_URL`.

## Why
Agents reading untrusted content get hijacked; AgentShield blocks injection
before inference, gates risky tool calls behind approval, and proves afterwards
exactly what the agent did via the audit chain.

Built during the Nebius AI Builder Hackathon submission period (from 18 Dec 2026).
MIT licensed. AI-assisted development, human-reviewed.
