# Contract — AutoMail More Requirements (รอบ 2026-11-20)

ข้อตกลงร่วมของ Agent A (n8n workflow), B (server), C (client) ห้ามเปลี่ยนชื่อ/รูปแบบในไฟล์นี้โดยไม่แจ้ง คำศัพท์ทั้งหมดอ้างอิง `CONTEXT.md` (Forward Route, Customer Status, Our Customer, Broadcast, Expiry Month, Needs Review)

## 1. ชีต config — Forward Route (ข้อ 1)
แถวใหม่ในชีต `config` (A:E = Category | Key | Value | Permission_Role | Description)

| Category | Key | Value |
|---|---|---|
| `FORWARD_ROUTE` | ค่า Insurance_Type ตรงตามใน Master_Data (เช่น `ประกันสุขภาพกลุ่ม`) | อีเมลปลายทาง หลายอีเมลคั่นด้วย `,` |

- จับคู่แบบ `trim()` + ไม่สนตัวพิมพ์เล็ก/ใหญ่
- ไม่พบ route หรือ Insurance_Type ว่าง → ใช้ `SYSTEM.insurance_email`
- `test_forward_email` ใน workflow (ถ้ามีค่า) override ทุกเส้นทางเหมือนเดิม
- server `getConfig()` คืนเพิ่ม `forwardRoutes: [{ type, emails, description, _rowIndex }]` (`emails` = string ตามชีต)
- บันทึก/ลบผ่าน `POST /api/config {category:'FORWARD_ROUTE', key:<type>, value:<emails>, description}` และ `DELETE /api/config` ที่มีอยู่ (Admin เท่านั้น ตาม `ADMIN_ONLY`)

## 2. Customer Status `ทำสัญญาแล้ว` (ข้อ 2, 3)
- รายการสถานะ (server `CUSTOMER_STATUSES` และ client ค่าคงที่บรรทัดต้นไฟล์ App.jsx) ต่อท้ายด้วย `ทำสัญญาแล้ว` → `['รอดำเนินการ','สนใจ / ดำเนินการต่อ','นัดหมายติดตาม','ยังไม่สนใจ','ไม่ติดต่อ / ปิดงาน','ทำสัญญาแล้ว']`
- ตั้งสถานะนี้ได้ทางเดียว: `POST /api/master-data/:id/contract`
  - body `{ policyNo: string (ไม่ว่าง), expiry: 'yyyy-mm-dd' (ต้องหลังวันนี้ เวลาไทย) }`
  - เขียน `F`=policyNo, `G:I`=expiry + Data_Status/Review_Reason ที่คำนวณใหม่, `J:M`=`Pending,'',Pending,''`, `N:O`=`ทำสัญญาแล้ว,''`
  - response `{ success: true, item }` ; ActivityLog `MASTER_DATA_CONTRACT`
- `POST /api/call-logs` ที่ส่ง `ทำสัญญาแล้ว` → 400 พร้อมข้อความให้ใช้ปุ่ม "ทำสัญญาแล้ว"
- `POST /api/master-data/:id/renew` ถ้าสถานะเดิมเป็น `ทำสัญญาแล้ว` → คง `N` เป็น `ทำสัญญาแล้ว` (ยัง reset R1/R2 ตามเดิม)
- workflow outbound ไม่ต้องแก้ (กรองแค่คำว่า ไม่สนใจ / ปิดงาน)

## 3. Broadcast (ข้อ 2)
`POST /api/broadcast` (Admin + Staff; Viewer โดนบล็อกโดย middleware เดิมอยู่แล้ว)

```json
{
  "subject": "สวัสดีปีใหม่ {{customerName}}",
  "html": "<p>เรียน {{customerName}}</p><img src=\"data:image/png;base64,...\">",
  "attachments": [{ "name": "brochure.pdf", "mimeType": "application/pdf", "base64": "..." }],
  "customerIds": ["12", "15"]
}
```

- server ตรวจว่าทุก id เป็น Our Customer (Customer_Status = `ทำสัญญาแล้ว`) และ Data_Status = `Valid`; รายที่ไม่ผ่าน → อยู่ใน `failed` ไม่ส่ง
- ส่งแยกทีละราย ตามลำดับ (ไม่ขนาน) แทน placeholder ทั้งใน subject และ html: `{{customerName}} {{policyNo}} {{policyExpiry}} {{insuranceType}}`
- รูป `data:` ใน html → nodemailer `attachDataUrls: true` (CID)
- ขนาดรวม attachments + รูป ≤ 20MB (ตรวจก่อนส่ง → 413); `express.json({ limit: '30mb' })`
- response `{ sent: [id], failed: [{ id, error }] }`
- Email_Logs หนึ่งแถวต่อผู้รับ: `Log_ID, Sent_Timestamp (yyyy-MM-dd HH:mm:ss เวลาไทย), Customer_ID, Customer_Name, Recipient_Email, Mail_Round='BROADCAST', Subject (แทน placeholder แล้ว), Message_ID (จาก nodemailer), Send_Status='Sent'|'Failed', Error_Detail, Original_Body='' , Attachments=JSON ชื่อไฟล์`
- ActivityLog `BROADCAST` สรุปจำนวนส่ง/ล้มเหลว
- env ใหม่ของ server: `SMTP_HOST` (ค่าเริ่มต้น `smtp.gmail.com`), `SMTP_PORT` (`465`, secure เมื่อ 465), `SMTP_USER` / `SMTP_PASSWORD` (ค่าเริ่มต้น = `IMAP_USER` / `IMAP_PASSWORD`, ตัดช่องว่างของ App Password), `MAIL_FROM_NAME` (ค่าเริ่มต้น = `SYSTEM.insurance_name` หรือ `AutoMail`)
- ไม่ได้ตั้งค่า SMTP → 503 พร้อมข้อความ

## 4. Inbound (ข้อ 7 + ผลของ Broadcast)
- การจับคู่ "ตอบกลับอีเมลที่ระบบส่ง" (In-Reply-To/References ↔ Email_Logs.Message_ID) ใช้เฉพาะแถวที่ `Mail_Round` ≠ `BROADCAST`
- ก่อน Auto-forward: นับไฟล์แนบจริง (ไม่นับรูป inline/ที่มี Content-ID ในเนื้อหา) = 0 → `Send_Status='Needs Review'`, `Error_Detail='ไม่มีไฟล์แนบ'` แล้วส่ง Review Alert ตามเดิม
- กรณี auto_forward ปิด → `Pending` ตามเดิม (ตรวจไฟล์แนบก่อน: ไม่มีไฟล์ → Needs Review)

## 5. Expiry Month (ข้อ 5, 6) — client อย่างเดียว
- แปลง Expiry Date ด้วย `toIsoDate` เดิม (รองรับ พ.ศ.) ; นับเฉพาะ `expiry > วันนี้ (Asia/Bangkok)`
- การ์ด 12 ใบ = เดือนปัจจุบัน..เดือนที่ 12 (แสดงแม้ 0) + การ์ด `หลังจากนั้น`; ป้าย `มกราคม/2570` (ปี พ.ศ.)
- คีย์ตัวกรอง `'YYYY-MM'` (ค.ศ.) หรือ `'LATER'`; ใช้ AND กับ `masterFilter` เดิม; กดการ์ดเดิมซ้ำ = ยกเลิก
- จำนวนบนการ์ดนับจากลูกค้าทั้งหมด (ไม่ขึ้นกับตัวกรองอื่น)
