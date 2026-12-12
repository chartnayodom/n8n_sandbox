# 10 · สถานะปัจจุบัน งานค้าง และสิ่งที่ห้ามทำ

> ณ 8 ธ.ค. 2569 · branch `feat/more-requirements` (ยังไม่ merge `main`)

## สถานะ Requirement รอบเพิ่ม

| # | Requirement | โค้ด | เทสต์อัตโนมัติ | ทดสอบจริง | พร้อมใช้ |
|---|---|---|---|---|---|
| 1 | ส่งต่อตามประเภทประกัน | ✅ | ✅ | ✅ n8n local แท็บทดสอบ (route อุบัติเหตุกลุ่ม) | ⬜ รอตั้ง route จริง |
| 2 | Our Customers + Broadcast | ✅ | ✅ | ✅ ส่งจริง 2/2 (แท็บทดสอบ) | ✅ |
| 3 | ทำสัญญาแล้ว | ✅ | ✅ | ✅ ทำสัญญา + ต่ออายุ (แท็บทดสอบ) | ✅ |
| 4 | ใช้ชีตของแม่ | ✅ | ✅ | 🟡 อ่านได้, WF01 ยังไม่ได้รันจริง | ⬜ ติด migration |
| 5 | กรองวันหมดอายุเป็นเดือน | ✅ | ✅ | ✅ | ✅ |
| 6 | การ์ดนับต่อเดือน | ✅ | ✅ | ✅ | ✅ |
| 7 | ต้องมีไฟล์แนบก่อนส่งต่อ | ✅ | ✅ | ✅ มีไฟล์ → Forwarded, ไม่มีไฟล์ → Needs Review | ✅ |

## ⛔ ห้ามทำ (จนกว่าจะจัดการเงื่อนไข)

1. **ห้าม Active workflow 01 บนแท็บ `Master_Data`** จนกว่าจะ:
   - รัน `node scripts/migrate-skip-r2.js` (dry-run ดูจำนวน) แล้ว `--apply` → ตั้ง `Mail_R2_Status=Skipped` ~521 แถว
   - ฝั่งธุรกิจยืนยันว่ารับได้ที่รอบแรกจะส่ง R1 ~218 ฉบับ (ส่วนใหญ่ ID ช่วง 760–1003)
   - ไม่ทำ = ส่งออก ~736 ฉบับในชั่วโมงแรก (เกิน limit Gmail ส่วนตัว ~500/วัน และส่งซ้ำลูกค้าที่ติดต่อไปแล้ว)
2. **ห้ามเปิดเว็บสู่สาธารณะโดยไม่มีชั้น auth** (ดู [08](08-credentials-and-security.md))
3. **ห้าม import ไฟล์ `UNUSED_*`** เข้า n8n
4. **ห้ามเขียนแท็บลูกค้าทั้งแถว** หรืออ้างคอลัมน์ด้วยตำแหน่ง

## งานค้าง (เรียงตามลำดับที่ควรทำ)

| # | งาน | รายละเอียด | ใครตัดสิน |
|---|---|---|---|
| 1 | ทดสอบ n8n ส่วนที่เหลือ | ผ่านแล้ว 8 ธ.ค. (ดู [session](../docs/sessions/2026-12-08-n8n-local-test.md)): WF01 3 ฉบับ, WF02 มีไฟล์/ไม่มีไฟล์/รูป+PDF/ตอบกลับ R1/ผู้ส่งไม่รู้จัก · ยังไม่ได้ทดสอบ: รูปฝังในเนื้อหาอย่างเดียว, ตอบกลับ Broadcast, ไม่มี prefix, ประเภทไม่มี route, ปุ่มส่งต่อบนเว็บ · ชื่อไฟล์แนบภาษาไทยเพี้ยนใน `Email_Logs` (ตรวจว่าฉบับที่ส่งต่อเพี้ยนด้วยไหม) | dev |
| 2 | แก้ Forward Route ที่ตั้งผิด | มี route `ประกันสุขภาพกลุ่ม` แต่ในชีตใช้ `สุขภาพกลุ่ม` → ลบแล้วเพิ่มใหม่โดยเลือกจากรายการ + ตั้งให้ครบประเภทที่ต้องแยก | ธุรกิจ |
| 3 | ตั้ง `insurance_email` เป็นอีเมลบริษัทประกันจริง | ตอนนี้เป็นอีเมลทดสอบ | ธุรกิจ |
| 4 | migration รอบ 2 + อนุมัติ R1 218 ฉบับ | ดูหัวข้อ "ห้ามทำ" ข้อ 1 | ธุรกิจ |
| 5 | กลับไปใช้ข้อมูลจริง | `SHEET_NAME=Master_Data` ใน `.env` และ n8n ให้ตรงกัน · ลบ/เปลี่ยนชื่อแท็บ `Integrated_Master_Data_Real` (ซ้ำกับ `Master_Data`) | dev + ธุรกิจ |
| 6 | merge `feat/more-requirements` → `main` + deploy | **เว็บ deploy ขึ้น VPS แล้ว 9 ธ.ค.** (ไฟล์ Integrate Data, `deploy/vps/deploy-update.sh`) · WF01 บน server ปิดอยู่ · เหลือ: อัปเดต workflow ผ่านหน้าจอ n8n, merge เข้า `main` | dev |
| 7 | แก้อีเมลผิดรูปแบบในชีต | 21 ช่องผิดจริง (16 รูปแบบผิด, 4 ไม่มี @, 1 มีขึ้นบรรทัด) — dry-run ของ migrate script แสดง ID | ธุรกิจ |
| 8 | ระบบ login ที่ปลอดภัย | Google Sign-In หรือ basic_auth ที่ Caddy | ธุรกิจ + dev |
| 9 | Cache ฝั่ง server | ลดเวลาโหลด 5–7 วินาที (อ่านแท็บลูกค้าครั้งเดียว ใช้ซ้ำ N วินาที, ล้างเมื่อเขียน) | dev |
| 10 | เพดานไฟล์แนบ Broadcast 20 → 18 MB | กัน Gmail 25MB หลัง base64 | ธุรกิจ |
| 11 | อัปเดตเอกสารเก่า | `docs/PROJECT_HANDOVER_AND_MIGRATION_GUIDE.md` (ล้าสมัย), `SETUP_AND_MAINTENANCE_GUIDE.md` (รอบ WF01, `SHEET_NAME`, `FORWARD_ROUTE`, `SMTP_*`) | dev |
| 12 | ล้าง worktree ที่ค้าง | `D:\n8n_wt\*`, `D:\n8n_wt2\*`, `.claude/worktrees/*` และ branch `wt/*`, `wt2/*`, `worktree-agent-*` บนเครื่องผู้พัฒนาเดิม | dev |
| 14 | ย้ายไฟล์ `UNUSED_*` ออกจาก `workflows/` | `npm run import:workflows` (local) import ทั้งโฟลเดอร์ → ของเก่า 7 ตัวเข้า n8n local (inactive) · production ไม่โดน เพราะ Dockerfile copy แค่ 2 ไฟล์ | dev |
| 13 | requirement ใน Google Keep | เจ้าของโปรเจกต์มี note เพิ่มเติมใน Google Keep ที่ยังไม่ได้อ่าน (เข้าถึงจากเครื่องมือไม่ได้) — ขอข้อความ | ธุรกิจ |

## หนี้ทางเทคนิค (ไม่เร่งด่วน)

- `App.jsx` ~3,200 บรรทัด ไม่มี router — แยกหน้าเป็นไฟล์ใน `pages/` เมื่อแก้หน้านั้น (Our Customers ทำแล้ว)
- รายการ Customer Status ซ้ำ 2 ที่ (server + client) — ย้ายให้ client ดึงจาก API ได้
- Session/activity log ใน memory
- branch ตาย `Split Attachments → Upload to Drive` ใน WF02 — ลบได้
- ไฟล์ `UNUSED_*` และ `scripts/init-sqlite.js` — ลบได้เมื่อมั่นใจ
- ไม่มี CI รันเทสต์อัตโนมัติ — เพิ่ม stage ใน Jenkinsfile: server check + client lint/build + workflow tests
