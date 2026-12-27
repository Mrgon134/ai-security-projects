"""Tamper-evident audit logger for AI agent tool calls.

Append-only JSONL log where every entry is hash-chained to the previous
one (SHA-256 over canonical JSON). With an HMAC key, entries and
checkpoints are also authenticated, so an attacker who can edit the file
but does not hold the key cannot forge a valid chain.

Detects: modification, deletion, insertion, and reordering of entries.
Truncation (deleting the tail) is detected against a signed checkpoint:
store checkpoint() output somewhere the log writer cannot rewrite
(e.g. a separate service / WORM storage / a signed commit).

Secrets in arguments are redacted before hashing/writing, so the log
itself does not become a credential leak. Stdlib only.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import time
from dataclasses import dataclass
from typing import Any, Callable

GENESIS = "0" * 64
SECRET_KEY_RE = re.compile(r"(?i)(password|passwd|secret|token|api[_-]?key|"
                           r"authorization|credential|private[_-]?key)")
SECRET_VALUE_RE = re.compile(
    r"(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|"
    r"xox[baprs]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{12,})")


def redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: ("[REDACTED]" if SECRET_KEY_RE.search(str(k)) else redact(v))
                for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v) for v in value]
    if isinstance(value, str):
        return SECRET_VALUE_RE.sub("[REDACTED]", value)
    return value


def _canonical(obj: Any) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False).encode("utf-8")


def _entry_hash(entry_without_hash: dict, key: bytes | None) -> str:
    data = _canonical(entry_without_hash)
    if key:
        return hmac.new(key, data, hashlib.sha256).hexdigest()
    return hashlib.sha256(data).hexdigest()


@dataclass
class VerifyResult:
    ok: bool
    entries: int
    first_bad_seq: int | None = None
    error: str | None = None
    head_hash: str = GENESIS


class AuditLogger:
    def __init__(self, path: str, hmac_key: bytes | None = None,
                 clock: Callable[[], float] = time.time):
        self.path = path
        # Key from env if not passed; never written to the log file.
        if hmac_key is None and os.environ.get("AUDIT_HMAC_KEY"):
            hmac_key = os.environ["AUDIT_HMAC_KEY"].encode()
        self.key = hmac_key
        self.clock = clock
        self._seq, self._head = self._resume()

    def _resume(self) -> tuple[int, str]:
        if not os.path.exists(self.path):
            return 0, GENESIS
        last = None
        with open(self.path, encoding="utf-8") as fh:
            for line in fh:
                if line.strip():
                    last = json.loads(line)
        if last is None:
            return 0, GENESIS
        return int(last["seq"]) + 1, str(last["hash"])

    def log(self, event_type: str, actor: str, action: str,
            details: dict | None = None) -> dict:
        entry = {
            "seq": self._seq,
            "ts": self.clock(),
            "event_type": event_type,
            "actor": actor,
            "action": action,
            "details": redact(details or {}),
            "prev_hash": self._head,
        }
        entry["hash"] = _entry_hash(entry, self.key)
        with open(self.path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, sort_keys=True) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        self._seq += 1
        self._head = entry["hash"]
        return entry

    def checkpoint(self) -> dict:
        """Signed (count, head) snapshot. Store it outside the log's trust
        boundary; verification against it detects tail truncation."""
        body = {"entries": self._seq, "head_hash": self._head}
        body["signature"] = _entry_hash(body, self.key)
        return body


def verify(path: str, hmac_key: bytes | None = None,
           checkpoint: dict | None = None) -> VerifyResult:
    if hmac_key is None and os.environ.get("AUDIT_HMAC_KEY"):
        hmac_key = os.environ["AUDIT_HMAC_KEY"].encode()
    prev, expected_seq, count = GENESIS, 0, 0
    if not os.path.exists(path):
        return VerifyResult(False, 0, 0, "log file missing")
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                return VerifyResult(False, count, expected_seq,
                                    "invalid JSON line", prev)
            if entry.get("seq") != expected_seq:
                return VerifyResult(
                    False, count, expected_seq,
                    f"sequence gap/reorder: expected {expected_seq}, "
                    f"found {entry.get('seq')}", prev)
            if entry.get("prev_hash") != prev:
                return VerifyResult(False, count, expected_seq,
                                    "prev_hash mismatch (deletion/insertion)", prev)
            claimed = entry.get("hash")
            body = {k: v for k, v in entry.items() if k != "hash"}
            if not hmac.compare_digest(str(claimed), _entry_hash(body, hmac_key)):
                return VerifyResult(False, count, expected_seq,
                                    "hash mismatch (entry modified or forged)", prev)
            prev = claimed
            expected_seq += 1
            count += 1
    if checkpoint is not None:
        body = {"entries": checkpoint.get("entries"),
                "head_hash": checkpoint.get("head_hash")}
        if not hmac.compare_digest(str(checkpoint.get("signature")),
                                   _entry_hash(body, hmac_key)):
            return VerifyResult(False, count, None, "checkpoint signature invalid", prev)
        if checkpoint["entries"] != count or checkpoint["head_hash"] != prev:
            return VerifyResult(
                False, count, None,
                f"checkpoint mismatch: log has {count} entries/head {prev[:12]}..., "
                f"checkpoint says {checkpoint['entries']}/"
                f"{str(checkpoint['head_hash'])[:12]}... (truncation?)", prev)
    return VerifyResult(True, count, None, None, prev)
