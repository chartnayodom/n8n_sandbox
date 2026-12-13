const { google } = require('googleapis');
const { fetchMailAttachments } = require('./mailbox');
const { createMailer, smtpConfig } = require('./mailer');
const { planMasterImport } = require('./masterExcel');
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

// ponytail: activity log อยู่ใน memory (หายเมื่อรีสตาร์ท, ไม่มีแท็บในชีต) ย้ายลงชีตเมื่อต้องการเก็บถาวร
const activityLogs = [];

function isConfigured() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;
  const sheetId = process.env.SPREADSHEET_ID;

  return Boolean(
    email &&
    key &&
    sheetId &&
    !email.includes('your-service-account') &&
    !sheetId.includes('your_spreadsheet_id') &&
    email.trim() !== '' &&
    sheetId.trim() !== ''
  );
}

function getAuth() {
  if (!isConfigured()) return null;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  const key = rawKey.includes('\\n') ? rawKey.replace(/\\n/g, '\n') : rawKey;

  return new google.auth.JWT({
    email,
    key,
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive.readonly'
    ]
  });
}

function getSheetsClient() {
  const auth = getAuth();
  if (!auth) return null;
  return google.sheets({ version: 'v4', auth });
}

function getDriveClient() {
  const auth = getAuth();
  if (!auth) return null;
  return google.drive({ version: 'v3', auth });
}

const SPREADSHEET_ID = () => process.env.SPREADSHEET_ID;

// Helper to log activities
function logActivity(action, details, user = 'Admin', status = 'Success') {
  const now = new Date();
  const timeStr = now.toISOString().replace('T', ' ').substring(0, 19);
  activityLogs.unshift({
    id: `ACT-${Date.now().toString().slice(-4)}`,
    timestamp: timeStr,
    user,
    action,
    details,
    status
  });
  if (activityLogs.length > 100) activityLogs.pop();
}

// ==========================================
// 0. AUTHENTICATION & TWO-TIER AUTHORIZATION
// ==========================================

// Role ใน USER_ACCESS: Admin | Staff | Viewer (ไม่สนตัวพิมพ์) ค่าว่าง/สะกดผิด = Viewer (สิทธิ์ต่ำสุด)
const ROLES = ['Admin', 'Staff', 'Viewer'];
const normalizeRole = role => ROLES.find(r => r.toLowerCase() === String(role || '').trim().toLowerCase()) || 'Viewer';

// หาเจ้าหน้าที่ในแถว USER_ACCESS ของชีต config ไม่พบ = null
async function findAccessUser(email) {
  const target = String(email || '').trim().toLowerCase();
  const user = (await getConfig()).users.find(u => u.email.toLowerCase() === target);
  return user ? { email: user.email, name: user.name || user.email.split('@')[0], role: user.role } : null;
}

async function verifyUserAccess(email) {
  if (!email) throw new Error('Email is required for authentication');
  const user = await findAccessUser(email);
  if (!user) {
    return { allowed: false, message: `อีเมล ${email} ยังไม่ได้รับอนุญาตให้เข้าระบบ (กรุณาให้ Admin เพิ่มในหน้าตั้งค่า)` };
  }
  logActivity('USER_LOGIN', `${email} เข้าสู่ระบบสำเร็จ (สิทธิ์: ${user.role})`, user.name, 'Success');
  return { allowed: true, ...user };
}

// ==========================================
// 1. CONFIG & SYSTEM SETTINGS (config Sheet)
// ==========================================

async function getConfig() {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'config!A2:E'
  });

  const rows = res.data.values || [];
  const system = {};
  const driveLinks = [];
  const users = [];
  const forwardRoutes = []; // FORWARD_ROUTE: Key = Insurance_Type, Value = อีเมลปลายทาง (คั่นด้วย ,)

  rows.forEach((r, idx) => {
    const category = (r[0] || '').trim().toUpperCase();
    const key = (r[1] || '').trim();
    const value = (r[2] || '').trim();
    const permissionRole = (r[3] || '').trim();
    const description = (r[4] || '').trim();
    const rowIndex = idx + 2;

    if (category === 'SYSTEM') {
      system[key] = value;
    } else if (category === 'DRIVE_LINK') {
      driveLinks.push({ name: key, url: value, description, _rowIndex: rowIndex });
    } else if (category === 'USER_ACCESS') {
      users.push({ email: key, name: value, role: normalizeRole(permissionRole), description, _rowIndex: rowIndex });
    } else if (category === 'FORWARD_ROUTE') {
      forwardRoutes.push({ type: key, emails: value, description, _rowIndex: rowIndex });
    }
  });

  return { system, driveLinks, users, forwardRoutes };
}

async function saveConfigItem({ category, key, value, permissionRole = '', description = '' }) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets not configured');

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'config!A2:B'
  });

  const rows = res.data.values || [];
  let targetRow = -1;
  const upperCategory = category.trim().toUpperCase();

  for (let i = 0; i < rows.length; i++) {
    if ((rows[i][0] || '').trim().toUpperCase() === upperCategory && (rows[i][1] || '').trim().toLowerCase() === key.trim().toLowerCase()) {
      targetRow = i + 2;
      break;
    }
  }

  if (targetRow > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID(),
      range: `config!C${targetRow}:E${targetRow}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[value, permissionRole, description]] }
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID(),
      range: 'config!A:E',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[upperCategory, key, value, permissionRole, description]] }
    });
  }

  logActivity('CONFIG_UPDATE', `บันทึกการตั้งค่า [${upperCategory}] ${key} = ${value}`, 'Admin');
  return { success: true };
}

async function deleteConfigItem(category, key) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets not configured');

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'config!A2:B'
  });

  const rows = res.data.values || [];
  let targetRow = -1;
  const upperCategory = category.trim().toUpperCase();

  for (let i = 0; i < rows.length; i++) {
    if ((rows[i][0] || '').trim().toUpperCase() === upperCategory && (rows[i][1] || '').trim().toLowerCase() === key.trim().toLowerCase()) {
      targetRow = i + 2;
      break;
    }
  }

  if (targetRow > 0) {
    // Clear content of target row
    await sheets.spreadsheets.values.clear({
      spreadsheetId: SPREADSHEET_ID(),
      range: `config!A${targetRow}:E${targetRow}`
    });
    logActivity('CONFIG_DELETE', `ลบรายการตั้งค่า [${upperCategory}] ${key}`, 'Admin');
  }

  return { success: true };
}

// ==========================================
// 2. MASTER DATA (Customers & Whitelist)
// ==========================================

// ---- ตรวจความถูกต้องของข้อมูลลูกค้า (Flow ขั้นตอน 2) ----
// อีเมลรูปแบบถูกต้อง + มีวันหมดอายุที่อ่านได้ จึงจะส่งอีเมลแจ้งเตือนได้ ไม่ผ่าน = 'ข้อมูลไม่ครบ' พร้อมเหตุผลใน Review_Reason
const DATA_INCOMPLETE = 'ข้อมูลไม่ครบ';

function isReadableDate(value) {
  const s = String(value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y, d, mo;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) {
    d = +m[1]; mo = +m[2]; y = +m[3];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
  } else return false;
  if (y > 2400) y -= 543;
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// Contact Email หลายอีเมล: รูปแบบมาตรฐาน "a@x.com, b@y.com" แยกด้วย split(',') → trim → ตัดค่าว่าง
// ค่าใดมีช่องว่างหรือ ; อยู่ข้างใน = ไม่ถูกต้อง (ผู้ใช้คั่นผิด)
const EMAIL_RE = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;
const splitEmails = value => String(value || '').split(',').map(e => e.trim()).filter(Boolean);
const emailsValid = value => splitEmails(value).length > 0 && splitEmails(value).every(e => EMAIL_RE.test(e));
// ถูกต้องทุกค่า → เขียนเป็นรูปแบบมาตรฐาน ไม่ถูกต้อง → คงค่าที่กรอก (trim) ให้ Review_Reason บอกเหตุผล
const normalizeEmails = value => (emailsValid(value) ? splitEmails(value).join(', ') : String(value || '').trim());

function dataIssues({ email, expiry }) {
  const issues = [];
  if (!emailsValid(email)) issues.push('อีเมลไม่ถูกต้อง (หลายอีเมลต้องคั่นด้วย ", ")');
  if (!String(expiry || '').trim()) issues.push('ไม่มีวันหมดอายุ');
  else if (!isReadableDate(expiry)) issues.push('รูปแบบวันหมดอายุไม่ถูกต้อง');
  return issues;
}

// คืนค่า [Data_Status, Review_Reason]: ข้อมูลไม่ผ่าน = ข้อมูลไม่ครบ / ผ่าน = คง Invalid ที่เจ้าหน้าที่ตั้ง (ห้ามส่ง) ไม่เช่นนั้น Valid
function resolveDataStatus(chosen, issues) {
  if (issues.length) return [DATA_INCOMPLETE, issues.join(', ')];
  return [chosen === 'Invalid' ? 'Invalid' : 'Valid', ''];
}

// ---- แท็บลูกค้า: อ่าน/เขียนตามชื่อหัวคอลัมน์แถว 1 เท่านั้น (คอลัมน์อื่นเป็นของฝั่งธุรกิจ ห้ามเขียนทับ) ----
const MASTER_TAB = (process.env.SHEET_NAME || '').trim() || 'Master_Data'; // แท็บลูกค้า: SHEET_NAME ใน .env (ว่าง = Master_Data)
// ฟิลด์ใน API → ชื่อหัวคอลัมน์ในชีต
const MASTER_FIELDS = {
  id: 'ID',
  customerCode: 'Customer_ID', // รหัสแสดงผล CUS-ปี-ลำดับ (คีย์ภายในยังเป็น ID)
  name: 'Customer_Name',
  email: 'Email',
  phone: 'Phone',
  type: 'Insurance_Type',
  policy: 'Policy_No',
  expiry: 'Expiry_Date',
  dataStatus: 'Data_Status',
  reviewReason: 'Review_Reason',
  mailR1Status: 'Mail_R1_Status',
  mailR1Date: 'Mail_R1_Date',
  mailR2Status: 'Mail_R2_Status',
  mailR2Date: 'Mail_R2_Date',
  customerStatus: 'Customer_Status',
  nextFollowup: 'Next_Followup_Date',
  assignedAgent: 'Assigned_Agent',
  notes: 'Notes',
  currentInsurer: 'Current_Insurer' // บริษัทประกันปัจจุบันของลูกค้า (อ้างอิงเท่านั้น ไม่มีผลกับปลายทางการส่งต่อ)
};
// index 0 → A, 25 → Z, 26 → AA
const colLetter = i => (i >= 26 ? colLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

// อ่านทั้งแท็บในคำขอเดียว (ชีตนี้ช้า ~4 วินาทีต่อคำขอ ไม่ว่าจะอ่านมากหรือน้อย) แถว 1 = หัวคอลัมน์
// ข้ามแถวที่ ID ไม่ใช่จำนวนเต็มบวก (แถวหัวไทย, แถวว่าง)
async function readMaster() {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID(), range: MASTER_TAB });
  const [headRow = [], ...dataRows] = res.data.values || [];
  const header = headRow.map(h => String(h).trim());
  const col = {};
  for (const [field, name] of Object.entries(MASTER_FIELDS)) {
    col[field] = header.indexOf(name);
    if (col[field] < 0) throw new Error(`แท็บ ${MASTER_TAB} ไม่มีคอลัมน์ ${name} ในแถวหัวตาราง`);
  }

  const rows = [];
  dataRows.forEach((r, idx) => {
    if (!/^[1-9]\d*$/.test(String(r[col.id] || '').trim())) return;
    const item = {};
    for (const field of Object.keys(MASTER_FIELDS)) item[field] = String(r[col[field]] ?? '');
    item.id = item.id.trim();
    item.dataIssues = dataIssues(item); // ตรวจตอนอ่านด้วย เผื่อมีการแก้ในชีตโดยตรง
    item._rowIndex = idx + 2;
    rows.push(item);
  });
  return { sheets, header, col, rows };
}

// เขียนเฉพาะเซลล์ของฟิลด์ที่ระบุ (หนึ่ง range ต่อเซลล์) ใน batchUpdate เดียว ไม่เขียนทั้งแถว
// writes = [{ rowIndex, fields: { mailR2Status: 'Skipped', ... } }]
async function writeMasterCells({ sheets, col }, writes, valueInputOption = 'USER_ENTERED') {
  const data = writes.flatMap(({ rowIndex, fields }) =>
    Object.entries(fields).map(([field, v]) => ({ range: `${MASTER_TAB}!${colLetter(col[field])}${rowIndex}`, values: [[v]] })));
  if (!data.length) return;
  await sheets.spreadsheets.values.batchUpdate({ spreadsheetId: SPREADSHEET_ID(), requestBody: { valueInputOption, data } });
}

async function getMasterData() {
  return (await readMaster()).rows;
}

// Customer_ID ใหม่ = CUS-<ปี ค.ศ. เวลาไทย>-<เลขท้ายที่มากที่สุดของทุก Customer_ID + 1 (6 หลัก)>
function nextCustomerCode(rows) {
  const maxSeq = Math.max(0, ...rows.map(r => Number((r.customerCode.match(/(\d+)\s*$/) || [])[1]) || 0));
  const year = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).slice(0, 4);
  return `CUS-${year}-${String(maxSeq + 1).padStart(6, '0')}`;
}

async function addMasterData(item) {
  if (!item.email) throw new Error('กรุณาระบุอีเมล');
  const master = await readMaster();
  const currentRows = master.rows;
  assertEmailUnique(currentRows, item.email);
  const email = normalizeEmails(item.email);
  const [dataStatus, reviewReason] = resolveDataStatus(item.dataStatus, dataIssues({ email, expiry: item.expiry }));

  // เขียนเฉพาะค่าที่ผู้ใช้กรอก ช่องที่ไม่ได้กรอกเป็นค่าว่าง (ไม่เติมค่าแทน เพราะ n8n ใช้ชีตนี้ส่งอีเมลจริง)
  // ID = ID มากสุด + 1, Customer_ID ระบบออกให้ (ไม่รับจาก client)
  const created = {
    id: String(Math.max(0, ...currentRows.map(r => Number(r.id))) + 1),
    customerCode: nextCustomerCode(currentRows),
    name: item.name || '',
    email,
    phone: item.phone || '',
    type: item.type || '',
    policy: item.policy || '',
    expiry: item.expiry || '',
    dataStatus,
    reviewReason,
    mailR1Status: item.mailR1Status || '',
    mailR1Date: item.mailR1Date || '',
    mailR2Status: item.mailR2Status || '',
    mailR2Date: item.mailR2Date || '',
    customerStatus: item.customerStatus || '',
    nextFollowup: item.nextFollowup || '',
    assignedAgent: item.assignedAgent || '',
    notes: item.notes || '',
    currentInsurer: item.currentInsurer || ''
  };
  // แถวใหม่กว้างเท่าหัวตาราง คอลัมน์ที่ระบบไม่รู้จัก (ของฝั่งธุรกิจ) เว้นว่าง
  const fieldAt = Object.fromEntries(Object.entries(master.col).map(([f, i]) => [i, f]));
  const newRow = master.header.map((_, i) => (fieldAt[i] ? created[fieldAt[i]] : ''));

  await master.sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID(),
    range: `${MASTER_TAB}!A:${colLetter(master.header.length - 1)}`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [newRow] }
  });

  logActivity('MASTER_DATA_ADD', `เพิ่มลูกค้า ${item.name} (${email}) เข้า Master Data`, 'Admin');
  return { success: true, item: { ...created, dataIssues: dataIssues(created) } };
}

// 1 Customer = 1 บริษัท: อีเมลแต่ละรายการห้ามซ้ำกับอีเมลใดของแถวอื่น (ไม่สนตัวพิมพ์)
function assertEmailUnique(rows, email, exceptId) {
  for (const e of splitEmails(email).map(x => x.toLowerCase())) {
    const dup = rows.find(r => r.id !== exceptId && splitEmails(r.email).some(x => x.toLowerCase() === e));
    if (dup) throw new Error(`อีเมล ${e} มีอยู่แล้วใน Master Data (ID ${dup.id})`);
  }
}

async function updateMasterData(id, item) {
  const master = await readMaster();
  const currentRows = master.rows;
  const found = currentRows.find(r => r.id === String(id));
  if (!found) throw new Error(`Customer with ID ${id} not found`);
  if (item.email !== undefined) {
    if (!item.email) throw new Error('กรุณาระบุอีเมล');
    assertEmailUnique(currentRows, item.email, found.id);
  }
  // ตรวจเฉพาะเมื่อเปลี่ยนค่า (ค่าเดิมในชีตที่แก้มือจะไม่ทำให้บันทึกฟอร์มล้มเหลว)
  if (item.customerStatus && item.customerStatus !== found.customerStatus) assertCustomerStatus(item.customerStatus);

  const email = item.email !== undefined ? normalizeEmails(item.email) : found.email;
  const [dataStatus, reviewReason] = resolveDataStatus(
    item.dataStatus !== undefined ? item.dataStatus : found.dataStatus,
    dataIssues({ email, expiry: found.expiry })
  );

  // วันหมดอายุของลูกค้าเดิมแก้ผ่านปุ่ม "ต่ออายุ" เท่านั้น (renewMasterData) เพื่อให้ reset สถานะ R1/R2 เสมอ
  // เขียนเฉพาะเซลล์ที่ค่าเปลี่ยน ไม่เขียนทับทั้งแถว (กันชนกับ n8n และคอลัมน์ของฝั่งธุรกิจ)
  const next = { email, dataStatus, reviewReason };
  for (const f of ['name', 'phone', 'type', 'policy', 'customerStatus', 'notes', 'currentInsurer']) {
    if (item[f] !== undefined) next[f] = item[f];
  }
  const changed = Object.fromEntries(Object.entries(next).filter(([f, v]) => v !== found[f]));
  await writeMasterCells(master, [{ rowIndex: found._rowIndex, fields: changed }]);

  logActivity('MASTER_DATA_UPDATE', `แก้ไขข้อมูลลูกค้า ID ${id} (${found.email})`, 'Admin');
  const updated = { ...found, ...next };
  return { success: true, item: { ...updated, dataIssues: dataIssues(updated) } };
}

// สถานะลูกค้า (ชุดของฝั่งธุรกิจ ลำดับตาม contract) ค่าว่างในชีตยอมรับได้ตอนอ่าน
// n8n outbound: 'ไม่ทำสัญญา' → หยุดส่งทุกรอบ
// 'ทำสัญญาแล้ว' = Our Customer ตั้งได้ทางเดียวผ่าน contractMasterData (ต้องมี Policy No + วันหมดอายุใหม่)
const CONTRACTED = 'ทำสัญญาแล้ว';
const DEFAULT_CUSTOMER_STATUS = 'ขอข้อมูล ยังไม่ได้จองงาน';
const CUSTOMER_STATUSES = [
  DEFAULT_CUSTOMER_STATUS, 'ขอข้อมูล จองงานแล้ว', 'ข้อมูลไม่ครบ', 'ข้อมูลครบ', 'เข้าพบ งานต่ออายุ',
  'ส่ง QT Dummy แล้ว', 'ทำข้อเสนอ', 'พิจารณาข้อเสนอ', 'ไม่ทำสัญญา', CONTRACTED
];

function assertCustomerStatus(status) {
  if (status === CONTRACTED) throw new Error('ตั้งสถานะ "ทำสัญญาแล้ว" ได้จากปุ่ม "ทำสัญญาแล้ว" เท่านั้น (ต้องระบุ Policy No และวันหมดอายุ)');
  if (!CUSTOMER_STATUSES.includes(status)) {
    throw new Error(`สถานะลูกค้าไม่ถูกต้อง: ${status} (ใช้ได้: ${CUSTOMER_STATUSES.join(', ')})`);
  }
}

// ต่ออายุ: เจ้าหน้าที่กรอกวันหมดอายุใหม่เอง (ISO yyyy-mm-dd) แล้ว reset รอบส่งเมลและสถานะติดตามเพื่อเริ่มรอบใหม่
// เขียนเฉพาะเซลล์ที่เกี่ยวข้อง ไม่เขียนทับทั้งแถว เพื่อไม่ชนกับที่ n8n อัปเดตสถานะส่งเมลพร้อมกัน
// วันหมดอายุใหม่ต้องเป็น yyyy-mm-dd และหลังวันนี้ (เวลาไทย)
function assertFutureDate(expiry) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry || '') || isNaN(new Date(expiry).getTime())) {
    throw new Error('กรุณาระบุวันหมดอายุกรมธรรม์ใหม่ให้ถูกต้อง');
  }
  const todayBkk = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  if (expiry <= todayBkk) throw new Error('วันหมดอายุใหม่ต้องเป็นวันในอนาคต');
}

// เริ่ม Mail Round ใหม่: ล้างสถานะ/วันที่ส่ง R1, R2
const MAIL_ROUND_RESET = { mailR1Status: 'Pending', mailR1Date: '', mailR2Status: 'Pending', mailR2Date: '' };

async function renewMasterData(id, expiry) {
  assertFutureDate(expiry);

  const master = await readMaster();
  const found = master.rows.find(r => r.id === String(id));
  if (!found) throw new Error(`Customer with ID ${id} not found`);

  const [dataStatus, reviewReason] = resolveDataStatus(found.dataStatus, dataIssues({ email: found.email, expiry }));
  await writeMasterCells(master, [{
    rowIndex: found._rowIndex,
    fields: {
      expiry, dataStatus, reviewReason, ...MAIL_ROUND_RESET,
      // Our Customer ต่ออายุแล้วยังเป็น Our Customer (ไม่ล้าง ทำสัญญาแล้ว)
      customerStatus: found.customerStatus === CONTRACTED ? CONTRACTED : DEFAULT_CUSTOMER_STATUS,
      nextFollowup: ''
    }
  }]);

  logActivity('MASTER_DATA_RENEW', `ต่ออายุลูกค้า ID ${id} (${found.email}) วันหมดอายุ ${found.expiry || '-'} → ${expiry}`, 'Admin');
  return { success: true, expiry };
}

// ทำสัญญาแล้ว: บันทึก Policy No + วันหมดอายุของกรมธรรม์ที่ทำกับเรา แล้วเริ่ม Mail Round ใหม่
// เขียนเฉพาะเซลล์ของฟิลด์ที่เกี่ยวข้อง ไม่เขียนทับทั้งแถว (กันชนกับ n8n เหมือน renewMasterData)
async function contractMasterData(id, { policyNo, expiry } = {}) {
  const policy = String(policyNo || '').trim();
  if (!policy) throw new Error('กรุณาระบุ Policy No');
  assertFutureDate(expiry);

  const master = await readMaster();
  const found = master.rows.find(r => r.id === String(id));
  if (!found) throw new Error(`Customer with ID ${id} not found`);

  const [dataStatus, reviewReason] = resolveDataStatus(found.dataStatus, dataIssues({ email: found.email, expiry }));
  await writeMasterCells(master, [{
    rowIndex: found._rowIndex,
    fields: { policy, expiry, dataStatus, reviewReason, ...MAIL_ROUND_RESET, customerStatus: CONTRACTED, nextFollowup: '' }
  }]);

  logActivity('MASTER_DATA_CONTRACT', `ลูกค้า ID ${id} (${found.email}) ทำสัญญาแล้ว Policy ${policy} หมดอายุ ${expiry}`, 'Admin');
  return {
    success: true,
    item: {
      ...found, policy, expiry, dataStatus, reviewReason, ...MAIL_ROUND_RESET,
      customerStatus: CONTRACTED, nextFollowup: '',
      dataIssues: dataIssues({ email: found.email, expiry })
    }
  };
}

// นำเข้า Master Data จากไฟล์ Excel/CSV (dryRun=true ไม่เขียนชีต, dryRun=false สูงสุด 2 writes: 1 append + 1 batchUpdate แบบ RAW)
async function importMasterData(parsedRows, { dryRun = true, actor = 'Admin' } = {}) {
  const master = await readMaster();
  const plan = planMasterImport(master.rows, parsedRows, {
    splitEmails,
    normalizeEmails,
    dataIssues,
    resolveDataStatus,
    CUSTOMER_STATUSES,
    CONTRACTED
  });

  if (dryRun) {
    return { success: true, dryRun: true, summary: plan.summary, preview: plan.preview, errors: plan.errors };
  }

  if (plan.creates.length > 0) {
    const fieldAt = Object.fromEntries(Object.entries(master.col).map(([f, i]) => [i, f]));
    const newRows = plan.creates.map(c => master.header.map((_, i) => (fieldAt[i] ? c.item[fieldAt[i]] : '')));
    await master.sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID(),
      range: `${MASTER_TAB}!A:${colLetter(master.header.length - 1)}`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: newRows }
    });
  }

  if (plan.updates.length > 0) {
    await writeMasterCells(
      master,
      plan.updates.map(u => ({ rowIndex: u.rowIndex, fields: u.fields })),
      'RAW'
    );
  }

  logActivity(
    'MASTER_DATA_IMPORT',
    `นำเข้า Excel: เพิ่มใหม่ ${plan.summary.create}, อัปเดต ${plan.summary.update}, ไม่เปลี่ยนแปลง ${plan.summary.unchanged}, ข้าม/ผิดพลาด ${plan.summary.error}`,
    actor
  );

  return { success: true, dryRun: false, summary: plan.summary, preview: plan.preview, errors: plan.errors };
}

// ==========================================
// 3.5 CALL LOGS (โทรติดตามลูกค้า: Flow ขั้นตอน 4-5)
// ==========================================
const CALL_RESULTS = ['ติดต่อได้', 'ไม่รับสาย', 'เบอร์ไม่ถูกต้อง'];

async function getCallLogs() {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'Call_Logs!A2:J'
  });

  return (res.data.values || [])
    .map(r => ({
      id: r[0] || '',
      timestamp: r[1] || '',
      customerId: r[2] || '',
      customerName: r[3] || '',
      phone: r[4] || '',
      agentName: r[5] || '',
      callResult: r[6] || '',
      customerInterest: r[7] || '',
      nextAppointment: r[8] || '',
      notes: r[9] || ''
    }))
    .filter(c => c.id || c.customerId);
}

// บันทึกการโทร 1 ครั้งลง Call_Logs แล้วอัปเดตลูกค้าเฉพาะเซลล์
// (Customer_Status, Next_Followup_Date, Assigned_Agent) ไม่เขียนทับทั้งแถว เพื่อไม่ชนกับที่ n8n อัปเดตสถานะส่งเมล
async function addCallLog(item) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  if (!CALL_RESULTS.includes(item.callResult)) throw new Error('กรุณาเลือกผลการโทร');
  if (item.customerStatus) assertCustomerStatus(item.customerStatus);
  const next = String(item.nextFollowup || '').trim();
  if (next && (!/^\d{4}-\d{2}-\d{2}$/.test(next) || isNaN(new Date(next).getTime()))) throw new Error('วันนัดครั้งถัดไปไม่ถูกต้อง');

  const master = await readMaster();
  const found = master.rows.find(r => r.id === String(item.customerId));
  if (!found) throw new Error(`Customer with ID ${item.customerId} not found`);

  const agent = String(item.assignedAgent || '').trim();
  const status = item.customerStatus || found.customerStatus;
  const timestamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }); // yyyy-mm-dd HH:mm:ss
  const log = [`CALL-${Date.now()}`, timestamp, found.id, found.name, found.phone, agent, item.callResult, status, next, String(item.notes || '').trim()];

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'Call_Logs!A:J',
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [log] }
  });
  await writeMasterCells(master, [{
    rowIndex: found._rowIndex,
    fields: { customerStatus: status, nextFollowup: next, assignedAgent: agent || found.assignedAgent }
  }], 'RAW');

  logActivity('CALL_LOG_ADD', `บันทึกการโทร ${found.name || found.email} (${item.callResult}) สถานะ ${status || '-'}`, agent || 'Admin');
  return { success: true, log };
}

// ==========================================
// 3. EMAIL LOGS & RE-FORWARD
// ==========================================

async function getEmailLogs() {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  // A:J = ข้อมูลหลัก, L = Attachments (JSON จาก workflow 02) ข้ามคอลัมน์ K (Original_Body) ที่ยาวมาก
  const [res, attRes] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID(), range: 'Email_Logs!A2:J' }),
    sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID(), range: 'Email_Logs!L2:L' })
  ]);

  const rows = res.data.values || [];
  const attRows = attRes.data.values || [];
  return rows.map((r, idx) => ({
    id: r[0] || '',
    timestamp: r[1] || '',
    customerId: r[2] || '',
    customerName: r[3] || '',
    recipientEmail: r[4] || '',
    mailRound: r[5] || '',
    subject: r[6] || '',
    messageId: r[7] || '',
    status: (r[8] || '').trim(),
    errorDetail: r[9] || '',
    attachments: parseAttachments(attRows[idx]?.[0]),
    _rowIndex: idx + 2
  }));
}

// เนื้อหาอีเมล (Email_Logs!K Original_Body, HTML ยาวสูงสุด 40,000 ตัวอักษร) อ่านทีละแถวเมื่อเปิดอ่าน ไม่โหลดพร้อมรายการ
async function getEmailBody(rowIndex) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID(), range: `Email_Logs!K${rowIndex}` });
  return res.data.values?.[0]?.[0] || '';
}

function parseAttachments(text) {
  try {
    const list = JSON.parse(text || '[]');
    // { id } = ไฟล์ใน Google Drive, ไม่มี id = ไฟล์แนบในอีเมล ดึงจากกล่องจดหมายด้วย Message-ID ตามลำดับ
    return Array.isArray(list) ? list.filter(a => a && (a.id || a.name)) : [];
  } catch {
    return [];
  }
}

// ชนิดไฟล์ที่ให้เปิดแสดงในหน้าเว็บได้ (ไฟล์มาจากผู้ส่งภายนอก จึงไม่เปิด html/svg/ไฟล์อื่นแบบ inline เพื่อกันสคริปต์)
const INLINE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain'];

// ดึงไฟล์แนบจาก Google Drive ด้วย Service Account เฉพาะไฟล์ที่ถูกบันทึกไว้ใน Email_Logs เท่านั้น
async function getAttachment(fileId) {
  const drive = getDriveClient();
  if (!drive) throw new Error('Google Drive credentials not configured');

  const logs = await getEmailLogs();
  if (!logs.some(l => l.attachments.some(a => a.id === fileId))) {
    const err = new Error('ไม่พบไฟล์แนบนี้ใน Email_Logs');
    err.status = 404;
    throw err;
  }

  const meta = await drive.files.get({ fileId, fields: 'name,mimeType,size', supportsAllDrives: true });
  const media = await drive.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' });
  const mimeType = meta.data.mimeType || 'application/octet-stream';
  return { name: meta.data.name || 'file', mimeType, size: meta.data.size, inline: INLINE_TYPES.includes(mimeType), stream: media.data };
}

async function addEmailLog(item) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const newRow = [
    item.id || `LOG-${Date.now()}`,
    item.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 19),
    item.customerId || '',
    item.customerName || '',
    item.recipientEmail || '',
    item.mailRound || '',
    item.subject || '',
    item.messageId || '',
    item.status || '',
    item.errorDetail || ''
  ];

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'Email_Logs!A:J',
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [newRow] }
  });

  return { success: true, log: newRow };
}

// เปลี่ยนสถานะของแถวใน Email_Logs (คอลัมน์ I = Send_Status) ใช้ปิดรายการ Needs Review
const MANUAL_LOG_STATUSES = ['Closed', 'Manually Forwarded'];

async function setEmailLogStatus(id, status) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');
  if (!MANUAL_LOG_STATUSES.includes(status)) throw new Error(`สถานะไม่ถูกต้อง: ${status}`);

  const target = (await getEmailLogs()).find(l => l.id === id);
  if (!target) throw new Error(`Email Log ${id} not found`);

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID(),
    range: `Email_Logs!I${target._rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[status]] }
  });

  logActivity('EMAIL_LOG_STATUS', `เปลี่ยนสถานะอีเมล ID ${id} (${target.subject}) เป็น ${status}`, 'Admin');
  return { success: true, id, status };
}

async function reForwardEmail(id) {
  const logs = await getEmailLogs();
  const target = logs.find(l => l.id === id);
  if (!target) throw new Error(`Email Log ${id} not found`);

  // 1. Fetch n8n Webhook URL from Config
  const config = await getConfig();
  // ชีต config ใช้ร่วมกันหลายเครื่อง (local ใช้ localhost, ใน docker compose ต้องเป็น http://n8n:5678) จึงให้ env ของเครื่องนั้นชนะ
  const webhookUrl = process.env.N8N_WEBHOOK_URL || config.system.n8n_webhook_url;

  if (!webhookUrl || !webhookUrl.startsWith('http')) throw new Error('ยังไม่ได้ตั้งค่า n8n Webhook URL (หน้า ตั้งค่าระบบ)');
  if (!config.system.insurance_email) throw new Error('ยังไม่ได้ตั้งค่าอีเมลบริษัทประกัน (หน้า ตั้งค่าระบบ)');

  // ไฟล์แนบเดิมของลูกค้า ดึงจากกล่องจดหมายด้วย Message-ID ครบทุกไฟล์ก่อนสั่งส่ง (ขาดไฟล์ = ไม่ส่ง)
  // ponytail: ส่งเป็น base64 ใน JSON รวมไฟล์ได้ราว 12MB (n8n รับ payload 16MB) เกินนั้น n8n ตอบ 413 และไม่ส่ง
  let attachments;
  try {
    attachments = await fetchMailAttachments(target.messageId, target.attachments);
  } catch (err) {
    throw new Error(`ดึงไฟล์แนบจากอีเมลต้นฉบับไม่ได้ จึงยังไม่ส่งต่อ: ${err.message}`);
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 're-forward',
      logId: id,
      recipientEmail: target.recipientEmail,
      subject: target.subject,
      messageId: target.messageId,
      targetInsuranceEmail: config.system.insurance_email,
      attachments
    })
  });
  if (!res.ok) throw new Error(`n8n webhook ตอบกลับ ${res.status} ${res.statusText}`);

  // 2. บันทึก log เฉพาะเมื่อ n8n รับคำสั่งสำเร็จ (Message_ID จริงอยู่ฝั่ง n8n จึงเว้นว่าง)
  await addEmailLog({
    customerId: target.customerId || target.id,
    customerName: target.customerName,
    recipientEmail: target.recipientEmail,
    mailRound: 'ส่งต่อบริษัทประกัน (Re-forward)',
    subject: `Fwd: ${target.subject}`,
    status: 'Sent'
  });

  // ส่งต่อจากรายการ Needs Review = เจ้าหน้าที่ยืนยันส่งต่อเอง → ปิดรายการเดิมเป็น Manually Forwarded
  if (target.status === 'Needs Review') await setEmailLogStatus(id, 'Manually Forwarded');

  logActivity('RE_FORWARD', `ส่งต่ออีเมล ID ${id} (${target.subject}) ซ้ำไปยังบริษัทประกัน`, 'Admin');
  return { success: true, message: `ส่งต่ออีเมล ${id} สำเร็จ` };
}

// ==========================================
// 3.1 BROADCAST (ส่งถึง Our Customer ทีละราย จาก server เอง)
// ==========================================
const BROADCAST_MAX_BYTES = 20 * 1024 * 1024;
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const fillPlaceholders = (text, vars, esc = s => s) => text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? esc(vars[k]) : m));

async function broadcast({ subject, html, attachments = [], customerIds } = {}) {
  const bad = (status, message) => Object.assign(new Error(message), { status });
  if (!String(subject || '').trim() || !String(html || '').trim()) throw bad(400, 'กรุณาระบุหัวข้อและเนื้อหาอีเมล');
  if (!Array.isArray(customerIds) || !customerIds.length) throw bad(400, 'กรุณาเลือกลูกค้าอย่างน้อย 1 ราย');
  if (!Array.isArray(attachments)) throw bad(400, 'attachments ต้องเป็น array');

  // ขนาดรวมไฟล์แนบ + รูปที่ฝังใน html (นับขนาดหลังถอด base64)
  const inlineImages = [...html.matchAll(/data:[^;"']+;base64,([A-Za-z0-9+/=]+)/g)].map(m => m[1]);
  const totalBytes = [...attachments.map(a => a.base64 || ''), ...inlineImages].reduce((n, b64) => n + Buffer.byteLength(b64, 'base64'), 0);
  if (totalBytes > BROADCAST_MAX_BYTES) throw bad(413, 'ไฟล์แนบและรูปรวมกันต้องไม่เกิน 20MB');

  const mailer = createMailer(); // ไม่ได้ตั้งค่า SMTP = 503
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const [customers, config] = await Promise.all([getMasterData(), getConfig()]);
  const from = { name: process.env.MAIL_FROM_NAME || config.system.insurance_name || 'AutoMail', address: smtpConfig().auth.user };
  const files = attachments.map(a => ({ filename: a.name, content: a.base64, encoding: 'base64', contentType: a.mimeType }));
  const attachmentsJson = JSON.stringify(attachments.map(a => ({ name: a.name, mimeType: a.mimeType })));
  const sent = [];
  const failed = [];
  const logRows = [];

  // ส่งทีละราย (ไม่ขนาน) ผู้รับไม่เห็นอีเมลของกันและกัน
  for (const rawId of customerIds) {
    const id = String(rawId);
    const c = customers.find(r => r.id === id);
    if (!c) { failed.push({ id, error: 'ไม่พบลูกค้าใน Master Data' }); continue; }
    if (c.customerStatus.trim() !== CONTRACTED) { failed.push({ id, error: 'ไม่ใช่ Our Customer (สถานะไม่ใช่ ทำสัญญาแล้ว)' }); continue; }
    if (c.dataStatus.trim() !== 'Valid') { failed.push({ id, error: `Data_Status ไม่ใช่ Valid (${c.dataStatus || '-'})` }); continue; }

    const vars = { customerName: c.name, policyNo: c.policy, policyExpiry: c.expiry, insuranceType: c.type };
    const to = splitEmails(c.email).join(', '); // ฉบับเดียวถึงทุก Contact Email ของลูกค้ารายนี้
    const mailSubject = fillPlaceholders(subject, vars);
    let messageId = '';
    let error = '';
    try {
      const info = await mailer.sendMail({ from, to, subject: mailSubject, html: fillPlaceholders(html, vars, escapeHtml), attachments: files });
      messageId = info.messageId || '';
      sent.push(id);
    } catch (err) {
      error = err.message;
      failed.push({ id, error });
    }

    // บันทึก Email_Logs ทันทีหลังส่งแต่ละราย (ถ้าระบบล่มกลางทาง รายที่ส่งไปแล้วยังมี log)
    const timestamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' });
    logRows.push([`BCAST-${Date.now()}-${id}`, timestamp, id, c.name, to, 'BROADCAST', mailSubject, messageId, error ? 'Failed' : 'Sent', error, '', attachmentsJson]);
  }
  mailer.close();

  // เขียน log ครั้งเดียวตอนจบ = 1 write ไม่ว่าส่งกี่ราย (Sheets API จำกัด 60 write/นาที ต่อ Service Account ใช้ร่วมกับ n8n)
  // เขียนไม่ได้ต้องไม่ throw: เจ้าหน้าที่จะคิดว่าส่งไม่สำเร็จแล้วกดส่งใหม่ ลูกค้าจะได้อีเมลซ้ำ
  // ponytail: ระบบล่มกลางรอบ = log ของรอบนั้นหาย (อีเมลออกไปแล้ว) ถ้าต้องการกันกรณีนี้ ให้เขียนเป็นชุดทุก N ราย
  if (logRows.length) {
    try {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID(),
        range: 'Email_Logs!A:L',
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: logRows }
      });
    } catch (logErr) {
      console.error(`Broadcast: เขียน Email_Logs ${logRows.length} แถวไม่สำเร็จ:`, logErr.message);
    }
  }

  logActivity('BROADCAST', `ส่ง Broadcast "${subject}" สำเร็จ ${sent.length} ราย ล้มเหลว ${failed.length} ราย`, 'Admin');
  return { sent, failed };
}

async function quickWhitelistSender(senderEmail, customerName) {
  if (!senderEmail) throw new Error('Sender email is required');

  // Add to Master Data
  await addMasterData({
    name: customerName || '',
    email: senderEmail,
    notes: 'อนุมัติผ่านหน้า Needs Review' // ยังไม่มีวันหมดอายุ ระบบจะตั้งเป็น ข้อมูลไม่ครบ ให้เจ้าหน้าที่ติดต่อขอข้อมูลเพิ่ม
  });

  logActivity('WHITELIST_APPROVE', `อนุมัติ Whitelist อีเมล ${senderEmail} เข้าสู่ Master Data`, 'Admin');
  return { success: true, email: senderEmail };
}

// ==========================================
// 4. TEMPLATES (CRUD with HTML Content)
// ==========================================

async function getTemplates() {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets credentials not configured');

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID(),
    range: 'Templates!A2:G'
  });

  const rows = res.data.values || [];
  return rows
    .map((r, idx) => ({
      id: r[0] || '',
      name: r[1] || '',
      subject: r[2] || '',
      recipientType: r[3] || '',
      status: r[4] || '',
      description: r[5] || '',
      htmlContent: r[6] || '',
      _rowIndex: idx + 2
    }))
    .filter(t => t.id || t.name); // แถวที่ถูกลบ (clear) จะเหลือว่าง ไม่ต้องแสดง
}

async function saveTemplate(template) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets not configured');

  const templates = await getTemplates();
  const existing = templates.find(t => t.id === template.id);

  if (existing) {
    const updatedRow = [
      existing.id,
      template.name !== undefined ? template.name : existing.name,
      template.subject !== undefined ? template.subject : existing.subject,
      template.recipientType !== undefined ? template.recipientType : existing.recipientType,
      template.status !== undefined ? template.status : existing.status,
      template.description !== undefined ? template.description : existing.description,
      template.htmlContent !== undefined ? template.htmlContent : existing.htmlContent
    ];

    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID(),
      range: `Templates!A${existing._rowIndex}:G${existing._rowIndex}`,
      valueInputOption: 'RAW',
      requestBody: { values: [updatedRow] }
    });
    logActivity('TEMPLATE_UPDATE', `แก้ไขเทมเพลต ${template.name || existing.id}`, 'Admin');
    return { success: true, template: updatedRow };
  } else {
    const maxNo = Math.max(0, ...templates.map(t => parseInt(t.id.replace(/\D/g, ''), 10) || 0));
    const nextId = `TPL-${String(maxNo + 1).padStart(2, '0')}`;
    const newRow = [
      template.id || nextId,
      template.name || '',
      template.subject || '',
      template.recipientType || '',
      template.status || '',
      template.description || '',
      template.htmlContent || ''
    ];

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID(),
      range: 'Templates!A:G',
      valueInputOption: 'RAW',
      requestBody: { values: [newRow] }
    });
    logActivity('TEMPLATE_CREATE', `สร้างเทมเพลตใหม่ ${newRow[1]} (${newRow[0]})`, 'Admin');
    return { success: true, template: newRow };
  }
}

async function deleteTemplate(id) {
  const sheets = getSheetsClient();
  if (!sheets) throw new Error('Google Sheets not configured');

  const templates = await getTemplates();
  const target = templates.find(t => t.id === id);
  if (!target) throw new Error(`Template ${id} not found`);

  await sheets.spreadsheets.values.clear({
    spreadsheetId: SPREADSHEET_ID(),
    range: `Templates!A${target._rowIndex}:G${target._rowIndex}`
  });

  logActivity('TEMPLATE_DELETE', `ลบเทมเพลต ID ${id}`, 'Admin');
  return { success: true };
}

// ==========================================
// 5. DASHBOARD SUMMARY
// ==========================================

async function getDashboardSummary() {
  const [logs, master] = await Promise.all([
    getEmailLogs(),
    getMasterData()
  ]);

  const total = logs.length;
  // Needs Review = รายการสถานะ Needs Review ที่เจ้าหน้าที่ยังไม่ได้ส่งต่อ (Manually Forwarded) หรือปิด (Closed)
  // รอดำเนินการ = Pending + Failed (ค้างส่ง / รอ Retry)
  const forwarded = logs.filter(l => ['Sent', 'Forwarded', 'Manually Forwarded'].includes(l.status)).length;
  const review = logs.filter(l => l.status === 'Needs Review').length;
  const pending = logs.filter(l => l.status === 'Pending' || l.status === 'Failed').length;

  return {
    metrics: { total, forwarded, review, pending },
    recentEmails: logs.slice(-8).reverse(),
    customersCount: master.length
  };
}

// บอกตอนเปิด server ว่าใช้ไฟล์ไหน แท็บลูกค้าแท็บไหน และแท็บนั้นมีอยู่จริงไหม
async function describeMasterSheet() {
  const { data } = await getSheetsClient().spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID(),
    fields: 'properties.title,sheets.properties(title,gridProperties.rowCount)'
  });
  const tab = data.sheets.find(s => s.properties.title === MASTER_TAB);
  return { file: data.properties.title, tab: MASTER_TAB, found: !!tab, rows: tab?.properties.gridProperties.rowCount };
}

module.exports = {
  describeMasterSheet,
  isConfigured,
  verifyUserAccess,
  findAccessUser,
  getConfig,
  saveConfigItem,
  deleteConfigItem,
  getMasterData,
  readMaster,
  writeMasterCells,
  MASTER_FIELDS,
  CUSTOMER_STATUSES,
  CONTRACTED,
  splitEmails,
  emailsValid,
  normalizeEmails,
  dataIssues,
  resolveDataStatus,
  addMasterData,
  updateMasterData,
  renewMasterData,
  contractMasterData,
  importMasterData,
  broadcast,
  getEmailLogs,
  getEmailBody,
  addEmailLog,
  reForwardEmail,
  setEmailLogStatus,
  getAttachment,
  getCallLogs,
  addCallLog,
  INLINE_TYPES,
  quickWhitelistSender,
  getTemplates,
  saveTemplate,
  deleteTemplate,
  getDashboardSummary,
  getActivityLogs: () => activityLogs
};
