# Prompt Injection Firewall

Scans text before it reaches an LLM, for both **direct** injection
(user turn) and **indirect** injection (tool output, retrieved
documents, email, web pages — the content an agent reads but no
principal wrote).

## Design

1. **Normalize first**: NFKC, strip zero-width characters, fold
   homoglyphs, collapse `i g n o r e`-style spacing evasion.
2. **Decode obfuscation**: long base64 blobs are decoded and rescanned;
   a benign attachment stays allowed, an encoded instruction blocks.
3. **Weighted rules** across categories: instruction override, system
   prompt exfiltration, role hijack, delimiter injection, tool hijack,
   data exfiltration, payment redirect, destructive actions, secrecy /
   urgency social engineering.
4. **Source-aware scoring**: the same text from a tool/document scores
   higher than from the user, and imperative language inside untrusted
   content adds risk. Content from a principal and content from the
   environment are not the same trust level.
5. **Output**: `allow` / `flag` / `block` with score, matched rules and
   evidence, plus a sanitized copy (normalized, secrets redacted).

## Attack demo

`python3 demo_attack.py` — direct override, DAN roleplay, indirect
injection in a tool result, hidden HTML-comment instruction in email,
base64 payload, zero-width evasion, and two benign controls.

## Limitations

Heuristic, English-first, and evadable by novel phrasing or languages.
It is one layer: pair with least-privilege tools and approval gates so
a missed injection still cannot move money or read arbitrary files.
