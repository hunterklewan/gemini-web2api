# Gemini Web2API (ikhsan3adi) — วิธีใช้ภาษาไทย + Extension

Fork นี้ต่อยอดจาก [`ikhsan3adi/gemini-web2api`](https://github.com/ikhsan3adi/gemini-web2api)
commit `1f763c04cf7814cdcf85087d3d46c11ef661542c` (build `v1.5.1-0.20261223230539-1f763c04cf78`)
โดยเพิ่มไฟล์สำหรับติดตั้ง/ใช้งานจริงบน Android + OpenCode และส่วนขยายซิงก์คุกกี้ไว้ใน `standalone/`

> ห้าม commit `config.json`, `accounts.json`, `cookie.json`, `.env`, API key, คุกกี้ หรือ log ขึ้น repo เด็ดขาด

## โครงสร้างใน repo

```text
standalone/
├── start.sh                  # เปิด direct proxy 18444 -> server 8081 -> bridge 8010
├── stop.sh                   # ปิดทั้งสามตัว
├── direct-connect-proxy.py   # CONNECT proxy สำหรับ DNS ของ binary Go บน Android
├── bridge.py                 # bridge 8010 รับคุกกี้จาก extension -> Admin API 8081
└── extension/                # source extension v2.2.2 + ไฟล์ build ใน extension/dist/
README-TH.md                  # เอกสารนี้
```

โค้ดหลักของ upstream (Go server, admin, account pool ฯลฯ) อยู่ในโฟลเดอร์ตามต้นฉบับ ไม่ได้แก้ไข

## พอร์ตและที่เก็บข้อมูลบนเครื่องนี้

| ส่วน | ที่อยู่ |
|---|---|
| OpenAI-compatible API | `http://127.0.0.1:8081/v1` |
| Admin UI (loopback) | `http://127.0.0.1:8081/admin` |
| Cookie bridge | `http://127.0.0.1:8010` (`GET /health`, `POST /sync`) |
| Direct CONNECT proxy | `http://127.0.0.1:18444` |
| โปรเจกต์ที่รันอยู่ | `/storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/` |
| Binary / config / accounts | `/data/user/0/com.oc.inf/files/opt/gemini-web2api-ikhsan/` |
| ไฟล์कีย์ API (ไม่ขึ้น repo) | `/data/user/0/com.oc.inf/files/home/.gemini_web2api_key` |
| Logs | `/storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/logs/` |

## เปิด / ปิด / ตรวจสถานะ

```sh
sh /storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/start.sh
sh /storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/stop.sh
curl --noproxy '*' -s http://127.0.0.1:8010/health
curl --noproxy '*' -s http://127.0.0.1:8081/admin/api/pool
```

ใน repo ใช้ `sh standalone/start.sh` / `sh standalone/stop.sh` ได้ โดยกำหนด `GEMINI_WEB2API_RUNDIR` ถ้าเก็บ runtime data ที่อื่น

## โมเดลและการตั้งค่า OpenCode

ตั้ง provider เพิ่มใน OpenCode `opencode.json` (ทั้ง global และ project ถ้าต้องการ):

```json
{
  "providers": {
    "gemini-web": {
      "name": "Gemini Web (Gemini-Web2API v1.5.1)",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:8081/v1",
        "apiKey": "{file:/data/user/0/com.oc.inf/files/home/.gemini_web2api_key}"
      }
    }
  }
}
```

โมเดลที่พบบนบัญชี Pro (`/v1/models`):

- `gemini-web/gemini-helium` — โมเดลหลัก เร็วและรองรับ thinking
- `gemini-web/gemini-4-neon` — โมเดล Pro/Ultra รองรับ thinking
- `gemini-web/gemini-auto` — โหมดอัตโนมัติ (ไม่ใช้ variant thinking)

โหมดคิด (thinking): เลือก variant `#low` / `#medium` / `#high` ของ `gemini-helium` หรือ `gemini-4-neon`
OpenCode จะส่ง `reasoning_effort` ไปเซิร์ฟเวอร์ (low→shallow, medium→medium, high→deep)
และรองรับ `@think=N` (`0` ลึกสุด, `2` กลาง, `4` ตื้นสุด) ถ้าต้องการระบุตรงในชื่อโมเดล

ถ้าแก้ config แล้วไม่เห็นโมเดล/ variant ใหม่ ให้ `/reload` หรือเปิดแชทใหม่

## Extension ซิงก์คุกกี้ (v2.2.2)

Extension `Gemini Auto Cookie Sync (Web2API)` ส่งคุกกี้ `gemini.google.com` เข้า bridge 8010
อัตโนมัติทุก 10 นาที, เมื่อคุกกี้เปลี่ยน และเมื่อเปิด popup (force sync)

ไฟล์ติดตั้ง:

- Chrome/Lemur: `standalone/extension/dist/gemini-auto-cookie-sync-2.2.2.zip`
  (หรือ `/storage/emulated/0/Download/gemini-auto-cookie-sync-2.2.2.zip`)
- Firefox Nightly: `standalone/extension/dist/gemini-auto-cookie-sync-2.2.2.xpi`
  (หรือ `/storage/emulated/0/Download/gemini-auto-cookie-sync-2.2.2.xpi`)

> แนะนำ Firefox สำหรับ Gemini Web Pro: Chrome/Lemur มักขาด `__Secure-1PSIDTS` และติด DBSC (device-bound)
> ทำให้เรียกโมเดล Pro ไม่ผ่านแม้คุกกี้จะถูกส่งเข้ากล่อง

วิธีใช้:

1. เปิด `start.sh` ให้ทั้งสามพอร์ตทำงานก่อน
2. ติดตั้ง/อัปเดต extension เป็น v2.2.2 (ถ้ามีเวอร์ชันเก่าให้ reload หรือลบตัวเก่าทิ้ง)
3. เปิด Options ของ extension ตรวจค่า
   - Bridge URL: `http://127.0.0.1:8010`
   - Admin URL: `http://127.0.0.1:8081/admin`
4. ล็อกอิน Google Gemini ด้วยบัญชีที่ต้องการ แล้วกด **Sync now** (หรือเปิด popup ใน v2.2.2 จะ force sync เอง)
5. สลับไปบัญชี Google ถัดไปแล้วกด Sync now ซ้ำ ระบบจะเพิ่มเป็น `account-2`, `account-3`, ... ในพูล
6. ทดสอบใน extension ได้ที่ปุ่ม “ทดสอบ bridge” ต้องขึ้น `bridge ทำงาน (upstream ต่อได้)`
7. ตรวจพูลด้วย `curl --noproxy '*' -s http://127.0.0.1:8010/status`

พูลมี 5 บัญชี (healthy ทั้งหมด), หมุนอัตโนมัติเมื่อโดนโควต้า/429 หรือ 401 โดยไม่ต้องรีสตาร์ท OpenCode
เมื่อสลับบัญชีแล้ว sync บัญชีเดิมซ้ำ ระบบจะอัปเดตคุกกี้ในที่เดิมและล้างสถานะ cooldown

## Admin UI / API

- เปิด `http://127.0.0.1:8081/admin` (loopback เท่านั้น)
- สถานะพูล: `GET /admin/api/pool`
- รายชื่อบัญชี (ไม่คืนค่า cookie): `GET /admin/api/accounts`
- ซิงก์คุกกี้ด้วย REST:

```sh
curl --noproxy '*' -X POST http://127.0.0.1:8081/admin/api/cookies/sync \
  -H 'Content-Type: application/json' \
  -d '{"label":"main-pro","cookie":"<cookie-json-or-cookie-header>","auth_user":"0","proxy":"http://127.0.0.1:18444"}'
```

- กลยุทธ์สลับบัญชีในหน้า Admin:
  - `round_robin` — วนบัญชีhealthyตามลำดับ (ค่าเริ่มต้น)
  - `least_used` — เลือกบัญชีที่ใช้requestน้อยสุด
  - `most_headroom` — เลือกบัญชีที่เหลือโควต้า 5 ชม./สัปดาห์มากสุด
  - `failover` — ใช้บัญชีแรกจนพังแล้วจึงข้าม

## Bridge / Proxy

- `bridge.py` ฟัง `127.0.0.1:8010`: `GET /health` คืนรูปแบบที่ extension เก่าตรวจได้ (`status:"ok"`, `upstream.ok:true`), `POST /sync` รับ `{cookies, force}` จาก extension แล้วเรียก Admin API `http://127.0.0.1:8081/admin/api/cookies/sync`
- `bridge.py` จับคู่คุกกี้เดิมด้วย `SAPISID` / `__Secure-1PSID` (ไม่สน `PSIDTS` ที่หมุนบ่อย) เพื่ออัปเดตบัญชีเดิม ไม่สร้างซ้ำ
- **ห้าม log หรือพิมพ์ค่าคุกกี้/API key**
- `direct-connect-proxy.py` จำเป็นบน Android เพราะ binary Go แบบ static resolve DNS เองไม่ได้ (`[::1]:53 connection refused`); proxy อนุญาตเฉพาะโดเมน Google ที่จำเป็น
- ห้ามใช้ `curl --noproxy '*'` กับ proxy URL (จะข้าม proxy ไปเลย); ใช้ `curl -x http://127.0.0.1:18444 ...` สำหรับทดสอบ proxy

## ความปลอดภัย

- API key เก็บใน `/data/user/0/com.oc.inf/files/home/.gemini_web2api_key` (นอก repo)
- `config.json` และ `accounts.json` อยู่ใต้ `/data/user/0/com.oc.inf/files/opt/gemini-web2api-ikhsan/` โหมด 600
- ห้าม commit/push ไฟล์เหล่านี้หรือ log ขึ้น GitHub
