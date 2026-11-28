import stat
from pathlib import Path

from agentloom_worker.token import read_token_file, resolve_token, token_path


def test_flag_then_env_win(tmp_path: Path) -> None:
    env = {"AGENTLOOM_WORKER_TOKEN": "from-env"}
    assert resolve_token("from-flag", env, tmp_path) == "from-flag"
    assert resolve_token(None, env, tmp_path) == "from-env"
    assert resolve_token("  ", {"AGENTLOOM_WORKER_TOKEN": " "}, tmp_path) != ""
    assert token_path(tmp_path).exists()


def test_generated_token_is_private_and_reused(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    first = resolve_token(None, {}, data_dir)
    assert len(first) >= 32
    mode = stat.S_IMODE(token_path(data_dir).stat().st_mode)
    assert mode == 0o600
    assert resolve_token(None, {}, data_dir) == first
    assert read_token_file(data_dir) == first


def test_empty_token_file_is_ignored(tmp_path: Path) -> None:
    assert read_token_file(tmp_path) is None
    token_path(tmp_path).write_text("\n")
    assert read_token_file(tmp_path) is None
