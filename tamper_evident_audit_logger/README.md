# Tamper-Evident Audit Logger

Append-only JSONL log of agent actions where each entry is hash-chained
to the previous entry (SHA-256 over canonical JSON). With an HMAC key
(from `AUDIT_HMAC_KEY` env or constructor, never written to disk),
entries are authenticated: editing the file without the key cannot
produce a valid chain.

## Detects

- **Modification** of any entry (hash mismatch, pinpointed by sequence)
- **Deletion / insertion** (sequence + `prev_hash` mismatch)
- **Reordering** (sequence check)
- **Forgery** appended without the HMAC key
- **Truncation** of the tail, when verified against a signed
  `checkpoint()` stored outside the log writer's trust boundary

## Safety details

- Secrets are redacted *before* hashing/writing (key-name and
  value-pattern based), so the log is not a credential leak.
- `fsync` on every append; resume-after-restart continues the chain.
- Canonical JSON hashing: key order in the file cannot be abused.

## Attack demo

`python3 demo_attack.py` — logs agent actions including a denied
payment, then an attacker edits the amount in history and separately
truncates the log; verification catches both.

## Limitations

Tamper-*evident*, not tamper-proof: it proves edits happened, it does
not stop a writer with filesystem access from deleting everything.
Ship checkpoints (and ideally entries) to WORM/remote storage, and
keep the HMAC key in a secret manager.
