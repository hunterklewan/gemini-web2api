# Gemini Auto Cookie Sync (Web2API) v2.2.2

Extension สำหรับ Chrome/Lemur/Firefox ที่ดึง cookie ของ `google.com` / `gemini.google.com` ในบราวเซอร์ แล้วส่งเข้า Gemini-Web2API v1.5.1 (ikhsan3adi) ผ่าน local bridge อัตโนมัติ

## ส่วนประกอบ
- `background.js` — อ่าน cookie และส่งไป `POST http://127.0.0.1:8010/sync`
  - ตรวจอัตโนมัติทุก 10 นาที (ตั้งได้ในหน้า Settings)
  - ตรวจเร็วขึ้นทุกครั้งที่ cookie สำคัญเปลี่ยน เช่น `__Secure-1PSIDTS`, `OSID`, `__Secure-1PSID`
  - ส่งแบบ `force=false` สำหรับอัตโนมัติ (ข้ามถ้าเซิร์ฟเวอร์มีบัญชีพร้อมใช้อยู่แล้ว) และ `force=true` สำหรับปุ่ม Sync now
  - เปิดป๊อปอัป extension แล้วจะซิงก์ `force=true` อัตโนมัติ (สลับบัญชีในเบราว์เซอร์ → เปิดป๊อปอัป → บัญชีใหม่เข้าพูลทันที; ปุ่ม Sync now กดซ้ำได้)
  - สแกนทั้ง cookie ปกติและ partitioned cookies (`partitionKey`) — สำหรับ Chrome/Lemur
- `/storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/bridge.py` — bridge ในเครื่อง (`127.0.0.1:8010`) ที่รับ cookie จาก extension แล้วเรียก Admin API ของเซิร์ฟเวอร์ใหม่ (`127.0.0.1:8081`) โดยไม่มี `Origin` header

## ติดตั้งบน Chrome / Lemur
1. ตรวจว่า bridge รันอยู่: `sh /storage/emulated/0/Documents/Codex/gemini/gemini-web2api-ikhsan/start.sh` แล้วทดสอบ `curl --noproxy '*' http://127.0.0.1:8010/health`
2. เปิด Lemur → Extensions → Developer mode → Load extension/zip → เลือก `gemini-auto-cookie-sync-2.2.2.zip`
3. เปิดหน้า `gemini.google.com` ให้ล็อกอินอยู่
4. เปิดป๊อปอัปของ extension → ระบบจะซิงก์อัตโนมัติ (หรือกด **Sync now** ซ้ำ) → ดูสถานะ cookie และผลการซิงก์
5. ดูผลในป๊อปอัป หรือใน Admin: `http://127.0.0.1:8081/admin`

## ติดตั้งบน Firefox Nightly (Android) — แนะนำ
Firefox ไม่ผูก session แบบ DBSC จึงมี `__Secure-1PSIDTS` ให้ใช้จริง (extension นี้ unsigned ต้องใช้ Nightly)

1. ติดตั้ง Firefox Nightly จาก Play Store
2. Settings → About Firefox → แตะโลโก้ 5 ครั้ง (เปิด debug menu)
3. Settings → Secret settings / Debug menu → เปิด **Install extension from file**
4. เปิด `about:config` → ค้นหา `xpinstall.signatures.required` → ตั้งเป็น `false`
5. Settings → Install extension from file → เลือก `/storage/emulated/0/Download/gemini-auto-cookie-sync-2.2.2.xpi`
6. ล็อกอิน `gemini.google.com` ใน Firefox
7. เปิดป๊อปอัป extension → ระบบจะซิงก์อัตโนมัติ (หรือกด **Sync now** ซ้ำ) → ดูสถานะ cookie และผลการซิงก์
8. ดูผลใน Admin: `http://127.0.0.1:8081/admin`

## ตั้งค่า
- Bridge URL: ค่าเริ่มต้น `http://127.0.0.1:8010` (ได้ host permission ใน manifest แล้ว ไม่ต้องกดขอเพิ่ม)
- Admin Import URL: ค่าเริ่มต้น `http://127.0.0.1:8081/admin` (ปุ่ม "เปิดหน้า Import")
- รอบซิงก์อัตโนมัติ: ค่าเริ่มต้น 10 นาที

## หมายเหตุ
- extension เก่า (`Gemini Web2API Cookie Sync`, `Gemini Api Agent`) และ extension ใน Lemur ให้ปิด/ลบออกก่อน กันซิงก์ทับกัน
- **Lemur/Chrome ใช้ไม่ได้**: cookie ขาด `__Secure-1PSIDTS` และถูกผูกอุปกรณ์ (DBSC) — ทดสอบแล้วทั้ง extension v2.1.0 (partitioned scan) และ RotateCookies ฝั่งเซิร์ฟเวอร์ด้วย uTLS ของเซิร์ฟเวอร์ ได้ HTTP 401 จึงต้องใช้ Firefox เท่านั้น
- ทางเลือกถ้าไม่ใช้ extension บน Firefox: คัดลอก cookie จาก Firefox ไปวางใน Admin → Import account → Import from cookie (ต้องมี `__Secure-1PSIDTS` + `OSID`)
- หลัง import สำเร็จ เซิร์ฟเวอร์จะหมุน `__Secure-1PSIDTS` เองทุก 10 นาที; ไม่ควรใช้บัญชี Google เดียวกันกับบริการอื่นพร้อมกัน
