const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

const DEFAULT_BRIDGE = "http://127.0.0.1:8010";
const DEFAULT_ADMIN = "http://127.0.0.1:8081/admin";

function trimUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function validHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch (_) {
    return null;
  }
}

function updateWarn() {
  let warn = false;
  try {
    const u = new URL(trimUrl($("bridge").value));
    warn = u.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch (_) {}
  $("bridgeWarn").hidden = !warn;
}

async function load() {
  const c = await api.storage.local.get(["bridge", "adminUrl", "intervalMin"]);
  $("bridge").value = c.bridge || DEFAULT_BRIDGE;
  $("adminUrl").value = c.adminUrl || DEFAULT_ADMIN;
  $("intervalMin").value = c.intervalMin || 10;
  updateWarn();
}

async function ensurePermission(bridgeUrl) {
  const u = validHttpUrl(bridgeUrl);
  if (!u) throw new Error("Bridge URL ไม่ถูกต้อง");
  // Host match patterns cover every port on the host and must NOT include :port.
  const origin = u.protocol + "//" + u.hostname + "/*";
  if (api.permissions && api.permissions.contains) {
    const already = await api.permissions.contains({ origins: [origin] });
    if (already) return;
  }
  const granted = await api.permissions.request({ origins: [origin] });
  if (!granted) throw new Error("ไม่ได้อนุญาตให้ extension เข้าถึง bridge URL นี้");
}

function showResult(data) {
  const el = $("result");
  el.hidden = false;
  el.textContent = JSON.stringify(data, null, 2);
}

async function save() {
  const status = $("status");
  status.textContent = "";
  const bridge = trimUrl($("bridge").value);
  const adminUrl = trimUrl($("adminUrl").value || DEFAULT_ADMIN);
  if (!validHttpUrl(bridge)) {
    status.textContent = "Bridge URL ไม่ถูกต้อง";
    return;
  }
  if (!validHttpUrl(adminUrl)) {
    status.textContent = "Admin URL ไม่ถูกต้อง";
    return;
  }
  try {
    await ensurePermission(bridge);
  } catch (e) {
    status.textContent = String(e.message || e);
    return;
  }
  await api.storage.local.set({
    bridge,
    adminUrl,
    intervalMin: Math.max(1, Number($("intervalMin").value) || 10),
  });
  status.textContent = "บันทึกแล้ว กำลัง Sync now…";
  $("save").disabled = true;
  try {
    const r = await api.runtime.sendMessage({ type: "sync-now", force: true });
    showResult(r);
    if (r.ok) status.textContent = "สำเร็จ: " + (r.message || "");
    else status.textContent = "ล้มเหลว: " + (r.error || r.message || "ไม่ทราบสาเหตุ");
    if (r.warnings && r.warnings.length) status.textContent += " | " + r.warnings.join(" | ");
  } finally {
    $("save").disabled = false;
  }
}

async function testBridge() {
  const status = $("status");
  status.textContent = "";
  const bridge = trimUrl($("bridge").value);
  try {
    await ensurePermission(bridge);
    const resp = await fetch(bridge + "/health", { credentials: "omit" });
    const data = await resp.json().catch(() => ({}));
    showResult(data);
    status.textContent = resp.ok && data.status === "ok" ? "bridge ทำงาน (upstream " + (data.upstream && data.upstream.ok ? "ต่อได้" : "ต่อไม่ได้") + ")" : "bridge ตอบผิดปกติ";
  } catch (e) {
    status.textContent = "ทดสอบไม่สำเร็จ: " + String((e && e.message) || e);
  }
}

$("save").addEventListener("click", save);
$("test").addEventListener("click", testBridge);
$("bridge").addEventListener("input", updateWarn);
load();
