# MCP Permission Proxy

Least-privilege enforcement between an AI agent (MCP client) and MCP
tool servers. The model proposes tool calls; the proxy decides.

## Controls

- **Deny-by-default**: unknown tools and missing scopes are refused.
  A prompt injection cannot grant a scope the principal does not hold.
- **Argument constraints**, checked before dispatch:
  - filesystem paths resolved and confined to allowlisted prefixes
    (`/workspace/public/../../etc/passwd` and prefix-sibling tricks fail)
  - URLs: http(s) only, domain allowlist (suffix tricks fail),
    private/loopback/link-local IPs and cloud metadata hosts blocked (SSRF)
  - payments: amount cap; over-cap routes to human approval, never silent
  - email: recipient-domain allowlist (exfiltration to attacker domains fails)
  - SQL: single read-only `SELECT` only
  - shell: command allowlist, metacharacters blocked
- **Human-in-the-loop**: high-risk tools and over-cap amounts return
  `needs_approval`; the handler never runs without an approval callback.
- **Circuit breaker**: per-principal rate limit stops runaway loops.
- **Audit hook**: every decision (allow/deny/approval) is emitted for
  the tamper-evident audit logger.
- MCP `tools/call` JSON-RPC envelope handling included.

## Attack demo

`python3 demo_attack.py` — a manipulated agent tries path traversal,
metadata SSRF, an unscoped payment, an over-cap payment, email
exfiltration, shell injection, and SQL destruction; one legitimate
call succeeds.

## Limitations

Policy quality is on you: broad allowlists stay broad. Production use
also needs DNS-resolution-time SSRF checks (rebinding), per-tool schema
validation, and approval UX that shows exact arguments.
