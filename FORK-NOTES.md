# Standalone Android/OpenCode additions

Fork of https://github.com/ikhsan3adi/gemini-web2api at main commit
`1f763c04cf7814cdcf85087d3d46c11ef661542c` (2026-12-24).

- `standalone/` — helper scripts for Android (direct CONNECT proxy, cookie bridge
  on 8010, start/stop scripts) and the updated `Gemini Auto Cookie Sync` extension
  (v2.2.3 source + zip/xpi).
- `README-TH.md` — Thai setup and usage guide.

No API keys, cookies, config, accounts, or logs are included.

- `standalone/start.sh` works on macOS/Linux/Android; set `GEMINI_WEB2API_RUNDIR` to a folder holding the platform binary and `config.json`. Bridge settings can be overridden with `GEMINI_WEB2API_ACCOUNTS_FILE`, `GEMINI_WEB2API_PROXY_URL`, `GEMINI_WEB2API_SERVER_URL`.
