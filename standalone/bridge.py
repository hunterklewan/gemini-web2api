#!/usr/bin/env python3
"""Bridge old Gemini Auto Cookie Sync extension -> ikhsan3adi/gemini-web2api.

Listen 127.0.0.1:8010. POST /sync accepts the extension's {cookies, force}
payload, matches an existing account by its stable Google cookie values, and
upserts through the new server's admin API. No cookie values are logged.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LISTEN_HOST = os.environ.get("GEMINI_WEB2API_BRIDGE_HOST", "127.0.0.1")
LISTEN_PORT = int(os.environ.get("GEMINI_WEB2API_BRIDGE_PORT", "8010"))
SERVER_URL = os.environ.get("GEMINI_WEB2API_SERVER_URL", "http://127.0.0.1:8081")
ADMIN_TOKEN = os.environ.get("GEMINI_WEB2API_ADMIN_TOKEN", "")
PROXY_URL = os.environ.get("GEMINI_WEB2API_PROXY_URL", "http://127.0.0.1:18444")
AUTH_USER = os.environ.get("GEMINI_WEB2API_AUTH_USER", "0")
ACCOUNTS_FILE = os.environ.get(
    "GEMINI_WEB2API_ACCOUNTS_FILE",
    "/data/user/0/com.oc.inf/files/opt/gemini-web2api-ikhsan/accounts.json",
)
MAX_BODY = 2 * 1024 * 1024

CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Token",
    "Cache-Control": "no-store",
}


def log(message):
    print(message, flush=True)


def normalize_auth_user(value, default=None):
    if value is None or value == "":
        value = AUTH_USER if default is None else default
    if isinstance(value, bool):
        raise ValueError("invalid_auth_user")
    if isinstance(value, int):
        value = str(value)
    if not isinstance(value, str):
        raise ValueError("invalid_auth_user")
    value = value.strip()
    if not re.fullmatch(r"\d{1,4}", value):
        raise ValueError("invalid_auth_user")
    return str(int(value))


def account_auth_user(account):
    if not isinstance(account, dict):
        return "0"
    value = account.get("auth_user")
    if value is None or value == "":
        return "0"
    try:
        return normalize_auth_user(value)
    except ValueError:
        return str(value).strip()


def admin_call(method, path, payload=None, timeout=25):
    url = SERVER_URL + path
    data = None
    headers = {"Accept": "application/json", "User-Agent": "xshot-gemini-web-bridge/1.0"}
    if ADMIN_TOKEN:
        headers["X-Admin-Token"] = ADMIN_TOKEN
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            if not raw:
                return {}
            return json.loads(raw)
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        message = "upstream admin error"
        code = "admin_http_error"
        try:
            body = json.loads(raw)
            if isinstance(body, dict):
                message = str(body.get("error") or body.get("message") or message)
                code = str(body.get("code") or code)
        except Exception:
            pass
        # Server errors are human-readable validation messages; do not include
        # request payloads or headers here.
        raise RuntimeError(f"HTTP {exc.code}: {message}") from None
    except Exception as exc:
        raise RuntimeError(f"cannot reach gemini-web2api server on 8081: {type(exc).__name__}") from None


def load_stored_accounts():
    try:
        with open(ACCOUNTS_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception:
        return []
    accounts = data.get("accounts") if isinstance(data, dict) else None
    return accounts if isinstance(accounts, list) else []


def cookie_map_from_items(items):
    """Return name->value, preferring cookies scoped to .google.com."""
    values = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        value = item.get("value")
        if not isinstance(name, str) or not name or value is None:
            continue
        domain = str(item.get("domain") or "").lower().lstrip(".")
        if domain == "google.com":
            rank = 3
        elif domain.endswith(".google.com") or domain == "gemini.google.com" or domain.endswith("google.com"):
            rank = 1
        else:
            rank = 0
        if rank == 0:
            continue
        old = values.get(name)
        if old is None or rank >= old[0]:
            values[name] = (rank, str(value))
    return {name: pair[1] for name, pair in values.items()}


def cookie_map_from_account(account):
    cookie = account.get("cookie")
    if isinstance(cookie, (list, dict)):
        items = cookie if isinstance(cookie, list) else cookie.get("cookies")
        return cookie_map_from_items(items or [])
    if not isinstance(cookie, str) or not cookie.strip():
        return {}
    text = cookie.strip()
    if text.startswith("["):
        try:
            items = json.loads(text)
            return cookie_map_from_items(items if isinstance(items, list) else [])
        except Exception:
            return {}
    if text.startswith("{"):
        try:
            obj = json.loads(text)
            if isinstance(obj, dict):
                if isinstance(obj.get("cookies"), list):
                    return cookie_map_from_items(obj["cookies"])
                return {str(k): str(v) for k, v in obj.items() if isinstance(v, (str, int, float))}
        except Exception:
            pass
    out = {}
    for part in text.split(";"):
        if "=" not in part:
            continue
        name, value = part.split("=", 1)
        name = name.strip()
        if name:
            out[name] = value.strip()
    return out


def identity_match(incoming, stored):
    if not incoming or not stored:
        return False
    # SAPISID is stable for a Google session; __Secure-1PSID is a fallback.
    if incoming.get("SAPISID") and stored.get("SAPISID"):
        return incoming["SAPISID"] == stored["SAPISID"]
    if incoming.get("__Secure-1PSID") and stored.get("__Secure-1PSID"):
        return incoming["__Secure-1PSID"] == stored["__Secure-1PSID"]
    return False


def find_existing_id(cookie_items, cookie_values, auth_user="0"):
    stored_accounts = load_stored_accounts()
    for account in stored_accounts:
        if not isinstance(account, dict):
            continue
        if account_auth_user(account) != auth_user:
            continue
        stored_values = cookie_map_from_account(account)
        if identity_match(cookie_values, stored_values) and account.get("id"):
            return str(account["id"])
    return None


def next_label(accounts):
    used = set()
    for account in accounts:
        if isinstance(account, dict) and account.get("label"):
            used.add(str(account["label"]).strip().lower())
    n = 2
    while f"account-{n}" in used:
        n += 1
    return f"account-{n}"


def account_state(view):
    if not view.get("enabled"):
        return "disabled"
    if view.get("cooldown_until"):
        return "cooldown"
    if view.get("last_error"):
        return "error"
    if view.get("status") == "healthy":
        return "available"
    return str(view.get("status") or "unknown")


def public_account(view):
    label = str(view.get("label") or view.get("id") or "account")
    return {
        "account_id": view.get("id") or "",
        "email": label,
        "label": label,
        "state": account_state(view),
        "enabled": bool(view.get("enabled")),
        "last_error": str(view.get("last_error") or ""),
        "auth_user": account_auth_user(view),
    }


def fetch_snapshot():
    accounts_resp = admin_call("GET", "/admin/api/accounts")
    pool_resp = admin_call("GET", "/admin/api/pool")
    accounts = accounts_resp.get("accounts") if isinstance(accounts_resp, dict) else []
    if not isinstance(accounts, list):
        accounts = []
    counts = pool_resp.get("counts") if isinstance(pool_resp, dict) else {}
    if not isinstance(counts, dict):
        counts = {}
    return accounts, counts


def handle_sync(body):
    if not isinstance(body, dict):
        raise ValueError("invalid_body")
    cookies = body.get("cookies")
    if not isinstance(cookies, list) or not cookies:
        raise ValueError("missing_cookies")
    clean_cookies = []
    for item in cookies:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        value = item.get("value")
        if not isinstance(name, str) or not name or value is None:
            continue
        entry = {"name": name, "value": str(value), "domain": str(item.get("domain") or "google.com")}
        for key in ("path", "secure", "httpOnly", "hostOnly", "sameSite", "session", "storeId", "expirationDate"):
            if key in item and item[key] is not None:
                entry[key] = item[key]
        clean_cookies.append(entry)
    if not clean_cookies:
        raise ValueError("missing_cookies")
    values = cookie_map_from_items(clean_cookies)
    if not values.get("SAPISID") or not values.get("__Secure-1PSID"):
        raise PermissionError("missing_auth_cookies")

    auth_user = normalize_auth_user(body.get("auth_user", body.get("authuser")))
    accounts_before, _ = fetch_snapshot()
    existing_id = find_existing_id(clean_cookies, values, auth_user)
    payload = {
        "cookie": json.dumps(clean_cookies, ensure_ascii=False, separators=(",", ":")),
        "auth_user": auth_user,
    }
    if PROXY_URL:
        payload["proxy"] = PROXY_URL
    if existing_id:
        payload["id"] = existing_id
    else:
        requested = body.get("label")
        if isinstance(requested, str) and requested.strip():
            label = requested.strip()[:80]
            used = {str(a.get("label") or "").strip().lower() for a in accounts_before if isinstance(a, dict)}
            if label.lower() in used:
                base = label
                n = 2
                while f"{base} ({n})".lower() in used:
                    n += 1
                label = f"{base} ({n})"
            payload["label"] = label
        else:
            payload["label"] = next_label(accounts_before)

    sync_resp = admin_call("POST", "/admin/api/cookies/sync", payload)
    created = bool(sync_resp.get("created"))
    account_view = sync_resp.get("account") if isinstance(sync_resp, dict) else {}
    if not isinstance(account_view, dict):
        account_view = {}
    label = str(account_view.get("label") or payload.get("label") or account_view.get("id") or "account")
    account_id = str(account_view.get("id") or existing_id or "")

    accounts, counts = fetch_snapshot()
    mapped_accounts = [public_account(a) for a in accounts if isinstance(a, dict)]
    total = counts.get("total")
    if total is None:
        total = len(mapped_accounts)
    warnings = []
    if not values.get("OSID"):
        warnings.append("ไม่พบ cookie OSID — อาจซิงก์ไม่ผ่าน")
    if not values.get("__Secure-1PSIDTS"):
        warnings.append("ไม่พบ cookie __Secure-1PSIDTS — อาจซิงก์ไม่ผ่าน")
    auth_suffix = f" [auth_user {auth_user}]" if auth_user != "0" else ""
    if created:
        message = f"เพิ่มบัญชีใหม่ {label}{auth_suffix} แล้ว (มี {total} บัญชีในพูล)"
    else:
        message = f"อัปเดตคุกกี้บัญชี {label}{auth_suffix} แล้ว (มี {total} บัญชีในพูล)"
    return {
        "ok": True,
        "action": "created" if created else "updated",
        "message": message,
        "error": "",
        "account_id": account_id,
        "label": label,
        "auth_user": auth_user,
        "accounts_count": total,
        "accounts": mapped_accounts,
        "counts": counts,
        "warnings": warnings,
    }


class BridgeHandler(BaseHTTPRequestHandler):
    server_version = "GeminiWebBridge/1.0"

    def log_message(self, fmt, *args):
        # BaseHTTPRequestHandler only passes request line/status here; never log
        # request bodies or cookies.
        log("bridge " + (fmt % args))

    def send_json(self, status, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        for key, value in CORS_HEADERS.items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def do_OPTIONS(self):
        self.send_response(204)
        for key, value in CORS_HEADERS.items():
            self.send_header(key, value)
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/health":
            upstream = {"ok": False}
            try:
                pool = admin_call("GET", "/admin/api/pool", timeout=3)
                upstream = {
                    "ok": True,
                    "version": pool.get("version"),
                    "counts": pool.get("counts"),
                }
            except Exception as exc:
                upstream = {"ok": False, "error": str(exc)}
            self.send_json(200, {
                "ok": True,
                "status": "ok",
                "engine": "gemini-web2api-bridge",
                "service": "gemini-web2api-bridge",
                "listen": f"{LISTEN_HOST}:{LISTEN_PORT}",
                "upstream_url": SERVER_URL,
                "upstream": upstream,
            })
            return
        if path == "/status":
            try:
                accounts, counts = fetch_snapshot()
                self.send_json(200, {
                    "ok": True,
                    "accounts": [public_account(a) for a in accounts if isinstance(a, dict)],
                    "counts": counts,
                })
            except Exception as exc:
                self.send_json(502, {"ok": False, "message": str(exc), "error": "upstream_unavailable"})
            return
        self.send_json(404, {"ok": False, "message": "not found", "error": "not_found"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/sync":
            self.send_json(404, {"ok": False, "message": "not found", "error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self.send_json(400, {"ok": False, "action": "error", "message": "ข้อมูลว่างหรือใหญ่เกินไป", "error": "bad_size"})
            return
        try:
            raw = self.rfile.read(length)
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            self.send_json(400, {"ok": False, "action": "error", "message": "ข้อมูล JSON ไม่ถูกต้อง", "error": "invalid_json"})
            return
        try:
            result = handle_sync(body)
            log(f"sync ok action={result['action']} id={result.get('account_id')} label={result.get('label')} auth_user={result.get('auth_user')} total={result.get('accounts_count')}")
            self.send_json(200, result)
        except ValueError as exc:
            code = str(exc)
            message = {
                "missing_cookies": "ไม่พบรายการคุกกี้ในคำขอ",
                "invalid_auth_user": "auth_user ไม่ถูกต้อง (ต้องเป็นตัวเลข index เช่น 0, 1, 2)",
            }.get(code, "ข้อมูลคำขอไม่ถูกต้อง")
            self.send_json(400, {"ok": False, "action": "error", "message": message, "error": code})
        except PermissionError:
            self.send_json(400, {
                "ok": False,
                "action": "error",
                "message": "ไม่พบ SAPISID หรือ __Secure-1PSID — กรุณาล็อกอิน Gemini ก่อน",
                "error": "missing_auth_cookies",
            })
        except Exception as exc:
            log(f"sync error: {exc}")
            self.send_json(502, {
                "ok": False,
                "action": "error",
                "message": "ซิงก์ไม่สำเร็จ: " + str(exc),
                "error": "upstream_unavailable",
            })


class ReuseServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    log(f"gemini-web2api bridge listening on http://{LISTEN_HOST}:{LISTEN_PORT} -> {SERVER_URL}")
    server = ReuseServer((LISTEN_HOST, LISTEN_PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
