# 12 · Issues ทั้งหมดที่รู้ (ณ 13 ธ.ค. 2569)

ระดับ: 🔴 ต้องแก้ก่อนใช้งานจริงเต็มรูปแบบ · 🟡 ควรแก้ · 🟢 เล็กน้อย/หนี้เทคนิค
ใครตัดสิน: **dev** = แก้ได้เลย · **ธุรกิจ** = ต้องถามเจ้าของโปรเจกต์ก่อน

## ระบบ / ข้อมูล

| ID | ระดับ | เรื่อง | รายละเอียด | ทางแก้ | ใคร |
|---|---|---|---|---|---|
| I-07 | 🔴 | เปิด WF01 บน `Master_Data` ไม่ได้ | ถ้าเปิดตอนนี้จะส่งประมาณ 736 ฉบับในชั่วโมงแรก (เกิน limit Gmail ส่วนตัว ~500/วัน + ส่งซ้ำลูกค้าที่ติดต่อแล้ว) | `node scripts/migrate-skip-r2.js` (dry-run) → `--apply` (R2=Skipped ~521 แถว) → ธุรกิจอนุมัติ R1 ~218 ฉบับ → เปิด WF01 | ธุรกิจ |
| I-08 | 🔴 | Forward Route ตั้งผิด | ชีต config มี route `ประกันสุขภาพกลุ่ม` แต่ข้อมูลใช้ `สุขภาพกลุ่ม` (route ไม่เคยถูกใช้) และปลายทางเป็นกล่องทดสอบ | ลบแล้วเพิ่มใหม่ในหน้า Settings โดยเลือกประเภทจากรายการ + ใส่อีเมลบริษัทประกันจริง | ธุรกิจ |
| I-09 | 🔴 | `insurance_email` เป็นอีเมลทดสอบ | ทุกประเภทที่ไม่มี route จะถูกส่งต่อไปอีเมลทดสอบ | ตั้งเป็นอีเมลบริษัทประกันจริงใน Settings | ธุรกิจ |
| I-11 | 🔴 | กล่องจดหมายกลางเป็นกล่องส่วนตัว | WF02 บันทึกอีเมลทั่วไป (ธนาคาร, LinkedIn, ร้านค้า) เป็น Needs Review ลง `Email_Logs` พร้อมเนื้อหา + ส่ง alert ทุกฉบับ (เห็นได้ในแถวช่วง 27–28 พ.ย.) | ใช้กล่อง Gmail เฉพาะของระบบ (เปลี่ยน credential IMAP/SMTP ใน n8n + `IMAP_*` ใน `.env`) | ธุรกิจ |
| I-28 | 🔴 | ไม่รู้ว่า workflow บน server อัปเดตแล้วหรือยัง | deploy 9 ธ.ค. อัปเดตแค่เว็บ ส่วน workflow ต้องทำผ่านหน้าจอ n8n — agent เข้า server ไม่ได้จึงยืนยันไม่ได้ ถ้ายังไม่ทำ WF02 บน server ยังอ่านไฟล์ automail_test | ทำ [11](11-deploy-vps-ssh.md) ขั้น C แล้วส่งอีเมลทดสอบ | dev |
| I-12 | 🟡 | อีเมลผิดรูปแบบในชีต 21 ช่อง | 16 รูปแบบผิด, 4 ไม่มี @, 1 มีขึ้นบรรทัด — ลูกค้าพวกนี้ถูกข้ามทั้ง R1/R2 | dry-run ของ `migrate-skip-r2.js` แสดง ID ให้แก้ในชีต | ธุรกิจ |
| I-19 | 🟢 | แท็บซ้ำ/เก่าในไฟล์ | `Integrated_Master_Data_Real` (ซ้ำกับ `Master_Data`), `[UNUSED]Master_Data`, `New Master_Data`, `Integrated_Master_Data` · ชื่อแท็บลูกค้าเคยถูกเปลี่ยนเป็น `Master_Data{}` โดยไม่ตั้งใจ (แก้แล้ว 9 ธ.ค.) | ลบหรือซ่อนแท็บที่ไม่ใช้ — ทุกส่วนของระบบหาแท็บด้วยชื่อ `Master_Data` ตรงตัว | ธุรกิจ |
| I-20 | 🟡 | `.env` ของเครื่องพัฒนาชี้แท็บทดสอบ | `SHEET_NAME=Master_Data_Test` แต่ workflow ใน repo ชี้ `Master_Data` | ตั้งใจไว้สำหรับ dev — ระวังเวลาทดสอบ n8n local (ต้องทำสำเนาที่ชี้แท็บทดสอบ ดู [06](06-local-development.md)) | dev |

## ความปลอดภัย

| ID | ระดับ | เรื่อง | รายละเอียด | ทางแก้ | ใคร |
|---|---|---|---|---|---|
| I-01 | 🔴 | Login ด้วยอีเมลอย่างเดียว เปิดสู่อินเทอร์เน็ต | ใครรู้อีเมลใน `USER_ACCESS` เข้าดูลูกค้า ~9,900 รายและส่ง Broadcast ได้ · ข้อความ error บอกว่าอีเมลมีสิทธิ์ไหม · **9 ธ.ค. เจ้าของตัดสินใจไม่เปิด basic_auth** | Google Sign-In (OAuth) หรือ OTP ทางอีเมล · ระยะสั้น: เปิด block `basic_auth` ใน `deploy/vps/automail.caddy` | ธุรกิจ + dev |
| I-02 | 🟡 | Cookie ไม่ได้ `Secure` หลัง Caddy | `secure: req.secure` แต่ไม่ได้ตั้ง `trust proxy` | `app.set('trust proxy', 'loopback')` ใน `sheets-app/server/index.js` | dev |
| I-03 | 🟢 | CORS เปิดทุกโดเมน | `app.use(cors())` | จำกัดเฉพาะโดเมนเว็บ | dev |
| I-04 | 🟢 | Webhook re-forward ไม่มีรหัสยืนยัน | n8n ไม่เปิดสู่ภายนอก จึงยังไม่เสี่ยง | header secret ถ้าเปิด n8n | dev |
| I-05 | 🟢 | Session/activity log อยู่ใน memory | restart = ทุกคน login ใหม่, ไม่มี audit trail | store ภายนอกถ้าต้องใช้เป็นหลักฐาน | dev |
| I-06 | 🟡 | `Email_Logs.Original_Body` เก็บเนื้อหาอีเมล | ใครมีสิทธิ์ไฟล์ชีตอ่านได้ | จำกัดคนที่แชร์ไฟล์ | ธุรกิจ |

## n8n / อีเมล

| ID | ระดับ | เรื่อง | รายละเอียด | ทางแก้ | ใคร |
|---|---|---|---|---|---|
| I-10 | 🟡 | ชื่อไฟล์แนบภาษาไทยเพี้ยน | ใน `Email_Logs.Attachments` ชื่อ PDF ไทยกลายเป็น `à¸à¸£…` (UTF-8 ถูกอ่านเป็น latin1) — เกิดที่ IMAP Trigger ของ n8n ก่อนถึง Code node · ยังไม่ได้ตรวจว่าไฟล์ในฉบับที่ส่งต่อเพี้ยนด้วยไหม | ตรวจฉบับที่ส่งต่อ → ถ้าเพี้ยน: แปลงชื่อกลับใน Code node (`Buffer.from(name,'latin1').toString('utf8')` เมื่อเจอรูปแบบ `à¸`) | dev |
| I-14 | 🟡 | id workflow บน server ≠ ใน repo | อัปเดตต้องทำผ่านหน้าจอ + เลือก credential ทุกครั้ง, CLI import จะได้ workflow ซ้ำ | ย้ายไปใช้ id คงที่ครั้งเดียว ([11](11-deploy-vps-ssh.md)) | dev |
| I-17 | 🟢 | แยกรูปฝังด้วยขนาดไฟล์ | n8n 2.8 ทิ้ง Content-ID — รูปที่แนบจริงแต่ขนาดเท่ารูปฝังพอดีจะไม่ถูกนับ | ยอมรับได้ (โอกาสต่ำมาก) | — |
| I-21 | 🟡 | เคสที่ยังไม่ได้ทดสอบกับ n8n จริง | รูปฝังในเนื้อหาอย่างเดียว, ตอบกลับ Broadcast, ไม่มี prefix, ประเภทที่ไม่มี route → `insurance_email`, ปุ่มส่งต่อบนเว็บ (ทดสอบแล้ว: มีไฟล์/ไม่มีไฟล์/รูป+PDF/ตอบกลับ R1/ผู้ส่งไม่รู้จัก) | ทดสอบตาม [06](06-local-development.md) | dev |
| I-22 | 🟢 | เพดานไฟล์แนบ Broadcast 20MB | หลัง base64 อาจเกิน Gmail 25MB | ลดเป็น 18MB | ธุรกิจ |
| I-29 | 🟢 | ลำดับไฟล์แนบในหน้าอีเมล | หน้าอีเมลจับคู่ไฟล์แนบตามลำดับ — สำเนา Broadcast ที่มีรูป inline อาจทำให้ลำดับเพี้ยน | จับคู่ด้วยชื่อแทนลำดับ | dev |

## Deploy / เครื่องมือ

| ID | ระดับ | เรื่อง | รายละเอียด | ทางแก้ | ใคร |
|---|---|---|---|---|---|
| I-15 | 🟡 | โฟลเดอร์บน VPS ไม่ใช่ git clone | ไม่รู้แน่ชัดว่าเป็นเวอร์ชันไหน ต้องอัปโหลด tar | เปลี่ยนเป็น `git clone` (ย้าย `.env` + `n8n_data` ไปด้วย) | dev |
| I-30 | 🟢 | Jenkinsfile ไม่ตรงกับวิธี deploy จริง | ไม่สร้าง `sheets-app/server/.env`, ใช้ CLI import (ขัดกับ I-14), VPS ไม่ได้ต่อ Jenkins | ปรับให้เรียก `deploy/vps/deploy-update.sh` หรือเลิกใช้ | dev |
| I-16 | 🟢 | ไฟล์ `UNUSED_*` อยู่ใน `workflows/` | `npm run import:workflows` (local) import ของเก่า 7 ตัวเข้า n8n local (inactive) · production ไม่โดน (Dockerfile copy แค่ 2 ไฟล์) | ย้ายไป `workflows/archive/` | dev |
| I-25 | 🟢 | ไม่มี CI รันเทสต์ | — | เพิ่ม stage: server check + client lint/build + workflow tests | dev |
| I-24 | 🟢 | worktree ค้างบนเครื่องผู้พัฒนาเดิม | `D:\n8n_wt\*`, `D:\n8n_wt2\*`, `.claude/worktrees/*` และ branch `wt/*`, `wt2/*`, `worktree-agent-*` | `git worktree remove` + ลบ branch | dev |

## โค้ด / เอกสาร

| ID | ระดับ | เรื่อง | รายละเอียด | ทางแก้ | ใคร |
|---|---|---|---|---|---|
| I-13 | 🟡 | หน้าเว็บช้า 5–7 วินาที | Sheets API กับไฟล์ ~10k แถว | cache แท็บลูกค้าฝั่ง server N วินาที ล้างเมื่อเขียน | dev |
| I-18 | 🟢 | `App.jsx` ~3,200 บรรทัด, สถานะลูกค้าซ้ำ 2 ที่ | `CUSTOMER_STATUSES` ใน server และ client | แยกหน้าไป `pages/` ทีละหน้า, ให้ client ดึงรายการจาก API | dev |
| I-26 | 🟢 | โค้ดที่ไม่ใช้ | branch `Split Attachments → Upload to Drive` ใน WF02, `scripts/init-sqlite.js`, `sheets-app/client/src/assets/hero.png` | ลบ | dev |
| I-27 | 🟢 | เอกสารเก่าล้าสมัย | `docs/PROJECT_HANDOVER_AND_MIGRATION_GUIDE.md`, `SETUP_AND_MAINTENANCE_GUIDE.md` (รอบ WF01, `SHEET_NAME`, `FORWARD_ROUTE`, `SMTP_*`) · `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` เป็นสเปกตั้งต้น (มีหัวข้อ "อ่านก่อน" ชี้มาที่ archive แล้ว) | ยึด `project-archive/` เป็นหลัก | dev |
| I-23 | 🟢 | requirement ใน Google Keep | เจ้าของมี note เพิ่มเติมที่ agent อ่านไม่ได้ | ขอข้อความจากเจ้าของ | ธุรกิจ |

## ปิดแล้ว (อ้างอิง)

| เรื่อง | ปิดเมื่อ | วิธี |
|---|---|---|
| Broadcast ส่งซ้ำ / log เขียนไม่ได้ทำให้ล้มทั้งรอบ | 20 พ.ย. | `7f9cb0a` |
| Broadcast เกินโควตา Sheets 60 write/นาที | 20 พ.ย. | เขียน log ครั้งเดียว `b336a88` |
| WF01 นับ `Failed` เป็น "จัดการแล้ว" | 1 ธ.ค. | ลอง Failed ใหม่ `42a14e0` |
| ชื่อแท็บลูกค้าฝังในโค้ด / `.env` อ่านตาม cwd | 4 ธ.ค. | `SHEET_NAME` + `__dirname` |
| server ชี้ไฟล์ทดสอบ automail_test + `SHEET_NAME=Sheet1` จาก template เก่า | 9 ธ.ค. | deploy ด้วย `check-env.js` เป็นด่าน |
| ข้อมูลทดสอบค้างในชีต (route ทดสอบ, แถว Email_Logs 686–705) | 8 ธ.ค. | ลบแล้ว |
