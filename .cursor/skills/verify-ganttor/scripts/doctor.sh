#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../../../.." && pwd)
PIDFILE="$ROOT/.cursor/skills/verify-ganttor/run/server.pid"
if [ ! -f "$PIDFILE" ]; then
  echo "no pid file" >&2
  exit 1
fi
PID=$(cat "$PIDFILE")
if ! kill -0 "$PID" 2>/dev/null; then
  echo "pid $PID is not running" >&2
  exit 1
fi
if ! curl -sf "http://127.0.0.1:8765/" | grep -q ganttor; then
  echo "port 8765 did not return the ganttor page" >&2
  exit 1
fi
LISTEN=$(lsof -nP -iTCP:8765 -sTCP:LISTEN -t 2>/dev/null || true)
if [ "$LISTEN" != "$PID" ]; then
  echo "port 8765 is pid [$LISTEN], expected $PID" >&2
  exit 1
fi
echo "ok pid $PID http://127.0.0.1:8765/"
