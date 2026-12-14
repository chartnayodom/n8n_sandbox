# Session Log: เพิ่มแท็บ "อีเมลที่ส่งไป (Sent)" ในเว็บจัดการ (`sheets-app`) (2026-12-14)

## สรุปงานและขอบเขตที่ตกลงจากการ Grill
- **เป้าหมาย:** เพิ่มแท็บ **อีเมลที่ส่งไป (Sent)** บน Sidebar ถัดจาก `รายการอีเมล (Inbox)` เพื่อแยกดูรายการอีเมลที่ระบบส่งออกทั้งหมดโดยไม่ถูกกลบด้วยแถว Needs Review (672 จาก 684 แถวใน `Email_Logs`)
- **ขอบเขตข้อมูล:** รวมทุกอีเมลที่ระบบส่งออก = **แจ้งเตือน R1/R2** (`ครั้งที่ 1/2 ...`) + **Broadcast** (`BROADCAST`) + **ส่งต่อบริษัทประกัน** (`ส่งต่อบริษัทประกัน (อัตโนมัติ)` และ `(Re-forward)`) รวมถึงรายการที่ส่งไม่สำเร็จ (`Failed`) โดยไม่รวมแถวขาเข้า (`Needs Review (อีเมลขาเข้า)` รวมถึง `Manually Forwarded` และ `อีเมลขาเข้า (ยังไม่ได้ส่งต่อ)`)
- **ความสัมพันธ์กับ Inbox:** คงแท็บ `รายการอีเมล (Inbox)` เดิมไว้เหมือนเดิม ไม่กระทบ workflow การใช้งานเดิม
- **รูปแบบหน้าจอ:** ตาราง + `ColumnFilterRow` + `Pager` (50 แถว/หน้า) + แท็บกรองประเภท + Detail Modal แสดง metadata, ไฟล์แนบ, Error Detail และเนื้อหาใน sandboxed `iframe`
- **การแสดงเนื้อหาอีเมล (Body):** อ่าน `Email_Logs!K` (`Original_Body`) ก่อน ถ้าว่างแต่มี `Message_ID` (เช่น R1/R2, Broadcast) ให้ fallback ดึงจาก Gmail IMAP (`All Mail`) ผ่าน `imapflow` ที่มีอยู่แล้ว โดยคืน HTTP 200 `{ html: '', source: 'none', note }` เมื่อดึงไม่ได้ (ไม่เพิ่ม npm dependency ใหม่)

## ไฟล์ที่เปลี่ยนแปลง
- **Modified:**
  - `CONTEXT.md` — เพิ่มคำนิยามโดเมน **Sent Mail** (`อีเมลที่ส่งไป`)
  - `sheets-app/server/mailbox.js` — เพิ่ม `findBodyPart`, `decodeBodyBuffer`, `fetchMailBody` (reuse `openMessage`, cap 512KB, escape HTML + `<pre>` สำหรับ `text/plain`, ปิด connection ใน `finally`)
  - `sheets-app/server/index.js` — อัปเดต `GET /api/emails/:id/body` ให้ fallback ไปที่ `fetchMailBody(log.messageId)` เมื่อคอลัมน์ K ว่าง
  - `sheets-app/client/src/App.jsx` (+22/-0) — เพิ่มไอคอน `sent`, เมนู Sidebar `อีเมลที่ส่งไป (Sent)` พร้อมตัวนับ, และเรนเดอร์ `<SentEmails />` (ไม่แตะแท็บ Inbox เดิม)
  - `sheets-app/client/src/lib/issues.check.mjs` — เพิ่ม unit tests สำหรับ `sentEmails.js` ครบทุกคู่ `(mailRound, status)`
- **New:**
  - `sheets-app/server/mailbox.check.js` — unit tests สำหรับ `findBodyPart` และ `fetchMailBody` (mock `ImapFlow`)
  - `sheets-app/client/src/lib/sentEmails.js` — pure classification & filtering (`classifySentEmail`, `getSentEmails`, `countSentEmails`, `isSentFailed`, `sentCategoryLabel`)
  - `sheets-app/client/src/pages/SentEmails.jsx` — หน้าแท็บ Sent Mail (filter pills, `table-fixed` พอดี 1280×800 ไม่ล้นแนวนอน, `ColumnFilterRow`, `Pager`, Detail Modal + sandboxed `iframe` + conditional Re-forward button เฉพาะแถว `FORWARD`)

## ผลการตรวจสอบ (Verification)
- `node sheets-app/server/mailbox.check.js`: PASS (`mailbox.check: all passed`)
- `node sheets-app/server/googleSheets.check.js`: PASS (`googleSheets.check: all passed`)
- `node sheets-app/client/src/lib/issues.check.mjs`: PASS (`ALL CLIENT LIB CHECKS PASSED`)
- `cd sheets-app/client; npm run lint`: PASS (0 errors, 0 new warnings)
- `cd sheets-app/client; npm run build`: PASS (`dist/assets/index-D4qFqAiQ.js` 439.97 kB)
- `node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json`: PASS (cases 1–17)
- Live read-only smoke test (`PORT=3199`, `SHEET_NAME=Master_Data_Test`): PASS
  - `GET /api/emails`: 684 logs → คัดเป็น Sent 11 รายการ (`4 REMINDER`, `7 FORWARD`, `0 BROADCAST`, `0 FAILED`; 672 Needs Review ถูกแยกออก)
  - `GET /api/emails/LOG-1794155040838-8/body` (R1/R2 คอลัมน์ K ว่าง): HTTP 200, `source: 'imap'`, 2,105 bytes HTML
  - `GET /api/emails/LOG-1794159330789-vf6yi/body` (Auto-forward คอลัมน์ K มีค่า): HTTP 200, `source: 'sheet'`, 2,643 bytes HTML
  - `GET /api/emails/NON_EXISTENT_ID_999/body`: HTTP 404
- Live Chrome DevTools UI verification (`1280×800` + mobile `390×844`): PASS (0 Console/Page/HTTP/Network errors)
  - ตรวจพบและแก้ overflow แนวนอนที่ `1280×800` ในรอบรีวิวแรก → หลังแก้ `scrollWidth === clientWidth` (`952px === 952px`) แสดงครบทั้ง 7 คอลัมน์โดยไม่มีแถบเลื่อนแนวนอน
  - ยืนยัน R1/R2 Modal แสดงเนื้อหาจาก IMAP ใน sandboxed `iframe`, ป้าย `ส่งถึงลูกค้า`, ไม่มีปุ่ม `ส่งต่อบริษัทประกัน`, ปิดด้วย `Escape`
  - ยืนยัน Forward Modal แสดงป้าย `ลูกค้าต้นทาง (ส่งต่อบริษัทประกัน)`, ไฟล์แนบ, ปุ่ม `ส่งต่อบริษัทประกัน`, ปิดด้วยคลิก backdrop
  - ยืนยันแท็บ `รายการอีเมล (Inbox)` เดิมทำงานเหมือนเดิมไม่เปลี่ยนแปลง

## Skills & MCP ที่ใช้งาน
- **Skills:** `grill-me`, `grill-with-docs`, `karpathy-guidelines`, `caveman`, `ponytail`, `native_swarm` (`swarm`), `swarm_pane`, `swarm_monitor`, `code-reviewer`, `debug-mantra`, `chrome-devtools`
- **MCP / Tools:** Chrome DevTools Protocol / `chrome-devtools-mcp` (ทดสอบหน้าเว็บจริง + แคปภาพยืนยันลง Artifact)

## Local Conversations Traceback
- Coordinator: `5da2b218-9351-46b3-924b-13a951ee0ca8`
- `monitor`: `3ac48d31-8e69-4f65-9887-b78290ec62f6`
- `server-dev`: `47c70099-e69f-4b27-8f08-4e607b849c08`
- `client-dev`: `e92b0bd3-8ca9-441c-b806-88d33ba066a1`
- `verifier`: `0b65fb12-5ecc-4a52-adc7-a87884b43b0a`
