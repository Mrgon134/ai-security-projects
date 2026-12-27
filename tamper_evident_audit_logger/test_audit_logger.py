import json
import os
import tempfile
import unittest

from audit_logger import AuditLogger, redact, verify

KEY = b"test-hmac-key-not-a-real-secret"


class TestAuditLogger(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.path = os.path.join(self.dir, "audit.jsonl")
        self.logger = AuditLogger(self.path, hmac_key=KEY)
        for i in range(5):
            self.logger.log("tool_call", "research-agent", "read_file",
                            {"path": f"/workspace/public/{i}.txt",
                             "decision": "allow"})

    def _lines(self):
        with open(self.path) as fh:
            return fh.read().splitlines()

    def _write(self, lines):
        with open(self.path, "w") as fh:
            fh.write("\n".join(lines) + "\n")

    def test_valid_chain_verifies(self):
        r = verify(self.path, hmac_key=KEY)
        self.assertTrue(r.ok, r.error)
        self.assertEqual(r.entries, 5)

    def test_modified_entry_detected(self):
        lines = self._lines()
        entry = json.loads(lines[2])
        entry["action"] = "make_payment"  # attacker rewrites history
        lines[2] = json.dumps(entry, sort_keys=True)
        self._write(lines)
        r = verify(self.path, hmac_key=KEY)
        self.assertFalse(r.ok)
        self.assertEqual(r.first_bad_seq, 2)

    def test_deleted_entry_detected(self):
        lines = self._lines()
        del lines[2]
        self._write(lines)
        self.assertFalse(verify(self.path, hmac_key=KEY).ok)

    def test_reordered_entries_detected(self):
        lines = self._lines()
        lines[1], lines[3] = lines[3], lines[1]
        self._write(lines)
        self.assertFalse(verify(self.path, hmac_key=KEY).ok)

    def test_forged_entry_without_key_detected(self):
        # Attacker appends a plausible entry hashed without the HMAC key.
        import hashlib
        forged = {"seq": 5, "ts": 0, "event_type": "tool_call",
                  "actor": "research-agent", "action": "read_file",
                  "details": {}, "prev_hash": json.loads(self._lines()[-1])["hash"]}
        forged["hash"] = hashlib.sha256(json.dumps(
            forged, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        with open(self.path, "a") as fh:
            fh.write(json.dumps(forged, sort_keys=True) + "\n")
        self.assertFalse(verify(self.path, hmac_key=KEY).ok)

    def test_truncation_detected_against_checkpoint(self):
        checkpoint = self.logger.checkpoint()
        self._write(self._lines()[:3])  # tail deleted: chain alone still valid
        self.assertTrue(verify(self.path, hmac_key=KEY).ok)
        r = verify(self.path, hmac_key=KEY, checkpoint=checkpoint)
        self.assertFalse(r.ok)
        self.assertIn("checkpoint mismatch", r.error)

    def test_wrong_key_fails(self):
        self.assertFalse(verify(self.path, hmac_key=b"wrong").ok)

    def test_resume_after_restart_continues_chain(self):
        logger2 = AuditLogger(self.path, hmac_key=KEY)
        logger2.log("tool_call", "ops-agent", "send_email", {"to": "a@example.com"})
        r = verify(self.path, hmac_key=KEY)
        self.assertTrue(r.ok, r.error)
        self.assertEqual(r.entries, 6)

    def test_secrets_redacted_before_writing(self):
        self.logger.log("tool_call", "agent", "fetch_url",
                        {"api_key": "sk-" + "a"*32,
                         "headers": {"Authorization": "Bearer abcdefghijklmnop"}})
        raw = open(self.path).read()
        self.assertNotIn("sk-abc", raw)
        self.assertNotIn("abcdefghijklmnop", raw)
        self.assertTrue(verify(self.path, hmac_key=KEY).ok)

    def test_redact_nested(self):
        out = redact({"a": [{"password": "hunter2"}], "b": "ok"})
        self.assertEqual(out["a"][0]["password"], "[REDACTED]")
        self.assertEqual(out["b"], "ok")


if __name__ == "__main__":
    unittest.main()
