"""Bounty-scout agent: v1 (buggy) vs v2 (fixed), Sentry Agent Tracing.

No network, no keys. Mock model/tool so runs are reproducible; token
accounting is explicit in the mock (input = 40 + 12 per listing ranked,
output = 25). Set SENTRY_DSN to send real Agent Tracing spans to Sentry;
without it the agent still runs and prints JSON metrics.

Usage:
    pip install "sentry-sdk>=3,<4"
    SENTRY_DSN=<your dsn> python3 agent.py            # v1 then v2
    SENTRY_DSN=<your dsn> python3 agent.py --failure  # broken tool call
"""
import json
import os
import sys
import time
from contextlib import nullcontext

try:
    import sentry_sdk
except ImportError:  # agent still runs; traces just are not sent
    sentry_sdk = None

MODEL = "mock-ranker-1"
LISTINGS = [{"id": i, "title": f"task-{i}", "reward": i % 7} for i in range(30)]
calls = {"tool": 0, "input_tokens": 0, "output_tokens": 0, "failures": 0}


def _span(name, op, attributes):
    if sentry_sdk is None:
        return nullcontext()
    return sentry_sdk.start_span(
        name=name, attributes={"sentry.op": op, **attributes})


def tool_fetch(page):
    """Tool: fetch one page of 10 listings. Page 99 does not exist."""
    with _span("execute_tool fetch_listings", "gen_ai.execute_tool", {
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": "fetch_listings",
        "gen_ai.tool.call.arguments": json.dumps({"page": page}),
    }) as span:
        calls["tool"] += 1
        time.sleep(0.001)
        if page > 2:
            calls["failures"] += 1
            err = ValueError(f"page {page} out of range")
            if span is not None and hasattr(span, "set_attribute"):
                if hasattr(span, "set_status"):
                    span.set_status("internal_error")
                span.set_attribute("error.type", type(err).__name__)
            raise err
        result = LISTINGS[page * 10:(page + 1) * 10]
        if span is not None and hasattr(span, "set_attribute"):
            span.set_attribute(
                "gen_ai.tool.call.result",
                json.dumps({"count": len(result)}))
        return result


def model_rank(items):
    """Model call: rank listings, return top 5. Mock token accounting."""
    input_tokens = 40 + 12 * len(items)
    output_tokens = 25
    with _span(f"chat {MODEL}", "gen_ai.chat", {
        "gen_ai.operation.name": "chat",
        "gen_ai.provider.name": "mock",
        "gen_ai.request.model": MODEL,
        "gen_ai.agent.name": "Bounty Scout",
    }) as span:
        top = sorted(items, key=lambda x: -x["reward"])[:5]
        calls["input_tokens"] += input_tokens
        calls["output_tokens"] += output_tokens
        if span is not None and hasattr(span, "set_attribute"):
            span.set_attribute("gen_ai.response.model", MODEL)
            span.set_attribute("gen_ai.usage.input_tokens", input_tokens)
            span.set_attribute("gen_ai.usage.output_tokens", output_tokens)
            span.set_attribute("gen_ai.usage.total_tokens",
                               input_tokens + output_tokens)
        return top


def run(version):
    calls.update(tool=0, input_tokens=0, output_tokens=0, failures=0)
    t0 = time.time()
    seen = {}
    with _span("invoke_agent Bounty Scout", "gen_ai.invoke_agent", {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": "Bounty Scout",
        "agent.version": version,
    }):
        if version == 1:  # BUG: refetch all pages per candidate, no dedupe
            for _ in range(30):
                for p in range(3):
                    for it in tool_fetch(p):
                        seen[it["id"]] = it
        else:             # FIX: fetch each page once, dedupe by id
            for p in range(3):
                for it in tool_fetch(p):
                    seen.setdefault(it["id"], it)
        top = model_rank(list(seen.values()))
    return {"version": version, "tool_calls": calls["tool"],
            "input_tokens": calls["input_tokens"],
            "output_tokens": calls["output_tokens"],
            "total_tokens": calls["input_tokens"] + calls["output_tokens"],
            "failures": calls["failures"], "unique": len(seen),
            "top": [t["id"] for t in top],
            "ms": round((time.time() - t0) * 1000, 1)}


def run_failure():
    """Broken tool call: v1 retries a dead page 5 times, v2 stops at once."""
    results = []
    for version, max_retries in ((1, 5), (2, 1)):
        calls.update(tool=0, input_tokens=0, output_tokens=0, failures=0)
        t0 = time.time()
        with _span("invoke_agent Bounty Scout", "gen_ai.invoke_agent", {
            "gen_ai.operation.name": "invoke_agent",
            "gen_ai.agent.name": "Bounty Scout",
            "agent.version": version, "scenario": "broken-tool",
        }):
            for _ in range(max_retries):
                try:
                    tool_fetch(99)
                except ValueError:
                    continue
        results.append({"version": version, "scenario": "broken-tool",
                        "tool_calls": calls["tool"],
                        "failures": calls["failures"],
                        "ms": round((time.time() - t0) * 1000, 1)})
    return results


if __name__ == "__main__":
    if sentry_sdk is not None and os.environ.get("SENTRY_DSN"):
        sentry_sdk.init(
            dsn=os.environ["SENTRY_DSN"], traces_sample_rate=1.0,
            environment="bounty-scout-demo", release="bounty-scout@1.0.0",
            auto_enabling_integrations=False)
        if hasattr(sentry_sdk, "ai"):
            sentry_sdk.ai.set_conversation_id("bounty-scout-demo")
    if "--failure" in sys.argv:
        for r in run_failure():
            print(json.dumps(r))
    else:
        for v in (1, 2):
            print(json.dumps(run(v)))
    if sentry_sdk is not None:
        sentry_sdk.flush(timeout=5)
