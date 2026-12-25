const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

function addLine(text, className) {
  const li = document.createElement("li");
  if (className) li.className = className;
  li.textContent = text;
  $("messages").appendChild(li);
}

function renderCookies(s) {
  if (!s || s.error) {
    $("cookieStatus").textContent = "ตรวจ cookie ไม่ได้: " + ((s && s.error) || "ไม่ทราบสาเหตุ");
    return;
  }
  const sessions = Number(s.sessionCount) || 0;
  const ready = Number(s.readySessions) || 0;
  const readyLogins = Number(s.readyLogins) || ready;
  const authUsers = Array.isArray(s.authUsers) && s.authUsers.length
    ? ` | authuser: ${s.authUsers.join(", ")}`
    : "";
  const storeInfo = sessions > 1 ? ` จาก ${sessions} บัญชี/คอนเทนเนอร์` : "";
  if (!s.hasPSID || !s.hasSAPISID) {
    $("cookieStatus").textContent = `พบ cookie Google ${s.count} ตัว แต่ยังไม่พบการล็อกอิน (__Secure-1PSID / SAPISID) — เปิด gemini.google.com แล้วล็อกอินก่อน`;
    $("cookieStatus").className = "box fail";
    return;
  }
  const missing = [];
  if (!s.hasOSID) missing.push("OSID");
  if (!s.hasPSIDTS) missing.push("__Secure-1PSIDTS");
  if (missing.length) {
    $("cookieStatus").textContent = `พบ cookie ${s.count} ตัว${storeInfo} แต่ขาด: ${missing.join(", ")} — อาจซิงค์ไม่ผ่าน${authUsers}`;
    $("cookieStatus").className = "box warn";
  } else {
    $("cookieStatus").textContent = `พร้อม: พบ cookie ${s.count} ตัว${storeInfo}${readyLogins ? ` (จะซิงก์ ${readyLogins} บัญชี)` : ""}${authUsers} — มี PSID, SAPISID, OSID, PSIDTS`;
    $("cookieStatus").className = "box ok";
  }
}

function renderResult(r) {
  $("messages").textContent = "";
  if (!r) {
    $("summary").textContent = "ยังไม่เคยซิงค์";
    $("summary").className = "box";
    return;
  }
  const when = new Date(r.at).toLocaleString("th-TH");
  if (r.ok) {
    $("summary").textContent = `${when} — ${r.message || "ซิงค์สำเร็จ"}`;
    $("summary").className = r.partial ? "box warn" : "box ok";
  } else {
    $("summary").textContent = `${when} — ล้มเหลว: ${r.error || r.message || "ไม่ทราบสาเหตุ"}`;
    $("summary").className = "box fail";
  }
  for (const w of r.warnings || []) addLine("⚠ " + w, "warn");
  for (const a of r.accounts || []) {
    const auth = a.auth_user != null && a.auth_user !== "" && String(a.auth_user) !== "0" ? ` [u${a.auth_user}]` : "";
    addLine(`${a.email || a.account_id}${auth} — ${a.state || "?"}${a.last_error ? " (" + a.last_error + ")" : ""}`, a.state === "available" ? "ok" : "");
  }
}

let cachedConfig = null;

async function refresh() {
  const cfg = await api.runtime.sendMessage({ type: "get-config" });
  cachedConfig = cfg || null;
  $("bridge").textContent = "bridge: " + ((cfg && cfg.bridge) || "");
  const status = await api.runtime.sendMessage({ type: "check-cookies" });
  renderCookies(status);
  const stored = await api.storage.local.get("lastResult");
  renderResult(stored.lastResult);
}

async function syncNow() {
  if ($("syncNow").disabled) return;
  $("syncNow").disabled = true;
  $("summary").textContent = "กำลังส่ง cookie ทุกบัญชี/คอนเทนเนอร์ และตรวจบัญชี…";
  $("summary").className = "box";
  $("messages").textContent = "";
  try {
    const result = await api.runtime.sendMessage({ type: "sync-now", force: true });
    renderResult(result);
    const status = await api.runtime.sendMessage({ type: "check-cookies" });
    renderCookies(status);
  } catch (e) {
    renderResult({ at: Date.now(), ok: false, error: String((e && e.message) || e) });
  } finally {
    $("syncNow").disabled = false;
  }
}

$("syncNow").addEventListener("click", syncNow);

$("openOptions").addEventListener("click", () => api.runtime.openOptionsPage());

$("openAdmin").addEventListener("click", () => {
  const url = (cachedConfig && cachedConfig.adminUrl) || "http://127.0.0.1:8081/admin";
  if (api.tabs && api.tabs.create) api.tabs.create({ url });
  else window.open(url, "_blank");
});

refresh()
  .catch((e) => renderResult({ at: Date.now(), ok: false, error: String((e && e.message) || e) }))
  .finally(syncNow);
