# AutoMail Insurance — Project Archive (เอกสารส่งต่อ Developer)

> สถานะ ณ **13 ธ.ค. 2569** · branch `feat/more-requirements` (push แล้ว ยังไม่ merge `main`) · เว็บเวอร์ชันนี้ deploy ขึ้น VPS แล้ว (9 ธ.ค.)
> เอกสารชุดนี้คือ **ภาพปัจจุบันที่ถูกต้องที่สุด** ของโปรเจกต์ เขียนจากโค้ดจริง ถ้าขัดกับเอกสารเก่าใน `docs/` หรือรากโปรเจกต์ ให้ยึดชุดนี้

## ระบบนี้คืออะไร (สรุป 30 วินาที)

ตัวแทนประกันใช้ระบบนี้ดูแลลูกค้าองค์กร (ประกันกลุ่ม) ประมาณ 10,000 ราย ที่เก็บอยู่ใน Google Sheet

1. **ส่งอีเมลแจ้งเตือนก่อนกรมธรรม์หมดอายุ** 2 รอบ (R1 ≈ 180 วัน, R2 ≈ 90 วัน) — n8n workflow 01
2. **รับอีเมลตอบกลับของลูกค้า แล้วส่งต่อให้บริษัทประกัน** ตามประเภทประกัน ถ้าไม่เข้าเงื่อนไข (ผู้ส่งไม่รู้จัก, ไม่มีไฟล์แนบ ฯลฯ) ไปที่ Needs Review — n8n workflow 02
3. **เว็บจัดการ** (React + Express) สำหรับเจ้าหน้าที่: แก้ข้อมูลลูกค้า, โทรติดตาม, ตรวจ Needs Review, ทำสัญญา, ส่ง Broadcast ถึงลูกค้าที่ทำสัญญาแล้ว, ตั้งค่าระบบ

ฐานข้อมูลทั้งหมดคือ **Google Sheet ไฟล์เดียว** (ไม่มี database อื่น)

## ลำดับการอ่าน

| # | ไฟล์ | อ่านเมื่อ |
|---|---|---|
| 1 | [01-system-overview.md](01-system-overview.md) | วันแรก: ระบบทำอะไร ใครใช้ ศัพท์สำคัญ |
| 2 | [02-architecture.md](02-architecture.md) | ส่วนประกอบ และข้อมูลไหลอย่างไร |
| 3 | [03-google-sheet-data-model.md](03-google-sheet-data-model.md) | ก่อนแตะโค้ดที่อ่าน/เขียนชีต |
| 4 | [04-n8n-workflows.md](04-n8n-workflows.md) | ก่อนแก้ workflow |
| 5 | [05-web-app.md](05-web-app.md) | ก่อนแก้เว็บ (API + หน้าจอ) |
| 6 | [06-local-development.md](06-local-development.md) | ตั้งเครื่องพัฒนา + รันเทสต์ |
| 7 | [07-deployment-and-operations.md](07-deployment-and-operations.md) | deploy, ดูแลระบบ, แก้ปัญหา |
| 8 | [08-credentials-and-security.md](08-credentials-and-security.md) | ก่อนจับ credential หรือย้ายเครื่อง |
| 9 | [09-decisions-and-history.md](09-decisions-and-history.md) | อยากรู้ "ทำไมถึงทำแบบนี้" |
| 10 | [10-status-and-roadmap.md](10-status-and-roadmap.md) | **ก่อนเริ่มงานต่อ**: อะไรเสร็จ อะไรค้าง อะไรห้ามทำ |
| 11 | [11-deploy-vps-ssh.md](11-deploy-vps-ssh.md) | **deploy ขึ้น server ผ่าน SSH** (ขั้นตอนจริง + ย้อนกลับ) |
| 12 | [12-known-issues.md](12-known-issues.md) | รายการปัญหาทั้งหมดพร้อม ID / ระดับ / ใครตัดสิน |
| — | [`../CHANGELOG.md`](../CHANGELOG.md) | อะไรเปลี่ยนเมื่อไหร่ |

**Agent ที่มีเวลาน้อย:** อ่าน README นี้ → [10](10-status-and-roadmap.md) → [12](12-known-issues.md) → เอกสารเฉพาะเรื่องที่จะแก้ · ใช้คำตาม [`CONTEXT.md`](../CONTEXT.md) · บันทึก session log ทุกรอบ (Document Rules ใน `CLAUDE.md`)

## ⚠️ เรื่องที่ต้องรู้ก่อนทำอะไร

1. **ห้ามเปิด workflow 01 (ส่งอีเมลแจ้งเตือน) บนข้อมูลจริง** จนกว่าจะรัน `scripts/migrate-skip-r2.js --apply` — ถ้าเปิดตอนนี้จะส่งออก ~736 ฉบับในรอบเดียว (รายละเอียดใน [10-status-and-roadmap.md](10-status-and-roadmap.md))
2. **เครื่องพัฒนาชี้แท็บทดสอบ** (`SHEET_NAME=Master_Data_Test` ใน `sheets-app/server/.env`) แต่ไฟล์ workflow และ server ชี้ `Master_Data` · ทุกที่ใช้ **ไฟล์ชีตเดียวกัน (ข้อมูลจริง)** และกล่องจดหมายเดียวกัน → ห้ามเปิด workflow ทั้ง local และ server พร้อมกัน
3. **Login ของเว็บใช้แค่อีเมล ไม่มีรหัสผ่าน** และ production เปิดสู่อินเทอร์เน็ตแล้วโดยเจ้าของยอมรับความเสี่ยง (I-01) — อย่าเพิ่มผู้ใช้ใน `USER_ACCESS` โดยไม่จำเป็น ([08](08-credentials-and-security.md))
4. **ห้าม `n8n import:workflow` บน server** — workflow บน server มี id ไม่ตรงกับไฟล์ อัปเดตผ่านหน้าจอ n8n ([11](11-deploy-vps-ssh.md))

## แผนที่เอกสารทั้งโปรเจกต์

| เอกสาร | สถานะ | หมายเหตุ |
|---|---|---|
| `project-archive/` (ชุดนี้) | **ปัจจุบัน** | จุดเริ่มต้น |
| `CONTEXT.md` | **ปัจจุบัน** | อภิธานศัพท์ (glossary) ของโดเมน — ใช้คำตามนี้ |
| `docs/adr/0001-broadcast-sent-by-server.md` | ปัจจุบัน | การตัดสินใจเชิงสถาปัตยกรรม |
| `docs/sessions/*.md` | ปัจจุบัน (บันทึกรายรอบ) | log การทำงานแต่ละครั้ง + contract ระหว่าง agents |
| `SETUP_AND_MAINTENANCE_GUIDE.md` | ส่วนใหญ่ใช้ได้ | ผิดเรื่องรอบของ workflow 01 (จริงคือทุกชั่วโมง) และอ้างชีต `Master_Data` แบบเก่า |
| `docs/CUSTOMER_HANDOVER_CHECKLIST.md`, `docs/ACCOUNT_PREPARATION_GUIDE.md` | ใช้ได้ | ขั้นตอนย้ายบัญชีไปฝั่งลูกค้า (ขาด `FORWARD_ROUTE` และ `SHEET_NAME`) |
| `docs/PROJECT_HANDOVER_AND_MIGRATION_GUIDE.md` | **ล้าสมัย** | อ้าง Spreadsheet เก่าและคอลัมน์ A:Q |
| `CHANGELOG.md` | **ปัจจุบัน** | ประวัติการเปลี่ยนแปลงตามรุ่น |
| `deploy/vps/` | **ปัจจุบัน** | `deploy-update.sh`, `check-env.js`, Caddy config, `.env.example` ของ VPS |
| `Jenkinsfile` | ไม่ได้ใช้กับ VPS ปัจจุบัน | ดู I-30 |
| `docs/management_web_plan_and_questions.md`, `docs/flow_specification.md` | ประวัติ | แผน/สเปกตั้งต้น ใช้ดูที่มาเท่านั้น |
| `AGENTS.md`, `GEMINI.md`, `CLAUDE.md` | คำสั่งสำหรับ AI agent (สเปกตั้งต้น) | หัวข้อ "อ่านก่อน" ชี้มาที่ archive · มี Document Rules ที่ต้องทำตาม · สเปกส่วนอื่นเก่ากว่าโค้ดจริง |

## รายงานประกอบ

- `reports/AutoMail-รายงานความคืบหน้า.pdf` — สถานะ requirement รอบล่าสุด (A4 แนวนอน)
- คู่มือการใช้งานพร้อมภาพหน้าจอ (PDF + HTML ต้นฉบับ) อยู่ที่ `.claude/artifacts/` — **ห้าม commit ภาพหน้าจอขึ้น repo** (เจ้าของสั่ง + มีข้อมูลลูกค้าจริง, โฟลเดอร์ถูก `.gitignore` แล้ว) ขอไฟล์จากเจ้าของโปรเจกต์
