# 06 · ตั้งเครื่องพัฒนาและรันเทสต์

## ต้องมี
- Node.js 20.19 – 24.x, npm
- Git
- สิทธิ์เข้า Google Sheet ของโปรเจกต์ (ผ่าน Service Account) และไฟล์ `.env` จากเจ้าของโปรเจกต์ (ไม่อยู่ใน Git)
- Windows: Microsoft Edge (ใช้สร้าง PDF รายงาน ถ้าต้องการ)

## ติดตั้ง
```bash
git clone <repo> && cd n8n_sandbox
git checkout feat/more-requirements     # งานล่าสุด (push แล้ว ยังไม่ merge main)
npm install                             # n8n 2.8.4 (ราก)
```
วาง `sheets-app/server/.env` (ตัวอย่างที่ `sheets-app/server/.env.example`):
```env
PORT=3001
SPREADSHEET_ID=...
SHEET_NAME=Master_Data_Test        # แนะนำให้ dev ใช้แท็บทดสอบเสมอ
GOOGLE_SERVICE_ACCOUNT_EMAIL=...
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
IMAP_USER=...                      # กล่องจดหมายกลาง
IMAP_PASSWORD=...                  # Gmail App Password (Broadcast ใช้บัญชีนี้ด้วย ถ้าไม่ตั้ง SMTP_*)
```

## รัน

| อะไร | คำสั่ง | เปิดที่ |
|---|---|---|
| เว็บ (server + client พร้อมกัน) | `cd sheets-app && npm run dev` (ติดตั้ง dependency ให้เองครั้งแรก, Ctrl+C ปิดทั้งคู่) | http://localhost:3000 (API :3001, Vite proxy `/api`) |
| แยกทีละตัว | `npm --prefix sheets-app run server` / `npm --prefix sheets-app run client` | |
| n8n | ที่ราก: `npm start` | http://localhost:5678 |

Login ด้วยอีเมลที่อยู่ใน `USER_ACCESS` (มีบัญชีทดสอบ `admin@company.com` / `staff@company.com`)

## ทดสอบก่อน commit

```bash
node sheets-app/server/googleSheets.check.js                     # server self-check (offline)
cd sheets-app/client && npm run lint && npm run build            # client
node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json   # Code node ของ n8n
```
ทดสอบผ่านหน้าเว็บจริง: ใช้แท็บ `Master_Data_Test` (ทุกแถวมีอีเมลทดสอบ) — Broadcast/ทำสัญญาบนแท็บนี้ไม่กระทบลูกค้าจริง แต่ log ไปลง `Email_Logs` ตัวจริง

## ทดสอบ n8n แบบครบวงจรบนเครื่อง (ทำแล้ว 7–8 ธ.ค. ดู [session](../docs/sessions/2026-12-08-n8n-local-test.md))

workflow ใน repo ชี้ `Master_Data` (ข้อมูลจริง) — ห้าม Active ตรงๆ บน local ทำสำเนาทดสอบแทน:
1. **ปิด workflow บน server ที่อ่านกล่อง/ชีตเดียวกันก่อน** (ไม่งั้นประมวลผลอีเมลซ้ำ)
2. คัดลอก JSON ทั้งสองไปไว้นอก repo → แทน `"value": "Master_Data"` ของ node Google Sheets เป็น `Master_Data_Test` → ต่อท้าย Code node `Filter …` ของ WF01 ให้ `return results.slice(0, 3);` (จำกัดจำนวนส่ง) → ตั้งชื่อ `[TEST TAB] …`
3. `npx n8n import:workflow --input=<ไฟล์สำเนา>` → เปิด n8n (`npm start`) → Active
4. (ถ้าทดสอบ Forward Route) เพิ่มแถว `FORWARD_ROUTE` ชั่วคราวในชีต config
5. ส่งอีเมลทดสอบเข้ากล่องกลาง: มี prefix+ไฟล์แนบ → Forwarded · ไม่มีไฟล์ → Needs Review "ไม่มีไฟล์แนบ" · รูปฝังอย่างเดียว → Needs Review · ตอบกลับ R1 → Forwarded · ตอบกลับ Broadcast → Needs Review · ผู้ส่งไม่รู้จัก → Needs Review · ไม่มี prefix → Needs Review · ประเภทไม่มี route → `insurance_email`
6. **เก็บกวาด**: หยุด n8n → `npm run import:workflows` (ทับสำเนาด้วยไฟล์ใน repo, ทุกตัวจะ inactive) → ลบ route ทดสอบ → ลบแถวทดสอบใน `Email_Logs` (ตรวจ `Log_ID` แถวแรก/สุดท้ายก่อนลบ)

ข้อควรรู้:
- กล่องจดหมายกลางตอนนี้เป็นกล่องส่วนตัว — อีเมลทั่วไปจะถูกบันทึกเป็น Needs Review ระหว่างทดสอบ (I-11) ลบทิ้งตอนเก็บกวาด
- **AI agent**: process ที่ agent รันแบบ background อาจไม่มี DNS (`ENOTFOUND imap.gmail.com`) → เปิด n8n ในหน้าต่าง PowerShell ที่มองเห็นได้ (`Start-Process powershell -ArgumentList '-NoExit','-Command','npm start'`) และอ่านชีตด้วยคำสั่ง foreground

## สคริปต์ใน `scripts/`

| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `export-workflows.sh` / `.ps1` | export workflow จาก n8n local เข้า `workflows/` |
| `migrate-skip-r2.js` | ตั้ง `Mail_R2_Status=Skipped` ให้ลูกค้าที่อยู่ในช่วง R2 อยู่แล้ว (กันส่งย้อนหลังตอนเปิดระบบครั้งแรก) — ค่าเริ่มต้น **dry-run** ต้องใส่ `--apply` จึงเขียน ใช้แท็บตาม `SHEET_NAME` |
| `workflow-tests/a2_test.js` (+ `a2_test_extra.js`) | เทสต์ Code node ของ workflow ทั้งสอง |
| `init-sqlite.js` | ของเก่า (สมัยใช้ SQLite) ไม่ใช้แล้ว |

## Git workflow ที่ใช้มา
- พัฒนาใน branch แยก แต่ละรอบใหญ่ทำ "contract" ใน `docs/sessions/` ก่อน แล้วแบ่งงานตามไฟล์ที่เป็นเจ้าของ (workflow / server / client)
- commit message แบบ conventional (`feat(server): …`, `fix(ui): …`)
- Document Rules (`CLAUDE.md`): ทุกรอบงานบันทึก session log ใน `docs/sessions/` พร้อม skills/MCP ที่ใช้และ path transcript ของ agent
