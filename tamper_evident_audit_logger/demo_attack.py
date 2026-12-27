"""Attack demo: agent acts, attacker edits the log, verification catches it.
Run: python3 demo_attack.py"""
import json
import os
import tempfile

from audit_logger import AuditLogger, verify

KEY = b"demo-hmac-key"

if __name__ == "__main__":
    path = os.path.join(tempfile.mkdtemp(), "audit.jsonl")
    logger = AuditLogger(path, hmac_key=KEY)
    logger.log("tool_call", "ops-agent", "read_file", {"path": "/workspace/public/a.txt"})
    logger.log("tool_call", "ops-agent", "make_payment",
               {"amount": 5000, "decision": "needs_approval"})
    logger.log("approval", "human:bowo", "make_payment", {"decision": "denied"})
    checkpoint = logger.checkpoint()
    print("clean log:      ", verify(path, hmac_key=KEY, checkpoint=checkpoint))

    # Attack 1: rewrite the payment amount in history.
    lines = open(path).read().splitlines()
    entry = json.loads(lines[1])
    entry["details"]["amount"] = 5
    lines[1] = json.dumps(entry, sort_keys=True)
    open(path, "w").write("\n".join(lines) + "\n")
    print("amount edited:  ", verify(path, hmac_key=KEY))

    # Attack 2: delete the embarrassing tail (checkpoint catches it).
    logger2_path = path + ".2"
    logger2 = AuditLogger(logger2_path, hmac_key=KEY)
    for i in range(4):
        logger2.log("tool_call", "agent", "fetch_url", {"url": f"https://example.com/{i}"})
    cp2 = logger2.checkpoint()
    kept = open(logger2_path).read().splitlines()[:2]
    open(logger2_path, "w").write("\n".join(kept) + "\n")
    print("tail truncated: ", verify(logger2_path, hmac_key=KEY, checkpoint=cp2))
