"""Run every project's tests + attack demos. Exit non-zero on any failure."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).parent
PROJECTS = ["prompt_injection_firewall", "mcp_permission_proxy",
            "tamper_evident_audit_logger"]

if __name__ == "__main__":
    failed = []
    for project in PROJECTS:
        for label, cmd in [("tests", [sys.executable, "-m", "unittest", "-v"]),
                           ("demo", [sys.executable, "demo_attack.py"])]:
            print(f"\n=== {project} {label} ===")
            result = subprocess.run(cmd, cwd=ROOT / project)
            if result.returncode != 0:
                failed.append(f"{project}:{label}")
    print("\nFAILED:", failed if failed else "none — all green")
    sys.exit(1 if failed else 0)
