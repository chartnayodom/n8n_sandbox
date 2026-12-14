# 04 · n8n Workflows

n8n เวอร์ชัน **2.8.4** (pin ใน `package.json` และ `Dockerfile`) · ใช้เฉพาะ 2 ไฟล์ด้านล่าง ไฟล์ `UNUSED_*` ในโฟลเดอร์ `workflows/` เป็นของเก่า (SQLite / Data Table) **ห้าม import**

Credential ที่ workflow อ้าง (ต้องสร้างใน n8n ด้วยชื่อนี้): `Google Service Account account` (googleApi), `SMTP account` (smtp), `IMAP account` (imap)

## Workflow 01 — AutoMail Outbound R1/R2 (`workflows/AutoMailOutbound.json`, id `AutoMailOutbound`)

**Trigger:** `Schedule Trigger (Hourly)` ทุกชั่วโมง + `Manual Trigger (Test Flow)`

| Node | หน้าที่ |
|---|---|
| Global Config (Set) | `sender_email`, `template_name_r1/r2`, `test_recipient_email` (มีค่า = ส่งทุกฉบับไปที่นี่ หัวข้อติด `[TEST]`) |
| Read config → Load Settings | อ่าน `r1_days_before`, `r2_days_before`, `admin_report_email`, `DRIVE_LINK` |
| Read Templates → Pick Templates | หา template R1/R2 ตามชื่อ |
| 1-2. Google Sheets Read | อ่านแท็บลูกค้า (`Master_Data`) |
| **3. Filter due_date_to (3 Months) & Unsent** (Code) | ตรรกะเลือกผู้รับทั้งหมด — ดูด้านล่าง |
| List Attachments → Has Attachments? → Download Attachment (Drive) → Collect Attachments | ไฟล์แนบจาก `DRIVE_LINK` (ดึงไม่ครบ = ไม่ส่งรอบนั้น) |
| 4. For Loop Each Record → 4.1-4.2 Build Mail Template → 4.2 Send Email (SMTP) | ส่งทีละราย |
| 4.3.T Record Success / 4.3.F Record Failure | update แถวลูกค้า **match ด้วยคอลัมน์ `ID`** เขียน `Mail_Rn_Status/Date` |
| Append Email_Logs (Sent/Failed) | บันทึก log |
| 5. Aggregate Summary Report → 5. Send Report to Admin | สรุปผลส่ง `admin_report_email` |

**กฎการเลือก (Code node 3)**
- ข้าม: `ID` ไม่ใช่จำนวนเต็มบวก, `Data_Status ≠ Valid`, อีเมลว่าง/ผิด (ทุกอีเมลในช่องต้องถูก), Customer_Status มี `ไม่ทำสัญญา` หรือ `ปิดงาน`, วันหมดอายุอ่านไม่ได้
- R1: `r2_days < วันที่เหลือ ≤ r1_days` · R2: `0 < วันที่เหลือ ≤ r2_days` (และไม่มีคำว่า `ไม่สนใจ`)
- รอบที่ "จัดการแล้ว" (สถานะไม่ว่าง และไม่ใช่ `Pending`/`Failed`) ไม่ส่ง · ลูกค้าเข้าระบบหลังช่วง R1 ได้แค่ R2
- หลายอีเมล → ส่ง **1 ฉบับ** ถึงทุกอีเมล (`to: "a, b"`)
- วันที่: รองรับ `yyyy-mm-dd`, `dd/mm/yyyy`, ปี พ.ศ. (>2400 ลบ 543), สลับ mm/dd อัตโนมัติถ้าชัดเจน

## Workflow 02 — AutoMail Inbound Router (`workflows/R3pXov64UiK0AkDL.json`, id `R3pXov64UiK0AkDL`)

### Flow A: อีเมลขาเข้า
**Trigger:** `Listener: IMAP Email Trigger` (UNSEEN)

| Node | หน้าที่ |
|---|---|
| Global Config | `sender_email`, `ignore_senders` (กันวนตอบตัวเอง), `test_forward_email` (มีค่า = ส่งต่อทุกฉบับไปที่นี่ หัวข้อ `[TEST]`) |
| Read config / Read Master_Data / Read Email_Logs | ข้อมูลประกอบการตัดสิน |
| **Route Inbound Mail** (Code) | ตรรกะทั้งหมด (ดูด้านล่าง) ออกผลเป็น `route` + `forward_to` + เหตุผล |
| Is Forward? → Forward to Insurance (SMTP) → Log Forwarded / Log Forward Failed | ส่งต่อพร้อมไฟล์แนบ, `replyTo` = ผู้ส่งเดิม |
| Log Not Forwarded → Alert Configured? → Send Review Alert | บันทึก Needs Review/Pending/Failed แล้วแจ้ง `review_alert_email` |
| Split Attachments → Upload to Drive → Collect Attachments | **branch ตาย ไม่มีเส้นเชื่อม** (Service Account อัปโหลด Drive ไม่ได้) — อย่าเชื่อมกลับ |

**Route Inbound Mail — ลำดับการตัดสิน**
1. ผู้ส่งอยู่ใน ignore list (sender_email, insurance_email, อีเมลใน Forward Route) หรือ Message-ID เคยบันทึก → ข้าม
2. จับคู่ผู้ส่งกับลูกค้า: เทียบทุกอีเมลในช่อง `Email` (lowercase) — เจอหลายรายใช้ `ID` น้อยสุด · ไม่เจอ → **Needs Review**
3. เป็นการตอบกลับ (In-Reply-To/References ตรงกับ Message_ID ใน Email_Logs ที่ **ไม่ใช่** `BROADCAST`) หรือหัวข้อมี `subject_prefixes` — ไม่ใช่ทั้งคู่ → **Needs Review**
4. นับไฟล์แนบจริง: รูป `image/*` ที่ขนาดเท่ารูป `data:` ในเนื้อหา HTML = รูปฝัง ไม่นับ · ไม่มีไฟล์จริง → **Needs Review** เหตุผล "ไม่มีไฟล์แนบ"
5. `auto_forward` ปิด → **Pending**
6. ปลายทาง: `test_forward_email` → Forward Route ของ `Insurance_Type` → `insurance_email` · ไม่มีเลย → **Failed**

> ทำไมใช้ขนาดไฟล์แยกรูปฝัง: IMAP Trigger ของ n8n 2.8.x ทิ้ง Content-ID/disposition ไป เหลือแค่ชื่อ/ชนิด/ขนาด ส่วน mailparser แปลง `cid:` ในเนื้อหาเป็น `data:` URI ให้ ข้อจำกัด: รูปที่แนบจริงแต่ขนาดเท่ารูปฝังพอดีจะไม่ถูกนับ (โอกาสต่ำมาก)

### Flow B: Webhook Re-forward
`Webhook: Re-forward` (`POST /webhook/re-forward`) → Re-forward Config (`template_name_forward`, `test_forward_email`) → อ่าน config/Email_Logs/Templates/Master_Data → **Build Re-forward** (หา log เดิม, หาลูกค้าจาก `Customer_ID` หรืออีเมล, คำนวณปลายทางแบบเดียวกับ Flow A, ตรวจจำนวนไฟล์แนบตรงกับ log) → Send Re-forward (SMTP)
Webhook ไม่มีรหัสยืนยัน — ปลายทางถูกจำกัดที่อีเมลบริษัทประกันใน config เท่านั้น

## ทดสอบ workflow โดยไม่ต้องเปิด n8n

```bash
node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json
```
ดึง `jsCode` ของ Code node จากไฟล์ JSON มารันกับข้อมูลจำลอง 35+ กรณี (forward route, ไฟล์แนบ/รูปฝัง, Broadcast reply, หลายอีเมล, แถวหัวไทย, กฎ "จัดการแล้ว", update ด้วย ID) — **รันทุกครั้งที่แก้ Code node**

## แก้ workflow อย่างไรให้ปลอดภัย
1. แก้ใน n8n editor (local) → ทดสอบด้วย Manual Trigger + `test_recipient_email` / `test_forward_email`
2. export: `npm run export:workflows` (หรือ `scripts/export-workflows.ps1`) แล้วเก็บเฉพาะ 2 ไฟล์ที่ใช้
3. หรือแก้ JSON ตรงๆ: รักษา CRLF + indent 2 ช่อง เพื่อให้ diff เล็ก แล้วรันชุดเทสต์ข้างบน
4. ขึ้น server: **ผ่านหน้าจอ n8n เท่านั้น** (Import from File ทับ workflow เดิม + เลือก credential) — workflow บน server มี id ไม่ตรงกับไฟล์ CLI import จะได้ของซ้ำ ([11](11-deploy-vps-ssh.md)) · local: `npm run import:workflows` ได้ (import ใหม่จะ **ไม่ active** เปิดด้วย UI หรือ `n8n publish:workflow --id=<ID>` / ปิดด้วย `unpublish:workflow`)
5. เปลี่ยน Spreadsheet/ชื่อแท็บ → แก้ทุก node Google Sheets (WF01: 7 node, WF02: 10 node) ทั้ง `value` และ `cachedResultUrl`
