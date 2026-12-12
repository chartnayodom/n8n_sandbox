# 07 · Deploy และดูแลระบบ

> **ขั้นตอน deploy ที่ใช้จริง (SSH + สคริปต์): [11-deploy-vps-ssh.md](11-deploy-vps-ssh.md)** — เอกสารนี้เป็นภาพรวม + งานดูแลประจำ

คู่มือฉบับเต็มเดิม: [`SETUP_AND_MAINTENANCE_GUIDE.md`](../SETUP_AND_MAINTENANCE_GUIDE.md) (ส่วน troubleshooting ยังใช้ได้ ยกเว้นที่ระบุไว้ใน README ของ archive)
บันทึกการตั้ง VPS จริง: [`docs/sessions/2026-11-12-vps-setup.md`](../docs/sessions/2026-11-12-vps-setup.md)

## Docker Compose (production)

| Service | Container | Image | Port (ผูก 127.0.0.1 เท่านั้น) | ค่าลับ |
|---|---|---|---|---|
| `n8n` | `n8n_auto_email` | `custom-n8n-email-automation` (n8n 2.8.4 + 2 workflow ใน `/home/node/workflows`) | `N8N_PORT` (5678) | `.env` ที่ราก |
| `web` | `automail_web` | `automail-insurance-web` (build client แล้วให้ Express เสิร์ฟ) | `WEB_PORT` (5000) | `sheets-app/server/.env` |

- Volume: `./n8n_data` (SQLite ภายในของ n8n + credential เข้ารหัส), `./local-files` → `/files`
- `web` เรียก n8n ผ่าน network ภายใน: `N8N_WEBHOOK_URL=http://n8n:5678/webhook/re-forward` (ทับค่าในชีต config)
- ห้ามผูก port กับ `0.0.0.0` — Docker ข้ามกฎ ufw และทั้งเว็บ (login อีเมลอย่างเดียว) และ n8n (owner setup ครั้งแรก) ไม่ควรเปิดตรง

## Production ปัจจุบัน (VPS)
- Ubuntu, **Caddy บน host** ทำ TLS + reverse proxy → `127.0.0.1:5000` (config: `deploy/vps/automail.caddy` → วางที่ `/etc/caddy/sites/`)
- n8n editor เข้าผ่าน SSH tunnel เท่านั้น (`ssh -L 5678:127.0.0.1:5678 …`)
- โฟลเดอร์บน VPS มาจาก zip ไม่ใช่ git clone → อัปเดตด้วยแพ็กเกจ tar + `deploy/vps/deploy-update.sh` ([11](11-deploy-vps-ssh.md))
- deploy ล่าสุด 9 ธ.ค. 2569: เว็บชี้ไฟล์ "Integrate Data" / `Master_Data` · workflow 01 ปิด · workflow บน server สร้างผ่านหน้าจอ (id ไม่ตรง repo) → อัปเดตผ่านหน้าจอเท่านั้น
- มีเว็บอื่นบนเครื่องเดียวกัน (`/etc/caddy/sites/` ไฟล์อื่น) — **ห้ามแตะ**
- host, port SSH และ path อยู่ใน session log ข้างบน (ขอสิทธิ์เข้าเครื่องจากเจ้าของโปรเจกต์)
- ⚠️ Caddy **ไม่มี basic_auth** หน้า login เปิดสู่อินเทอร์เน็ต — เจ้าของตัดสินใจรับความเสี่ยงไว้ก่อน (9 ธ.ค.) เปิดได้ที่ block `basic_auth` ใน `automail.caddy` (issue I-01)

## Jenkins (CI/CD)
`Jenkinsfile`: Checkout → สร้าง `.env` ราก (4 ค่า จาก Jenkins Credential `N8N_ENCRYPTION_KEY`) → `docker compose up -d --build` → `n8n import:workflow --separate` → restart n8n → ลบ `.env`
ข้อจำกัด: ไม่สร้าง `sheets-app/server/.env` (ต้องวางใน workspace เอง ไม่งั้นเว็บเป็น Demo Mode) · workflow ที่ import ใหม่ไม่ active อัตโนมัติ
**VPS ปัจจุบันไม่ได้ใช้ Jenkins** และ CLI import ขัดกับ workflow บน server ที่สร้างผ่านหน้าจอ (issue I-30, I-14)

## เช็คลิสต์ deploy เวอร์ชันใหม่
1. รันเทสต์ทั้ง 3 ชุด ([06](06-local-development.md))
2. ตรวจ `sheets-app/server/.env` บนเครื่องเป้าหมาย: `SPREADSHEET_ID`, `SHEET_NAME` (**production = `Master_Data`**), Google, IMAP, (SMTP_* ถ้าแยกบัญชี)
3. รัน `deploy/vps/deploy-update.sh` ตาม [11](11-deploy-vps-ssh.md) (มีด่าน `check-env.js` ตรวจ `.env` + ชีตก่อนสลับ container)
4. ดู log เว็บ: ต้องเห็น `📄 Master Data: ไฟล์ "…" → แท็บ "Master_Data"` และ `LIVE`
5. อัปเดต workflow ผ่านหน้าจอ n8n: credential ผูกครบทุก node, Spreadsheet/แท็บถูก, WF02 **Active** · WF01 Active ได้เมื่อปิด I-07 แล้วเท่านั้น
6. `curl http://localhost:5000/api/status` → `"mode":"live"`

## งานดูแลประจำ

| งาน | ทำอย่างไร |
|---|---|
| ดู log | `docker logs -f automail_web` / `docker logs -f n8n_auto_email` · n8n UI → Executions |
| เพิ่ม/ลบผู้ใช้เว็บ | แถว `USER_ACCESS` ในชีต config (มีผลภายใน 5 นาที ไม่ต้องรีสตาร์ท) |
| เปลี่ยนปลายทางบริษัทประกัน | หน้า Settings → อีเมลผู้รับ (ค่าเริ่มต้น) / Forward Route (ตามประเภท) |
| เปลี่ยนไฟล์แนบอีเมลแจ้งเตือน | อัปไฟล์ลง Drive, แชร์ให้ Service Account (Viewer), ใส่ลิงก์ใน Settings → ไฟล์แนบ |
| ส่งอีเมลที่ Failed ใหม่ | WF01 ลองใหม่เองทุกชั่วโมง · อีเมลขาเข้าที่ Failed ใช้ปุ่มส่งต่อบนเว็บ |
| สำรองข้อมูล | Google Sheet: File → Version history / Make a copy · n8n: หยุด container แล้วสำรอง `n8n_data/` + `n8n export:credentials` |
| ย้ายเครื่อง | ต้องใช้ `N8N_ENCRYPTION_KEY` เดิมถ้าจะใช้ credential เดิม — ดู [08](08-credentials-and-security.md) |

## ปัญหาที่เจอบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| เว็บเป็น Demo Mode / ไม่เห็นลูกค้า | ไม่มีหรืออ่าน `.env` ไม่ได้, `\n` ใน `GOOGLE_PRIVATE_KEY` หาย, ชื่อแท็บใน `SHEET_NAME` ไม่มีในไฟล์ (log ตอนเปิดจะเตือน) |
| login ไม่ได้ | อีเมลไม่อยู่ใน `USER_ACCESS` ของ **ไฟล์ชีตที่ server ชี้อยู่** / ช้า 7 วินาทีเพราะ Sheets ตอบช้า |
| หน้าเว็บช้า 5–7 วินาที | ธรรมชาติของ Sheets API กับไฟล์ ~10k แถว (แก้ได้ด้วย cache — ยังไม่ทำ) |
| ปุ่มส่งต่อไม่ทำงาน | `n8n_webhook_url` ชี้ localhost ใน container / WF02 ไม่ active |
| Google API 429 | เกินโควตา 60 ครั้ง/นาที (n8n + เว็บใช้ร่วม) — รอแล้วลองใหม่, อย่าเขียนชีตทีละแถวในลูป |
| Broadcast ล้มทั้งรอบ | ไม่ได้ตั้ง SMTP/IMAP credential (503) หรือไฟล์รวมเกิน Gmail 25MB หลัง encode |
| IMAP ดึงอีเมลซ้ำ | Post Process Action ของ IMAP Trigger ต้องเป็น Mark as Read |
| `npm install` ล้มที่ isolated-vm | ใช้ Node ≥ 22 หรือคง n8n 2.8.4 + `overrides` ใน `package.json` |
| n8n login ไม่ได้ผ่าน http://IP | secure cookie — ใช้ HTTPS หรือ SSH tunnel |
