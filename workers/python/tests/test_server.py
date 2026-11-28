import json
import threading
import urllib.error
import urllib.request
from collections.abc import Iterator
from typing import Any

import pytest

from agentloom_worker.server import create_server, health_body


@pytest.fixture
def base_url() -> Iterator[str]:
    server = create_server("127.0.0.1", 0, "secret")
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()
    server.server_close()


def get(url: str, token: str | None) -> tuple[int, Any]:
    headers = {} if token is None else {"Authorization": f"Bearer {token}"}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers)) as res:  # noqa: S310
            return res.status, json.load(res)
    except urllib.error.HTTPError as err:
        return err.code, json.load(err)


def test_health_with_token(base_url: str) -> None:
    status, body = get(f"{base_url}/health", "secret")
    assert status == 200
    assert body["ok"] is True
    assert body["hardware"]["profile"] == "cpu"
    assert body["hardware"]["ramGb"] >= 0


@pytest.mark.parametrize("token", [None, "wrong", ""])
def test_rejects_missing_or_wrong_token(base_url: str, token: str | None) -> None:
    status, body = get(f"{base_url}/health", token)
    assert status == 401
    assert body["error"]["code"] == "API_KEY_INVALID"


def test_unknown_path(base_url: str) -> None:
    status, body = get(f"{base_url}/jobs", "secret")
    assert status == 404
    assert body["error"]["code"] == "NOT_FOUND"


def test_health_body_shape() -> None:
    assert set(health_body()) == {"ok", "version", "hardware"}
