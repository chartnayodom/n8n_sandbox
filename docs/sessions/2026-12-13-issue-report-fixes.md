# Session Log: แก้ไข 4 Issues จาก `Issus Aia Auto mail.xlsx` (2026-12-13)

## แหล่งที่มาของปัญหา
- Spreadsheet Issue Report: `Issus Aia Auto mail.xlsx` (Google Sheets ID `1NL91zfD5c9_ocTJ-O8pua4J7fwfLTpXZ`, แท็บ `Issus`, `P1`, `P2`)
- Branch: `feat/more-requirements`

## สรุปปัญหาและการแก้ไข

| # | ฟังก์ชัน | ปัญหาที่แจ้ง | สาเหตุรากเหง้า | การแก้ไข |
|---|---|---|---|---|
| **1** | ติดตามลูกค้า (`P1`) | โชว์สเตตัสเพิ่ม ว่าต้องโทรวันนี้ แล้วโทรไม่ทันใครบ้าง | `followQueue` แยกแค่ `TODAY`/`OVERDUE` (ปนกับนัดเก่า ~606 แถว)/`NEVER`/`NONE`/`LATER`, ไม่เช็ก `Call_Logs` วันนี้, `todayIso` ค้างข้ามวัน, `toIsoDate` ไม่สลับ `mm/dd/yyyy` และไม่รองรับ พ.ศ. ใน `yyyy-mm-dd` | เพิ่ม pure logic `classifyCallQueue`, `bangkokTodayIso`, `diffIsoDays`, แก้ `toIsoDate` ใน `sheets-app/client/src/lib/customers.js`; อัปเดต KPI 5 การ์ด + 8 แท็บ + badge (`ต้องโทรวันนี้ (ยังไม่โทร)`, `โทรแล้ววันนี้`, `โทรไม่ทันเมื่อวาน (เลย 1 วัน)`, `เลยกำหนด X วัน`) ใน `App.jsx`; เพิ่มคำนิยาม **Call Queue Status** ใน `CONTEXT.md` |
| **2** | เทมเพลตอีเมล (`P2`) | แก้ไขเทมเพลตไม่ได้: `ส่งต่อบริษัทประกัน` | `TPL-03` (`ส่งต่อบริษัทประกัน`) เป็นเทมเพลตเดียวที่ใช้โครงสร้าง AIA `<table>` + `<h1>` ทำให้ `extractSimpleFromHtml` (`buildHtmlFromSimple(st) === html`) คืน `null` และล็อกผู้ใช้ในโหมด HTML + `handleSaveTemplate` ไม่แสดง error เมื่อ `!res.ok` + `applyTemplatePreset` ทับ `Template_Name` (เสี่ยงทำ WF02 พัง) | แยก `sheets-app/client/src/lib/templateHtml.js` รองรับ round-trip ทั้ง layout `standard` และ `aia` (คงโลโก้/ธีม AIA 100%) + confirm-convert สำหรับ HTML พิเศษอื่น + แก้ error toast ตอนบันทึก/ลบ + คง `Template_Name` เมื่อแก้เทมเพลตเดิม + เปลี่ยน `saveTemplate` เป็น `RAW` ใน `googleSheets.js` |
| **3** | ALL | เพิ่มฟิลเตอร์ทุกตาราง → แต่ละคอลัมน์ | ทั้ง 9 ตารางไม่มีฟิลเตอร์รายคอลัมน์, `Needs Review` ไม่กรองแม้กระทั่ง `searchQuery`, Dashboard Recent Emails fallback แสดงแถวไม่กรองเมื่อไม่พบข้อมูล | เพิ่ม `sheets-app/client/src/lib/tableFilter.js` และ `sheets-app/client/src/components/ColumnFilterRow.jsx` ติดครบทั้ง 9 ตาราง (`App.jsx`, `OurCustomers.jsx`, `ForwardRoutes.jsx`) + เพิ่มแถบฟิลเตอร์รายฟิลด์ใน Inbox & Needs Review + แก้ empty fallback ของ Dashboard |
| **4** | Master Data | เพิ่มปุ่ม Export & Import Excel | ไม่มีไลบรารี Excel และต้องรักษาข้อจำกัด: ห้ามแตะคอลัมน์ธุรกิจ `T..AM`, ห้ามทับ `Mail_R1/R2`, โควตา Sheets 60 writes/นาที | เพิ่ม `exceljs` ใน `sheets-app/server`, สร้าง `masterExcel.js`, เพิ่ม `importMasterData` (`<=2` `RAW` writes: 1 `append` + 1 `writeMasterCells` `batchUpdate`), เพิ่ม API `/api/master-data/import-template`, `/api/master-data/export` (Viewer ใช้ได้), `/api/master-data/import` (Viewer 403, dry-run preview ก่อนนำเข้า), สร้าง `MasterExcelModal.jsx` และปุ่มบนหน้า Master Data |

## ไฟล์ที่เปลี่ยนแปลง
- Modified: `CONTEXT.md`, `sheets-app/client/src/App.jsx`, `sheets-app/client/src/lib/customers.js`, `sheets-app/client/src/pages/OurCustomers.jsx`, `sheets-app/client/src/components/ForwardRoutes.jsx`, `sheets-app/server/googleSheets.js`, `sheets-app/server/index.js`, `sheets-app/server/googleSheets.check.js`, `sheets-app/server/package.json`, `sheets-app/server/package-lock.json`
- New: `sheets-app/client/src/lib/templateHtml.js`, `sheets-app/client/src/lib/tableFilter.js`, `sheets-app/client/src/lib/issues.check.mjs`, `sheets-app/client/src/components/ColumnFilterRow.jsx`, `sheets-app/client/src/components/MasterExcelModal.jsx`, `sheets-app/server/masterExcel.js`

## ผลการตรวจสอบ (Verification)
- `node sheets-app/server/googleSheets.check.js`: PASS (EXIT 0)
- `node sheets-app/client/src/lib/issues.check.mjs`: PASS (EXIT 0)
- `cd sheets-app/client; npm run lint`: PASS (0 errors)
- `cd sheets-app/client; npm run build`: PASS (EXIT 0)
- `node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json`: PASS (EXIT 0)
- Live read-only smoke test (`PORT=3199`, `SHEET_NAME=Master_Data_Test`): PASS — `TPL-03` จริงจากชีต parse ผ่านโหมดง่าย (`layout: 'aia'`) 100%, `/import-template` 200, `/export` 200, `/import` (`dryRun: true`) 200 (0 sheet writes)
- Live browser UI verification (`chrome-devtools-mcp`, `http://localhost:3000/`, 1280x800, `Master_Data_Test`): PASS (0 JS errors) — ตรวจหน้าจริงครบทั้ง 4 เรื่อง (ติดตามลูกค้า 5 การ์ด/8 แท็บ, แก้ไข `ส่งต่อบริษัทประกัน` โหมดง่าย+ธีม AIA, ฟิลเตอร์รายคอลัมน์ทุกตาราง+Needs Review, ปุ่ม Export/Import Excel และ Modal)
- บั๊กที่ `verifier` จับและแก้ครบก่อนปิดงาน (3 จุด): `OVERDUE_ALL` ไม่นับ `CALLED_TODAY`, `applyTemplatePreset` ไม่รั่ว stale `aia` layout, `cellToRaw` คืน `''` สำหรับ formula cell ที่ไม่มี cached result

## Skills & MCP ที่ใช้งาน
- Skills: `grill-with-docs`, `grill-me`, `karpathy-guidelines`, `caveman`, `ponytail`, `debug-mantra`, `native_swarm` (`swarm`), `swarm_pane`, `swarm_monitor`, `code-reviewer`, `chrome-devtools`
- MCP / Subagents: `chrome-devtools-mcp` (ทดสอบหน้าเว็บจริง + แคปภาพยืนยันลง Artifact), `browser` subagent (`b318604a-...`, `650c05ea-...`)

## Local Conversations Traceback
- Coordinator: `3038275e-b702-4381-812f-0d377dd8d504`
- `sheet-auditor`: `d89d5288-6a4c-4b3f-83ec-d30ebbab69ab`
- `code-auditor`: `a6791d73-61df-4b2f-96b4-e720343c0226`
- `monitor`: `17dc2d34-60e4-4a83-a6e0-2f4bcc0124f8`
- `issue-reader`: `b357a5da-7935-4679-a89e-4fb654510089`
- `browser` subagents: `b318604a-7487-459a-ac47-18a0835d9fde`, `650c05ea-ddd9-4b76-b110-9e1709a5e927`
- `server-dev`: `39d6c34e-9675-48bf-9e76-328d61d32ee5`
- `client-libs`: `958d91a9-8667-4c37-b57b-dda479bd7f56`
- `app-integrator`: `500edbc4-0266-447a-9b71-efbacda41749`
- `verifier`: `b5385408-0df6-46f9-99bf-cdc920f5caeb`
