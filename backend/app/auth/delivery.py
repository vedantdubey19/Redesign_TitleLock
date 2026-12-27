"""Local demo only. The inbox is never served over HTTP."""
import time
from pathlib import Path
from uuid import UUID


def local_delivery(challenge_id: UUID, phone: str, code: str):
    inbox = Path(__file__).resolve().parents[2] / ".otp-inbox"
    inbox.mkdir(mode=0o700, exist_ok=True)
    for entry in inbox.glob("*.txt"):
        try:
            if entry.stat().st_mtime < time.time() - 300:
                entry.unlink()
        except FileNotFoundError:
            continue
    (inbox / f"{challenge_id}.txt").write_text(code, encoding="ascii")
