// Auto cookie sync: reads Google cookies for gemini.google.com and posts them
// to the local bridge (default http://127.0.0.1:8010/sync). The bridge is the
// only thing that talks to the Gemini-Web2API admin API, because that
// API rejects cross-origin requests from extensions.

const api = globalThis.browser ?? globalThis.chrome;

const GEMINI_URL = "https://gemini.google.com/";
const DEFAULT_BRIDGE = "http://127.0.0.1:8010";
const DEFAULT_ADMIN_URL = "http://127.0.0.1:8081/admin";
const ALARM_PERIODIC = "periodic-sync";
const ALARM_SOON = "sync-soon";
const WATCHED = new Set([
  "__Secure-1PSIDTS",
  "__Secure-1PSID",
  "__Secure-3PSID",
  "OSID",
  "__Secure-OSID",
  "SAPISID",
  "__Secure-1PSIDRTS",
]);

const DEFAULTS = {
  bridge: DEFAULT_BRIDGE,
  adminUrl: DEFAULT_ADMIN_URL,
  intervalMin: 10,
};

async function loadConfig() {
  const stored = await api.storage.local.get(Object.keys(DEFAULTS));
  const cfg = { ...DEFAULTS, ...stored };
  cfg.bridge = String(cfg.bridge || DEFAULT_BRIDGE).replace(/\/+$/, "");
  cfg.adminUrl = String(cfg.adminUrl || DEFAULT_ADMIN_URL);
  cfg.intervalMin = Math.max(1, Number(cfg.intervalMin) || DEFAULTS.intervalMin);
  return cfg;
}

function isGoogleDomain(domain) {
  const d = String(domain || "").toLowerCase().replace(/^\./, "");
  return d === "google.com" || d.endsWith(".google.com");
}

// Top-level sites under which Google may store Partitioned (CHIPS) cookies.
// Chrome's cookies.getAll returns only unpartitioned cookies unless a
// partitionKey is supplied, which can hide __Secure-1PSIDTS from the export.
const PARTITION_SITES = [
  "https://gemini.google.com",
  "https://accounts.google.com",
  "https://www.google.com",
  "https://google.com",
];

async function queryCookies(query) {
  try {
    return await api.cookies.getAll(query);
  } catch (_) {
    return [];
  }
}

// Each browser cookie store (Firefox Multi-Account Container, profile store,
// private store, etc.) holds a separate login. Read each store separately so
// cookies from one store cannot overwrite another store's account when
// deduplicating by cookie name/domain/path.
async function cookieStores() {
  const stores = [];
  const seen = new Set();
  try {
    for (const store of await api.cookies.getAllCookieStores()) {
      if (!store || !store.id || seen.has(store.id)) continue;
      seen.add(store.id);
      stores.push({
        id: store.id,
        tabIds: Array.isArray(store.tabIds) ? store.tabIds : [],
      });
    }
  } catch (_) {}
  if (!stores.length) stores.push({ id: undefined, tabIds: [] });
  return stores;
}

function authIndexFromTab(tab) {
  const rawUrl = tab && typeof tab.url === "string" ? tab.url : "";
  if (!rawUrl) return null;
  let u;
  try {
    u = new URL(rawUrl);
  } catch (_) {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  if (host !== "gemini.google.com" && host !== "accounts.google.com") return null;
  let index = null;
  const pathMatch = u.pathname.match(/^\/u\/(\d+)(?:\/|$)/);
  if (pathMatch) {
    index = pathMatch[1];
  } else if (host === "gemini.google.com") {
    const queryIndex = u.searchParams.get("authuser");
    if (queryIndex && /^\d{1,3}$/.test(queryIndex)) index = queryIndex;
  }
  if (index === null) {
    // A bare gemini.google.com tab is the default account (authuser 0).
    return host === "gemini.google.com" ? "0" : null;
  }
  if (!/^\d{1,3}$/.test(index)) return null;
  return String(parseInt(index, 10));
}

// Some Google profiles keep several accounts in one cookie jar and select
// them with the authuser index in the URL (/u/1/, /u/2/ or ?authuser=1).
// Map the Gemini tabs open in each cookie store to those indexes so the
// bridge can create/find a separate pool account per authuser value.
async function detectAuthUsers(stores) {
  let tabs = [];
  try {
    tabs = await api.tabs.query({});
  } catch (_) {}
  const storeByTabId = new Map();
  for (const store of stores) {
    if (!store || !store.id) continue;
    for (const tabId of store.tabIds || []) storeByTabId.set(tabId, store.id);
  }
  const byStore = new Map();
  for (const tab of tabs || []) {
    const index = authIndexFromTab(tab);
    if (index === null) continue;
    let key;
    if (typeof tab.cookieStoreId === "string" && tab.cookieStoreId) {
      key = tab.cookieStoreId;
    } else if (tab.id != null && storeByTabId.has(tab.id)) {
      key = storeByTabId.get(tab.id);
    } else {
      key = "__all__";
    }
    if (!byStore.has(key)) byStore.set(key, new Set());
    byStore.get(key).add(index);
  }
  if (!byStore.size) byStore.set("__all__", new Set());
  return { byStore };
}

function authUsersForStore(storeId, detection) {
  let set = detection.byStore.get(storeId || "");
  if (!set || !set.size) set = detection.byStore.get("__all__");
  if (!set || !set.size) set = new Set(["0"]);
  return [...set].sort((a, b) => Number(a) - Number(b));
}

// Read cookies applicable to gemini.google.com and all google.com subdomains
// (accounts.google.com cookies can help the server issue a fresh OSID).
// Includes Partitioned cookies in every store and known partition site.
// Returns [{ storeId, cookies }] with one session per cookie store.
async function readCookieSessions(stores) {
  const storeInfos = stores || await cookieStores();
  const sessions = [];
  for (const store of storeInfos) {
    const storeId = store && store.id;
    const storePart = storeId ? { storeId } : {};
    const queries = [];
    queries.push({ domain: "google.com", ...storePart });
    for (const url of [
      GEMINI_URL,
      "https://accounts.google.com/",
      "https://www.google.com/",
      "https://google.com/",
    ]) {
      queries.push({ url, ...storePart });
    }
    // Empty partitionKey asks Chromium for all partitioned cookies (Chrome 116+;
    // harmless if rejected on older builds because each query is caught below).
    queries.push({ partitionKey: {}, ...storePart });
    queries.push({ domain: "google.com", partitionKey: {}, ...storePart });
    for (const topLevelSite of PARTITION_SITES) {
      queries.push({ domain: "google.com", partitionKey: { topLevelSite }, ...storePart });
      queries.push({ url: GEMINI_URL, partitionKey: { topLevelSite }, ...storePart });
    }

    const lists = await Promise.all(queries.map(queryCookies));
    const seen = new Set();
    const cookies = [];
    for (const list of lists) {
      for (const c of list || []) {
        if (!c || !c.name || !c.value || !isGoogleDomain(c.domain)) continue;
        const part = c.partitionKey && c.partitionKey.topLevelSite
          ? String(c.partitionKey.topLevelSite)
          : "";
        const key = `${c.name}|${c.domain}|${c.path || "/"}|${part}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const item = {
          name: c.name,
          value: c.value,
          domain: c.domain,
          path: c.path || "/",
          secure: !!c.secure,
          httpOnly: !!c.httpOnly,
        };
        if (c.sameSite) item.sameSite = c.sameSite;
        if (typeof c.expirationDate === "number") item.expires = c.expirationDate;
        if (c.partitionKey && c.partitionKey.topLevelSite) {
          item.partitionKey = { topLevelSite: c.partitionKey.topLevelSite };
        }
        cookies.push(item);
      }
    }
    if (cookies.length) sessions.push({ storeId: storeId || "", cookies });
  }
  return sessions;
}

async function cookieStatus() {
  const stores = await cookieStores();
  const sessions = await readCookieSessions(stores);
  const detection = await detectAuthUsers(stores);
  const cookies = sessions.flatMap((s) => s.cookies || []);
  const names = new Set(cookies.map((c) => c.name));
  const authUsers = new Set();
  let readySessions = 0;
  let readyLogins = 0;
  for (const session of sessions) {
    const n = new Set((session.cookies || []).map((c) => c.name));
    if (!n.has("__Secure-1PSID") || !n.has("SAPISID")) continue;
    readySessions += 1;
    const indexes = authUsersForStore(session.storeId, detection);
    readyLogins += indexes.length;
    for (const index of indexes) authUsers.add(index);
  }
  return {
    count: cookies.length,
    sessionCount: sessions.length,
    readySessions,
    readyLogins,
    authUsers: [...authUsers].sort((a, b) => Number(a) - Number(b)),
    hasPSID: names.has("__Secure-1PSID"),
    hasSAPISID: names.has("SAPISID"),
    hasOSID: names.has("OSID") || names.has("__Secure-OSID"),
    hasPSIDTS: names.has("__Secure-1PSIDTS") || names.has("__Secure-3PSIDTS"),
    hasPSIDRTS: names.has("__Secure-1PSIDRTS"),
  };
}

async function syncOnce(reason, force) {
  const result = { at: Date.now(), reason, force: !!force, items: [], warnings: [] };
  const addWarning = (text) => {
    if (text && !result.warnings.includes(text)) result.warnings.push(text);
  };
  try {
    const cfg = await loadConfig();
    const stores = await cookieStores();
    const sessions = await readCookieSessions(stores);
    const detection = await detectAuthUsers(stores);
    const ready = [];
    for (const session of sessions) {
      const names = new Set(session.cookies.map((c) => c.name));
      if (names.has("__Secure-1PSID") && names.has("SAPISID")) {
        const authUsers = authUsersForStore(session.storeId, detection);
        ready.push({ session, names, authUsers });
      }
    }
    if (!ready.length) {
      throw new Error("ยังไม่พบ cookie การล็อกอิน Google — เปิด gemini.google.com แล้วล็อกอินก่อน");
    }

    let okCount = 0;
    let lastOk = null;
    const labels = [];
    const failures = [];
    for (const { session, names, authUsers } of ready) {
      if (!names.has("OSID") && !names.has("__Secure-OSID")) {
        addWarning("ไม่พบ OSID — เปิดหน้า gemini.google.com สักครั้งแล้วกด Sync now อีกที");
      }
      if (!names.has("__Secure-1PSIDTS") && !names.has("__Secure-3PSIDTS")) {
        addWarning("ไม่พบ __Secure-1PSIDTS — Chrome/Chromium ที่ผูกอุปกรณ์ (DBSC) อาจไม่ส่ง cookie ตัวนี้ ทำให้เซิร์ฟเวอร์ปฏิเสธได้; แนะนำ Firefox Nightly สำหรับบัญชี Pro");
      }
      for (const authUser of authUsers) {
        try {
          const response = await fetch(cfg.bridge + "/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cookies: session.cookies,
              force: !!force,
              auth_user: authUser,
            }),
            credentials: "omit",
          });
          let data = {};
          try {
            data = await response.json();
          } catch (_) {}
          if (!response.ok) {
            throw new Error(data.message || data.error || "HTTP " + response.status);
          }
          if (!data.ok) {
            throw new Error(data.error || data.message || "ซิงค์ไม่สำเร็จ");
          }
          okCount += 1;
          lastOk = data;
          const rawLabel = data.label || data.account_id || "";
          const accountAuthUser = String(data.auth_user || authUser);
          const shownLabel = rawLabel && accountAuthUser !== "0"
            ? `${rawLabel} [authuser ${accountAuthUser}]`
            : rawLabel;
          if (shownLabel && !labels.includes(shownLabel)) labels.push(shownLabel);
          for (const warning of data.warnings || []) addWarning(warning);
        } catch (e) {
          const message = String((e && e.message) || e);
          const where = `${session.storeId || "default"}/authuser ${authUser}`;
          failures.push(`${where}: ${message}`);
        }
      }
    }

    if (lastOk) {
      result.accounts = (lastOk.accounts || []).map((a) => ({
        account_id: a.account_id || "",
        email: a.email || "",
        state: a.state || "",
        enabled: a.enabled !== false,
        last_error: a.last_error || "",
        auth_user: a.auth_user != null ? String(a.auth_user) : "",
      }));
      result.counts = lastOk.counts || null;
    }
    result.ok = okCount > 0;
    result.partial = result.ok && failures.length > 0;
    if (result.ok) {
      const total = lastOk && lastOk.counts ? lastOk.counts.total : null;
      if (okCount === 1 && !failures.length) {
        result.message = (lastOk && lastOk.message) || "ซิงค์สำเร็จ";
      } else {
        result.message = `ซิงก์แล้ว ${okCount} บัญชี: ${labels.join(", ") || "สำเร็จ"}${total != null ? ` (พูลมี ${total} บัญชี)` : ""}`;
        if (failures.length) {
          result.message += ` | ล้มเหลว ${failures.length}: ${failures.join("; ")}`;
          result.error = failures.join("; ");
        }
      }
    } else {
      result.error = failures.join("; ") || "ซิงค์ไม่สำเร็จ";
    }
  } catch (e) {
    result.ok = false;
    result.error = String((e && e.message) || e);
  }
  await api.storage.local.set({ lastResult: result });
  return result;
}

let inflight = null;
function runSync(reason, force) {
  if (inflight) return inflight;
  inflight = syncOnce(reason, force).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function schedule() {
  const cfg = await loadConfig();
  await api.alarms.clear(ALARM_PERIODIC);
  api.alarms.create(ALARM_PERIODIC, { delayInMinutes: 0.5, periodInMinutes: cfg.intervalMin });
}

api.runtime.onInstalled.addListener(async () => {
  const stored = await api.storage.local.get(Object.keys(DEFAULTS));
  await api.storage.local.set({
    bridge: stored.bridge || DEFAULT_BRIDGE,
    adminUrl: stored.adminUrl || DEFAULT_ADMIN_URL,
    intervalMin: Number(stored.intervalMin) || DEFAULTS.intervalMin,
  });
  await schedule();
  runSync("ติดตั้ง", false);
});

api.runtime.onStartup.addListener(() => {
  schedule();
  runSync("เริ่มทำงาน", false);
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.bridge || changes.intervalMin || changes.adminUrl) schedule();
});

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_PERIODIC) runSync("อัตโนมัติ", false);
  else if (alarm.name === ALARM_SOON) runSync("cookie เปลี่ยน", false);
});

// Cookie rotation may change several cookies in a row; debounce into one sync.
api.cookies.onChanged.addListener(({ cookie, removed }) => {
  if (removed || !cookie || !WATCHED.has(cookie.name)) return;
  if (!isGoogleDomain(cookie.domain)) return;
  api.alarms.create(ALARM_SOON, { delayInMinutes: 0.5 });
});

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;
  if (msg.type === "sync-now") {
    runSync("manual", msg.force !== false).then(sendResponse);
    return true;
  }
  if (msg.type === "check-cookies") {
    cookieStatus().then(sendResponse).catch((e) => sendResponse({ error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === "get-config") {
    loadConfig().then(sendResponse);
    return true;
  }
  return false;
});
