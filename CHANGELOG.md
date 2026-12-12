# Changelog — AutoMail Insurance

รูปแบบ: [Keep a Changelog](https://keepachangelog.com/) · วันที่ตามปฏิทินของ commit (พ.ศ. = ค.ศ. + 543)
รายละเอียดระดับ commit: `git log --oneline` · การตัดสินใจ: [project-archive/09](project-archive/09-decisions-and-history.md) · issues: [project-archive/12](project-archive/12-known-issues.md)

## [Unreleased] — branch `feat/more-requirements` (push แล้ว ยังไม่ merge `main`)

### Deploy — 2026-12-09 / 12-13
- **เว็บเวอร์ชันนี้ขึ้น VPS แล้ว** (9 ธ.ค. จาก `e478f86`) ชี้ไฟล์ "Integrate Data" / แท็บ `Master_Data` · workflow 01 บน server ปิดอยู่ · workflow บน server ยังต้องอัปเดตผ่านหน้าจอ n8n
- `deploy/vps/deploy-update.sh`: ปิด WF01 → backup → แตกไฟล์ → build → ตรวจ `.env` (หยุดถ้าไม่ผ่าน) → สลับ container เว็บ
- `deploy/vps/check-env.js`: ตรวจ `.env` ของ server กับชีต (อ่านอย่างเดียว)
- `.gitattributes`: `*.sh` เป็น LF · `.gitignore`: `.claude/artifacts/`, `.claude/worktrees/` (ภาพหน้าจอมีข้อมูลลูกค้า)

### Docs — 2026-12-07 / 12-13
- `project-archive/` เอกสารส่งต่อ developer 01–12 + รายงานความคืบหน้า PDF
- ย้ายชุดเทสต์ Code node ของ n8n เข้า `scripts/workflow-tests/`
- session logs ใน `docs/sessions/` (contract 2 รอบ, ทดสอบ n8n local, deploy)

### Added — Requirement รอบเพิ่ม 7 ข้อ (2026-11-20)
- **Forward Route**: ส่งต่ออีเมลลูกค้าไปบริษัทประกันตาม `Insurance_Type` (แถว `FORWARD_ROUTE` ในชีต config, ไม่ตรง → `insurance_email`) + หน้า Settings จัดการ route
- **ต้องมีไฟล์แนบก่อนส่งต่อ**: ไม่มีไฟล์จริง (ไม่นับรูปฝังในเนื้อหา) → Needs Review "ไม่มีไฟล์แนบ"
- **สถานะ "ทำสัญญาแล้ว"**: ตั้งผ่าน modal ที่ต้องกรอกกรมธรรม์/วันหมดอายุใหม่ (`POST /api/master-data/:id/contract`), ต่ออายุไม่ล้างสถานะ
- **หน้า Our Customers + Broadcast**: rich text, รูปฝัง, ไฟล์แนบ, placeholder — server ส่งเองด้วย nodemailer ([ADR 0001](docs/adr/0001-broadcast-sent-by-server.md)), `POST /api/broadcast`
- **การ์ดเดือนหมดอายุ** 12 เดือน + "หลังจากนั้น" กดเพื่อกรอง (Master Data และ Our Customers)
- ตอบกลับ Broadcast ไม่นับเป็นการตอบกลับ (ไม่ถูกส่งต่อบริษัทประกัน)
- Layout responsive 1280×720

### Changed — ย้ายไปชีตของฝั่งธุรกิจ (2026-12-01 / 12-04)
- อ่าน/เขียนแท็บลูกค้า **ตามชื่อหัวคอลัมน์** (แถว 1 อังกฤษ, แถว 2 ไทย, ข้อมูลจากแถว 3) เขียนเฉพาะเซลล์ที่เปลี่ยน
- `ID` เป็นคีย์ · `Customer_ID` (`CUS-<ปี>-<6 หลัก>`) แสดงผล + ออกอัตโนมัติ
- หลายอีเมลในช่องเดียว `a, b` — ส่งฉบับเดียวถึงทุกอีเมล, จับคู่ผู้ส่งได้ทุกอีเมล
- ชุดสถานะลูกค้าของฝั่งธุรกิจ (`ไม่ทำสัญญา` = หยุดแจ้งเตือน)
- รอบแจ้งเตือนที่มีค่าอยู่แล้ว (ยกเว้น Pending/Failed) = "จัดการแล้ว" ไม่ส่งซ้ำ
- หน้าเว็บแบ่งหน้า (pagination)
- แท็บลูกค้าจาก `SHEET_NAME` ใน `.env` (ค่าเริ่มต้น `Master_Data`), log ไฟล์/แท็บที่ใช้ตอนเปิด server, `.env` อ่านจากโฟลเดอร์โค้ดเสมอ
- `npm run dev` ใน `sheets-app/` เปิด server + client พร้อมกัน
- `scripts/migrate-skip-r2.js` (dry-run เป็นค่าเริ่มต้น)

### Fixed
- Broadcast ส่งซ้ำเมื่อกดซ้ำ / log เขียนไม่ได้ทำให้ล้มทั้งรอบ (`7f9cb0a`)
- Broadcast เขียน `Email_Logs` ครั้งเดียว ไม่เกินโควตา 60 write/นาที (`b336a88`)
- WF01 ลองส่งรอบที่ `Failed` ใหม่ (`42a14e0`)
- การ์ดเดือนยุบ, คอลัมน์เบอร์โทรกว้างเกิน (`e95e23b`)

## `main` (ก่อนรอบเพิ่ม)

### 2026-11-10 / 11-14 — Inbound + VPS
- Workflow 02 Inbound Router (IMAP → จับคู่ลูกค้า → ส่งต่อ / Needs Review) + webhook re-forward ใช้ Forward Template + ไฟล์แนบเดิม
- เว็บจัดการ 8 หน้า, Docker (`web` + `n8n`, ผูก 127.0.0.1), Caddy บน VPS, `N8N_WEBHOOK_URL` ภายใน compose
- WF01 รันทุกชั่วโมง (เดิม 24 ชม.)

### 2026-11-01 / 11-06 — Outbound + เว็บแรก
- Workflow 01 แจ้งเตือนล่วงหน้า 6 เดือน (R1) / 3 เดือน (R2) พร้อมอัปเดตสถานะในชีต
- เว็บ React + Express เวอร์ชันแรก, Google Sheets เป็น backend, Docker config

### 2026-10-16 / 10-18 — เริ่มโปรเจกต์
- n8n + Google Sheets ส่งอีเมลจากชีต, สเปก agent (`CLAUDE.md`/`AGENTS.md`/`GEMINI.md`)
