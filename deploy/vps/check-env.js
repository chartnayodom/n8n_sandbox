// ตรวจว่า .env ของ server ใช้กับโค้ดเวอร์ชัน feat/more-requirements ได้ไหม — อ่านอย่างเดียว ไม่พิมพ์ค่าลับ
// รันบน VPS (ใช้ env + googleapis ของ container เว็บที่รันอยู่):
//   docker exec -i automail_web node - < deploy/vps/check-env.js
const { google } = require('googleapis');
const env = process.env;
const ok = (c, msg) => console.log(`${c ? '✅' : '❌'} ${msg}`);
const warn = msg => console.log(`⚠️  ${msg}`);

const TAB = (env.SHEET_NAME || '').trim() || 'Master_Data';
const HEADERS = ['ID', 'Customer_ID', 'Customer_Name', 'Email', 'Phone', 'Insurance_Type', 'Policy_No', 'Expiry_Date',
  'Data_Status', 'Review_Reason', 'Mail_R1_Status', 'Mail_R1_Date', 'Mail_R2_Status', 'Mail_R2_Date',
  'Customer_Status', 'Next_Followup_Date', 'Assigned_Agent', 'Notes', 'Current_Insurer'];

console.log('--- .env ---');
for (const k of ['SPREADSHEET_ID', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'IMAP_USER', 'IMAP_PASSWORD'])
  ok(!!env[k], `${k} ${env[k] ? 'มีค่า' : 'ไม่มี (จำเป็น)'}`);
console.log(`ℹ️  SPREADSHEET_ID ขึ้นต้น ${String(env.SPREADSHEET_ID || '').slice(0, 10)}… (ชีตใหม่ของเครื่อง dev ขึ้นต้น 1gzs8UebJ6)`);
console.log(`ℹ️  SHEET_NAME = ${env.SHEET_NAME === undefined ? '(ไม่ได้ตั้ง → Master_Data)' : JSON.stringify(env.SHEET_NAME)} → โค้ดใหม่จะอ่านแท็บ "${TAB}"`);
console.log(`ℹ️  SMTP_USER ${env.SMTP_USER ? 'ตั้งแยก' : 'ไม่ได้ตั้ง → Broadcast ใช้ IMAP_USER/IMAP_PASSWORD'} · MAIL_FROM_NAME ${env.MAIL_FROM_NAME ? 'มีค่า' : 'ไม่ได้ตั้ง (ไม่บังคับ)'}`);
console.log(`ℹ️  N8N_WEBHOOK_URL = ${env.N8N_WEBHOOK_URL || '(ไม่ได้ตั้ง → ใช้ค่าในชีต config)'}`);

(async () => {
  const auth = new google.auth.JWT({ email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key: String(env.GOOGLE_PRIVATE_KEY).replace(/\\n/g, '\n'), scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const s = google.sheets({ version: 'v4', auth }), id = env.SPREADSHEET_ID;
  const meta = (await s.spreadsheets.get({ spreadsheetId: id, fields: 'properties.title,sheets.properties.title' })).data;
  const tabs = meta.sheets.map(x => x.properties.title);
  console.log(`--- ชีต "${meta.properties.title}" ---\nℹ️  แท็บ: ${tabs.join(', ')}`);
  ok(tabs.includes(TAB), `แท็บลูกค้า "${TAB}" ${tabs.includes(TAB) ? 'มีอยู่' : 'ไม่มีในไฟล์ → หน้าเว็บลูกค้าและ workflow จะพัง (ตรวจชื่อแท็บในชีต หรือ SHEET_NAME)'}`);
  for (const t of ['config', 'Email_Logs']) ok(tabs.includes(t), `แท็บ ${t}`);
  if (tabs.includes(TAB)) {
    const [h1 = [], h2 = []] = (await s.spreadsheets.values.get({ spreadsheetId: id, range: `'${TAB}'!1:2` })).data.values || [];
    const head = h1.map(x => String(x).trim()), missing = HEADERS.filter(n => !head.includes(n));
    ok(!missing.length, missing.length ? `แถว 1 ขาดคอลัมน์: ${missing.join(', ')}` : `แถว 1 มีครบ ${HEADERS.length} คอลัมน์ที่โค้ดใช้`);
    if (/^\d+$/.test(String(h2[head.indexOf('ID')] || '').trim())) warn('แถว 2 เป็นข้อมูลลูกค้า (ชีตใหม่แถว 2 = หัวภาษาไทย) — ตรวจว่าใช่ไฟล์ที่ถูกต้อง');
  }
  const cfg = (await s.spreadsheets.values.get({ spreadsheetId: id, range: 'config!A:C' })).data.values || [];
  const count = c => cfg.filter(r => r[0] === c).length;
  console.log(`ℹ️  config: USER_ACCESS ${count('USER_ACCESS')} แถว · FORWARD_ROUTE ${count('FORWARD_ROUTE')} แถว`);
})().catch(e => console.log('❌ อ่านชีตไม่ได้:', e.message));
