#!/bin/sh
# Shared entrypoint of the app and worker images (packaging.md §2).
# Docker creates a missing ./data bind mount as root. Hand it to AGENTLOOM_UID:AGENTLOOM_GID (default
# 1000; on Linux set them to your `id -u` / `id -g` so you own the files), then drop root.
set -eu

DATA_DIR="${AGENTLOOM_DATA_DIR:-/data}"
APP_UID="${AGENTLOOM_UID:-1000}"
APP_GID="${AGENTLOOM_GID:-1000}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  if [ "$(stat -c %u "$DATA_DIR")" != "$APP_UID" ]; then
    # Owner changed (first run or new AGENTLOOM_UID): fix existing files too.
    chown -R "$APP_UID:$APP_GID" "$DATA_DIR"
  fi
  HOME="$(getent passwd "$APP_UID" | cut -d: -f6)"
  export HOME="${HOME:-/tmp}"
  exec setpriv --reuid="$APP_UID" --regid="$APP_GID" --clear-groups "$@"
fi

exec "$@"
