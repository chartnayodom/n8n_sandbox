// Self-check: no fabricated values are written to the sheet. Run: node googleSheets.check.js
// Uses an in-memory fake of googleapis + fetch, never touches the real spreadsheet.
const assert = require('assert');

process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'check@test.iam.gserviceaccount.com';
process.env.GOOGLE_PRIVATE_KEY = 'fake';
process.env.SPREADSHEET_ID = 'fake-sheet';

const tabs = { Master_Data: [], Email_Logs: [], Templates: [], config: [], Call_Logs: [] };
const tabOf = range => range.split('!')[0];
const rowOf = range => Number(range.match(/![A-Z]+(\d+)/)[1]);
const colOf = range => range.match(/!([A-Z])/)[1].charCodeAt(0) - 65;
// เขียนเฉพาะคอลัมน์ตามช่วง (เหมือนชีตจริง) เพื่อพิสูจน์ว่าไม่ทับเซลล์อื่นในแถว
const write = (range, vals) => {
  const rows = tabs[tabOf(range)];
  const row = (rows[rowOf(range) - 2] ||= []);
  vals[0].forEach((v, i) => { row[colOf(range) + i] = v; });
};
let appendCalls = 0;
const values = {
  get: async ({ range }) => ({ data: { values: tabs[tabOf(range)].map(r => [...r]) } }),
  append: async ({ range, requestBody }) => { appendCalls++; tabs[tabOf(range)].push(...requestBody.values); },
  update: async ({ range, requestBody }) => write(range, requestBody.values),
  batchUpdate: async ({ requestBody }) => requestBody.data.forEach(d => write(d.range, d.values)),
  clear: async ({ range }) => { tabs[tabOf(range)][rowOf(range) - 2] = []; }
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

(async () => {
  // 1. add with only name+email -> no fabricated values; missing expiry is flagged as ข้อมูลไม่ครบ with a reason
  await g.addMasterData({ name: 'บริษัท ก', email: 'hr@a.co' });
  assert.deepStrictEqual(tabs.Master_Data[0], ['1', 'บริษัท ก', 'hr@a.co', '', '', '', '', 'ข้อมูลไม่ครบ', 'ไม่มีวันหมดอายุ', ...Array(9).fill('')]); // A:R (R = Current_Insurer)

  // 2. duplicate email rejected on add (case-insensitive) and via quick-whitelist
  await assert.rejects(g.addMasterData({ name: 'x', email: 'HR@a.co' }), /มีอยู่แล้ว/);
  await assert.rejects(g.quickWhitelistSender('hr@a.co', ''), /มีอยู่แล้ว/);

  // 3. quick-whitelist writes only email + note; no guessed name/type/expiry -> flagged ข้อมูลไม่ครบ
  await g.quickWhitelistSender('hr@b.co', '');
  const b = tabs.Master_Data[1];
  assert.strictEqual(b[1], ''); assert.strictEqual(b[4], ''); assert.strictEqual(b[6], ''); assert.strictEqual(b[7], 'ข้อมูลไม่ครบ');

  // 4. edit round-trip keeps blank cells blank (no read-side defaults leaking back)
  await g.updateMasterData('1', { notes: 'n' });
  assert.deepStrictEqual(tabs.Master_Data[0].slice(7, 16), ['ข้อมูลไม่ครบ', 'ไม่มีวันหมดอายุ', ...Array(7).fill('')]);
  await assert.rejects(g.updateMasterData('1', { email: 'hr@b.co' }), /มีอยู่แล้ว/);
  await g.updateMasterData('1', { email: 'HR@A.co' }); // own email, different case -> allowed

  // 4.1 Current_Insurer (R) round-trips and is kept when another field is edited
  await g.updateMasterData('1', { currentInsurer: 'XYZ' });
  await g.updateMasterData('1', { notes: 'n2' });
  assert.strictEqual(tabs.Master_Data[0][17], 'XYZ');
  assert.strictEqual((await g.getMasterData())[0].currentInsurer, 'XYZ');

  // 5. re-forward: no webhook URL / failing webhook -> error and NO log row; ok webhook -> one row, blank Message_ID
  tabs.Email_Logs.push(['LOG-1', 't', '1', 'บริษัท ก', 'hr@a.co', 'R1', 'subj', '<m>', 'Sent', '']);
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

  // 8. contract: validates input, writes only F, G:I, J:M, N:O (P assignedAgent, R currentInsurer untouched)
  const bkk = d => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const future = bkk(new Date(Date.now() + 400 * 864e5));
  await assert.rejects(g.contractMasterData('1', { policyNo: ' ', expiry: future }), /Policy No/);
  await assert.rejects(g.contractMasterData('1', { policyNo: 'P-1', expiry: bkk(new Date()) }), /อนาคต/);
  await assert.rejects(g.contractMasterData('1', { policyNo: 'P-1', expiry: '2020-01-01' }), /อนาคต/);
  await assert.rejects(g.contractMasterData('1', { policyNo: 'P-1', expiry: '01/01/2030' }), /ให้ถูกต้อง/);
  tabs.Master_Data[0][15] = 'agent-x';
  tabs.Master_Data[0][9] = 'Sent';
  const contracted = await g.contractMasterData('1', { policyNo: 'P-1', expiry: future });
  assert.deepStrictEqual(tabs.Master_Data[0].slice(5, 18), ['P-1', future, 'Valid', '', 'Pending', '', 'Pending', '', 'ทำสัญญาแล้ว', '', 'agent-x', 'n2', 'XYZ']);
  assert.strictEqual(contracted.item.customerStatus, 'ทำสัญญาแล้ว');

  // 9. renew keeps ทำสัญญาแล้ว (still resets R1/R2); non-contracted customer -> รอดำเนินการ
  tabs.Master_Data[0][9] = 'Sent';
  const future2 = bkk(new Date(Date.now() + 800 * 864e5));
  await g.renewMasterData('1', future2);
  assert.deepStrictEqual(tabs.Master_Data[0].slice(6, 15), [future2, 'Valid', '', 'Pending', '', 'Pending', '', 'ทำสัญญาแล้ว', '']);
  tabs.Master_Data[1][13] = 'นัดหมายติดตาม';
  await g.renewMasterData('2', future2);
  assert.strictEqual(tabs.Master_Data[1][13], 'รอดำเนินการ');

  // 10. ทำสัญญาแล้ว cannot be set through call logs or PUT; call log without status keeps it
  await assert.rejects(g.addCallLog({ customerId: '2', callResult: 'ติดต่อได้', customerStatus: 'ทำสัญญาแล้ว' }), /ปุ่ม "ทำสัญญาแล้ว"/);
  await assert.rejects(g.updateMasterData('2', { customerStatus: 'ทำสัญญาแล้ว' }), /ปุ่ม "ทำสัญญาแล้ว"/);
  assert.strictEqual(tabs.Call_Logs.length, 0);
  await g.addCallLog({ customerId: '1', callResult: 'ติดต่อได้' });
  assert.strictEqual(tabs.Master_Data[0][13], 'ทำสัญญาแล้ว');

  // 11. broadcast: 503 without SMTP, 400 without ids, 413 over 20MB
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const body = {
    subject: 'สวัสดี {{customerName}} {{unknown}}',
    html: `<p>เรียน {{customerName}} กรมธรรม์ {{policyNo}} หมดอายุ {{policyExpiry}} ({{insuranceType}})</p><img src="data:image/png;base64,${png}">`,
    attachments: [{ name: 'brochure.pdf', mimeType: 'application/pdf', base64: Buffer.from('%PDF-1').toString('base64') }]
  };
  delete process.env.SMTP_USER; delete process.env.IMAP_USER;
  await assert.rejects(g.broadcast({ ...body, customerIds: ['1'] }), e => e.status === 503);
  process.env.SMTP_USER = 'me@x.co'; process.env.SMTP_PASSWORD = 'abcd efgh';
  await assert.rejects(g.broadcast({ ...body, customerIds: [] }), e => e.status === 400);
  const huge = 'A'.repeat(Math.ceil(20 * 1024 * 1024 * 4 / 3) + 8);
  await assert.rejects(g.broadcast({ ...body, attachments: [{ name: 'big.bin', mimeType: 'application/octet-stream', base64: huge }], customerIds: ['1'] }), e => e.status === 413);

  // 12. broadcast: only Our Customer + Valid get mail, placeholders filled, one BROADCAST log row per recipient
  tabs.Master_Data[0][1] = 'A & B'; tabs.Master_Data[0][4] = 'ประกันสุขภาพกลุ่ม';
  await g.addMasterData({ name: 'บริษัท ค', email: 'fail@c.co', expiry: future });
  await g.contractMasterData('3', { policyNo: 'P-3', expiry: future });
  const logsBefore = tabs.Email_Logs.length;
  const appendsBefore = appendCalls;
  const result = await g.broadcast({ ...body, customerIds: ['1', '2', '3', '99'] });
  assert.strictEqual(appendCalls - appendsBefore, 1, 'Email_Logs เขียนครั้งเดียวต่อรอบ (โควตา 60 write/นาที)');
  assert.deepStrictEqual(result.sent, ['1']);
  assert.deepStrictEqual(result.failed.map(f => f.id), ['2', '3', '99']);
  assert.match(result.failed[0].error, /Our Customer/);
  assert.match(result.failed[1].error, /550/);
  assert.strictEqual(mails.length, 1);
  const mail = mails[0];
  assert.strictEqual(mail.to[0].address.toLowerCase(), 'hr@a.co');
  assert.strictEqual(mail.from.address, 'me@x.co');
  assert.strictEqual(mail.subject, 'สวัสดี A & B {{unknown}}');
  assert.ok(mail.html.includes(`เรียน A &#38; B กรมธรรม์ P-1 หมดอายุ ${future2} (ประกันสุขภาพกลุ่ม)`), mail.html);
  assert.ok(!mail.html.includes('data:image') && /src="cid:/.test(mail.html), 'data: image -> CID');
  assert.ok(mail.attachments.some(a => a.filename === 'brochure.pdf'));
  const rows = tabs.Email_Logs.slice(logsBefore);
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(rows.map(r => [r[2], r[5], r[8]]), [['1', 'BROADCAST', 'Sent'], ['3', 'BROADCAST', 'Failed']]);
  assert.ok(rows[0][7] && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rows[0][1]));
  assert.strictEqual(rows[0][6], 'สวัสดี A & B {{unknown}}');
  assert.match(rows[1][9], /550/);
  assert.deepStrictEqual(JSON.parse(rows[0][11]), [{ name: 'brochure.pdf', mimeType: 'application/pdf' }]);
  assert.match(g.getActivityLogs()[0].details, /สำเร็จ 1 ราย ล้มเหลว 3 ราย/);

  console.log('googleSheets.check: all passed');
})().catch(e => { console.error(e); process.exit(1); });
