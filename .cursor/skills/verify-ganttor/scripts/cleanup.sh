#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../../../.." && pwd)
RUN="$ROOT/.cursor/skills/verify-ganttor/run"
if [ -f "$RUN/server.pid" ]; then
  PID=$(cat "$RUN/server.pid")
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID"
    i=0
    while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 30 ]; do
      i=$((i + 1))
      sleep 0.1
    done
    if kill -0 "$PID" 2>/dev/null; then
      kill -9 "$PID"
    fi
  fi
fi
rm -rf "$RUN"
echo "stopped verification server"
