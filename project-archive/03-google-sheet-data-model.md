# 03 · โครงสร้างข้อมูลใน Google Sheet

ไฟล์เดียว (ชื่อปัจจุบัน "Integrate Data") — ID อยู่ใน `SPREADSHEET_ID` ของ `sheets-app/server/.env` และฝังใน node Google Sheets ทุกตัวของ n8n
ในไฟล์มีแท็บของฝั่งธุรกิจอีกหลายแท็บ (เดือน 1–12, Target, ฯลฯ) — **ระบบไม่ใช้และห้ามแตะ**

## แท็บลูกค้า (`Master_Data` / `Master_Data_Test`)

| แท็บ | ใช้ทำอะไร |
|---|---|
| `Master_Data` | ข้อมูลจริง (สำเนาเดียวกับ `Integrated_Master_Data_Real` ที่ไม่ได้ใช้แล้ว) |
| `Master_Data_Test` | แท็บทดสอบ: ทุกแถวใช้อีเมลทดสอบ ใช้ทดลองโดยไม่กระทบลูกค้าจริง |
| `[UNUSED]Master_Data`, `New Master_Data` | ของเก่า ห้ามใช้ |

⚠️ ทุกส่วนของระบบหาแท็บด้วยชื่อตรงตัว — ถ้าฝั่งธุรกิจเปลี่ยนชื่อแท็บ (เคยกลายเป็น `Master_Data{}` เมื่อ ธ.ค. 2569) เว็บและ workflow จะพังทันที ตรวจได้ด้วย `deploy/vps/check-env.js`

**กฎการอ่าน/เขียน (สำคัญที่สุด)**
- แถว 1 = หัวคอลัมน์ภาษาอังกฤษ · แถว 2 = หัวคอลัมน์ภาษาไทย · ข้อมูลเริ่มแถว 3 (~9,924 แถว, 39 คอลัมน์)
- **อ้างคอลัมน์ด้วยชื่อหัวคอลัมน์เท่านั้น** ห้ามอ้างตำแหน่ง (ฝั่งธุรกิจอาจย้ายคอลัมน์)
- แถวที่ `ID` ไม่ใช่จำนวนเต็มบวก = ข้าม (แถวหัวไทย, แถวว่าง)
- แก้ไขเขียน **เฉพาะเซลล์ที่เปลี่ยน** ห้ามเขียนทั้งแถว (`writeMasterCells` ใน `googleSheets.js`)

### คอลัมน์ที่ระบบใช้ (A–S)

| คอลัมน์ | ความหมาย | ค่า / กฎ |
|---|---|---|
| `ID` | คีย์ภายใน | จำนวนเต็มบวก ไม่ซ้ำ ใหม่ = max+1 · ใช้เชื่อม Email_Logs/Call_Logs/API/n8n |
| `Customer_ID` | รหัสแสดงผล | `CUS-<ปี ค.ศ.>-<6 หลัก>` ใหม่ = เลขท้ายสูงสุด + 1 |
| `Customer_Name` | ชื่อองค์กร | |
| `Email` | Contact Email | หลายอีเมลคั่น `, ` เช่น `a@x.com, b@y.com` (มีช่องว่าง/`;` ในอีเมล = ผิด) |
| `Phone` | เบอร์ | ข้อความอิสระ (ฝั่งธุรกิจใส่โน้ตยาวได้) |
| `Insurance_Type` | ประเภทประกัน | ใช้จับคู่ Forward Route (13 ค่า เช่น อุบัติเหตุกลุ่ม, สุขภาพกลุ่ม) |
| `Policy_No` | เลขกรมธรรม์ | |
| `Expiry_Date` | วันหมดอายุ | `yyyy-mm-dd` (รองรับ dd/mm/yyyy และปี พ.ศ.) · `NEW`/ว่าง = ไม่เข้ารอบใด |
| `Data_Status` | ข้อมูลใช้ส่งได้ไหม | `Valid` · `Invalid` · `ข้อมูลไม่ครบ` (ระบบตั้งเองเมื่ออีเมลผิด/ไม่มีวันหมดอายุ) |
| `Review_Reason` | เหตุผลที่ไม่ครบ | ระบบเขียน |
| `Mail_R1_Status`, `Mail_R1_Date`, `Mail_R2_Status`, `Mail_R2_Date` | ผลการส่งแต่ละรอบ | `Sent` · `Failed` · `Pending` · `Skipped` · ข้อความเก่าของฝั่งธุรกิจ (`Sent 2`, ข้อความตีกลับ) — ไม่ว่างและไม่ใช่ Pending/Failed = จัดการแล้ว |
| `Customer_Status` | ความคืบหน้าการขาย | `ขอข้อมูล ยังไม่ได้จองงาน` (ค่าเริ่มต้น), `ขอข้อมูล จองงานแล้ว`, `ข้อมูลไม่ครบ`, `ข้อมูลครบ`, `เข้าพบ งานต่ออายุ`, `ส่ง QT Dummy แล้ว`, `ทำข้อเสนอ`, `พิจารณาข้อเสนอ`, `ไม่ทำสัญญา` (หยุดแจ้งเตือน), `ทำสัญญาแล้ว` (ตั้งผ่านปุ่มเท่านั้น) |
| `Next_Followup_Date`, `Assigned_Agent`, `Notes` | การติดตาม | |
| `Current_Insurer` | บริษัทที่ลูกค้าถือกรมธรรม์อยู่ | อ้างอิงเท่านั้น ไม่มีผลกับการส่งต่อ |

คอลัมน์ T เป็นต้นไป (`Title` … `Important_Event_Notes`) = ข้อมูลธุรกิจ **ระบบไม่เขียน**

## `config` (A:E = Category | Key | Value | Permission_Role | Description)

| Category | Key | Value |
|---|---|---|
| `SYSTEM` | `insurance_name`, `insurance_email` | ชื่อ/อีเมลบริษัทประกันเริ่มต้น |
| `SYSTEM` | `auto_forward` | `TRUE`/`FALSE` — ปิด = อีเมลที่ผ่านเงื่อนไขเป็น Pending |
| `SYSTEM` | `subject_prefixes` | prefix หัวข้อที่ให้ส่งต่อได้ คั่น `,` |
| `SYSTEM` | `r1_days_before`, `r2_days_before` | จำนวนวัน (180 / 90) — ไม่มี WF01 หยุดทำงาน |
| `SYSTEM` | `admin_report_email`, `review_alert_email` | ผู้รับรายงาน/แจ้งเตือน (ว่าง = ไม่ส่ง) |
| `SYSTEM` | `n8n_webhook_url` | URL webhook re-forward (Docker ทับด้วย env `N8N_WEBHOOK_URL`) |
| `SYSTEM` | `attachment_folder_id` | ไม่ได้ใช้ (ปล่อยว่าง) |
| `DRIVE_LINK` | ชื่อไฟล์ | ลิงก์ไฟล์ใน Drive ที่แนบกับอีเมล R1/R2 (ต้องแชร์ให้ Service Account) |
| `USER_ACCESS` | อีเมลเจ้าหน้าที่ | Value = ชื่อ, Permission_Role = `Admin`/`Staff`/`Viewer` |
| `FORWARD_ROUTE` | Insurance_Type (ตรงทุกตัวอักษร ไม่สนตัวพิมพ์) | อีเมลบริษัทประกัน คั่น `,` |

## `Email_Logs` (A:L)
`Log_ID | Sent_Timestamp (yyyy-MM-dd HH:mm:ss เวลาไทย) | Customer_ID (= ID) | Customer_Name | Recipient_Email | Mail_Round | Subject | Message_ID | Send_Status | Error_Detail | Original_Body | Attachments (JSON [{name,mimeType}])`

`Send_Status`: `Sent` · `Forwarded` · `Manually Forwarded` · `Needs Review` · `Pending` · `Failed` · `Closed`
`Mail_Round` ของ Broadcast = `BROADCAST` (ไม่ถูกนับเป็นการตอบกลับเมื่อจับคู่อีเมลขาเข้า)

## `Call_Logs`
`Call_ID | Call_Timestamp | Customer_ID | Customer_Name | Phone | Agent_Name | Call_Result (ติดต่อได้/ไม่รับสาย/เบอร์ไม่ถูกต้อง) | Customer_Interest | Next_Appointment | Call_Notes`

## `Templates`
`Template_ID | Template_Name | Subject | Recipient_Type (ส่งถึงลูกค้า/ส่งถึงบริษัทประกัน) | Status | Description | HTML_Content`
Placeholder
- อีเมลแจ้งเตือน (WF01): `{{customerName}} {{policyNo}} {{policyExpiry}} {{insuranceType}} {{bookingNo}} {{driveLinks}} {{referenceId}} {{roundLabel}} {{monthsAhead}} {{daysRemaining}}`
- Forward Template (Re-forward): เพิ่ม `{{insuranceName}}`
- Broadcast (เว็บ): `{{customerName}} {{policyNo}} {{policyExpiry}} {{insuranceType}}`

WF01 เลือก template ด้วยชื่อใน node Global Config (`template_name_r1` = "R1 - 6 เดือน", `template_name_r2` = "R2 - 3 เดือน"), Re-forward ใช้ `template_name_forward` ใน node Re-forward Config (ค่าเริ่มต้น "ส่งต่อบริษัทประกัน") — เปลี่ยนชื่อ template ในชีตต้องแก้ node ด้วย

## ข้อจำกัดของ Google Sheets ที่ต้องรู้
- โควตา **60 read + 60 write ต่อนาที ต่อ Service Account** (n8n + เว็บใช้ร่วมกัน) — เขียนเป็น batch เสมอ
- แต่ละคำขอตอบช้า ~4–7 วินาทีกับไฟล์ขนาดนี้ — อ่านทั้งแท็บครั้งเดียวดีกว่าหลายครั้ง
- ไฟล์ละไม่เกิน 10 ล้านเซลล์
