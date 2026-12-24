#!/bin/sh
# Start Gemini Web (ikhsan3adi/gemini-web2api, built from main @ 2026-12-24)
# OpenAI-compatible server on 127.0.0.1:8081 + local direct CONNECT proxy 18444.
BASE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
RUNDIR="${GEMINI_WEB2API_RUNDIR:-/data/user/0/com.oc.inf/files/opt/gemini-web2api-ikhsan}"
PORT=8081
PROXY_PORT=18444
PY=$(command -v python3 2>/dev/null || echo /data/user/0/com.oc.inf/files/usr/bin/python3)
SETSID=""
if command -v setsid >/dev/null 2>&1; then SETSID="setsid"; fi
export GEMINI_WEB2API_ACCOUNTS_FILE="${GEMINI_WEB2API_ACCOUNTS_FILE:-$RUNDIR/accounts.json}"
mkdir -p "$BASE/logs" "$RUNDIR/logs"
if [ ! -x "$RUNDIR/gemini-web2api" ]; then
  echo "missing binary: $RUNDIR/gemini-web2api"
  exit 1
fi
if [ ! -f "$RUNDIR/config.json" ]; then
  echo "missing config: $RUNDIR/config.json"
  exit 1
fi

# Local DNS-capable CONNECT tunnel for the static Go binary.
if [ -f "$BASE/direct-proxy.pid" ] && kill -0 "$(cat "$BASE/direct-proxy.pid")" 2>/dev/null; then
  echo "direct proxy already running pid $(cat "$BASE/direct-proxy.pid") on $PROXY_PORT"
else
  rm -f "$BASE/direct-proxy.pid"
  if ! curl -x "http://127.0.0.1:$PROXY_PORT" -sS -o /dev/null --max-time 3 https://gemini.google.com/ >/dev/null 2>&1; then
    nohup $SETSID "$PY" "$BASE/direct-connect-proxy.py" >> "$BASE/logs/direct-proxy.log" 2>&1 < /dev/null &
    echo $! > "$BASE/direct-proxy.pid"
    sleep 0.5
    if curl -x "http://127.0.0.1:$PROXY_PORT" -sS -o /dev/null --max-time 5 https://gemini.google.com/ >/dev/null 2>&1; then
      echo "direct proxy started pid $(cat "$BASE/direct-proxy.pid") on $PROXY_PORT"
    else
      echo "direct proxy failed to start; see $BASE/logs/direct-proxy.log"
      rm -f "$BASE/direct-proxy.pid"
    fi
  else
    echo "direct proxy port $PROXY_PORT already answering"
  fi
fi

cd "$RUNDIR" || exit 1
if [ -f "$BASE/server.pid" ] && kill -0 "$(cat "$BASE/server.pid")" 2>/dev/null; then
  echo "server already running pid $(cat "$BASE/server.pid") on $PORT"
else
  nohup $SETSID "$RUNDIR/gemini-web2api" --config "$RUNDIR/config.json" --port "$PORT" >> "$BASE/logs/server.log" 2>&1 < /dev/null &
  echo $! > "$BASE/server.pid"
  sleep 1
  if kill -0 "$(cat "$BASE/server.pid")" 2>/dev/null; then
    echo "server started pid $(cat "$BASE/server.pid") on $PORT"
  else
    echo "server failed to start; see $BASE/logs/server.log"
    rm -f "$BASE/server.pid"
    exit 1
  fi
fi

# Compatibility bridge for the old Gemini Auto Cookie Sync extension (port 8010).
if [ -f "$BASE/bridge.pid" ] && kill -0 "$(cat "$BASE/bridge.pid")" 2>/dev/null; then
  echo "cookie bridge already running pid $(cat "$BASE/bridge.pid") on 8010"
else
  rm -f "$BASE/bridge.pid"
  if [ ! -f "$BASE/bridge.py" ]; then
    echo "missing bridge: $BASE/bridge.py"
    exit 1
  fi
  nohup $SETSID "$PY" "$BASE/bridge.py" >> "$BASE/logs/bridge.log" 2>&1 < /dev/null &
  echo $! > "$BASE/bridge.pid"
  i=0
  until curl --noproxy '*' -sS --max-time 3 http://127.0.0.1:8010/health >/dev/null 2>&1; do
    i=$((i + 1))
    if [ $i -ge 15 ]; then
      break
    fi
    sleep 0.3
  done
  if curl --noproxy '*' -sS --max-time 3 http://127.0.0.1:8010/health >/dev/null 2>&1; then
    echo "cookie bridge started pid $(cat "$BASE/bridge.pid") on 8010"
  else
    echo "cookie bridge failed to start; see $BASE/logs/bridge.log"
    rm -f "$BASE/bridge.pid"
    exit 1
  fi
fi
