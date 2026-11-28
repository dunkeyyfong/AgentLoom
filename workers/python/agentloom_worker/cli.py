"""Entry point: ``agentloom-worker --port <n> --token <t> --data-dir <dir>``.

The HTTP JSON API, job model and SSE progress are implemented in ROADMAP M3-01.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="agentloom-worker")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8700)
    parser.add_argument("--token", required=True, help="bearer token the server must send")
    parser.add_argument("--data-dir", type=Path, default=Path.home() / ".agentloom")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    build_parser().parse_args(argv)
    sys.stderr.write("agentloom-worker: not implemented yet (ROADMAP M3-01)\n")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
