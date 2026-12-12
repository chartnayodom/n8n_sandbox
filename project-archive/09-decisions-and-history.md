# 09 · การตัดสินใจสำคัญและประวัติโปรเจกต์

## Timeline

| ช่วง | สิ่งที่เกิดขึ้น |
|---|---|
| 16–18 ต.ค. 2569 | เริ่มโปรเจกต์: n8n + Google Sheets ส่งอีเมลจากชีต |
| 1–6 พ.ย. | workflow แจ้งเตือน 6/3 เดือน, เว็บจัดการเวอร์ชันแรก, Docker |
| 10–14 พ.ย. | Inbound Router (WF02), เว็บ 8 หน้า, Re-forward ใช้ Forward Template + ไฟล์แนบเดิม, ตั้ง VPS + Caddy ([session](../docs/sessions/2026-11-12-vps-setup.md), [session](../docs/sessions/2026-11-14-reforward-template-attachments.md)) |
| 15–20 พ.ย. | **Requirement รอบเพิ่ม 7 ข้อ** — วางแผนด้วย grill-with-docs แล้วแบ่ง 3 agents (workflow / server / client) ทำพร้อมกัน ([contract](../docs/sessions/2026-11-20-more-requirements-contract.md)) |
| 1 ธ.ค. | **ย้ายไปใช้ชีตของฝั่งธุรกิจ** (~10k ราย, 39 คอลัมน์) — อ่านตามชื่อหัวคอลัมน์, Customer_ID, หลายอีเมล, สถานะชุดใหม่ ([contract](../docs/sessions/2026-12-01-integrated-sheet-contract.md)) |
| 3–4 ธ.ค. | ทดสอบผ่าน Chrome, `npm run dev`, เปลี่ยนชื่อแท็บเป็น `Master_Data` + `SHEET_NAME`, ทดสอบจริง ทำสัญญา/Broadcast บนแท็บทดสอบผ่าน |
| 7 ธ.ค. | เขียน project archive สำหรับส่งต่อ developer |
| 7–8 ธ.ค. | ทดสอบ n8n local ครบวงจรบนแท็บทดสอบ (WF01 ส่ง 3 ฉบับ, WF02 ส่งต่อ/Needs Review ตามกฎไฟล์แนบ) แล้วเก็บกวาดข้อมูลทดสอบ ([session](../docs/sessions/2026-12-08-n8n-local-test.md)) |
| 9 ธ.ค. | **deploy เว็บขึ้น VPS** ด้วย `deploy/vps/deploy-update.sh` — ด่าน `check-env.js` จับได้ว่า server ยังชี้ไฟล์ทดสอบเก่า → เปลี่ยนเป็นไฟล์ Integrate Data, ปิด WF01 บน server |
| 13 ธ.ค. | push branch ขึ้น GitHub, อัปเดตเอกสารทั้งหมด + `CHANGELOG.md` + `12-known-issues.md` + `11-deploy-vps-ssh.md` |

ประวัติละเอียดระดับ commit: `git log --oneline main..feat/more-requirements`

## Requirement รอบเพิ่ม (Automail More Requirements)

| # | Requirement | สรุปการออกแบบ |
|---|---|---|
| 1 | อีเมลประกันแยกตามกลุ่ม | `FORWARD_ROUTE` ในชีต config: Insurance_Type → อีเมล (หลายอีเมลได้) ไม่ตรง → `insurance_email` |
| 2 | หน้าลูกค้าของฉัน + Broadcast | Our Customer = สถานะ `ทำสัญญาแล้ว` · Broadcast ส่งแยกทีละราย, rich text + รูปฝัง + ไฟล์แนบ + placeholder |
| 3 | สถานะทำสัญญาแล้ว | ต้องกรอกกรมธรรม์ใหม่ทุกครั้ง, อยู่ทั้ง Master Data และ Our Customers, ยังได้ R1/R2, ต่ออายุไม่ล้างสถานะ |
| 4 | ใช้ชีตของแม่ | อ่าน/เขียนตามชื่อหัวคอลัมน์, ไม่ทับคอลัมน์ธุรกิจ, `ID` = คีย์, `Customer_ID` = แสดงผล + ออกอัตโนมัติ |
| 5–6 | กรอง/การ์ดเดือนหมดอายุ | 12 เดือนข้างหน้า + "หลังจากนั้น", ปี พ.ศ., เฉพาะหลังวันนี้, กดกรอง/กดซ้ำยกเลิก |
| 7 | ต้องมีไฟล์แนบก่อนส่งต่อ | ไม่มีไฟล์จริง → Needs Review "ไม่มีไฟล์แนบ", รูปฝังในเนื้อหาไม่นับ |

## การตัดสินใจที่ควรรู้ "ทำไม"

| การตัดสินใจ | เหตุผล | ทางเลือกที่ไม่เลือก |
|---|---|---|
| **Broadcast ส่งจาก server ด้วย nodemailer** ไม่ผ่าน n8n ([ADR 0001](../docs/adr/0001-broadcast-sent-by-server.md)) | n8n Send Email ฝังรูป inline (CID) ไม่ได้ และ Gmail/Outlook บล็อกรูป `data:` | รูปเป็นไฟล์แนบ (ไม่ได้ postcard) · ลิงก์รูป Drive (ไม่เสถียร) |
| ทางส่งอีเมลจึงมี 2 ทาง | ผลของข้อบน — เปลี่ยนบัญชีผู้ส่งต้องแก้ทั้ง n8n และ `.env` | — |
| ตอบกลับ Broadcast ไม่นับเป็นการตอบกลับ | ลูกค้าตอบ "ขอบคุณ" การ์ดปีใหม่ ไม่ควรถูกส่งไปบริษัทประกัน | — |
| อ้างคอลัมน์ด้วยชื่อหัวคอลัมน์ | ชีตเป็นของฝั่งธุรกิจ คอลัมน์อาจย้าย/เพิ่ม | ตำแหน่งตายตัว A–R (แบบเดิม พังเมื่อย้ายชีต) |
| `ID` เป็นคีย์ ไม่ใช่ `Customer_ID` | log เก่าและ n8n ผูกกับ ID อยู่แล้ว | — |
| หลายอีเมลในช่องเดียวรูปแบบ `a, b` | ฝั่งธุรกิจกรอกแบบนี้อยู่แล้ว ส่ง 1 ฉบับถึงทุกอีเมล | แยกคอลัมน์ |
| สถานะรอบที่มีค่าอยู่แล้ว = "จัดการแล้ว" (ยกเว้น Pending/Failed) | ชีตแม่มี `Sent 2`, ข้อความตีกลับ ฯลฯ จากการส่งมือ — กันส่งซ้ำ | เทียบเฉพาะ `Sent` (จะส่งซ้ำ ~750 ฉบับ) |
| ใช้ขนาดไฟล์แยกรูปฝังในเนื้อหา | n8n 2.8 ทิ้ง Content-ID ของไฟล์แนบ | — |
| Broadcast เขียน log ครั้งเดียวตอนจบ | โควตา Sheets 60 write/นาที ต่อ Service Account | เขียนทีละแถว (โดน 429 เมื่อส่ง > 60 ราย) |
| ชื่อแท็บลูกค้ามาจาก `SHEET_NAME` | สลับแท็บจริง/ทดสอบได้โดยไม่แก้โค้ด | ฝังชื่อในโค้ด |
| deploy ด้วยแพ็กเกจ tar + สคริปต์ที่มีด่านตรวจ `.env` | VPS ไม่ใช่ git clone, ไม่มี Jenkins, `.env` บน server ตั้งไว้ต่างจากเครื่องพัฒนา — ตรวจก่อนสลับ container ทำให้ไม่มี downtime ถ้าค่าผิด | `scp` ทับไฟล์ทีละไฟล์ (วิธีเดิม) |
| อัปเดต workflow บน server ผ่านหน้าจอ ไม่ใช้ CLI import | id บน server ไม่ตรงกับไฟล์ — CLI import สร้างของซ้ำ | ย้ายไป id คงที่ (ยังไม่ทำ, I-14) |
| production เปิดโดยไม่มี basic_auth | เจ้าของตัดสินใจ 9 ธ.ค. (ไม่ต้องการ popup) | basic_auth ที่ Caddy |
| ห้าม commit ภาพหน้าจอ | เจ้าของสั่ง 13 ธ.ค. + มีข้อมูลลูกค้าจริง | — |
| Customer Status ใช้ชุดของฝั่งธุรกิจ | ฝั่งธุรกิจใช้ชุดนี้อยู่แล้ว (`ไม่ทำสัญญา` = หยุดแจ้งเตือน) | ชุด 5 ค่าเดิมของระบบ |

## เอกสารบันทึกแต่ละรอบ (Document Rules)
ทุกรอบงานมี session log ใน `docs/sessions/` ระบุคำขอ การตัดสินใจ ไฟล์ที่แก้ skills/MCP ที่ใช้ และ path transcript ของ agent สำหรับย้อนดู
Transcript ของรอบ 15 พ.ย.–7 ธ.ค.: `C:\Users\It_Chartnayodom\.claude\projects\d--n8n-sandbox\cae4e72e-0bc2-4091-b8f9-5c9b75ce2fd0.jsonl` (+ `subagents/`) — อยู่บนเครื่องผู้พัฒนาเดิม

**Skills ที่ใช้ในรอบนี้:** grill-with-docs, karpathy-guidelines, ponytail, caveman, code-reviewer, documentation-generation-doc-generate, verify
**MCP:** Claude in Chrome (ทดสอบหน้าเว็บ/ถ่ายภาพ), Claude Docs, claude-artifacts (รายงาน/คู่มือ)
