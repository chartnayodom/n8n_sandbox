# Session Log — 2026-12-13: อัปเดตเอกสารทั้งหมดสำหรับ agent / developer คนถัดไป

* **Agent:** Claude Code (Opus 5.5) ใน VS Code บน Windows (`D:\n8n_sandbox`)
* **คำขอ:** อัปเดตเอกสารทั้งหมด: เนื้อหาโปรเจกต์, วิธี deploy ขึ้น server ผ่าน SSH, change log และ issue ทั้งหมด ให้ agent คนอื่นอ่านแล้วเข้าใจ
* **Skills:** documentation-generation-doc-generate (แนวทาง), caveman · **MCP:** ไม่มี
* **Transcript:** `C:\Users\It_Chartnayodom\.claude\projects\d--n8n-sandbox\cae4e72e-0bc2-4091-b8f9-5c9b75ce2fd0.jsonl`

## ไฟล์ใหม่
| ไฟล์ | เนื้อหา |
|---|---|
| `project-archive/11-deploy-vps-ssh.md` | ขั้นตอน deploy จริง: สร้างแพ็กเกจ → scp → `deploy-update.sh` → อัปเดต workflow ผ่านหน้าจอ n8n → ตรวจ → ย้อนกลับ · สถานะ server ล่าสุด |
| `project-archive/12-known-issues.md` | issue ทั้งหมด (I-01 … I-30) แยกหมวด ระดับ ทางแก้ ใครตัดสิน + รายการที่ปิดแล้ว |
| `CHANGELOG.md` | ประวัติการเปลี่ยนแปลงตั้งแต่ 16 ต.ค. ถึงปัจจุบัน |

## ไฟล์ที่แก้
- `project-archive/README.md` — วันที่, ลำดับการอ่าน (+11, 12, CHANGELOG), เรื่องที่ต้องรู้ก่อน (ชีตเดียวกันทุกที่, production เปิดแล้ว, ห้าม CLI import บน server), แผนที่เอกสาร
- `10-status-and-roadmap.md` — เขียนใหม่: สถานะต่อ requirement + ต่อสภาพแวดล้อม, ห้ามทำ, งานค้างอ้าง issue ID
- `07` (ชี้ไป 11, Jenkins ไม่ได้ใช้), `04` (อัปเดต workflow บน server ผ่านหน้าจอ), `03` (ชื่อแท็บต้องตรงตัว), `06` (ขั้นตอนทดสอบ n8n local + เก็บกวาด), `08` (map issue ID, `.env` บน VPS), `09` (timeline 7–13 ธ.ค., การตัดสินใจใหม่)
- `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` — เพิ่มหัวข้อ "อ่านก่อน" 3 บรรทัดใต้ชื่อเรื่อง (ส่วนอื่นไม่แตะ)

## หลักที่ใช้
- ไม่ใส่ IP/พอร์ต SSH/ค่าลับในเอกสารใหม่ — ใช้ `<VPS_HOST>`, `<SSH_PORT>` และชี้ไป session log 2026-11-12
- ไม่ใส่ภาพหน้าจอ
