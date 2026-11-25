#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../../../.." && pwd)
RUN="$ROOT/.cursor/skills/verify-ganttor/run"
mkdir -p "$RUN"
if [ -f "$RUN/server.pid" ] && kill -0 "$(cat "$RUN/server.pid")" 2>/dev/null; then
  echo "verification server already running: $(cat "$RUN/server.pid")"
  exit 1
fi
PORT=8765
export PORT
cd "$ROOT"
nohup node server.js >"$RUN/server.log" 2>&1 &
echo $! >"$RUN/server.pid"
i=0
while [ "$i" -lt 50 ]; do
  if curl -sf "http://127.0.0.1:8765/" | grep -q ganttor; then
    echo "ready http://127.0.0.1:8765/ pid $(cat "$RUN/server.pid")"
    exit 0
  fi
  i=$((i + 1))
  sleep 0.1
done
echo "ganttor did not become ready" >&2
exit 1
