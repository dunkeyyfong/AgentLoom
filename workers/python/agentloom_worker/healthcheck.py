"""``python -m agentloom_worker.healthcheck``: exit 0 when ``/health`` answers ok.

Used by the Docker HEALTHCHECK.
"""

from __future__ import annotations

import json
import os
import urllib.request
from pathlib import Path

from agentloom_worker.token import TOKEN_ENV, read_token_file


def main() -> int:
    port = os.environ.get("AGENTLOOM_WORKER_PORT", "8700")
    data_dir = Path(os.environ.get("AGENTLOOM_DATA_DIR", str(Path.home() / ".agentloom")))
    token = os.environ.get(TOKEN_ENV, "").strip() or read_token_file(data_dir) or ""
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}/health", headers={"Authorization": f"Bearer {token}"}
    )
    try:
        with urllib.request.urlopen(request, timeout=3) as response:  # noqa: S310
            return 0 if json.load(response).get("ok") is True else 1
    except (OSError, ValueError):
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
