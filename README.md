# AI Security Projects

Three small, dependency-free (Python 3.10+ stdlib only) security controls
for AI agents, each with working code, unit tests, and an attack demo.
Built as a defense-in-depth stack: no single layer is trusted alone.

| Project | Threat it addresses | Core idea |
|---|---|---|
| [prompt_injection_firewall](prompt_injection_firewall/) | Direct + indirect prompt injection (tool output, documents, email) | Normalize evasions (zero-width, homoglyphs, spacing, base64), weighted rules, untrusted sources scored stricter, secret redaction |
| [mcp_permission_proxy](mcp_permission_proxy/) | A manipulated agent abusing its tools | Deny-by-default scopes, argument constraints (path/URL/amount/SQL/shell), SSRF + traversal blocking, human approval gate, rate-limit circuit breaker |
| [tamper_evident_audit_logger](tamper_evident_audit_logger/) | No trustworthy record of what the agent did | Hash-chained (optionally HMAC-signed) append-only JSONL, secret redaction, signed checkpoints detect truncation |

## How they compose

```
untrusted content ──> prompt injection firewall ──> LLM / agent
                                                          │ tool call
                              audit logger <── decision ── MCP permission proxy ──> tool server
                                   │                              │
                                   └── verify() detects edits     └── human approval for high-risk
```

Even if the firewall misses an injection and the model complies, the
proxy still refuses out-of-scope tool calls, and whatever happens is in
a log an attacker cannot quietly rewrite.

## Run

```bash
cd prompt_injection_firewall && python3 demo_attack.py && python3 -m unittest -v
cd ../mcp_permission_proxy && python3 demo_attack.py && python3 -m unittest -v
cd ../tamper_evident_audit_logger && python3 demo_attack.py && python3 -m unittest -v
# or everything:
python3 run_all_tests.py
```

## Honest limitations

- The firewall is heuristic. Novel phrasing will evade it; treat `flag`
  as "route to a human / stricter sandbox", not as proof of safety.
- The proxy enforces the policy you write. A too-broad allowlist is a
  policy bug it cannot see. DNS rebinding needs resolution-time checks
  in a real deployment.
- The audit log proves tampering *after the fact*; it does not prevent
  it. Checkpoints must live outside the log writer's trust boundary,
  and the HMAC key must come from a secret manager, never the repo.

## Resume bullets

- Built a prompt-injection firewall detecting direct/indirect injection
  with evasion normalization (zero-width, homoglyph, base64 payloads)
  and source-aware risk scoring; validated with attack/benign test cases.
- Built an MCP permission proxy enforcing least-privilege scopes and
  argument-level constraints (path traversal, SSRF/metadata, payment
  caps, read-only SQL, shell allowlists) with human-in-the-loop approval
  and a rate-limit circuit breaker.
- Built a tamper-evident, hash-chained audit logger with HMAC
  authentication, secret redaction, and signed checkpoints; tampering,
  deletion, reordering, forgery, and truncation are all detected in tests.
