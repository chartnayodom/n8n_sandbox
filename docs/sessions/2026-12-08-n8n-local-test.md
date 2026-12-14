# Session Log — 2026-12-07/08: ทดสอบ n8n local บนแท็บ Master_Data_Test

* **Agent:** Claude Code (Opus 5.5) ใน VS Code บน Windows (`D:\n8n_sandbox`)
* **คำขอ:** ทดสอบ n8n ใน local และยืนยันว่าชี้แท็บ `Master_Data_Test`
* **Skills:** caveman, ponytail, verify · **MCP:** ไม่มี (อ่านผลจากชีตด้วยสคริปต์อ่านอย่างเดียว)
* **Transcript:** `C:\Users\It_Chartnayodom\.claude\projects\d--n8n-sandbox\cae4e72e-0bc2-4091-b8f9-5c9b75ce2fd0.jsonl`

## การตั้งค่าทดสอบ (ชั่วคราว ไม่ได้ commit)
- import สำเนา 2 workflow ชื่อ `[TEST TAB] …` เข้า n8n 2.8.4 local โดยชี้ node แท็บลูกค้าไป `Master_Data_Test`
- WF01 สำเนาจำกัดส่ง 3 ฉบับ (`results.slice(0, 3)`)
- เพิ่ม `FORWARD_ROUTE | อุบัติเหตุกลุ่ม | <กล่องกลาง>` ในชีต config (ต้องลบหลังทดสอบ)
- n8n ต้องรันในหน้าต่าง PowerShell ที่มองเห็นได้ เพราะ process เบื้องหลังของ agent ไม่มี DNS (`ENOTFOUND imap.gmail.com`)

## ผล
| เคส | ผลที่คาด | ผลจริง (Email_Logs) |
|---|---|---|
| WF01 ส่ง R1/R2 3 ฉบับ | อัปเดตแถวตาม `ID` | ✅ ID 19, 40 R1=Sent · ID 174 R2=Sent (R1 เดิมคงอยู่) · log +3 |
| A มี prefix + ไฟล์แนบ | Forwarded ตาม route | ✅ Forwarded |
| B มี prefix ไม่มีไฟล์ | Needs Review "ไม่มีไฟล์แนบ" | ✅ |
| C รูป (แนบเป็นไฟล์จริง) | Forwarded | ✅ Forwarded — รูปถูกแนบเป็นไฟล์ ไม่ได้ฝังในเนื้อหา จึงยังไม่ได้ทดสอบเคสรูปฝังอย่างเดียว |
| D รูป + PDF | Forwarded | ✅ Forwarded (2 ไฟล์) |
| E ตอบกลับอีเมล R1 (ไม่มี prefix) | Forwarded | ✅ Forwarded |
| G ผู้ส่งไม่อยู่ในชีต | Needs Review "ไม่พบอีเมลผู้ส่ง" | ✅ (จากอีเมลทั่วไปที่เข้ากล่อง) |

ผู้ใช้ยืนยันว่าฉบับที่ส่งต่อเข้ากล่องปลายทางถูกต้อง

## สิ่งที่พบ
- ชื่อไฟล์แนบภาษาไทยเพี้ยนใน `Email_Logs` (UTF-8 ถูกอ่านเป็น latin1) เกิดก่อนถึงโค้ดของเรา (IMAP Trigger ของ n8n) — ต้องตรวจว่าไฟล์ในฉบับที่ส่งต่อเพี้ยนด้วยไหม
- กล่องทดสอบเป็นกล่องส่วนตัว อีเมลทั่วไป (LinkedIn, Reddit ฯลฯ) จึงถูกบันทึกเป็น Needs Review ลง `Email_Logs` ของไฟล์จริง — ลบแถวพวกนี้หลังทดสอบ / production ต้องใช้กล่องเฉพาะ

## เก็บกวาดหลังทดสอบ (8 ธ.ค.)
1. หยุด n8n → `n8n import:workflow --separate --input=./workflows/` ทับสำเนาทดสอบด้วยเวอร์ชันใน repo (แท็บ `Master_Data`) → ทุก workflow **inactive** → เปิด n8n ใหม่
2. ลบ `FORWARD_ROUTE | อุบัติเหตุกลุ่ม` ในชีต config
3. ลบ `Email_Logs` แถว 686–705 (20 แถว: BROADCAST ทดสอบ 2, WF01 ทดสอบ 3, อีเมลทดสอบ 8, อีเมลส่วนตัวที่ WF02 local ดึงมา 7) — แถว ≤685 ไม่ได้แตะ
4. ⚠️ คำสั่ง import ข้างบน (= `npm run import:workflows`) import ไฟล์ `UNUSED_*` ทั้ง 7 ไฟล์เข้า n8n local ด้วย — ทั้งหมด inactive ไม่มีผล · production ไม่โดนเพราะ Dockerfile copy แค่ 2 ไฟล์ → ควรย้าย `UNUSED_*` ออกจาก `workflows/`

## เตรียม deploy ขึ้น VPS (8 ธ.ค.) — ยังไม่ได้ deploy
- agent เข้า VPS ไม่ได้ (SSH ใช้รหัสผ่าน key `id_automail_vps` ยังไม่ได้เพิ่มใน `authorized_keys`)
- เพิ่ม `deploy/vps/check-env.js` — ตรวจ `.env` ของ container เว็บว่าใช้กับโค้ดใหม่ได้ไหม (อ่านอย่างเดียว ไม่พิมพ์ค่าลับ): `docker exec -i automail_web node - < deploy/vps/check-env.js`
- เทสต์ก่อน deploy ผ่าน: `googleSheets.check.js`, workflow tests 35/35, client lint (warning เท่านั้น) + build
- **พบ:** แท็บลูกค้าในไฟล์ชื่อ `Master_Data{}` ไม่มีแท็บ `Master_Data` → โค้ดเว็บ (ค่าเริ่มต้น) และ workflow ทั้งสองหาแท็บไม่เจอ
- **พบ:** `.env` บน VPS มี `SHEET_NAME` (11-12) — template เดิมคือ `Sheet1` ซึ่งโค้ดเก่าไม่ใช้ แต่โค้ดใหม่ใช้เป็นแท็บลูกค้า → ต้องเป็น `Master_Data` หรือลบบรรทัด
- ผู้ใช้เลือก deploy เอง → เพิ่ม `deploy/vps/deploy-update.sh` (ปิด WF01 ด้วย `n8n unpublish:workflow` → รอเปลี่ยนชื่อแท็บ → backup → แตกไฟล์ → ตั้ง `SHEET_NAME=Master_Data` → build → `check-env.js` เป็นด่าน (มี ❌ = หยุด เว็บเดิมยังรัน) → สลับ container เว็บ) · แพ็กเกจ `automail-deploy-e478f86.tar` (git archive HEAD + 2 สคริปต์) · workflow อัปเดตผ่านหน้าจอ n8n

## รัน deploy-update.sh บน VPS ครั้งแรก (9 ธ.ค.) — หยุดที่ด่านตรวจขั้น 5 ตามที่ออกแบบ
- `.env` บน server ชี้ไฟล์ **"automail_test"** (`12S24DnEVX…`) ไม่ใช่ "Integrate Data" (`1gzs8UebJ6…`) → แท็บ `Master_Data` เป็นเลย์เอาต์เก่า (ไม่มี `Customer_ID`, ไม่มีแถวหัวภาษาไทย), ไม่มี FORWARD_ROUTE
- สถานะ server หลังหยุด: เว็บเดิมยังรัน · WF01 บน server ถูกปิด (ขั้น 1) · ไฟล์บนดิสก์เป็นเวอร์ชันใหม่ + `SHEET_NAME=Master_Data` แล้ว (container ที่รันอยู่ยังเป็นของเดิม) · backup เดิม `/root/automail-backup-20261208-172841.tgz`, `/root/server.env.bak-20261208-172841`
- แท็บ `Master_Data{}` ในไฟล์ Integrate Data เปลี่ยนชื่อกลับเป็น `Master_Data` แล้ว (ตรวจ 19 คอลัมน์ครบ)

## รันซ้ำหลังเปลี่ยน SPREADSHEET_ID (9 ธ.ค.) — ผู้ใช้แจ้งว่าเรียบร้อย
- ผู้ใช้ตัดสินใจ: server ใช้ไฟล์ Integrate Data **ไม่เปิด basic_auth** (รับความเสี่ยง login อีเมลอย่างเดียว — งานค้างข้อ 8)
- ตรวจจากภายนอก: `https://automail.myaiaplan.com/api/status` → `live` · bundle ใหม่มี Our Customers / Broadcast / ทำสัญญาแล้ว / Forward Route ✅
- ยังไม่ได้ยืนยัน: workflow 01/02 บน server อัปเดตผ่านหน้าจอ n8n แล้วหรือยัง (agent เข้า server ไม่ได้)
