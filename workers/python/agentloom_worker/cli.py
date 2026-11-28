"""Entry point: ``agentloom-worker [--host h] [--port n] [--token t] [--data-dir dir]``.

Only ``GET /health`` is served so far; the job API and SSE progress are ROADMAP M3-01.
"""

from __future__ import annotations

import argparse
import os
import signal
import sys
import threading
from collections.abc import Sequence
from pathlib import Path
from types import FrameType

from agentloom_worker.server import create_server
from agentloom_worker.token import TOKEN_ENV, resolve_token, token_path


def default_data_dir() -> Path:
    env = os.environ.get("AGENTLOOM_DATA_DIR", "").strip()
    return Path(env) if env else Path.home() / ".agentloom"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="agentloom-worker")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8700)
    parser.add_argument(
        "--token",
        default=None,
        help=f"token the server must send (default: ${TOKEN_ENV}, else <data-dir>/worker.token)",
    )
    parser.add_argument("--data-dir", type=Path, default=None)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    data_dir: Path = args.data_dir or default_data_dir()
    token = resolve_token(args.token, os.environ, data_dir)
    if args.token is None and not os.environ.get(TOKEN_ENV, "").strip():
        sys.stderr.write(f"agentloom-worker: using token from {token_path(data_dir)}\n")
    server = create_server(args.host, args.port, token)

    def stop(_signum: int, _frame: FrameType | None) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    host, port = server.server_address[:2]
    sys.stderr.write(f"agentloom-worker listening on {host!s}:{port}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
