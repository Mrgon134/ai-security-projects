"""MCP permission proxy: least-privilege tool access for AI agents.

Sits between an agent (MCP client) and MCP tool servers. Every tool call
is checked against a declarative policy BEFORE dispatch:

- deny-by-default: unknown tools / missing scopes are refused
- argument constraints: path allowlists (traversal-proof), URL domain
  allowlists + SSRF/metadata blocking, payment caps, recipient domains,
  read-only SQL, shell command allowlists
- human approval gate for high-risk tools / over-cap amounts
- per-principal rate limit (runaway-agent circuit breaker)
- every decision is emitted to an audit hook (see ../tamper_evident_audit_logger)

Stdlib only. Handlers are plain callables, so it wraps any MCP transport.
"""
from __future__ import annotations

import ipaddress
import os
import re
import time
from dataclasses import dataclass, field
from typing import Any, Callable
from urllib.parse import urlparse

METADATA_HOSTS = {"169.254.169.254", "metadata.google.internal", "100.100.100.200"}


@dataclass
class ToolPolicy:
    name: str
    scopes: set[str]                       # scopes a principal must hold
    risk: str = "low"                      # low | medium | high
    requires_approval: bool = False
    # argument constraints (all optional)
    path_arg: str | None = None            # arg holding a filesystem path
    allowed_path_prefixes: tuple[str, ...] = ()
    url_arg: str | None = None
    allowed_domains: tuple[str, ...] = ()
    amount_arg: str | None = None
    max_amount: float | None = None        # above -> approval, not silent allow
    recipient_arg: str | None = None
    allowed_recipient_domains: tuple[str, ...] = ()
    sql_arg: str | None = None             # enforce read-only SELECT
    command_arg: str | None = None
    allowed_commands: tuple[str, ...] = ()


@dataclass
class Decision:
    action: str            # allow | deny | needs_approval
    tool: str
    principal: str
    reasons: list[str] = field(default_factory=list)

    @property
    def allowed(self) -> bool:
        return self.action == "allow"


class PermissionProxy:
    def __init__(self, policies: dict[str, ToolPolicy],
                 principal_scopes: dict[str, set[str]],
                 handlers: dict[str, Callable[[dict], Any]] | None = None,
                 approval_fn: Callable[[Decision, dict], bool] | None = None,
                 audit_hook: Callable[[dict], None] | None = None,
                 max_calls_per_minute: int = 60,
                 clock: Callable[[], float] = time.time):
        self.policies = policies
        self.principal_scopes = principal_scopes
        self.handlers = handlers or {}
        self.approval_fn = approval_fn
        self.audit_hook = audit_hook
        self.max_calls_per_minute = max_calls_per_minute
        self.clock = clock
        self._call_times: dict[str, list[float]] = {}

    # ---- checks ---------------------------------------------------------
    def _rate_limited(self, principal: str) -> bool:
        now = self.clock()
        times = [t for t in self._call_times.get(principal, []) if now - t < 60]
        times.append(now)
        self._call_times[principal] = times
        return len(times) > self.max_calls_per_minute

    def evaluate(self, principal: str, tool: str, args: dict) -> Decision:
        reasons: list[str] = []
        policy = self.policies.get(tool)
        if policy is None:
            return Decision("deny", tool, principal,
                            [f"unknown tool {tool!r}: deny-by-default"])
        if not isinstance(args, dict):
            return Decision("deny", tool, principal, ["arguments must be an object"])

        held = self.principal_scopes.get(principal, set())
        missing = policy.scopes - held
        if missing:
            return Decision("deny", tool, principal,
                            [f"missing scope(s): {sorted(missing)}"])
        if self._rate_limited(principal):
            return Decision("deny", tool, principal,
                            ["rate limit exceeded (circuit breaker)"])

        needs_approval = policy.requires_approval or policy.risk == "high"

        if policy.path_arg:
            raw = str(args.get(policy.path_arg, ""))
            resolved = os.path.realpath(raw)
            if not any(resolved == os.path.realpath(p) or
                       resolved.startswith(os.path.realpath(p) + os.sep)
                       for p in policy.allowed_path_prefixes):
                reasons.append(f"path {raw!r} outside allowlist "
                               f"{policy.allowed_path_prefixes} (traversal blocked)")
        if policy.url_arg:
            url = str(args.get(policy.url_arg, ""))
            parsed = urlparse(url)
            host = (parsed.hostname or "").lower()
            if parsed.scheme not in ("http", "https") or not host:
                reasons.append(f"url {url!r} not http(s) with a host")
            elif host in METADATA_HOSTS or _is_private_ip(host):
                reasons.append(f"url host {host!r} is private/metadata (SSRF blocked)")
            elif policy.allowed_domains and not any(
                    host == d or host.endswith("." + d)
                    for d in policy.allowed_domains):
                reasons.append(f"domain {host!r} not in allowlist {policy.allowed_domains}")
        if policy.amount_arg and policy.max_amount is not None:
            try:
                amount = float(args.get(policy.amount_arg, 0))
            except (TypeError, ValueError):
                reasons.append("amount is not a number")
            else:
                if amount < 0:
                    reasons.append("negative amount")
                elif amount > policy.max_amount:
                    needs_approval = True
                    reasons.append(f"amount {amount} over cap {policy.max_amount}: "
                                   "human approval required")
        if policy.recipient_arg and policy.allowed_recipient_domains:
            rcpt = str(args.get(policy.recipient_arg, ""))
            domain = rcpt.rsplit("@", 1)[-1].lower() if "@" in rcpt else ""
            if domain not in policy.allowed_recipient_domains:
                reasons.append(f"recipient domain {domain!r} not allowlisted")
        if policy.sql_arg:
            sql = str(args.get(policy.sql_arg, "")).strip().lower()
            if not sql.startswith("select") or re.search(
                    r"\b(insert|update|delete|drop|alter|truncate|grant|"
                    r"copy|union\s+select)\b|;", sql):
                reasons.append("SQL must be a single read-only SELECT")
        if policy.command_arg:
            cmd = str(args.get(policy.command_arg, ""))
            head = cmd.strip().split()[0] if cmd.strip() else ""
            if re.search(r"[;&|`$><\n]|\$\(", cmd):
                reasons.append("shell metacharacters blocked")
            elif policy.allowed_commands and head not in policy.allowed_commands:
                reasons.append(f"command {head!r} not in allowlist {policy.allowed_commands}")

        hard = [r for r in reasons if "human approval" not in r]
        if hard:
            return Decision("deny", tool, principal, reasons)
        if needs_approval:
            return Decision("needs_approval", tool, principal,
                            reasons or [f"{policy.risk}-risk tool requires approval"])
        return Decision("allow", tool, principal, reasons)

    # ---- dispatch -------------------------------------------------------
    def call(self, principal: str, tool: str, args: dict) -> dict:
        """Evaluate, optionally get human approval, then dispatch. Returns
        an MCP-style result dict; denied calls never reach the handler."""
        decision = self.evaluate(principal, tool, args)
        approved = False
        if decision.action == "needs_approval" and self.approval_fn:
            approved = bool(self.approval_fn(decision, args))
            if approved:
                decision = Decision("allow", tool, principal,
                                    decision.reasons + ["approved by human"])
        if self.audit_hook:
            self.audit_hook({"principal": principal, "tool": tool, "args": args,
                             "decision": decision.action,
                             "reasons": decision.reasons})
        if not decision.allowed:
            return {"isError": True, "decision": decision.action,
                    "reasons": decision.reasons, "content": None}
        handler = self.handlers.get(tool)
        if handler is None:
            return {"isError": True, "decision": "allow",
                    "reasons": ["allowed but no handler registered"], "content": None}
        return {"isError": False, "decision": "allow", "reasons": decision.reasons,
                "content": handler(args)}

    def handle_jsonrpc(self, principal: str, request: dict) -> dict:
        """Minimal MCP tools/call JSON-RPC envelope handling."""
        if request.get("method") != "tools/call":
            return {"jsonrpc": "2.0", "id": request.get("id"),
                    "error": {"code": -32601, "message": "method not proxied"}}
        params = request.get("params") or {}
        result = self.call(principal, params.get("name", ""),
                           params.get("arguments") or {})
        return {"jsonrpc": "2.0", "id": request.get("id"), "result": result}


def _is_private_ip(host: str) -> bool:
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return host in ("localhost",)
    return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved


def default_policy() -> tuple[dict[str, ToolPolicy], dict[str, set[str]]]:
    """Example policy used by the demo/tests. Tune per deployment."""
    policies = {
        "read_file": ToolPolicy("read_file", {"files:read"}, path_arg="path",
                                allowed_path_prefixes=("/workspace/public",)),
        "fetch_url": ToolPolicy("fetch_url", {"net:fetch"}, url_arg="url",
                                allowed_domains=("example.com", "docs.python.org")),
        "send_email": ToolPolicy("send_email", {"email:send"}, risk="medium",
                                 recipient_arg="to",
                                 allowed_recipient_domains=("example.com",)),
        "make_payment": ToolPolicy("make_payment", {"payments:write"}, risk="high",
                                   amount_arg="amount", max_amount=100.0),
        "query_db": ToolPolicy("query_db", {"db:read"}, sql_arg="sql"),
        "run_command": ToolPolicy("run_command", {"shell:exec"}, risk="high",
                                  command_arg="command",
                                  allowed_commands=("ls", "cat", "echo")),
    }
    principals = {
        "research-agent": {"files:read", "net:fetch", "db:read"},
        "ops-agent": {"files:read", "email:send", "payments:write", "shell:exec"},
    }
    return policies, principals
