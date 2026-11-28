from pathlib import Path

from agentloom_worker.cli import build_parser


def test_parser_defaults_bind_loopback() -> None:
    args = build_parser().parse_args(["--token", "t"])
    assert args.host == "127.0.0.1"
    assert args.port == 8700
    assert args.data_dir == Path.home() / ".agentloom"
