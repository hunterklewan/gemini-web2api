#!/bin/sh
# Stop Gemini Web (ikhsan3adi/gemini-web2api) server, bridge and direct proxy.
BASE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
for NAME in bridge server direct-proxy; do
  PIDFILE="$BASE/$NAME.pid"
  if [ -f "$PIDFILE" ]; then
    PID=$(cat "$PIDFILE")
    if kill -0 "$PID" 2>/dev/null; then
      kill "$PID" 2>/dev/null || true
      i=0
      while kill -0 "$PID" 2>/dev/null && [ $i -lt 20 ]; do
        sleep 0.5
        i=$((i + 1))
      done
      kill -9 "$PID" 2>/dev/null || true
    fi
    rm -f "$PIDFILE"
    echo "$NAME stopped"
  else
    echo "no $NAME pid file"
  fi
done
