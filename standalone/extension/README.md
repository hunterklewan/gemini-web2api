# Gemini Auto Cookie Sync (Web2API) v2.2.5

Extension สำหรับ **Google Chrome / Chromium / Edge / Brave / Lemur** และ **Firefox** ที่ดึง cookie ของ `google.com` / `gemini.google.com` ในบราวเซอร์ แล้วส่งเข้า Gemini-Web2API v1.5.1 (ikhsan3adi) ผ่าน local bridge อัตโนมัติ

## ส่วนประกอบ
- `background.js` — อ่าน cookie และส่งไป `POST http://127.0.0.1:8010/sync`
  - ตรวจอัตโนมัติทุก 10 นาที (ตั้งได้ในหน้า Settings)
  - ตรวจเร็วขึ้นทุกครั้งที่ cookie สำคัญเปลี่ยน เช่น `__Secure-1PSIDTS`, `OSID`, `__Secure-1PSID`
  - ส่งแบบ `force=false` สำหรับอัตโนมัติ (ข้ามถ้าเซิร์ฟเวอร์มีบัญชีพร้อมใช้อยู่แล้ว) และ `force=true` สำหรับปุ่ม Sync now
  - เปิดป๊อปอัป extension แล้วจะซิงก์ `force=true` อัตโนมัติ (สลับบัญชีในเบราว์เซอร์ → เปิดป๊อปอัป → บัญชีใหม่เข้าพูลทันที; ปุ่ม Sync now กดซ้ำได้)
  - สแกนทุก cookie store, cookie ปกติ, partitioned cookies (`partitionKey`, Chrome 116+) และหลาย top-level site
  - **v2.2.4:** แยกซิงก์และส่ง cookie เป็นราย cookie store/container — รองรับ Firefox Multi-Account Containers หลายบัญชีพร้อมกัน (แต่ละ container ถูกส่งเข้า bridge แยกครั้งและจับคู่บัญชีด้วย SAPISID ของตัวเอง)
  - **v2.2.5:** รองรับหลายบัญชีใน Firefox/Chrome **โปรไฟล์เดียวกัน** ผ่าน Google multi-login — เปิดแท็บ `gemini.google.com` ของแต่ละบัญชี (`/u/0/`, `/u/1/`, `/u/2/` …) ค้างไว้ แล้วกด Sync now; extension อ่านเลข `authuser` จากแท็บและส่ง `auth_user` ไปกับคุกกี้ให้ bridge สร้าง/อัปเดตบัญชีแยกกัน (ต้องมี bridge v2.2.5 ที่รองรับ `auth_user`)
- `manifest.json` — manifest สำหรับ Chrome / Chromium / Edge / Brave / Lemur (MV3 service worker)
- `manifest.firefox.json` — manifest สำหรับ Firefox (MV3 background scripts + Gecko id เดิม `gemini-web2api-mag1c-sync@local.dev`)
- `build.py` — สร้าง ZIP (Chrome/Chromium) และ XPI (Firefox) แบบ flat 8 ไฟล์
- `/storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/bridge.py` — bridge ในเครื่อง (`127.0.0.1:8010`) ที่รับ cookie จาก extension แล้วเรียก Admin API ของเซิร์ฟเวอร์ (`127.0.0.1:8081`) โดยไม่มี `Origin` header

## ไฟล์ติดตั้ง
- **Chrome / Chromium / Edge / Brave / Lemur:** `gemini-auto-cookie-sync-2.2.5.zip`
- **Firefox Nightly (แนะนำสำหรับ Gemini Web Pro):** `gemini-auto-cookie-sync-2.2.5.xpi`

## ติดตั้งบน Google Chrome / Chromium / Edge / Brave (Desktop)
1. ตรวจว่า bridge รันอยู่: `sh /storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/start.sh` แล้วทดสอบ `curl --noproxy '*' http://127.0.0.1:8010/health`
2. แตกไฟล์ `gemini-auto-cookie-sync-2.2.5.zip` ไว้ในโฟลเดอร์ถาวร (ต้องเห็น `manifest.json` อยู่ด้านในสุด)
3. เปิด `chrome://extensions` (Edge ใช้ `edge://extensions`, Brave ใช้ `brave://extensions`) → เปิด **Developer mode**
4. กด **Load unpacked** → เลือกโฟลเดอร์ที่แตกไว้
5. เปิด `gemini.google.com` ให้ล็อกอินอยู่
6. เปิดป๊อปอัปของ extension → ระบบจะซิงก์อัตโนมัติ (หรือกด **Sync now** ซ้ำ) → ดูสถานะ cookie และผลการซิงก์
7. ดูผลในป๊อปอัป หรือใน Admin: `http://127.0.0.1:8081/admin`

หมายเหตุ: Chrome Desktop ไม่มีปุ่มโหลด `.zip` ตรง ๆ ให้แตก ZIP แล้ว Load unpacked; ถ้าใช้ Lemur/Chromium ที่รองรับ ให้กด Load extension/zip แล้วเลือก ZIP ได้เลย

## ติดตั้งบน Lemur (Android)
1. เปิด Lemur → Extensions → Developer mode → Load extension/zip → เลือก `gemini-auto-cookie-sync-2.2.5.zip` (หรือโหลดจากโฟลเดอร์ `extension/` แบบ unpacked)
2. เปิด `gemini.google.com` ให้ล็อกอินอยู่
3. เปิดป๊อปอัป extension → ซิงก์อัตโนมัติ หรือกด **Sync now**
4. Admin: `http://127.0.0.1:8081/admin`

## ติดตั้งบน Firefox Nightly (Android / Desktop) — แนะนำสำหรับบัญชี Pro
Firefox ไม่ผูก session แบบ DBSC จึงมี `__Secure-1PSIDTS` ให้ใช้จริง (extension นี้ unsigned ต้องใช้ Nightly หรือ Firefox ที่ปิด signature check)

1. ติดตั้ง Firefox Nightly จาก Play Store
2. Settings → About Firefox → แตะโลโก้ 5 ครั้ง (เปิด debug menu)
3. Settings → Secret settings / Debug menu → เปิด **Install extension from file**
4. เปิด `about:config` → ค้นหา `xpinstall.signatures.required` → ตั้งเป็น `false`
5. Settings → Install extension from file → เลือก `gemini-auto-cookie-sync-2.2.5.xpi` (ถ้ามีเวอร์ชันเก่าติดตั้งอยู่ จะอัปเดตทับได้ทันทีเพราะ id เดิม)
6. ล็อกอิน `gemini.google.com` ใน Firefox
7. เปิดป๊อปอัป extension → ระบบจะซิงก์อัตโนมัติ (หรือกด **Sync now** ซ้ำ)
8. ดูผลใน Admin: `http://127.0.0.1:8081/admin`

## Google Chrome บน Android
- **Google Chrome (Android) ยังไม่รองรับ extension** จึงติดตั้งไฟล์ ZIP/XPI ไม่ได้
- บนมือถือ Android ให้ใช้ **Firefox Nightly (XPI)** หรือ **Lemur / Chromium ที่รองรับ extension (ZIP)**
- Chrome Desktop ใช้งาน extension นี้ได้ตามขั้นตอนด้านบน แต่ถ้าบัญชี Google ถูกผูก DBSC อาจซิงก์แล้วทดสอบ upstream ไม่ผ่าน (ดูหมายเหตุด้านล่าง)

## หลายบัญชีในเบราว์เซอร์เดียว
- **Firefox Multi-Account Containers:** ติดตั้ง extension ครั้งเดียว ใช้ 1 container ต่อ 1 บัญชี Google — กด **Sync now** ครั้งเดียว ระบบอ่านทุก container ที่ล็อกอิน Google อยู่ และส่งเข้าพูลเป็นคนละบัญชี (จับคู่บัญชีเดิมด้วย SAPISID + auth_user)
- **หลายบัญชีในโปรไฟล์เดียว (Firefox หรือ Chrome Desktop):** ล็อกอิน Google หลายบัญชีในโปรไฟล์เดียว แล้วเปิดแท็บ `gemini.google.com` ของแต่ละบัญชีค้างไว้ (URL จะมี `/u/0/`, `/u/1/`, `/u/2/` … หรือ `?authuser=N`) จากนั้นกด **Sync now** — v2.2.5 จะดึงเลข `authuser` จากแท็บเหล่านั้น และส่งคุกกี้พร้อม `auth_user` แยกเป็นรายบัญชี. ถ้าไม่มีแท็บ Gemini เปิดอยู่เลย จะถือว่าเป็นบัญชี 0 ตามเดิม; ต้องอัปเดต bridge ฝั่งเซิร์ฟเวอร์เป็น v2.2.5 ด้วย (rerun `start.sh` หลังอัปเดต)
- **Chrome/Chromium:** แต่ละโปรไฟล์มี cookie store ของตัวเอง; ใช้หลายโปรไฟล์หรือเปิดหลายแท็บ Gemini ตามข้อบน
- ถ้าต้องการซิงก์บัญชีใหม่ ให้สลับไปแท็บ Gemini ของบัญชีนั้นแล้วกด Sync now (หรือเปิดป๊อปอัป ซึ่ง force sync เอง)
- หลังอัปเดต extension เป็น v2.2.5 ให้ reload extension ในหน้า extensions (หรือปิด-เปิดเบราว์เซอร์) แล้วกด **Sync now** หนึ่งครั้ง

## ตั้งค่า
- Bridge URL: ค่าเริ่มต้น `http://127.0.0.1:8010` (ได้ host permission ใน manifest แล้ว ไม่ต้องกดขอเพิ่ม)
- Admin URL: ค่าเริ่มต้น `http://127.0.0.1:8081/admin` (ปุ่ม "เปิดหน้า Import")
- รอบซิงก์อัตโนมัติ: ค่าเริ่มต้น 10 นาที

## หมายเหตุ
- extension เก่า (`Gemini Web2API Cookie Sync`, `Gemini Api Agent`) และ extension ใน Lemur ให้ปิด/ลบออกก่อน กันซิงก์ทับกัน
- **Chrome/Chromium และ DBSC:** extension พยายามอ่านคุกกี้ให้ครบที่สุดรวม partitioned cookies แต่ Chrome/Chromium ที่ลงชื่อ Google แล้วอาจผูก session กับอุปกรณ์ด้วย DBSC ทำให้ `__Secure-1PSIDTS` ถูกจำกัดหรือเซิร์ฟเวอร์นำไปใช้ต่อไม่ได้ (มักได้ HTTP 401/403 ตอนทดสอบบัญชี) — extension จะขึ้นคำเตือนถ้าไม่พบ `__Secure-1PSIDTS`; ถ้าเจอปัญหานี้กับบัญชี Pro ให้ใช้ Firefox Nightly
- ทางเลือกถ้าไม่ใช้ extension บน Firefox: คัดลอก cookie จาก Firefox ไปวางใน Admin → Import account → Import from cookie (ต้องมี `__Secure-1PSIDTS` + `OSID`)
- หลัง import สำเร็จ เซิร์ฟเวอร์จะหมุน `__Secure-1PSIDTS` เองทุก 10 นาที; ไม่ควรใช้บัญชี Google เดียวกันกับบริการอื่นพร้อมกัน
