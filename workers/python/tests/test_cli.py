from pathlib import Path

import pytest

from agentloom_worker.cli import build_parser, default_data_dir


def test_parser_defaults_bind_loopback() -> None:
    args = build_parser().parse_args([])
    assert args.host == "127.0.0.1"
    assert args.port == 8700
    assert args.token is None
    assert args.data_dir is None


def test_default_data_dir_uses_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("AGENTLOOM_DATA_DIR", str(tmp_path))
    assert default_data_dir() == tmp_path
    monkeypatch.delenv("AGENTLOOM_DATA_DIR")
    assert default_data_dir() == Path.home() / ".agentloom"
