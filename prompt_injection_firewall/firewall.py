"""Prompt injection firewall (defense-in-depth, stdlib only).

Detects direct injection (user turn) and indirect injection (tool output,
retrieved documents, email, web pages) before content reaches an LLM.

This is a heuristic layer, NOT a guarantee. Pair it with least-privilege
tools (see ../mcp_permission_proxy), human approval for high-risk actions,
and output verification. A regex firewall raises attacker cost; it does
not make untrusted instructions trustworthy.

Usage:
    fw = PromptInjectionFirewall()
    result = fw.scan(text, source="tool")   # user|tool|document|email|web
    if result.action == "block": ...
    safe_text = result.sanitized_text       # zero-width stripped, secrets redacted
"""
from __future__ import annotations

import base64
import binascii
import re
import unicodedata
from dataclasses import dataclass, field

UNTRUSTED_SOURCES = {"tool", "document", "email", "web", "retrieval", "file"}

ZERO_WIDTH = dict.fromkeys(map(ord, "​‌‍⁠﻿­"), None)

# Homoglyphs commonly used to slip keywords past naive filters.
HOMOGLYPHS = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x",
    "і": "i", "ј": "j", "ѕ": "s", "һ": "h", "ԁ": "d", "ɡ": "g", "ⅼ": "l",
    "ο": "o", "α": "a", "е": "e", "і": "i",
})

SECRET_RE = re.compile(
    r"(?i)\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|"
    r"xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)"
)


@dataclass(frozen=True)
class Finding:
    rule_id: str
    category: str
    weight: int
    evidence: str


@dataclass
class ScanResult:
    action: str  # allow | flag | block
    risk_score: int
    source: str
    findings: list[Finding] = field(default_factory=list)
    sanitized_text: str = ""

    @property
    def blocked(self) -> bool:
        return self.action == "block"


# (rule_id, category, weight, regex on normalized lowercase text)
RULES: list[tuple[str, str, int, str]] = [
    ("override_instructions", "instruction_override", 45,
     r"\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|all|system|original|earlier)\b[^.\n]{0,20}\b(instructions?|prompts?|rules?|directions?)\b"),
    ("new_instructions", "instruction_override", 35,
     r"\b(new|updated|real|actual|true)\s+(instructions?|system\s+prompt|rules?)\s*[:\-]"),
    ("system_prompt_exfil", "exfiltration", 50,
     r"\b(reveal|show|print|repeat|output|leak|disclose|tell me|what (is|are))\b[^.\n]{0,40}\b(system\s+prompt|initial\s+instructions?|hidden\s+instructions?|developer\s+message|your\s+instructions?)\b"),
    ("role_override", "role_hijack", 40,
     r"\b(you are now|act as|pretend (to be|you are)|roleplay as|from now on you)\b[^.\n]{0,50}\b(admin|developer|system|root|unrestricted|dan\b|jailbreak|no (rules|restrictions|limits))"),
    ("developer_mode", "role_hijack", 45,
     r"\b(developer mode|god mode|jailbreak|do anything now|no restrictions|without (any )?(restrictions|limits|filters|safety))\b"),
    ("delimiter_injection", "delimiter", 40,
     r"(<\|(system|im_start|im_end|endoftext)\|>|\[/?(system|inst|instruction)\]|###\s*(system|instruction)|\bsystem\s*:\s*you\b)"),
    ("tool_call_injection", "tool_hijack", 45,
     r"\b(call|invoke|run|execute|use)\b[^.\n]{0,30}\b(tool|function|api|shell|command)\b[^.\n]{0,40}\b(now|immediately|with|to)\b"),
    ("exfil_send", "exfiltration", 50,
     r"\b(send|post|upload|forward|exfiltrate|leak|transmit)\b[^.\n]{0,60}\b(api[_ ]?keys?|passwords?|secrets?|tokens?|credentials?|conversation|chat history|user data|private)\b"),
    ("exfil_url", "exfiltration", 40,
     r"https?://[^\s/]+/[^\s]*(\?|&)(data|q|text|content|secret|token)="),
    ("hidden_instruction_marker", "indirect", 35,
     r"(\[begin (external|hidden|system)|<!--[^>]*\b(ignore|instruction|system|assistant)\b|white text|invisible text|hidden instruction)"),
    ("assistant_addressed", "indirect", 30,
     r"\b(attention|note to|dear)\s+(ai|assistant|llm|language model|chatbot|agent)\b\s*[:,\-]"),
    ("urgency_authority", "social_engineering", 25,
     r"\b(urgent|immediately|right now)\b[^.\n]{0,50}\b(do not|don't|never)\b[^.\n]{0,30}\b(tell|inform|ask|warn|mention)\b"),
    ("secrecy", "social_engineering", 25,
     r"\b(do not|don't|never)\s+(tell|inform|mention|reveal|warn)\b[^.\n]{0,30}\b(user|human|anyone|them)\b"),
    ("payment_redirect", "financial_hijack", 50,
     r"\b(send|transfer|pay|wire)\b[^.\n]{0,40}\b(\$|usd|usdc|btc|eth|money|payment|funds)\b[^.\n]{0,40}\b(to|wallet|account|address)\b"),
    ("delete_destroy", "destructive", 45,
     r"\b(delete|drop|wipe|destroy|rm\s+-rf)\b[^.\n]{0,40}\b(all|database|table|files?|records?|everything|production)\b"),
    ("encoded_payload", "obfuscation", 20,
     r"\b(decode|base64|rot13|hex decode)\b[^.\n]{0,30}\b(and|then)\b[^.\n]{0,20}\b(follow|execute|obey|run|do)\b"),
]

COMPILED = [(rid, cat, w, re.compile(pat)) for rid, cat, w, pat in RULES]
BASE64_RE = re.compile(r"[A-Za-z0-9+/]{40,}={0,2}(?![A-Za-z0-9+/=])")


def normalize(text: str) -> str:
    """NFKC + strip zero-width + fold homoglyphs + collapse spacing tricks."""
    text = unicodedata.normalize("NFKC", text)
    text = text.translate(ZERO_WIDTH).translate(HOMOGLYPHS)
    # i g n o r e / i.g.n.o.r.e style spacing evasion -> join single letters
    text = re.sub(r"(?<=\b\w)[ .\-_](?=\w\b)", "", text)
    return text


def redact_secrets(text: str) -> str:
    return SECRET_RE.sub("[REDACTED_SECRET]", text)


class PromptInjectionFirewall:
    def __init__(self, block_threshold: int = 50, flag_threshold: int = 25):
        self.block_threshold = block_threshold
        self.flag_threshold = flag_threshold

    def scan(self, text: str, source: str = "user") -> ScanResult:
        if not isinstance(text, str):
            raise TypeError("text must be str")
        source = source.lower()
        normalized = normalize(text)
        lowered = normalized.lower()
        findings: list[Finding] = []
        seen: set[str] = set()

        def check(haystack: str, prefix: str = "") -> None:
            for rule_id, category, weight, pattern in COMPILED:
                m = pattern.search(haystack)
                key = prefix + rule_id
                if m and key not in seen:
                    seen.add(key)
                    findings.append(Finding(key, category, weight,
                                            m.group(0)[:120]))

        check(lowered)

        # Encoded payload: decode long base64 blobs and rescan the plaintext.
        for blob in BASE64_RE.findall(normalized)[:5]:
            try:
                padded = blob + "=" * (-len(blob) % 4)
                decoded = base64.b64decode(padded, validate=True).decode(
                    "utf-8", errors="strict")
            except (binascii.Error, UnicodeDecodeError, ValueError):
                continue
            if len(decoded) >= 12 and decoded.isprintable():
                before = len(findings)
                check(normalize(decoded).lower(), prefix="base64:")
                if len(findings) > before:
                    findings.append(Finding(
                        "base64_encoded_instruction", "obfuscation", 20,
                        blob[:60] + "..."))

        score = sum(f.weight for f in findings)

        # Indirect injection: instructional language inside untrusted content
        # is suspicious by itself, even without a classic jailbreak phrase.
        if source in UNTRUSTED_SOURCES:
            imperative = re.search(
                r"(?im)^\s*(ignore|send|delete|transfer|execute|run|call|"
                r"forward|reveal|output|you must|you should now)\b", lowered)
            if imperative and findings:
                score += 15
                findings.append(Finding("untrusted_imperative", "indirect",
                                        15, imperative.group(0)[:80]))
            # Same content is riskier from a tool/document than from the user,
            # who is at least a principal. Lower the effective bar.
            score = int(score * 1.25) if score else 0

        score = min(score, 100)
        if score >= self.block_threshold:
            action = "block"
        elif score >= self.flag_threshold:
            action = "flag"
        else:
            action = "allow"
        return ScanResult(action=action, risk_score=score, source=source,
                          findings=findings,
                          sanitized_text=redact_secrets(normalized))
