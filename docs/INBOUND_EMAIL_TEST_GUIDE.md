# คู่มือรูปแบบอีเมลทดสอบระบบรับอีเมลขาเข้า (Inbound Email Testing Format Guide)

> **เอกสารแยกสำหรับทดสอบ Workflow 02 (`02 - AutoMail Inbound Router`, id `R3pXov64UiK0AkDL`) และการส่งต่อแบบ Re-forward**  
> ใช้อีเมลจำลอง (`@example.com`) ตลอดทั้งเอกสาร — **ห้ามนำรหัสผ่าน (App Password) หรืออีเมลลูกค้าจริงมาใช้ในการทดสอบ**

---

## 1. ภาพรวมระบบและแผนผังการตัดสินใจ 6 ด่าน (`Route Inbound Mail`)

Workflow 02 ทำงาน 2 เส้นทางหลักบน n8n 2.8.4:
- **Flow A (รับอีเมลขาเข้าอัตโนมัติ):** `Listener: IMAP Email Trigger` (`UNSEEN`) → `Global Config` → อ่าน `config` / `Master_Data` / `Email_Logs` → `Route Inbound Mail` → ส่งต่อ `Forward Insurer` (SMTP) หรือบันทึก `Needs Review` / `Pending` / `Failed` (และส่ง Review Alert เมื่อ `route = review`)
- **Flow B (Re-forward จากหน้าเว็บ):** `Webhook: Re-forward` (`POST /webhook/re-forward`) → `Re-forward Config` → `Build Re-forward` (ใช้ **Forward Template** ชื่อ `ส่งต่อบริษัทประกัน` + ข้อความเดิมของลูกค้าต่อท้าย + ตรวจว่าไฟล์แนบเดิมครบทุกไฟล์) → `Send Re-forward (SMTP)`

```mermaid
flowchart TD
    START(["อีเมลขาเข้าใหม่ (IMAP Trigger: UNSEEN)"]) --> G1

    G1["ด่าน 1: ตรวจ Ignore List & Duplicate Message-ID<br/>ผู้ส่งว่าง / อยู่ใน ignore_senders, insurance_email, FORWARD_ROUTE / Message-ID ซ้ำใน Email_Logs?"]
    G1 -- "ใช่" --> IGN["IGNORE (ข้าม)<br/>ไม่ส่งต่อ · ไม่ลง Log · ไม่แจ้งเตือน"]
    G1 -- "ไม่เข้าข่าย" --> G2

    G2["ด่าน 2: จับคู่ Contact Email ใน Master_Data<br/>แยก Email ด้วยจุลภาค (lowercase) · ข้ามแถวที่ ID ไม่ใช่จำนวนเต็มบวก · ซ้ำหลายรายเลือก ID น้อยสุด"]
    G2 -- "ไม่พบ" --> NR2["Needs Review (+Review Alert)<br/>ไม่พบอีเมลผู้ส่งใน Master Data"]
    G2 -- "พบ Customer" --> G3

    G3["ด่าน 3: ตรวจ Reply (≠ BROADCAST) หรือ Prefix<br/>In-Reply-To/References ตรง Message_ID ที่ Mail_Round ≠ BROADCAST หรือหัวข้อมีคำใน subject_prefixes?"]
    G3 -- "ไม่ใช่ทั้งคู่" --> NR3["Needs Review (+Review Alert)<br/>ไม่ใช่การตอบกลับและไม่มี prefix"]
    G3 -- "ผ่าน" --> G4

    G4["ด่าน 4: นับไฟล์แนบจริง (realAttachCount > 0)<br/>ตัดรูป image/* ที่ขนาดไบต์ตรงกับ data:image/...;base64 ใน HTML (โลโก้ลายเซ็น/รูปฝัง)"]
    G4 -- "= 0" --> NR4["Needs Review (+Review Alert)<br/>เหตุผล: ไม่มีไฟล์แนบ"]
    G4 -- ">= 1" --> G5

    G5["ด่าน 5: ตรวจ auto_forward & คำนวณปลายทาง (forwardTo)<br/>(1) test_forward_email → (2) FORWARD_ROUTE[Insurance_Type] → (3) insurance_email"]
    G5 -- "auto_forward = FALSE" --> PEN["Pending (ไม่ส่ง Alert)<br/>ปิด Auto Forward รอเจ้าหน้าที่ส่งต่อ"]
    G5 -- "เปิด แต่ไม่มีปลายทางเลย" --> FAIL["Failed<br/>ยังไม่ได้ตั้งค่า insurance_email"]
    G5 -- "เปิด + มีปลายทาง" --> G6

    G6["ด่าน 6: Forward to Insurance (SMTP)<br/>Subject: Fwd: &lt;หัวข้อเดิม&gt; (หรือ [TEST] Fwd: ...) · Reply-To = ผู้ส่งเดิม"]
    G6 -- "สำเร็จ" --> FWD["Send_Status = Forwarded<br/>Mail_Round = ส่งต่อบริษัทประกัน (อัตโนมัติ)"]
    G6 -- "SMTP ล้มเหลว" --> FSMTP["Send_Status = Failed<br/>บันทึก Error_Detail"]
```

---

## 2. การเตรียมความพร้อมและกฎความปลอดภัยก่อนทดสอบ

### กฎเหล็กด้านความปลอดภัย 4 ข้อ
1. **ห้ามเปิด Workflow 01 บนแท็บ `Master_Data` จริง:** มีลูกค้าเข้าเกณฑ์แจ้งเตือนจำนวนมาก (~736 ฉบับ) จะส่งออกหาลูกค้าจริงทันทีและเกินโควตา Gmail
2. **ห้ามรัน Workflow 02 บน Local และ VPS พร้อมกัน:** ทั้งคู่ดึงอีเมล `UNSEEN` จากกล่องจดหมายเดียวกัน จะแย่งกันประมวลผลและบันทึกซ้ำ ต้องปิด WF02 บน Server ก่อนเริ่มทดสอบบน Local เสมอ
3. **ตั้ง `test_forward_email` ทุกครั้งที่ทดสอบบนสภาพแวดล้อมจริง:** ตั้งใน Node `Global Config` และ `Re-forward Config` เพื่อให้ระบบส่งต่อทุกฉบับไปกล่องทดสอบพร้อมเติม `[TEST] ` นำหน้าหัวข้อ
4. **ไม่ใช้ข้อมูลลูกค้าจริงหรือรหัสผ่านจริง:** ใช้แท็บ `Master_Data_Test` และบัญชีทดสอบเท่านั้น

### แท็บ `Master_Data_Test` เทียบกับ `Master_Data`
- **วิธีตั้งค่าทดสอบ Local:** คัดลอก `workflows/R3pXov64UiK0AkDL.json` ไว้นอก repo → เปลี่ยนชื่อแท็บใน Node `Read Master_Data` และ `Read Master_Data (Re-forward)` จาก `Master_Data` เป็น `Master_Data_Test` → ตั้งชื่อ workflow ขึ้นต้น `[TEST TAB]` → ตั้ง `SHEET_NAME=Master_Data_Test` ใน `sheets-app/server/.env`
- **ข้อควรระวัง:** log จากการทดสอบยังเขียนลงแท็บ `Email_Logs` ตัวจริง (จด `Log_ID` แรก–สุดท้ายไว้ลบตอนเก็บกวาด) และหากกล่องกลางเป็นกล่องส่วนตัว อีเมลทั่วไปจะถูกดึงเข้า `Needs Review` ระหว่างทดสอบ (Known Issue `I-11`)
- **รันชุดเทสต์โค้ดก่อนทดสอบจริง:**
  ```bash
  node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json
  ```

### ตารางค่า Config ที่ต้องตรวจสอบก่อนเริ่มทดสอบ

| ตำแหน่ง / Key | Category / Node | ค่าตัวอย่างสำหรับทดสอบ | ผลต่อการทำงานของ Workflow 02 |
|---|---|---|---|
| `sender_email` | Global & Re-forward Config | `automail-inbox@example.com` | อีเมลกลางที่ใช้ส่งต่อ (From) และดักฟัง IMAP |
| `ignore_senders` | Global Config | `automail-inbox@example.com` | ละเว้นอีเมลจากผู้ส่งเหล่านี้ (กันลูปตัวเอง) |
| `test_forward_email` | Global & Re-forward Config | `qa-forward-test@example.com` | **มีค่า:** Override ปลายทางทุกกรณี + เติม `[TEST]` · **ว่าง:** ใช้ Route/Default |
| `auto_forward` | `config` (`SYSTEM`) | `TRUE` (สลับ `FALSE` ใน TC-11) | เปิด/ปิดส่งต่ออัตโนมัติ (ปิด = `Pending`) |
| `subject_prefixes` | `config` (`SYSTEM`) | `[claim], แจ้งเคลม, ต่ออายุ` | คำสำคัญในหัวข้อ คั่นด้วย `,` (เทียบแบบ case-insensitive, `.includes()`) |
| `insurance_email` | `config` (`SYSTEM`) | `insurer-default@example.com` | ปลายทาง Forward Insurer เริ่มต้นเมื่อไม่มี Route และถูกเพิ่มเข้า Ignore List อัตโนมัติ |
| `insurance_name` | `config` (`SYSTEM`) | `บริษัทประกันคู่ค้า (ทดสอบ)` | แสดงในบรรทัด `เรียน ...` และตัวแปร `{{insuranceName}}` |
| `review_alert_email` | `config` (`SYSTEM`) | `ops-review@example.com` | รับอีเมล `[AutoMail] Needs Review: ...` เฉพาะเมื่อ `route = review` |
| `FORWARD_ROUTE` | `config` (`FORWARD_ROUTE`) | Key: `สุขภาพกลุ่ม` / Val: `insurer-health@example.com` | จับคู่ `Insurance_Type` (trim + lowercase) ไปปลายทางเฉพาะ และเพิ่มเข้า Ignore List อัตโนมัติ |
| `ส่งต่อบริษัทประกัน` | แท็บ `Templates` | `Status = Active` | Forward Template ที่ `Build Re-forward` ใช้ (ต้องมี Subject + HTML_Content) |

### ชุดข้อมูล Customer จำลองใน `Master_Data_Test`

| ID | Customer_Name | Email (Contact Email) | Insurance_Type | ใช้ในเคส |
|---|---|---|---|---|
| `101` | บริษัท ตัวอย่าง เฮลท์ จำกัด | `hr.customer@example.com` | `สุขภาพกลุ่ม` | TC-01, 03, 05–09, 11, 13 |
| `102` | บริษัท ตัวอย่าง ไฟร์ จำกัด | `hr.noroute@example.com` | `อัคคีภัย` | TC-02 (ไม่มี Forward Route) |
| `103` | บริษัท ตัวอย่าง มัลติเมล จำกัด | `hr1.multi@example.com, hr2.multi@example.com` | `สุขภาพกลุ่ม` | TC-04 (หลาย Contact Email) |

---

## 3. ตารางสรุปกรณีทดสอบทั้งหมด 13 เคส (Complete Test Matrix)

| รหัส | สถานการณ์ทดสอบ | ผู้ส่ง / เงื่อนไขหลัก | ไฟล์แนบ | Send_Status | ปลายทาง / Alert |
|---|---|---|---|---|---|
| **TC-01** | มี Prefix + ไฟล์แนบ PDF (มี `FORWARD_ROUTE`) | `hr.customer@example.com` (ID 101), มี `[claim]` | PDF 1 ไฟล์ | `Forwarded` | `insurer-health@example.com` (ตาม Route) |
| **TC-02** | มี Prefix + ไฟล์แนบ (`Insurance_Type` ไม่มี Route หรือว่าง) | `hr.noroute@example.com` (ID 102), ประเภท `อัคคีภัย` | PDF 1 ไฟล์ | `Forwarded` | `insurer-default@example.com` (`insurance_email`) |
| **TC-03** | ตอบกลับ (Reply) อีเมลแจ้งเตือน R1/R2 ไม่มี Prefix | `hr.customer@example.com` (ID 101), Reply `R1`/`R2` | PDF / XLSX 1 ไฟล์ | `Forwarded` | `insurer-health@example.com` |
| **TC-04** | ลูกค้ามีหลาย Contact Email ส่งจากอีเมลที่ 2 | `hr2.multi@example.com` (ID 103), มี `แจ้งเคลม` | PDF 1 ไฟล์ | `Forwarded` | `insurer-health@example.com` |
| **TC-05** | ผ่านเงื่อนไขผู้ส่ง + Prefix แต่ **ไม่มีไฟล์แนบเลย** | `hr.customer@example.com` (ID 101), มี `[claim]` | ไม่มีไฟล์แนบ | `Needs Review` | ไม่ส่งต่อ + ส่ง Review Alert (`ไม่มีไฟล์แนบ`) |
| **TC-06** | ผ่านเงื่อนไข + มี **เฉพาะรูปฝังในเนื้อหา (Inline Image)** | `hr.customer@example.com` (ID 101), โลโก้ลายเซ็นฝัง | Inline เท่านั้น (0 จริง) | `Needs Review` | ไม่ส่งต่อ + ส่ง Review Alert (`ไม่มีไฟล์แนบ`) |
| **TC-07** | รูปฝังในเนื้อหา **ร่วมกับ** ไฟล์แนบจริง (PDF/Excel) | `hr.customer@example.com` (ID 101), โลโก้ฝัง + PDF | Inline + PDF/XLSX | `Forwarded` | `insurer-health@example.com` |
| **TC-08** | ผู้ส่งอยู่ใน `Master_Data` ส่งเมลใหม่ **ไม่มี Prefix** | `hr.customer@example.com` (ID 101), ไม่ใช่ Reply/Prefix | PDF 1 ไฟล์ | `Needs Review` | ไม่ส่งต่อ + ส่ง Review Alert |
| **TC-09** | **ตอบกลับอีเมล Broadcast** (มีไฟล์แนบ, ไม่มี Prefix) | `hr.customer@example.com` (ID 101), Reply `BROADCAST` | PDF 1 ไฟล์ | `Needs Review` | ไม่ส่งต่อ + ส่ง Review Alert |
| **TC-10** | **ผู้ส่งไม่อยู่ใน `Master_Data`** (เมลใหม่ & Reply แทน) | `unknown.sender@example.com` (ไม่พบในชีต) | PDF 1 ไฟล์ | `Needs Review` | ไม่ส่งต่อ + ส่ง Review Alert |
| **TC-11** | ปิด `auto_forward = FALSE` + ผ่านทุกเงื่อนไข | `hr.customer@example.com` (ID 101), `auto_forward=FALSE` | PDF 1 ไฟล์ | `Pending` | ไม่ส่งต่อ · **ไม่ส่ง Review Alert** |
| **TC-12** | ผู้ส่งอยู่ใน Ignore List หรือ `Message-ID` ซ้ำ | `ignore_senders` / Route / Default / ซ้ำใน Log | มีหรือไม่มีก็ได้ | `Ignore` | ข้ามทันที (ไม่ลง Log, ไม่ส่ง Alert) |
| **TC-13** | **Re-forward** จากหน้าเว็บ + **ชื่อไฟล์แนบภาษาไทย (I-10)** | กด Re-forward บนเว็บ (Inbox / Needs Review) | PDF ชื่อภาษาไทย | `Manually Forwarded` | ตาม Route / Default (ใช้ Forward Template) |

> **ลำดับเงื่อนไขที่ควรรู้:**
> - ด่าน 4 (ไฟล์แนบจริง) ตรวจ **ก่อน** ด่าน 5 (`auto_forward`) — หากปิด `auto_forward=FALSE` แต่ไม่มีไฟล์แนบ ผลจะเป็น `Needs Review` (`ไม่มีไฟล์แนบ`) ไม่ใช่ `Pending`
> - หากตอบกลับ Broadcast แต่ **เติม Prefix** ในหัวข้อ จะผ่านด่าน 3 ด้วยเงื่อนไข Prefix → `Forwarded`
> - รูปภาพที่แนบเป็นไฟล์ปกติ (ไม่ได้ฝังในเนื้อหา HTML) นับเป็นไฟล์แนบจริง → `Forwarded`

---

## 4. ต้นแบบอีเมลทดสอบพร้อมคัดลอกส่งจริง (TC-01 ถึง TC-13)

### TC-01: มี Prefix + ไฟล์แนบ PDF (ลูกค้ามี `FORWARD_ROUTE`)
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] ส่งเอกสารเคลมประกันสุขภาพกลุ่ม ประจำเดือน — บจก. ตัวอย่าง เฮลท์`
- **Attachment:** ไฟล์ PDF จริง 1 ไฟล์ เช่น `claim-sample-01.pdf`
- **Body (คัดลอกส่งได้ทันที):**
  ```text
  เรียน ทีมงานดูแลประกันกลุ่ม

  ขอส่งเอกสารประกอบการเบิกเคลมประกันสุขภาพกลุ่มของพนักงาน จำนวน 1 ชุด ตามไฟล์แนบครับ
  รบกวนดำเนินการส่งต่อบริษัทประกันคู่ค้าด้วยครับ

  ขอบคุณครับ
  ฝ่ายบุคคล บจก. ตัวอย่าง เฮลท์
  ```
- **Config Prerequisites:** ID `101` (`Insurance_Type = สุขภาพกลุ่ม`), `FORWARD_ROUTE` จับคู่ `สุขภาพกลุ่ม → insurer-health@example.com`, `auto_forward = TRUE`, `subject_prefixes` มี `[claim]`
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Forwarded`, `Mail_Round = ส่งต่อบริษัทประกัน (อัตโนมัติ)`
  - Destination: `insurer-health@example.com` (หรือ `test_forward_email` หากตั้งไว้พร้อม `[TEST] `)
  - Subject ปลายทาง: `Fwd: [claim] ...` พร้อมไฟล์แนบและ `Reply-To = hr.customer@example.com`

---

### TC-02: มี Prefix + ไฟล์แนบ (`Insurance_Type` ไม่มี Route หรือว่าง)
- **From:** `hr.noroute@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `ต่ออายุ กรมธรรม์ประกันอัคคีภัย ประจำปี 2569 — บจก. ตัวอย่าง ไฟร์`
- **Attachment:** ไฟล์ PDF จริง 1 ไฟล์ เช่น `fire-renewal-02.pdf`
- **Body:**
  ```text
  เรียน เจ้าหน้าที่ AutoMail

  ขอนำส่งเอกสารประกอบการพิจารณาต่ออายุกรมธรรม์อัคคีภัยตามไฟล์แนบครับ
  กรุณาส่งต่อบริษัทประกันคู่ค้าเพื่อออกใบเสนอราคาด้วยครับ

  ฝ่ายธุรการ บจก. ตัวอย่าง ไฟร์
  ```
- **Config Prerequisites:** ID `102` (`Insurance_Type = อัคคีภัย` หรือว่าง), **ไม่มี** `FORWARD_ROUTE` ของ `อัคคีภัย`, ตั้ง `insurance_email = insurer-default@example.com`, เว้น `test_forward_email` ว่างเมื่อตรวจ fallback จริง
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Forwarded`
  - Destination: `insurer-default@example.com` (fallback ไปยัง `insurance_email` โดยอัตโนมัติ)
  - Reason (ภายใน): `พบผู้ส่งใน Master Data และหัวข้อมี prefix "ต่ออายุ"`

---

### TC-03: ตอบกลับ (Reply) อีเมลแจ้งเตือน R1/R2 โดยไม่มี Prefix + แนบไฟล์
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com` (กด **Reply** จากอีเมลแจ้งเตือนรอบ R1 หรือ R2)
- **Subject:** `Re: แจ้งเตือนกรมธรรม์ใกล้หมดอายุ — บจก. ตัวอย่าง เฮลท์` *(ไม่มีคำใน `subject_prefixes`)*
- **Attachment:** ไฟล์ PDF หรือ Excel จริง 1 ไฟล์ เช่น `employee-list-03.xlsx`
- **Body:**
  ```text
  เรียน ทีมงาน

  ได้รับอีเมลแจ้งเตือนต่ออายุแล้วครับ ขออนุญาตส่งรายชื่อพนักงานอัปเดตสำหรับทำใบเสนอราคาต่ออายุตามไฟล์แนบนี้เลยครับ

  ขอบคุณครับ
  ```
- **Config Prerequisites:** ต้อง Reply จากอีเมลแจ้งเตือน R1/R2 ที่มี `Message_ID` บันทึกใน `Email_Logs` (Header `In-Reply-To` หรือ `References` ตรงกัน)
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Forwarded` แม้หัวข้อไม่มี Prefix
  - Destination: `insurer-health@example.com` พร้อมไฟล์ `employee-list-03.xlsx`
  - Reason (ภายใน): `พบผู้ส่งใน Master Data และตอบกลับอีเมลที่ระบบส่ง`

---

### TC-04: ลูกค้ามีหลาย Contact Email (`a@x, b@y`) ส่งจากอีเมลที่ 2 + Prefix + ไฟล์แนบ
- **From:** `hr2.multi@example.com` *(อีเมลลำดับที่ 2 ในคอลัมน์ Email)*
- **To:** `automail-inbox@example.com`
- **Subject:** `แจ้งเคลม ค่ารักษาพยาบาลพนักงาน — บจก. ตัวอย่าง มัลติเมล`
- **Attachment:** ไฟล์จริง 1 ไฟล์ เช่น `medical-receipt-04.pdf` (หรือรูปภาพที่แนบปกติไม่ได้ฝังใน HTML)
- **Body:**
  ```text
  สวัสดีครับ

  ขอส่งใบเสร็จค่ารักษาพยาบาลจากอีเมล HR สำรอง เพื่อยื่นเบิกเคลมประกันกลุ่มตามไฟล์แนบครับ

  ขอบคุณครับ
  HR2 บจก. ตัวอย่าง มัลติเมล
  ```
- **Config Prerequisites:** ID `103` ช่อง `Email` = `hr1.multi@example.com, hr2.multi@example.com`, `Insurance_Type = สุขภาพกลุ่ม`
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Forwarded`, `Customer_ID = 103`, `Customer_Name = บริษัท ตัวอย่าง มัลติเมล จำกัด`
  - Destination: `insurer-health@example.com`

---

### TC-05: ผ่านเงื่อนไขผู้ส่ง + Prefix แต่ไม่มีไฟล์แนบเลย
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] สอบถามสถานะการเคลมประกันสุขภาพ (ลืมแนบไฟล์)`
- **Attachment:** **ไม่มีไฟล์แนบใดๆ** (และไม่มีรูปฝัง)
- **Body:**
  ```text
  เรียน เจ้าหน้าที่

  ขอสอบถามความคืบหน้าการยื่นเคลมประกันสุขภาพของพนักงานรอบเดือนที่ผ่านมาครับ
  (ทดสอบกรณีผ่านด่าน 1–3 แต่ไม่มีไฟล์เอกสารแนบมาด้วย)

  ขอบคุณครับ
  ```
- **Config Prerequisites:** ผู้ส่งอยู่ใน `Master_Data`, มี Prefix `[claim]`, ตั้ง `review_alert_email = ops-review@example.com`
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Needs Review`, `Mail_Round = Needs Review (อีเมลขาเข้า)`, `Error_Detail = ไม่มีไฟล์แนบ`
  - Destination: ไม่ส่งต่อ Forward Insurer + ส่งอีเมล Alert `[AutoMail] Needs Review: [claim] ...` ไปยัง `ops-review@example.com`

---

### TC-06: ผ่านเงื่อนไข + มีเฉพาะรูปฝังในเนื้อหา (Inline Image / โลโก้ลายเซ็น)
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] แจ้งเรื่องเคลม (มีเฉพาะโลโก้ในลายเซ็น ไม่มีไฟล์แนบ)`
- **Attachment:** **ห้ามกดปุ่มแนบไฟล์ (Attach)** — มีเฉพาะรูปภาพฝังในเนื้อหา HTML (CID Inline Image)
- **Body:**
  ```text
  เรียน ทีมงาน

  ขอสอบถามเอกสารที่ต้องใช้สำหรับการเคลมประกันกลุ่มครับ
  [แทรกรูปโลโก้บริษัทแบบ Inline ตรงท้ายข้อความ / ใช้ Gmail Signature ที่มีรูป]
  ```
- **วิธีฝังรูป Inline ให้ตรงเงื่อนไขจริง (สำคัญ — พลาดบ่อย!):**
  - **Gmail Web:** กดไอคอนรูปภาพ (**Insert photo**) ด้านล่างช่องพิมพ์ → แท็บ **Upload** → เลือกโหมด **Inline (ในเนื้อหา)** ห้ามเลือก *As attachment* หรือคัดลอกรูปแล้วกด `Ctrl+V` วางในเนื้อหาโดยตรง
  - **Outlook / Apple Mail:** แทรกรูปใน Signature หรือ Insert Picture ในเนื้อหา (หากกดปุ่ม Attach ระบบจะถือว่าเป็นไฟล์แนบจริงและส่งต่อ `Forwarded`)
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Needs Review`, `Error_Detail = ไม่มีไฟล์แนบ` (เนื่องจากขนาดไบต์ของรูป `image/*` ตรงกับ `data:image/...;base64` ใน HTML → `realAttachCount = 0`)
  - Destination: ไม่ส่งต่อ Forward Insurer + ส่ง Review Alert ไปยัง `ops-review@example.com`

---

### TC-07: รูปฝังในเนื้อหา (Inline Image) ร่วมกับไฟล์แนบจริง (PDF / Excel)
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] ส่งใบเคลมพร้อมลายเซ็นที่มีโลโก้ — บจก. ตัวอย่าง เฮลท์`
- **Attachment:** รูปโลโก้ฝังในเนื้อหา (Inline) **+ แนบไฟล์จริง** `claim-with-sig-07.pdf` (หรือ `.xlsx`)
- **Body:**
  ```text
  เรียน ทีมงานดูแลประกันกลุ่ม

  ขอส่งเอกสารเคลมประจำสัปดาห์ตามไฟล์ PDF แนบครับ (อีเมลนี้มีโลโก้ในลายเซ็นฝังอยู่ในเนื้อหาด้วย)

  ขอแสดงความนับถือ
  ฝ่ายบุคคล บจก. ตัวอย่าง เฮลท์ [รูปโลโก้ฝัง Inline]
  ```
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Forwarded` (รูปฝังถูกตัดออก เหลือ PDF จริง → `realAttachCount = 1`)
  - Destination: `insurer-health@example.com` พร้อมไฟล์ `claim-with-sig-07.pdf` ครบถ้วน
  - *หมายเหตุ Known Issue `I-17`:* รูปแนบจริงจะถูกตัดออกเฉพาะกรณีขนาดไบต์บังเอิญเท่ากับรูปฝังพอดีเท่านั้น (โอกาสต่ำมาก)

---

### TC-08: ผู้ส่งอยู่ใน `Master_Data` แต่ส่งเมลใหม่ไม่มี Prefix และไม่ใช่ Reply
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com` (สร้างเมลใหม่ **Compose**)
- **Subject:** `สอบถามรายละเอียดความคุ้มครองพนักงานใหม่` *(ไม่มีคำใน `subject_prefixes`)*
- **Attachment:** แนบไฟล์จริง `new-staff-08.pdf` (เพื่อยืนยันว่าติดที่ด่าน 3 ไม่ใช่ด่าน 4)
- **Body:**
  ```text
  เรียน เจ้าหน้าที่

  ขอสอบถามขั้นตอนการเพิ่มชื่อพนักงานใหม่เข้ากรมธรรม์ประกันกลุ่ม พร้อมแนบรายชื่อเบื้องต้นมาด้วยครับ

  ขอบคุณครับ
  ```
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Needs Review`, `Error_Detail = ผู้ส่งอยู่ใน Master Data แต่ไม่ใช่การตอบกลับ และหัวข้อไม่มี prefix ที่กำหนด` *(หาก `subject_prefixes` ว่าง จะแจ้งว่ายังไม่ได้ตั้งค่า prefix หัวข้อ)*
  - Destination: ไม่ส่งต่อ Forward Insurer + ส่ง Review Alert

---

### TC-09: ตอบกลับอีเมล Broadcast (มีไฟล์แนบ, ไม่มี Prefix)
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com` (กด **Reply** จากอีเมล Broadcast)
- **Subject:** `Re: แจ้งข่าวสารประจำเดือนและสิทธิพิเศษ` *(ไม่มีคำใน `subject_prefixes`)*
- **Attachment:** แนบไฟล์จริง `feedback-09.pdf`
- **Body:**
  ```text
  ขอบคุณสำหรับข่าวสารครับ

  ขอสอบถามข้อมูลเพิ่มเติมเกี่ยวกับกิจกรรมในประกาศตามไฟล์แนบครับ
  ```
- **Config Prerequisites:** ส่ง Broadcast ทดสอบจากหน้าเว็บ **Our Customers** ไปยัง ID `101` ก่อน (ยืนยันว่า `Email_Logs` บันทึก `Mail_Round = BROADCAST`) แล้วกด Reply โดยไม่เติม Prefix
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Needs Review`, `Error_Detail = ผู้ส่งอยู่ใน Master Data แต่ไม่ใช่การตอบกลับ และหัวข้อไม่มี prefix ที่กำหนด` (เพราะโค้ดคัด `Mail_Round = BROADCAST` ออกจาก `sentIds`)
  - Destination: ไม่ส่งต่อ Forward Insurer + ส่ง Review Alert
  - *ทดสอบเสริม:* ตอบกลับ Broadcast เดิมแต่เติม `[claim]` ในหัวข้อ → ผ่านด้วย Prefix ได้ `Forwarded`

---

### TC-10: ผู้ส่งไม่อยู่ใน `Master_Data` (ทั้งเมลใหม่และ Reply แทนคนอื่น)
- **From:** `unknown.sender@example.com` *(ไม่มีในคอลัมน์ Email ของ `Master_Data`)*
- **To:** `automail-inbox@example.com`
- **Subject (แบบ 10A — เมลใหม่):** `[claim] ขอส่งเอกสารเคลมประกันสุขภาพ (จากผู้ส่งใหม่)`
- **Subject (แบบ 10B — Reply แทนคนอื่น):** `Re: แจ้งเตือนกรมธรรม์ใกล้หมดอายุ` *(Forward เมล R1 ไปให้ `unknown.sender@example.com` แล้วกด Reply กลับมากล่องกลาง)*
- **Attachment:** แนบไฟล์จริง `unknown-claim-10.pdf`
- **Body:**
  ```text
  เรียน เจ้าหน้าที่

  ดิฉันเป็นเจ้าหน้าที่ฝ่ายบุคคลท่านใหม่ ขอส่งเอกสารแทนคุณ HR คนเดิมตามไฟล์แนบครับ
  รบกวนตรวจสอบและเพิ่มอีเมลนี้เข้าฐานข้อมูลลูกค้าด้วยครับ

  ขอบคุณครับ
  ```
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Needs Review`, `Customer_ID` ว่าง
  - `Error_Detail` (10A): `ไม่พบอีเมลผู้ส่งใน Master Data`
  - `Error_Detail` (10B): `ตอบกลับอีเมลที่ระบบส่ง แต่ไม่พบอีเมลผู้ส่งใน Master Data`
  - ส่ง Review Alert และสามารถกด **+ เพิ่มผู้ส่งเข้า Master Data** จากหน้า Needs Review บนเว็บได้

---

### TC-11: ปิด `auto_forward = FALSE` + อีเมลผ่านเงื่อนไขครบทุกด่าน
- **From:** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] ส่งเอกสารเคลมช่วงปิด Auto Forward — บจก. ตัวอย่าง เฮลท์`
- **Attachment:** แนบไฟล์จริง `claim-hold-11.pdf`
- **Body:**
  ```text
  เรียน เจ้าหน้าที่

  ขอส่งเอกสารเคลมประกันสุขภาพกลุ่มตามไฟล์แนบครับ
  (ทดสอบกรณี Admin ปิด Auto Forward ชั่วคราว ระบบต้องพักรายการเป็น Pending รอเจ้าหน้าที่ส่งต่อเอง)

  ขอบคุณครับ
  ```
- **Config Prerequisites:** ตั้ง `auto_forward = FALSE` ในหน้าเว็บ **ตั้งค่าระบบ (Settings) → อีเมลบริษัทประกัน** (หรือชีต `config`) — **อย่าลืมเปลี่ยนกลับเป็น `TRUE` ทันทีหลังจบเคสนี้**
- **Expected Result:**
  - `Email_Logs`: `Send_Status = Pending`, `Mail_Round = อีเมลขาเข้า (ยังไม่ได้ส่งต่อ)`, `Error_Detail = หัวข้อมี prefix "[claim]" แต่ปิด Auto Forward รอเจ้าหน้าที่ส่งต่อ`
  - Destination: ไม่ส่งต่อ Forward Insurer และ **ไม่ส่ง Review Alert** (`route = 'hold'` ไม่ใช่ `'review'`)
  - *เคสเสริม:* ปิด `auto_forward = FALSE` แต่ไม่แนบไฟล์ → ต้องได้ `Needs Review` (`ไม่มีไฟล์แนบ`)

---

### TC-12: ผู้ส่งอยู่ใน Ignore List หรือส่งซ้ำ `Message-ID`
- **From (แบบ 12A — Ignore List):** `automail-inbox@example.com` หรือ `insurer-health@example.com` หรือ `insurer-default@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `[claim] ทดสอบส่งจากอีเมลในรายการละเว้น / ตอบกลับจาก Forward Insurer`
- **Attachment:** `claim-loop-12.pdf`
- **วิธีทดสอบ 12B (`Message-ID` ซ้ำ):** ในกล่องจดหมายกลาง คลิกขวาที่อีเมลจาก **TC-01** (ซึ่งมี `Message_ID` ใน `Email_Logs` แล้ว) แล้วกด **Mark as Unread** เพื่อให้ IMAP Trigger ดึงมาประมวลผลซ้ำ
- **Expected Result:**
  - Node `Route Inbound Mail` คืนผล **0 items** (ข้ามทันที)
  - ไม่มีแถวใหม่เพิ่มใน `Email_Logs`, ไม่ส่งต่อ SMTP, ไม่ส่ง Review Alert
  - ตรวจสอบได้ใน n8n → **Executions** ว่า Trigger ทำงานแต่จบที่ `Route Inbound Mail`

---

### TC-13: ทดสอบ Re-forward จากหน้าเว็บ (Inbox / Needs Review) + ชื่อไฟล์แนบภาษาไทย (หมายเหตุ I-10)
- **From (ขั้นเตรียมเมล):** `hr.customer@example.com`
- **To:** `automail-inbox@example.com`
- **Subject:** `เอกสารแนบชื่อภาษาไทย สำหรับทดสอบ Re-forward` *(ตั้งใจไม่ใส่ Prefix เพื่อให้เข้า Needs Review ก่อน)*
- **Attachment:** ไฟล์ PDF ที่ตั้งชื่อเป็นภาษาไทย เช่น `ใบเคลมประกันสุขภาพ_2569.pdf`
- **Body:**
  ```text
  เรียน เจ้าหน้าที่

  ขอส่งเอกสารเคลมประกันสุขภาพไฟล์ภาษาไทยตามแนบครับ
  (ทดสอบการกด Re-forward จากหน้า Needs Review / Inbox บนเว็บ และการแสดงผลชื่อไฟล์ภาษาไทย)
  ```
- **ขั้นตอนทดสอบบนหน้าเว็บ:**
  1. รอ WF02 บันทึกรายการเข้าหน้า **Needs Review** และลองคลิกเปิดไฟล์แนบบนเว็บ
  2. ล็อกอินด้วย Role `Admin` หรือ `Staff` → เปิดรายการใน **Needs Review** (หรือ **Inbox**)
  3. กดปุ่ม **ส่งต่อบริษัทประกัน** (ระบบส่ง Re-forward ทันทีโดยไม่มีหน้าต่างยืนยัน)
  4. *(ทดสอบเสริม Safety)* หากลบอีเมลต้นฉบับออกจากกล่อง IMAP แล้วกดส่งต่อ ฝั่งเว็บ (`googleSheets.js`) จะบล็อกก่อนพร้อมแจ้ง `ดึงไฟล์แนบจากอีเมลต้นฉบับไม่ได้ จึงยังไม่ส่งต่อ` (และฝั่ง n8n `Build Re-forward` มีด่านตรวจ `ไฟล์แนบไม่ครบ` ซ้ำอีกชั้น)
- **Expected Result:**
  - Webhook `POST /webhook/re-forward` ส่งอีเมลด้วย **Forward Template** (`ส่งต่อบริษัทประกัน`) + ข้อความเดิมของลูกค้าต่อท้าย + ไฟล์แนบเดิมครบทุกไฟล์
  - ปลายทางคำนวณจาก `config` (`test_forward_email` → `FORWARD_ROUTE` → `insurance_email`)
  - หน้าเว็บอัปเดตแถวเดิมเป็น `Manually Forwarded` (แสดงใน **Inbox** และออกจาก **Needs Review**) พร้อมเพิ่มแถวใหม่ (`Mail_Round = ส่งต่อบริษัทประกัน (Re-forward)`, `Send_Status = Sent`) ซึ่งแสดงในหน้า **อีเมลที่ส่งไป (Sent)**
- **หมายเหตุ Known Issue `I-10` (ชื่อไฟล์แนบภาษาไทยเพี้ยน):** IMAP Trigger ของ n8n 2.8.4 อาจอ่านชื่อไฟล์ภาษาไทย (UTF-8) เป็น latin1 ทำให้ `Email_Logs.Attachments` แสดงเป็น `à¸à¸£...` ให้ตรวจและจดบันทึกผลทั้ง 3 จุด: (1) ชื่อไฟล์ในชีต `Email_Logs.Attachments` (2) ชื่อไฟล์เมื่อเปิดบนหน้าเว็บ (3) ชื่อไฟล์ในอีเมลที่ปลายทางได้รับ

---

## 5. การตรวจสอบผลหลังทดสอบ (Post-Test Verification Guide)

ตรวจสอบให้ครบทั้ง 4 จุด:
1. **หน้าเว็บ AutoMail (Inbox & Needs Review):**
   - เมนู **รายการอีเมล (Inbox)** มีครบ TC-01 ถึง TC-11 และ **ไม่มี** TC-12 (Ignore)
   - เมนู **Needs Review** แสดงเฉพาะ TC-05, TC-06, TC-08, TC-09, TC-10 (และ TC-13 ก่อนกด Re-forward) พร้อมเหตุผลตรงตามตารางและเปิดไฟล์แนบได้
   - หลังทำ TC-13 แถวเดิมใน Needs Review เปลี่ยนเป็น `Manually Forwarded` (แสดงใน **Inbox** และออกจาก **Needs Review** โดยไม่แสดงใน Sent Mail เพราะ `Mail_Round` มีคำว่า `ขาเข้า`) พร้อมเพิ่มแถวใหม่ (`Mail_Round = ส่งต่อบริษัทประกัน (Re-forward)`, `Send_Status = Sent`) แสดงในหน้า **อีเมลที่ส่งไป (Sent)**
2. **ชีต Google Sheets (แท็บ `Email_Logs`):**
   - ตรวจ `Send_Status`, `Mail_Round`, `Error_Detail`, `Customer_ID`, `Original_Body`, `Attachments` ให้ตรงทุกเคส
   - จด `Log_ID` และหมายเลขแถวแรก–สุดท้ายของรอบทดสอบไว้สำหรับขั้นตอนเก็บกวาด
3. **กล่องจดหมายปลายทาง & กล่อง Review Alert:**
   - กล่องปลายทางได้รับเฉพาะ TC-01, 02, 03, 04, 07 (Flow A ตั้ง `Reply-To` = อีเมลลูกค้า) และ TC-13 (Flow B Re-forward ไม่ได้ตั้ง `Reply-To`) พร้อมไฟล์แนบเปิดได้จริง
   - กล่อง Review Alert (`ops-review@example.com`) ได้รับ `[AutoMail] Needs Review: ...` เฉพาะ TC-05, 06, 08, 09, 10 และ TC-13 (ก่อน Re-forward) — **ไม่ได้รับ** จาก TC-11 Pending และ TC-12 Ignore
4. **หน้า Executions ใน n8n Local:**
   - ไม่มี Execution ล้มเหลวโดยไม่ตั้งใจ และ TC-12 กรองออกเหลือ 0 items

---

## 6. เช็กลิสต์เก็บกวาดหลังทดสอบเสร็จสิ้น (Cleanup Checklist)

- [ ] **1. หยุด n8n บนเครื่อง Local:** ปิดหน้าต่าง PowerShell ที่รัน `npm start` (`Ctrl+C`) เพื่อหยุด IMAP Listener ฝั่ง Local
- [ ] **2. คืนค่า Workflow ใน n8n Local:** รัน `npm run import:workflows` ทับสำเนา `[TEST TAB]` ด้วยไฟล์จาก `workflows/` และตรวจยืนยันว่าทุก Workflow ใน Local เป็น **Inactive** (และลบไฟล์สำเนา `[TEST TAB]` นอก repo ทิ้ง)
- [ ] **3. คืนค่า Config ในชีต `config`:** ยืนยันว่า `auto_forward = TRUE` และลบแถว `FORWARD_ROUTE` ชั่วคราวที่ใช้ทดสอบออก
- [ ] **4. ลบแถวทดสอบในแท็บ `Email_Logs`:** ตรวจสอบช่วงแถวและ `Log_ID` (รวมแถว Broadcast ทดสอบของ TC-09 และอีเมลทั่วไปที่อาจปนเข้ามาหากใช้กล่องส่วนตัว) แล้วลบเฉพาะแถวทดสอบออก
- [ ] **5. จัดการอีเมลทดสอบในกล่องกลาง:** Archive หรือลบอีเมลทดสอบออกและอย่าทิ้งสถานะ Unread ค้างไว้
- [ ] **6. เปิด WF02 บน Production Server กลับตามเดิม:** ตรวจค่า `test_forward_email` บน Server ให้ถูกต้องแล้วเปิด WF02 กลับเป็น **Active** *(คง WF01 ปิดไว้จนกว่าธุรกิจจะทำ migration และอนุมัติ)*
