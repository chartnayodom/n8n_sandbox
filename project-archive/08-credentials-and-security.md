# 08 · Credentials และความปลอดภัย

> เอกสารนี้บอกว่า **มีกุญแจอะไร อยู่ที่ไหน** — ไม่มีค่าลับจริง ขอค่าจากเจ้าของโปรเจกต์ผ่านช่องทางปลอดภัย (password manager) ห้ามส่งในแชทกลุ่ม
> เวอร์ชันอธิบายสำหรับลูกค้า (ภาษาง่าย): Claude Doc "กุญแจของระบบ AutoMail" · ขั้นตอนเตรียมบัญชี: `docs/ACCOUNT_PREPARATION_GUIDE.md`

## รายการกุญแจ

| กุญแจ | เก็บที่ | ใช้โดย | ถ้าหาย/หลุด |
|---|---|---|---|
| Gmail App Password ของกล่องจดหมายกลาง | n8n credential `SMTP account`, `IMAP account` · `IMAP_PASSWORD` (และ `SMTP_PASSWORD` ถ้าแยก) ใน `sheets-app/server/.env` | n8n ส่ง/รับอีเมล, เว็บเปิดไฟล์แนบ + ส่ง Broadcast | ยกเลิกที่หน้า App passwords ของ Google แล้วสร้างใหม่ อัปเดตทั้ง n8n และ `.env` · เปลี่ยนรหัสผ่าน Gmail = App Password ทุกตัวถูกยกเลิกอัตโนมัติ |
| Google Service Account (JSON key) | n8n credential `Google Service Account account` · `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` ใน `.env` | อ่าน/เขียนชีต, ดาวน์โหลดไฟล์ Drive | ลบ key ใน Google Cloud Console แล้วสร้างใหม่ · Sheet และไฟล์ Drive ต้องแชร์ให้อีเมล Service Account |
| `N8N_ENCRYPTION_KEY` | `.env` ที่ราก / Jenkins Credential | n8n เข้ารหัส credential ใน `n8n_data` | หาย = credential ใน n8n ใช้ไม่ได้ ต้องสร้างใหม่ทั้งหมด · ห้ามเปลี่ยนค่าระหว่าง deploy |
| `SPREADSHEET_ID` | `.env` + ฝังใน node n8n | ทุกส่วน | ไม่ลับมาก แต่ใครมีสิทธิ์ไฟล์ = เห็นข้อมูลลูกค้าทั้งหมด |
| `.env` บน VPS | `/opt/automail-insurance/.../sheets-app/server/.env` (ไม่อยู่ใน git, backup `/root/server.env.bak-*`) | เว็บบน server | ตรวจโดยไม่เปิดค่าลับ: `docker exec -i automail_web node - < deploy/vps/check-env.js` |
| สิทธิ์เข้า VPS (SSH) | เจ้าของโปรเจกต์ | deploy | — |

ไฟล์ที่ **ห้าม commit** (อยู่ใน `.gitignore` แล้ว): `.env`, `sheets-app/server/.env`, `credentials.json`, `n8n_data/`
`.dockerignore` กัน `server/.env` ไม่ให้เข้า image

## ช่องโหว่ / หนี้ด้านความปลอดภัยที่รู้อยู่ (ต้องแก้ก่อนเปิดใช้จริงกว้างขึ้น)

> ID ตรงกับ [12-known-issues.md](12-known-issues.md): ข้อ 1 = I-01 (production เปิดแล้วโดยไม่มี basic_auth — เจ้าของยอมรับความเสี่ยง 9 ธ.ค.), I-02 cookie `Secure`, 2 = I-03, 3 = I-04, 4 = I-05, 5 = I-06

| # | เรื่อง | ความเสี่ยง | แนวทางแก้ |
|---|---|---|---|
| 1 | **Login ด้วยอีเมลอย่างเดียว ไม่มีรหัสผ่าน** และ Caddy ไม่มี basic_auth | ใครรู้อีเมลใน `USER_ACCESS` เข้าได้ เห็นข้อมูลลูกค้า ~10k ราย และส่ง Broadcast ได้ | Google Sign-In (OAuth, ต้องมี HTTPS) หรืออย่างน้อยเปิด basic_auth ที่ Caddy |
| 2 | CORS เปิดทุกโดเมน (`app.use(cors())`) | ลดการป้องกัน CSRF (ช่วยด้วย cookie sameSite strict) | จำกัดเฉพาะโดเมนเว็บ |
| 3 | Webhook re-forward ของ n8n ไม่มีรหัสยืนยัน | ใครเรียกได้ส่งต่ออีเมลซ้ำ (ปลายทางจำกัดที่อีเมลบริษัทประกันเท่านั้น) | ใส่ header secret ถ้าเปิด n8n สู่ภายนอก |
| 4 | Session/activity log อยู่ใน memory | หายเมื่อรีสตาร์ท, ไม่มี audit trail ถาวร | ย้ายลงชีตหรือ store ภายนอกถ้าต้องใช้เป็นหลักฐาน |
| 5 | Email_Logs เก็บเนื้อหาอีเมลลูกค้า (`Original_Body`) | ใครมีสิทธิ์ไฟล์ชีตอ่านได้ | จำกัดคนที่แชร์ไฟล์ |

## ย้ายระบบไปบัญชีของลูกค้า
ทำตาม [`docs/CUSTOMER_HANDOVER_CHECKLIST.md`](../docs/CUSTOMER_HANDOVER_CHECKLIST.md) — เพิ่มจากในนั้น:
- ตั้ง `SHEET_NAME` ใน `.env` และชื่อแท็บใน node n8n ให้ตรงกัน
- ตั้ง `FORWARD_ROUTE` ในชีต config ให้ครบทุกประเภทที่ต้องแยกปลายทาง
- (ถ้าใช้บัญชีส่ง Broadcast แยก) ตั้ง `SMTP_HOST/PORT/USER/PASSWORD`, `MAIL_FROM_NAME`
- หลังย้ายเสร็จ: ยกเลิก key/App Password/สิทธิ์แชร์ของบัญชีส่วนตัวผู้พัฒนา
