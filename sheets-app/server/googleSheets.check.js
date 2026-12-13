// Self-check: no fabricated values are written to the sheet. Run: node googleSheets.check.js
// Uses an in-memory fake of googleapis + fetch, never touches the real spreadsheet.
const assert = require('assert');

process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'check@test.iam.gserviceaccount.com';
process.env.GOOGLE_PRIVATE_KEY = 'fake';
process.env.SPREADSHEET_ID = 'fake-sheet';
process.env.SHEET_NAME = 'Master_Data'; // ไม่ให้ค่าใน .env จริงมีผลกับ fake

// แท็บลูกค้าจำลองตามชีตจริง: แถว 1 หัวอังกฤษ, แถว 2 หัวไทย, ระบบใช้ A..S, คอลัมน์ธุรกิจ T..AM
const M = 'Master_Data';
const HEAD = ['ID', 'Customer_ID', 'Customer_Name', 'Email', 'Phone', 'Insurance_Type', 'Policy_No', 'Expiry_Date', 'Data_Status', 'Review_Reason',
  'Mail_R1_Status', 'Mail_R1_Date', 'Mail_R2_Status', 'Mail_R2_Date', 'Customer_Status', 'Next_Followup_Date', 'Assigned_Agent', 'Notes', 'Current_Insurer',
  'Title', 'Affiliated_Companies', 'Business_Type', 'Business_Nature', 'Address', 'Employee_Count', 'Responsible_Department', 'Contact_Person', 'Category',
  'Previous_Insurer', 'Seller_Type', 'Coverage_Start_Date', 'Expected_Premium', 'Customer_Data_Collection', 'Caller_Name', 'Last_Contact_Date',
  'Completeness_Status', 'Last_Contact_Topic', 'Next_Contact_Topic', 'Important_Event_Notes'];
const BIZ = HEAD.slice(HEAD.indexOf('Title'));
const THAI = HEAD.map(h => `หัวไทย ${h}`);
THAI[0] = 'ลำดับ (Index)';
const SEED = HEAD.map(h => (BIZ.includes(h) ? `biz-${h}` : ''));
Object.assign(SEED, { 0: '1', 1: 'CUS-2025-000041', 2: 'ลูกค้าเดิม', 3: 'old@z.co', 7: '2027-03-01', 8: 'Valid', 10: 'Sent' });

// tabs[x][0] = แถว 2 ของชีต, headers[x] = แถว 1
const headers = { [M]: HEAD };
const tabs = { [M]: [THAI, [...SEED], []], Email_Logs: [], Templates: [], config: [], Call_Logs: [] };
const tabOf = range => range.split('!')[0];
const colIdx = L => [...L].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const parse = range => {
  const [tab, a1] = range.split('!');
  if (!a1) return { tab, c0: 0, r0: 1, c1: Infinity, r1: Infinity }; // ชื่อแท็บอย่างเดียว = ทั้งแท็บ
  const m = a1.match(/^([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?$/);
  const c0 = m[1] ? colIdx(m[1]) : 0;
  const r0 = +m[2] || 1;
  const hasEnd = m[3] !== undefined;
  return { tab, c0, r0, c1: hasEnd ? (m[3] ? colIdx(m[3]) : Infinity) : c0, r1: hasEnd ? (+m[4] || Infinity) : r0 };
};
const masterWrites = [];
// เขียนเฉพาะคอลัมน์ตามช่วง (เหมือนชีตจริง) เพื่อพิสูจน์ว่าไม่ทับเซลล์อื่นในแถว
const write = (range, vals) => {
  const { tab, r0, c0 } = parse(range);
  if (tab === M) masterWrites.push(range);
  const row = (tabs[tab][r0 - 2] ||= []);
  vals[0].forEach((v, i) => { row[c0 + i] = v; });
};
let appendCalls = 0;
const appendRanges = [];
const writeOptions = [];
const values = {
  get: async ({ range }) => {
    const { tab, r0, r1, c0, c1 } = parse(range);
    const grid = [headers[tab] || [], ...tabs[tab]];
    return { data: { values: grid.slice(r0 - 1, r1).map(r => [...r].slice(c0, c1 + 1)) } };
  },
  append: async ({ range, valueInputOption, requestBody }) => {
    appendCalls++;
    appendRanges.push(range);
    writeOptions.push({ op: 'append', tab: tabOf(range), valueInputOption });
    tabs[tabOf(range)].push(...requestBody.values);
  },
  update: async ({ range, valueInputOption, requestBody }) => {
    writeOptions.push({ op: 'update', tab: tabOf(range), valueInputOption });
    write(range, requestBody.values);
  },
  batchUpdate: async ({ requestBody }) => {
    writeOptions.push({ op: 'batchUpdate', tab: tabOf(requestBody.data[0]?.range || ''), valueInputOption: requestBody.valueInputOption });
    requestBody.data.forEach(d => write(d.range, d.values));
  },
  clear: async ({ range }) => { tabs[tabOf(range)][parse(range).r0 - 2] = []; }
};
require.cache[require.resolve('googleapis')] = {
  exports: { google: { auth: { JWT: function () {} }, sheets: () => ({ spreadsheets: { values } }), drive: () => ({}) } }
};
// SMTP ปลอม: jsonTransport ของ nodemailer (ไม่ออกเน็ต) ผู้รับ fail@ = ส่งไม่สำเร็จ
const nodemailer = require('nodemailer');
const realCreateTransport = nodemailer.createTransport;
const mails = [];
nodemailer.createTransport = (_smtp, defaults) => {
  const t = realCreateTransport({ jsonTransport: true }, defaults);
  const send = t.sendMail.bind(t);
  t.sendMail = async msg => {
    if (msg.to.startsWith('fail@')) throw new Error('SMTP 550 rejected');
    const info = await send(msg);
    mails.push(JSON.parse(info.message));
    return info;
  };
  return t;
};
let webhookStatus = 500;
global.fetch = async () => ({ ok: webhookStatus < 300, status: webhookStatus, statusText: 'x' });

const g = require('./googleSheets');

// อ่านเซลล์ของลูกค้าตาม ID และชื่อหัวคอลัมน์
const rowById = id => tabs[M].find(r => r[0] === id);
const cell = (id, h) => rowById(id)[HEAD.indexOf(h)] ?? '';
const cells = (id, ...hs) => hs.map(h => cell(id, h));
const bkk = d => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const year = bkk(new Date()).slice(0, 4);
const future = bkk(new Date(Date.now() + 400 * 864e5));
const future2 = bkk(new Date(Date.now() + 800 * 864e5));
const DEFAULT_STATUS = 'ขอข้อมูล ยังไม่ได้จองงาน';

(async () => {
  // 0. read: Thai header row and blank rows skipped; Customer_ID -> customerCode; empty status allowed
  const list0 = await g.getMasterData();
  assert.deepStrictEqual(list0.map(c => [c.id, c.customerCode, c._rowIndex, c.customerStatus]), [['1', 'CUS-2025-000041', 3, '']]);

  // 1. add with only name+email -> no fabricated values; full-width row, business columns blank;
  //    ID = max+1, Customer_ID = CUS-<year>-<max seq + 1> (client values ignored); missing expiry flagged ข้อมูลไม่ครบ
  const added = await g.addMasterData({ name: 'บริษัท ก', email: 'hr@a.co', id: '999', customerCode: 'X' });
  const want = { ID: '2', Customer_ID: `CUS-${year}-000042`, Customer_Name: 'บริษัท ก', Email: 'hr@a.co', Data_Status: 'ข้อมูลไม่ครบ', Review_Reason: 'ไม่มีวันหมดอายุ' };
  assert.deepStrictEqual(rowById('2'), HEAD.map(h => want[h] ?? ''));
  assert.strictEqual(appendRanges.at(-1), `${M}!A:AM`);
  assert.strictEqual(added.item.customerCode, `CUS-${year}-000042`);

  // 2. duplicate email rejected on add (case-insensitive, per address in a list) and via quick-whitelist
  await assert.rejects(g.addMasterData({ name: 'x', email: 'HR@a.co' }), /มีอยู่แล้ว/);
  await assert.rejects(g.addMasterData({ name: 'x', email: 'new@q.co, HR@a.co' }), /hr@a\.co มีอยู่แล้ว/);
  await assert.rejects(g.quickWhitelistSender('hr@a.co', ''), /มีอยู่แล้ว/);

  // 3. quick-whitelist writes only email + note; no guessed name/type/expiry -> flagged ข้อมูลไม่ครบ
  await g.quickWhitelistSender('hr@b.co', '');
  assert.deepStrictEqual(cells('3', 'Customer_ID', 'Customer_Name', 'Insurance_Type', 'Expiry_Date', 'Data_Status'), [`CUS-${year}-000043`, '', '', '', 'ข้อมูลไม่ครบ']);

  // 4. edit round-trip keeps blank cells blank (no read-side defaults leaking back)
  await g.updateMasterData('2', { notes: 'n' });
  assert.deepStrictEqual(cells('2', 'Data_Status', 'Review_Reason', 'Mail_R1_Status', 'Mail_R1_Date', 'Mail_R2_Status', 'Mail_R2_Date', 'Customer_Status', 'Next_Followup_Date', 'Assigned_Agent'),
    ['ข้อมูลไม่ครบ', 'ไม่มีวันหมดอายุ', ...Array(7).fill('')]);
  await assert.rejects(g.updateMasterData('2', { email: 'hr@b.co' }), /มีอยู่แล้ว/);
  await g.updateMasterData('2', { email: 'HR@A.co' }); // own email, different case -> allowed

  // 4.1 Current_Insurer round-trips and is kept when another field is edited
  await g.updateMasterData('2', { currentInsurer: 'XYZ' });
  await g.updateMasterData('2', { notes: 'n2' });
  assert.strictEqual(cell('2', 'Current_Insurer'), 'XYZ');
  assert.strictEqual((await g.getMasterData()).find(c => c.id === '2').currentInsurer, 'XYZ');

  // 4.2 multi-email: normalized to "a, b"; malformed (; or space inside) kept as typed + ข้อมูลไม่ครบ with reason
  await g.updateMasterData('3', { email: ' a@m.co ,b@m.co,, ' });
  assert.strictEqual(cell('3', 'Email'), 'a@m.co, b@m.co');
  assert.strictEqual(cell('3', 'Review_Reason'), 'ไม่มีวันหมดอายุ');
  await assert.rejects(g.addMasterData({ email: 'B@m.co' }), /b@m\.co มีอยู่แล้ว.*\(ID 3\)/);
  await g.updateMasterData('3', { email: 'a@m.co; b@m.co' });
  assert.strictEqual(cell('3', 'Email'), 'a@m.co; b@m.co');
  assert.strictEqual(cell('3', 'Data_Status'), 'ข้อมูลไม่ครบ');
  assert.match(cell('3', 'Review_Reason'), /คั่นด้วย ", "/);
  await g.updateMasterData('3', { email: 'a@m.co b@m.co' });
  assert.match(cell('3', 'Review_Reason'), /คั่นด้วย ", "/);
  await g.updateMasterData('3', { email: 'hr@b.co' });

  // 4.3 business columns (Title…Important_Event_Notes) and Thai header row survive update/renew/contract/call-log
  await g.updateMasterData('1', { notes: 'แก้', phone: '02' });
  await g.renewMasterData('1', future); // สถานะว่าง -> ค่าเริ่มต้นใหม่
  assert.deepStrictEqual(cells('1', 'Expiry_Date', 'Mail_R1_Status', 'Mail_R2_Status', 'Customer_Status'), [future, 'Pending', 'Pending', DEFAULT_STATUS]);
  await g.contractMasterData('1', { policyNo: 'P-0', expiry: future2 });
  await g.addCallLog({ customerId: '1', callResult: 'ติดต่อได้', assignedAgent: 'agent-1' });
  assert.deepStrictEqual(cells('1', 'Customer_ID', 'Customer_Status', 'Assigned_Agent', 'Notes', 'Phone'), ['CUS-2025-000041', 'ทำสัญญาแล้ว', 'agent-1', 'แก้', '02']);
  assert.deepStrictEqual(BIZ.map(h => cell('1', h)), BIZ.map(h => `biz-${h}`));
  assert.deepStrictEqual(tabs[M][0], THAI);

  // 5. re-forward: no webhook URL / failing webhook -> error and NO log row; ok webhook -> one row, blank Message_ID
  tabs.Email_Logs.push(['LOG-1', 't', '2', 'บริษัท ก', 'hr@a.co', 'R1', 'subj', '<m>', 'Sent', '']);
  await assert.rejects(g.reForwardEmail('LOG-1'), /Webhook URL/);
  tabs.config.push(['SYSTEM', 'n8n_webhook_url', 'http://n8n/webhook', '', ''], ['SYSTEM', 'insurance_email', 'ins@x.co', '', '']);
  await assert.rejects(g.reForwardEmail('LOG-1'), /500/);
  assert.strictEqual(tabs.Email_Logs.length, 1);
  webhookStatus = 200;
  await g.reForwardEmail('LOG-1');
  assert.strictEqual(tabs.Email_Logs.length, 2);
  assert.strictEqual(tabs.Email_Logs[1][7], '');

  // 6. templates: no default HTML, cleared rows hidden, new id never collides
  tabs.Templates.push(['TPL-01', 'a', 's', '', '', ''], ['TPL-02', 'b', 's', '', '', ''], ['TPL-03', 'c', 's', '', '', '']);
  await g.deleteTemplate('TPL-02');
  const list = await g.getTemplates();
  assert.deepStrictEqual(list.map(t => t.id), ['TPL-01', 'TPL-03']);
  assert.strictEqual(list[0].htmlContent, '');
  await g.saveTemplate({ name: 'd', subject: 's' });
  assert.strictEqual(tabs.Templates[3][0], 'TPL-04');

  // 7. FORWARD_ROUTE rows -> forwardRoutes (emails ตามที่เขียนในชีต)
  tabs.config.push(['FORWARD_ROUTE', 'ประกันสุขภาพกลุ่ม', 'a@ins.co, b@ins.co', '', 'กลุ่ม']);
  const routes = (await g.getConfig()).forwardRoutes;
  assert.deepStrictEqual(routes, [{ type: 'ประกันสุขภาพกลุ่ม', emails: 'a@ins.co, b@ins.co', description: 'กลุ่ม', _rowIndex: tabs.config.length + 1 }]);

  // 8. contract: validates input, writes only its own cells (Assigned_Agent, Notes, Current_Insurer untouched)
  await assert.rejects(g.contractMasterData('2', { policyNo: ' ', expiry: future }), /Policy No/);
  await assert.rejects(g.contractMasterData('2', { policyNo: 'P-1', expiry: bkk(new Date()) }), /อนาคต/);
  await assert.rejects(g.contractMasterData('2', { policyNo: 'P-1', expiry: '2020-01-01' }), /อนาคต/);
  await assert.rejects(g.contractMasterData('2', { policyNo: 'P-1', expiry: '01/01/2030' }), /ให้ถูกต้อง/);
  rowById('2')[HEAD.indexOf('Assigned_Agent')] = 'agent-x';
  rowById('2')[HEAD.indexOf('Mail_R1_Status')] = 'Sent';
  const contracted = await g.contractMasterData('2', { policyNo: 'P-1', expiry: future });
  assert.deepStrictEqual(cells('2', 'Policy_No', 'Expiry_Date', 'Data_Status', 'Review_Reason', 'Mail_R1_Status', 'Mail_R1_Date', 'Mail_R2_Status', 'Mail_R2_Date',
    'Customer_Status', 'Next_Followup_Date', 'Assigned_Agent', 'Notes', 'Current_Insurer'),
  ['P-1', future, 'Valid', '', 'Pending', '', 'Pending', '', 'ทำสัญญาแล้ว', '', 'agent-x', 'n2', 'XYZ']);
  assert.strictEqual(contracted.item.customerStatus, 'ทำสัญญาแล้ว');

  // 9. renew keeps ทำสัญญาแล้ว (still resets R1/R2); non-contracted customer -> ขอข้อมูล ยังไม่ได้จองงาน
  rowById('2')[HEAD.indexOf('Mail_R1_Status')] = 'Sent';
  await g.renewMasterData('2', future2);
  assert.deepStrictEqual(cells('2', 'Expiry_Date', 'Data_Status', 'Review_Reason', 'Mail_R1_Status', 'Mail_R1_Date', 'Mail_R2_Status', 'Mail_R2_Date', 'Customer_Status', 'Next_Followup_Date'),
    [future2, 'Valid', '', 'Pending', '', 'Pending', '', 'ทำสัญญาแล้ว', '']);
  await g.updateMasterData('3', { customerStatus: 'ทำข้อเสนอ' });
  await assert.rejects(g.updateMasterData('3', { customerStatus: 'รอดำเนินการ' }), /สถานะลูกค้าไม่ถูกต้อง/); // ชุดเก่าใช้ไม่ได้แล้ว
  await g.renewMasterData('3', future2);
  assert.strictEqual(cell('3', 'Customer_Status'), DEFAULT_STATUS);

  // 10. ทำสัญญาแล้ว cannot be set through call logs or PUT; call log without status keeps it
  const callLogsBefore = tabs.Call_Logs.length;
  await assert.rejects(g.addCallLog({ customerId: '3', callResult: 'ติดต่อได้', customerStatus: 'ทำสัญญาแล้ว' }), /ปุ่ม "ทำสัญญาแล้ว"/);
  await assert.rejects(g.updateMasterData('3', { customerStatus: 'ทำสัญญาแล้ว' }), /ปุ่ม "ทำสัญญาแล้ว"/);
  assert.strictEqual(tabs.Call_Logs.length, callLogsBefore);
  await g.addCallLog({ customerId: '2', callResult: 'ติดต่อได้' });
  assert.strictEqual(cell('2', 'Customer_Status'), 'ทำสัญญาแล้ว');

  // 11. broadcast: 503 without SMTP, 400 without ids, 413 over 20MB
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const body = {
    subject: 'สวัสดี {{customerName}} {{unknown}}',
    html: `<p>เรียน {{customerName}} กรมธรรม์ {{policyNo}} หมดอายุ {{policyExpiry}} ({{insuranceType}})</p><img src="data:image/png;base64,${png}">`,
    attachments: [{ name: 'brochure.pdf', mimeType: 'application/pdf', base64: Buffer.from('%PDF-1').toString('base64') }]
  };
  delete process.env.SMTP_USER; delete process.env.IMAP_USER;
  await assert.rejects(g.broadcast({ ...body, customerIds: ['2'] }), e => e.status === 503);
  process.env.SMTP_USER = 'me@x.co'; process.env.SMTP_PASSWORD = 'abcd efgh';
  await assert.rejects(g.broadcast({ ...body, customerIds: [] }), e => e.status === 400);
  const huge = 'A'.repeat(Math.ceil(20 * 1024 * 1024 * 4 / 3) + 8);
  await assert.rejects(g.broadcast({ ...body, attachments: [{ name: 'big.bin', mimeType: 'application/octet-stream', base64: huge }], customerIds: ['2'] }), e => e.status === 413);

  // 12. broadcast: only Our Customer + Valid get mail (one mail to all Contact Emails), placeholders filled, one BROADCAST log row per recipient
  rowById('2')[HEAD.indexOf('Customer_Name')] = 'A & B';
  rowById('2')[HEAD.indexOf('Insurance_Type')] = 'ประกันสุขภาพกลุ่ม';
  rowById('2')[HEAD.indexOf('Email')] = 'hr@a.co,cc@a.co'; // แก้ในชีตตรงๆ ไม่ใช่รูปแบบมาตรฐาน ก็ยังส่งถึงทั้งสองอีเมล
  await g.addMasterData({ name: 'บริษัท ค', email: 'fail@c.co', expiry: future });
  assert.strictEqual(cell('4', 'Customer_ID'), `CUS-${year}-000044`);
  await g.contractMasterData('4', { policyNo: 'P-3', expiry: future });
  const logsBefore = tabs.Email_Logs.length;
  const appendsBefore = appendCalls;
  const result = await g.broadcast({ ...body, customerIds: ['2', '3', '4', '99'] });
  assert.strictEqual(appendCalls - appendsBefore, 1, 'Email_Logs เขียนครั้งเดียวต่อรอบ (โควตา 60 write/นาที)');
  assert.deepStrictEqual(result.sent, ['2']);
  assert.deepStrictEqual(result.failed.map(f => f.id), ['3', '4', '99']);
  assert.match(result.failed[0].error, /Our Customer/);
  assert.match(result.failed[1].error, /550/);
  assert.strictEqual(mails.length, 1);
  const mail = mails[0];
  assert.deepStrictEqual(mail.to.map(t => t.address.toLowerCase()), ['hr@a.co', 'cc@a.co']);
  assert.strictEqual(mail.from.address, 'me@x.co');
  assert.strictEqual(mail.subject, 'สวัสดี A & B {{unknown}}');
  assert.ok(mail.html.includes(`เรียน A &#38; B กรมธรรม์ P-1 หมดอายุ ${future2} (ประกันสุขภาพกลุ่ม)`), mail.html);
  assert.ok(!mail.html.includes('data:image') && /src="cid:/.test(mail.html), 'data: image -> CID');
  assert.ok(mail.attachments.some(a => a.filename === 'brochure.pdf'));
  const rows = tabs.Email_Logs.slice(logsBefore);
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(rows.map(r => [r[2], r[4], r[5], r[8]]), [['2', 'hr@a.co, cc@a.co', 'BROADCAST', 'Sent'], ['4', 'fail@c.co', 'BROADCAST', 'Failed']]);
  assert.ok(rows[0][7] && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rows[0][1]));
  assert.strictEqual(rows[0][6], 'สวัสดี A & B {{unknown}}');
  assert.match(rows[1][9], /550/);
  assert.deepStrictEqual(JSON.parse(rows[0][11]), [{ name: 'brochure.pdf', mimeType: 'application/pdf' }]);
  assert.match(g.getActivityLogs()[0].details, /สำเร็จ 1 ราย ล้มเหลว 3 ราย/);

  // 13. every write to the customer tab is a single cell (never a whole row / multi-column range)
  assert.ok(masterWrites.length > 0);
  masterWrites.forEach(r => assert.match(r, /^Master_Data![A-Z]+\d+$/));
  assert.deepStrictEqual(BIZ.map(h => cell('1', h)), BIZ.map(h => `biz-${h}`));

  // 14. saveTemplate uses valueInputOption: 'RAW' (both update and append)
  const tplOptsBefore = writeOptions.length;
  await g.saveTemplate({ id: 'TPL-01', name: 'a', subject: '=RAW_TEST', htmlContent: '<div>=1+1</div>' });
  await g.saveTemplate({ name: 'new-tpl', subject: 's', htmlContent: '<p>hi</p>' });
  const tplOpts = writeOptions.slice(tplOptsBefore).filter(o => o.tab === 'Templates');
  assert.deepStrictEqual(tplOpts.map(o => [o.op, o.valueInputOption]), [['update', 'RAW'], ['append', 'RAW']]);

  // 15. masterExcel: template + xlsx round-trip + csv BOM + date normalization
  const ExcelJS = require('exceljs');
  const mx = require('./masterExcel');

  const tplBuf = await mx.buildMasterWorkbook([], { templateOnly: true });
  const parsedTpl = await mx.parseMasterExcel(tplBuf, 'master-data-template.xlsx');
  assert.strictEqual(parsedTpl.rows.length, 1);
  assert.strictEqual(parsedTpl.rows[0].phone, '0812345678');
  assert.strictEqual(parsedTpl.rows[0].expiry, '2027-06-30');
  assert.strictEqual(parsedTpl.rows[0]._sourceRow, 3);
  assert.deepStrictEqual(parsedTpl.unknownHeaders, []);

  // Round-trip all 19 fields including leading-zero phone, multi-email, formula-like string
  const sampleExport = [{
    id: '1', customerCode: 'CUS-2025-000041', name: 'บริษัท ทดสอบ', email: 'a@x.co, b@x.co',
    phone: '0891234567', type: 'ประกันสุขภาพกลุ่ม', policy: 'POL-001', expiry: '2027-03-01',
    dataStatus: 'Valid', reviewReason: '', mailR1Status: 'Sent', mailR1Date: '2026-09-01',
    mailR2Status: 'Pending', mailR2Date: '', customerStatus: 'ทำสัญญาแล้ว',
    nextFollowup: '2026-12-25', assignedAgent: 'agent-1', notes: '=SUM(A1)', currentInsurer: 'AIA'
  }];
  const expBuf = await mx.buildMasterWorkbook(sampleExport);
  const parsedExp = await mx.parseMasterExcel(expBuf, 'export.xlsx');
  assert.strictEqual(parsedExp.rows.length, 1);
  for (const col of mx.EXPORT_COLUMNS) {
    assert.strictEqual(parsedExp.rows[0][col.field], sampleExport[0][col.field], `round-trip mismatch on ${col.field}`);
  }

  // Excel Date object, serial number, BE date, hyperlink email, uncalculated formula, unknown business header
  const wbDates = new ExcelJS.Workbook();
  const wsDates = wbDates.addWorksheet('Sheet1');
  wsDates.addRow(['Customer_Name', 'Email', 'Expiry_Date', 'Next_Followup_Date', 'Notes', 'Title']);
  wsDates.addRow(['ชื่อลูกค้า', 'อีเมล', 'วันที่สิ้นสุดความคุ้มครอง', 'วันที่ติดต่อครั้งถัดไป', 'บันทึกเพิ่มเติม', 'คำนำหน้า']);
  wsDates.addRow(['ราย 1', { text: 'link@x.co', hyperlink: 'mailto:link@x.co' }, new Date(Date.UTC(2027, 4, 15)), 46082, { formula: 'SUM(A1:A2)' }, 'คุณ']);
  wsDates.addRow(['ราย 2', 'be@x.co', '01/03/2570', '2569-12-31', { formula: '1+1', result: 2 }, 'บจก.']);
  wsDates.addRow(['', '', '', '', '', '']); // empty mapped row -> skipped
  const parsedDates = await mx.parseMasterExcel(Buffer.from(await wbDates.xlsx.writeBuffer()), 'dates.xlsx');
  assert.deepStrictEqual(parsedDates.unknownHeaders, ['Title']);
  assert.strictEqual(parsedDates.rows.length, 2);
  assert.deepStrictEqual([parsedDates.rows[0].email, parsedDates.rows[0].expiry, parsedDates.rows[0].nextFollowup, parsedDates.rows[0].notes], ['link@x.co', '2027-05-15', '2026-03-01', '']);
  assert.deepStrictEqual([parsedDates.rows[1].expiry, parsedDates.rows[1].nextFollowup, parsedDates.rows[1].notes], ['2027-03-01', '2026-12-31', '2']);

  // CSV with UTF-8 BOM, Thai Row 2 header, quoted multi-email
  const csvStr = '\uFEFFID,Customer_Name,Email,Expiry_Date\r\nลำดับ (Index),ชื่อลูกค้า,อีเมล,วันที่สิ้นสุดความคุ้มครอง\r\n,"บ. ซีเอสวี","c1@x.co, c2@x.co",15/08/2570\r\n,,,\r\n';
  const parsedCsv = await mx.parseMasterExcel(Buffer.from(csvStr, 'utf8'), 'upload.csv');
  assert.strictEqual(parsedCsv.rows.length, 1);
  assert.deepStrictEqual([parsedCsv.rows[0].name, parsedCsv.rows[0].email, parsedCsv.rows[0].expiry, parsedCsv.rows[0]._sourceRow],
    ['บ. ซีเอสวี', 'c1@x.co, c2@x.co', '2027-08-15', 3]);
  await assert.rejects(mx.parseMasterExcel(Buffer.from('abc'), 'old.xls'), e => e.status === 400);

  // 16. importMasterData: dry-run (0 writes) + apply (<=2 writes, RAW, preserves Mail_R1/R2 & T..AM, enforces all invariants)
  const importRows = [
    // Update by ID (row 1 is contracted): keeps ทำสัญญาแล้ว when unchanged, updates notes & formula text, NEVER overwrites Mail_R1_Status!
    { _sourceRow: 3, _presentFields: ['id', 'notes', 'customerStatus', 'mailR1Status'], id: '1', notes: '=1+1', customerStatus: 'ทำสัญญาแล้ว', mailR1Status: 'HACKED' },
    // Update by Customer_ID (case-insensitive) with 0 changes -> unchanged
    { _sourceRow: 4, _presentFields: ['customerCode', 'notes'], customerCode: `cus-${year}-000042`, notes: 'n2' },
    // Update existing non-contracted row 3 attempting to set ทำสัญญาแล้ว -> ERROR
    { _sourceRow: 5, _presentFields: ['id', 'customerStatus'], id: '3', customerStatus: 'ทำสัญญาแล้ว' },
    // Create valid new row (client id/customerCode ignored; allocated sequentially)
    { _sourceRow: 6, _presentFields: ['id', 'customerCode', 'name', 'email', 'expiry', 'customerStatus'], id: '9999', customerCode: 'FAKE-1', name: 'ใหม่ 1', email: ' NEW1@imp.co ', expiry: future, customerStatus: 'ทำข้อเสนอ' },
    // Create duplicate email within same import file -> ERROR (must NOT consume ID/Customer_ID)
    { _sourceRow: 7, _presentFields: ['name', 'email', 'expiry'], name: 'ซ้ำในไฟล์', email: 'new1@imp.co', expiry: future },
    // Create duplicate email vs existing Master_Data -> ERROR
    { _sourceRow: 8, _presentFields: ['name', 'email', 'expiry'], name: 'ซ้ำในชีต', email: 'OLD@z.co', expiry: future },
    // Create empty email -> ERROR
    { _sourceRow: 9, _presentFields: ['name', 'email'], name: 'ไม่มีเมล', email: ' , ' },
    // Create attempting ทำสัญญาแล้ว -> ERROR
    { _sourceRow: 10, _presentFields: ['name', 'email', 'customerStatus'], name: 'ห้ามทำสัญญา', email: 'nope@imp.co', customerStatus: 'ทำสัญญาแล้ว' },
    // Create with invalid calendar date -> allowed, auto-flagged ข้อมูลไม่ครบ with Review_Reason
    { _sourceRow: 11, _presentFields: ['name', 'email', 'expiry'], name: 'วันผิด', email: 'new2@imp.co', expiry: '2026-02-31' },
    // Duplicate match of ID 1 in same import file -> ERROR
    { _sourceRow: 12, _presentFields: ['id', 'notes'], id: '1', notes: 'dup' }
  ];

  const appendsBeforeDry = appendCalls;
  const writesBeforeDry = masterWrites.length;
  const dryRes = await g.importMasterData(importRows, { dryRun: true, actor: 'Tester' });
  assert.strictEqual(dryRes.dryRun, true);
  assert.strictEqual(appendCalls, appendsBeforeDry, 'dryRun must not append');
  assert.strictEqual(masterWrites.length, writesBeforeDry, 'dryRun must not write');
  assert.deepStrictEqual(dryRes.summary, { total: 10, create: 2, update: 1, unchanged: 1, error: 6 });
  assert.strictEqual(dryRes.errors.length, 6);
  assert.match(dryRes.errors[0].reason, /ปุ่ม "ทำสัญญาแล้ว"/);
  assert.match(dryRes.errors[1].reason, /ซ้ำกับ ไฟล์นำเข้าแถว 6/);
  assert.match(dryRes.errors[2].reason, /ซ้ำกับ Master Data \(ID 1\)/);
  assert.match(dryRes.errors[3].reason, /กรุณาระบุอีเมล/);
  assert.match(dryRes.errors[4].reason, /ปุ่ม "ทำสัญญาแล้ว"/);
  assert.match(dryRes.errors[5].reason, /รายการซ้ำกันในไฟล์นำเข้า/);

  // Apply import (dryRun: false)
  const optsBeforeImp = writeOptions.length;
  const mailR1Before = cell('1', 'Mail_R1_Status');
  const applyRes = await g.importMasterData(importRows, { dryRun: false, actor: 'Tester' });
  assert.strictEqual(applyRes.dryRun, false);
  assert.deepStrictEqual(applyRes.summary, dryRes.summary);

  const impOpts = writeOptions.slice(optsBeforeImp).filter(o => o.tab === M);
  assert.deepStrictEqual(impOpts.map(o => [o.op, o.valueInputOption]), [['append', 'RAW'], ['batchUpdate', 'RAW']]);

  // Verify updated row 1: notes changed, Mail_R1_Status & Customer_Status & business cols T..AM intact
  assert.strictEqual(cell('1', 'Notes'), '=1+1');
  assert.strictEqual(cell('1', 'Mail_R1_Status'), mailR1Before);
  assert.strictEqual(cell('1', 'Customer_Status'), 'ทำสัญญาแล้ว');
  assert.deepStrictEqual(BIZ.map(h => cell('1', h)), BIZ.map(h => `biz-${h}`));

  // Verify created rows 5 & 6: sequential ID & Customer_ID (errored rows didn't waste numbers), business cols blank
  assert.deepStrictEqual(cells('5', 'Customer_ID', 'Customer_Name', 'Email', 'Data_Status', 'Customer_Status'),
    [`CUS-${year}-000045`, 'ใหม่ 1', 'NEW1@imp.co', 'Valid', 'ทำข้อเสนอ']);
  assert.deepStrictEqual(BIZ.map(h => cell('5', h)), BIZ.map(() => ''));
  assert.deepStrictEqual(cells('6', 'Customer_ID', 'Email', 'Data_Status', 'Review_Reason'),
    [`CUS-${year}-000046`, 'new2@imp.co', 'ข้อมูลไม่ครบ', 'รูปแบบวันหมดอายุไม่ถูกต้อง']);
  assert.strictEqual(g.getActivityLogs()[0].action, 'MASTER_DATA_IMPORT');
  assert.strictEqual(g.getActivityLogs()[0].user, 'Tester');

  // Re-verify single-cell invariant across ALL Master_Data writes including import
  masterWrites.forEach(r => assert.match(r, /^Master_Data![A-Z]+\d+$/));

  console.log('googleSheets.check: all passed');
})().catch(e => { console.error(e); process.exit(1); });
