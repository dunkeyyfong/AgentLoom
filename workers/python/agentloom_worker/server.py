"""HTTP JSON API of the worker (media-worker.md §2).

So far only ``GET /health``; jobs arrive in ROADMAP M3-01.
"""

from __future__ import annotations

import hmac
import json
import os
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from agentloom_worker import __version__


def ram_gb() -> float:
    """Total physical memory in GB, or 0 where the platform does not expose it."""
    try:
        pages = os.sysconf("SC_PHYS_PAGES")
        page_size = os.sysconf("SC_PAGE_SIZE")
    except (AttributeError, ValueError, OSError):
        return 0.0
    return round(pages * page_size / 1024**3, 1)


def health_body() -> dict[str, Any]:
    # Hardware detection (cuda/mps) is part of M3-02; the core image is CPU-only.
    return {
        "ok": True,
        "version": __version__,
        "hardware": {"profile": "cpu", "gpus": [], "ramGb": ram_gb()},
    }


def make_handler(token: str) -> type[BaseHTTPRequestHandler]:
    expected = f"Bearer {token}".encode()

    class Handler(BaseHTTPRequestHandler):
        server_version = "agentloom-worker"
        sys_version = ""

        def _send(self, status: HTTPStatus, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _error(self, status: HTTPStatus, code: str, message: str) -> None:
            self._send(status, {"error": {"code": code, "message": message}})

        def _authorized(self) -> bool:
            got = (self.headers.get("Authorization") or "").encode()
            return hmac.compare_digest(got, expected)

        def do_GET(self) -> None:
            if not self._authorized():
                self._error(HTTPStatus.UNAUTHORIZED, "API_KEY_INVALID", "Missing or wrong token")
            elif self.path == "/health":
                self._send(HTTPStatus.OK, health_body())
            else:
                self._error(HTTPStatus.NOT_FOUND, "NOT_FOUND", f"No route for GET {self.path}")

        def log_message(self, format: str, *args: Any) -> None:
            # Access logs stay quiet; health probes run every few seconds.
            return

    return Handler


def create_server(host: str, port: int, token: str) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((host, port), make_handler(token))
