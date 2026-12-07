# 05 · เว็บจัดการ (sheets-app)

```
sheets-app/
├── dev.js                  # npm run dev: เปิด server + client พร้อมกัน
├── server/                 # Express 5 (CommonJS)
│   ├── index.js            # routes, auth/session middleware, เสิร์ฟหน้าเว็บ build แล้ว
│   ├── googleSheets.js     # ทุกอย่างที่อ่าน/เขียนชีต + broadcast + re-forward
│   ├── mailbox.js          # IMAP (imapflow): เปิดไฟล์แนบอีเมลขาเข้าด้วย Message-ID
│   ├── mailer.js           # SMTP (nodemailer) สำหรับ Broadcast
│   └── googleSheets.check.js  # self-check (assert + fake googleapis) — รันก่อน commit
└── client/                 # React 19 + Vite 8 + Tailwind 4
    └── src/
        ├── App.jsx         # แอปทั้งหมดอยู่ใน component เดียว (~3,200 บรรทัด, ไม่มี router)
        ├── pages/OurCustomers.jsx
        ├── components/     # BroadcastComposer, ContractModal, ExpiryMonthCards, ForwardRoutes, EmailList, Pager
        └── lib/            # customers.js (วันที่/อีเมล/เดือน), paging.js (usePage 50 แถว)
```

## Auth และสิทธิ์

- **Login ด้วยอีเมลอย่างเดียว** (ไม่มีรหัสผ่าน) อีเมลต้องอยู่ในแถว `USER_ACCESS` ของชีต config
- Session: cookie `sid` (httpOnly, sameSite strict) เก็บใน **memory ของ server** — รีสตาร์ท = ทุกคน login ใหม่
- หมดอายุเมื่อไม่มี request 2 ชม. · ตรวจสิทธิ์จากชีตซ้ำทุก 5 นาที (ถูกลบ = ออก, เปลี่ยน role มีผลทันที)

| Role | สิทธิ์ |
|---|---|
| `Admin` | ทุกอย่าง รวม `/api/config*` (Settings) และ `/api/templates*` |
| `Staff` | งานประจำวันทั้งหมด (แก้ลูกค้า, บันทึกโทร, ทำสัญญา, ต่ออายุ, Broadcast, ส่งต่อ/ปิด Needs Review) |
| `Viewer` | GET อย่างเดียว |

## API (ทุก route ต้องมี session ยกเว้น `/api/status` และ `/api/auth/login`)

| Method | Path | หน้าที่ |
|---|---|---|
| GET | `/api/status` | สถานะการเชื่อมต่อ (`live` / demo) — ใช้เป็น healthcheck |
| POST | `/api/auth/login` · `/api/auth/ping` · `/api/auth/logout` | เข้า/ต่ออายุ/ออก |
| GET | `/api/dashboard` | ตัวเลขหน้าแรก |
| GET · POST | `/api/master-data` | รายชื่อลูกค้าทั้งหมด (`customerCode` = Customer_ID) · เพิ่มลูกค้า (ออก ID + Customer_ID ให้) |
| PUT | `/api/master-data/:id` | แก้ลูกค้า (เขียนเฉพาะเซลล์ที่เปลี่ยน, ตั้ง `ทำสัญญาแล้ว` ไม่ได้) |
| POST | `/api/master-data/:id/renew` | ต่ออายุ `{expiry}` → reset R1/R2 = Pending, สถานะกลับค่าเริ่มต้น (ยกเว้น `ทำสัญญาแล้ว`) |
| POST | `/api/master-data/:id/contract` | ทำสัญญา `{policyNo, expiry}` → ทางเดียวที่ตั้ง `ทำสัญญาแล้ว` |
| POST | `/api/broadcast` | `{subject, html, attachments[{name,mimeType,base64}], customerIds}` → `{sent, failed}` · รวมไฟล์ ≤ 20MB (413) · ไม่ตั้ง SMTP = 503 |
| GET · POST | `/api/emails` | Email_Logs · เพิ่ม log |
| POST | `/api/emails/re-forward` | ส่งต่อซ้ำ (ดึงไฟล์แนบจาก IMAP → webhook n8n) |
| GET | `/api/emails/:id/body` · `/api/emails/:id/attachments/:index` | เนื้อหา / ไฟล์แนบจากกล่องจดหมาย |
| POST | `/api/emails/:id/close` · `/api/emails/whitelist` | ปิดรายการ Needs Review · เพิ่มผู้ส่งเข้าลูกค้า |
| GET | `/api/attachments/:fileId` | ไฟล์จาก Google Drive |
| GET · POST | `/api/call-logs` | บันทึกการโทร (ส่ง `customerStatus` ว่าง = คงสถานะเดิม) |
| GET · POST · DELETE | `/api/templates[/:id]` | Email Template (Admin) |
| GET · POST · DELETE | `/api/config[/:category/:key]` | ชีต config ทุก category รวม `FORWARD_ROUTE` (Admin) |
| GET | `/api/activity-logs` | ประวัติการทำงาน (memory) |

## หน้าจอ (แท็บใน `App.jsx`)

| แท็บ | หน้าที่ |
|---|---|
| หน้าแรก (Dashboard) | ตัวเลขอีเมล, รายการล่าสุด |
| รายการอีเมล (Inbox) | Email_Logs ทั้งหมด, ดูเนื้อหา/ไฟล์แนบ, ส่งต่อซ้ำ |
| Needs Review | อีเมลที่ไม่ได้ส่งต่ออัตโนมัติ: ส่งต่อเอง / ปิด / เพิ่มผู้ส่งเข้าลูกค้า |
| Master Data | ลูกค้าทั้งหมด (แบ่งหน้า 50), การ์ดเดือนหมดอายุ, ต่ออายุ, ทำสัญญาแล้ว, แก้ไข |
| Our Customers | ลูกค้าที่ทำสัญญาแล้ว + Broadcast |
| ติดตามลูกค้า | คิวโทรหลังส่ง R1/R2, บันทึกผลการโทร |
| เทมเพลตอีเมล | Email Template 3 โหมด (ง่าย/visual/HTML) — Admin |
| ตั้งค่าระบบ | บริษัทประกัน + Forward Route, ทั่วไป & webhook, ไฟล์แนบ Drive, ผู้ใช้ — Admin |
| ประวัติการทำงาน | activity log |

## ข้อควรรู้ตอนแก้โค้ด
- **แท็บลูกค้า:** ใช้ `readMaster()` / `writeMasterCells()` ใน `googleSheets.js` เสมอ — ห้ามเขียน range แบบตายตัว
- รายการสถานะลูกค้ามี 2 ที่: `CUSTOMER_STATUSES` ใน `server/googleSheets.js` และใน `client/src/App.jsx` — แก้ต้องแก้คู่กัน
- Broadcast ห้ามเขียน log ทีละแถว (โควตา 60 write/นาที) — เขียนครั้งเดียวตอนจบ
- ไม่มี `.env` หรือขาด Google credential → server เข้า **Demo Mode** เงียบๆ ตอนเปิดจะ log บรรทัด `📄 Master Data: ไฟล์ "…" → แท็บ "…"` ให้ตรวจว่าชี้ถูกที่
- เทสต์: `node sheets-app/server/googleSheets.check.js` (server) · `npm run lint` + `npm run build` ใน `sheets-app/client`
