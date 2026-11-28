"""Worker bearer token: ``--token`` → ``AGENTLOOM_WORKER_TOKEN`` → ``<data-dir>/worker.token``.

When neither the flag nor the env var is set, a random token is generated once and stored with mode
0600 in the data dir, which the AgentLoom server shares (media-worker.md §2). The token is never
logged.
"""

from __future__ import annotations

import os
import secrets
from pathlib import Path

TOKEN_FILE = "worker.token"  # noqa: S105 - file name, not a secret
TOKEN_ENV = "AGENTLOOM_WORKER_TOKEN"  # noqa: S105 - env var name, not a secret


def token_path(data_dir: Path) -> Path:
    return data_dir / TOKEN_FILE


def read_token_file(data_dir: Path) -> str | None:
    try:
        value = token_path(data_dir).read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        return None
    return value or None


def resolve_token(flag: str | None, env: dict[str, str] | os._Environ[str], data_dir: Path) -> str:
    """Returns the token to require, creating ``worker.token`` if nothing else provides one."""
    for candidate in (flag, env.get(TOKEN_ENV)):
        if candidate and candidate.strip():
            return candidate.strip()
    existing = read_token_file(data_dir)
    if existing:
        return existing
    data_dir.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    fd = os.open(token_path(data_dir), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(token + "\n")
    return token
