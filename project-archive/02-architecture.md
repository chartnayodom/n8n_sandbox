# 02 · สถาปัตยกรรมและการไหลของข้อมูล

## ส่วนประกอบ

```mermaid
flowchart LR
  subgraph Users
    Staff[เจ้าหน้าที่<br/>เบราว์เซอร์]
    Cust[ลูกค้า<br/>อีเมล]
    Ins[บริษัทประกัน<br/>อีเมล]
  end
  subgraph Host["Host (docker compose)"]
    Web["web: sheets-app<br/>Express + React build<br/>:5000 (local dev :3001/:3000)"]
    N8N["n8n 2.8.4<br/>WF01 Outbound · WF02 Inbound + Webhook<br/>:5678"]
  end
  Sheet[(Google Sheet<br/>ไฟล์เดียว)]
  Drive[(Google Drive<br/>ไฟล์แนบแจ้งเตือน)]
  Box[(กล่องจดหมายกลาง<br/>Gmail IMAP/SMTP)]

  Staff -->|HTTPS ผ่าน reverse proxy| Web
  Web -->|Sheets API · Service Account| Sheet
  Web -->|IMAP: เปิดไฟล์แนบด้วย Message-ID| Box
  Web -->|SMTP nodemailer: Broadcast| Box
  Web -->|POST /webhook/re-forward| N8N
  N8N -->|Sheets API| Sheet
  N8N -->|Drive API: ดาวน์โหลดไฟล์แนบ R1/R2| Drive
  N8N -->|IMAP Trigger: อ่านอีเมล UNSEEN| Box
  N8N -->|SMTP: แจ้งเตือน / ส่งต่อ| Box
  Box --> Cust
  Cust --> Box
  Box --> Ins
```

| ส่วน | เทคโนโลยี | โค้ด | หน้าที่ |
|---|---|---|---|
| Workflow 01 | n8n | `workflows/AutoMailOutbound.json` (id `AutoMailOutbound`) | ส่งอีเมลแจ้งเตือน R1/R2 ทุกชั่วโมง |
| Workflow 02 | n8n | `workflows/R3pXov64UiK0AkDL.json` (id `R3pXov64UiK0AkDL`) | Flow A: รับอีเมล → ส่งต่อ/Needs Review · Flow B: webhook ส่งต่อซ้ำ |
| Web server | Node 22, Express 5, googleapis, imapflow, nodemailer | `sheets-app/server/` | REST API + เสิร์ฟหน้าเว็บที่ build แล้ว |
| Web client | React 19, Vite 8, Tailwind 4 (ไม่มี UI library) | `sheets-app/client/` | หน้าจอเจ้าหน้าที่ |
| ฐานข้อมูล | Google Sheets | — | ลูกค้า, log, template, config |

## ใครอ่าน/เขียนอะไรในชีต

| แท็บ | Workflow 01 | Workflow 02 | Web server |
|---|---|---|---|
| ลูกค้า (`SHEET_NAME`, ค่าเริ่มต้น `Master_Data`) | อ่าน · เขียน `Mail_R*` | อ่าน | อ่าน · เขียนเฉพาะเซลล์ที่เปลี่ยน · append ลูกค้าใหม่ |
| `config` | อ่าน | อ่าน | อ่าน · เขียน (Settings) |
| `Templates` | อ่าน | อ่าน (Re-forward) | อ่าน · เขียน |
| `Email_Logs` | append | อ่าน · append | อ่าน · append (Re-forward, Broadcast) · แก้สถานะ |
| `Call_Logs` | — | — | อ่าน · append |

> ⚠️ ชื่อแท็บลูกค้า: **server** อ่านจาก `SHEET_NAME` ใน `.env` แต่ **n8n** ฝังชื่อแท็บไว้ในแต่ละ node (`Master_Data`) — เปลี่ยนแท็บต้องแก้ทั้งสองที่

## Flow หลัก

### A. แจ้งเตือนก่อนหมดอายุ (WF01, ทุกชั่วโมง)
```
Schedule → อ่าน config (r1/r2_days_before, DRIVE_LINK) → อ่าน Templates → อ่านแท็บลูกค้า
→ กรอง: ID เป็นเลข, Data_Status=Valid, มีอีเมลถูกรูปแบบ, ไม่ใช่ ไม่ทำสัญญา/ปิดงาน,
         วันหมดอายุเข้าช่วง R1 (r2 < วัน ≤ r1) หรือ R2 (0 < วัน ≤ r2), รอบนั้นยังไม่ "จัดการแล้ว"
→ วนทีละราย: สร้างอีเมลจาก template + ดาวน์โหลดไฟล์แนบจาก Drive → SMTP
→ สำเร็จ: เขียน Mail_Rn_Status=Sent/Date (match ด้วย ID) + Email_Logs | ล้มเหลว: Failed
→ ส่งรายงานสรุปถึง admin_report_email
```
"จัดการแล้ว" = สถานะรอบนั้น **ไม่ว่าง และไม่ใช่ `Pending` / `Failed`** (`Failed` ส่งใหม่ทุกชั่วโมง)

### B. อีเมลขาเข้า (WF02 Flow A)
```
IMAP Trigger (UNSEEN) → อ่าน config + แท็บลูกค้า + Email_Logs → Route Inbound Mail:
  ข้าม: ผู้ส่งอยู่ใน ignore list / Message-ID เคยบันทึกแล้ว
  ผู้ส่งไม่อยู่ในลูกค้า (เทียบทุกอีเมลในช่อง, ซ้ำหลายราย → ID น้อยสุด) → Needs Review
  ไม่ใช่การตอบกลับอีเมล R1/R2 และหัวข้อไม่มี subject_prefixes → Needs Review
  ไม่มีไฟล์แนบจริง (รูปฝังในเนื้อหาไม่นับ) → Needs Review "ไม่มีไฟล์แนบ"
  auto_forward ปิด → Pending
  ผ่านทั้งหมด → ส่งต่อไป Forward Route ของ Insurance_Type (ไม่มี → insurance_email)
→ บันทึก Email_Logs (Forwarded / Needs Review / Pending / Failed) → แจ้ง review_alert_email
```

### C. ส่งต่อซ้ำ (เว็บ → WF02 Flow B)
เว็บดึงไฟล์แนบเดิมจาก IMAP ด้วย Message-ID (ได้ไม่ครบ = ไม่ส่ง) → `POST {N8N_WEBHOOK_URL}` พร้อมไฟล์ base64 → n8n สร้างอีเมลจาก Forward Template (`template_name_forward`) → SMTP → เว็บเขียน Email_Logs และปิดรายการ Needs Review เป็น `Manually Forwarded`

### D. Broadcast (เว็บส่งเอง ไม่ผ่าน n8n)
เลือก Our Customer → เขียน rich text + รูป (data URL) + ไฟล์แนบ → `POST /api/broadcast` → server ตรวจทุกรายว่าเป็น `ทำสัญญาแล้ว` + `Valid` → nodemailer ส่งทีละราย (`attachDataUrls` แปลงรูปเป็น CID) → append Email_Logs **ครั้งเดียวตอนจบ** (`Mail_Round=BROADCAST`)
เหตุผลที่ไม่ผ่าน n8n: [ADR 0001](../docs/adr/0001-broadcast-sent-by-server.md)

## Deploy topology (production)

```
อินเทอร์เน็ต → Caddy (host, TLS) → 127.0.0.1:5000 web container
                                   n8n container ผูก 127.0.0.1:5678 (เข้า editor ผ่าน SSH tunnel)
web → n8n ผ่าน network ภายใน compose: http://n8n:5678/webhook/re-forward
```
รายละเอียด: [07-deployment-and-operations.md](07-deployment-and-operations.md)
