
// ===== A2: multi-email / header row (inbound) =====
const results2 = [];
const t2 = (label, fn) => { try { fn(); results2.push('PASS ' + label); } catch (e) { results2.push('FAIL ' + label + ' :: ' + e.message); } };
t2('9 sender = 2nd address of multi-email customer (case-insensitive) → that customer', () => {
  const [r] = route([mail('hr@d.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'forward'); assert.equal(String(r.json.customer_id), '7'); assert.equal(r.json.forward_to, 'life@ins.com');
});
t2('9b sender = 1st address too', () => {
  const [r] = route([mail('BOSS@d.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(String(r.json.customer_id), '7');
});
t2('9c sender in 2 customers → lowest ID (4, listed after 5)', () => {
  const [r] = route([mail('shared@e.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(String(r.json.customer_id), '4'); assert.equal(r.json.forward_to, 'life@ins.com');
});
t2('9d Thai header row (ID not integer) is not a customer → Needs Review', () => {
  const [r] = route([mail('thaihdr@x.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'review'); assert.equal(r.json.customer_id, '');
});
const reforward2 = (logs2, logId) => run('Build Re-forward', {
  'Re-forward Config': [{ test_forward_email: '', template_name_forward: 'ส่งต่อบริษัทประกัน' }],
  'Webhook: Re-forward': [{ body: { action: 're-forward', logId, attachments: [] } }],
  'Read config (Re-forward)': config, 'Read Email_Logs (Re-forward)': logs2, 'Read Templates (Re-forward)': tpl, 'Read Master_Data (Re-forward)': master
});
t2('10 Re-forward by email: 2nd address of multi-email row → ID 7 route', () => {
  const [r] = reforward2([{ Log_ID: 'IN3', Customer_ID: '', Customer_Name: 'x', Recipient_Email: 'HR@d.com', Attachments: '[]' }], 'IN3');
  assert.equal(r.json.forward_to, 'life@ins.com'); assert.ok(r.json.forward_html.includes('Group Life'));
});
t2('10b Re-forward by email shared → lowest ID 4 (Group Life), not 5 (อัคคีภัย→default)', () => {
  const [r] = reforward2([{ Log_ID: 'IN4', Customer_ID: '', Customer_Name: 'x', Recipient_Email: 'shared@e.com', Attachments: '[]' }], 'IN4');
  assert.equal(r.json.forward_to, 'life@ins.com');
});
t2('10c Re-forward by Customer_ID: numeric cell 7 vs log "7"', () => {
  const [r] = reforward2([{ Log_ID: 'IN5', Customer_ID: '7', Customer_Name: 'x', Recipient_Email: 'nobody@z.com', Attachments: '[]' }], 'IN5');
  assert.equal(r.json.forward_to, 'life@ins.com');
});
t2('10d Re-forward: Thai header row never matched by email', () => {
  const [r] = reforward2([{ Log_ID: 'IN6', Customer_ID: '', Customer_Name: 'x', Recipient_Email: 'thaihdr@x.com', Attachments: '[]' }], 'IN6');
  assert.equal(r.json.forward_to, 'default@ins.com');
});

// ===== A2: outbound filter =====
const wo = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const FILTER = '3. Filter due_date_to (3 Months) & Unsent';
const filterCode = wo.nodes.find(n => n.name === FILTER).parameters.jsCode;
function filter(rows, r1 = 180, r2 = 90) {
  const items = rows.map((json, i) => ({ json: { row_number: i + 2, ...json } }));
  const $ = n => { if (n !== 'Load Settings') throw new Error('no node ' + n); return { first: () => ({ json: { r1_days: r1, r2_days: r2 } }) }; };
  return new Function('$', '$input', filterCode)($, { all: () => items });
}
const [ty, tm, td] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).split('-').map(Number);
const inDays = n => { const d = new Date(Date.UTC(ty, tm - 1, td + n)); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear() + 543}`; };
const R1D = inDays(150), R2D = inDays(60);
const base = { Customer_Name: 'C', Email: 'a@x.com', Data_Status: 'Valid', Customer_Status: 'ขอข้อมูล ยังไม่ได้จองงาน', Mail_R1_Status: '', Mail_R2_Status: '' };
const sent = rows => filter(rows).map(r => `${r.json.ID}:${r.json.mail_round}`);
t2('11 Thai header row / blank / 0 / negative / decimal ID skipped', () => {
  assert.deepEqual(sent([{ ...base, ID: 'ลำดับ (Index)', Expiry_Date: R1D }, { ...base, ID: '', Expiry_Date: R1D }, { ...base, ID: '0', Expiry_Date: R1D }, { ...base, ID: '-3', Expiry_Date: R1D }, { ...base, ID: '2.5', Expiry_Date: R1D }]), []);
});
t2('12 handled rounds not resent (Failed is retried)', () => {
  assert.deepEqual(sent([
    { ...base, ID: 1, Expiry_Date: R1D, Mail_R1_Status: 'Sent 2' },
    { ...base, ID: 2, Expiry_Date: R2D, Mail_R2_Status: 'อีเมลตีกลับ ไม่มีผู้รับนี้' },
    { ...base, ID: 3, Expiry_Date: R2D, Mail_R2_Status: 'Skipped' },
    { ...base, ID: 4, Expiry_Date: R1D, Mail_R1_Status: 'sent' },
    { ...base, ID: 5, Expiry_Date: R1D, Mail_R1_Status: 'Failed' }
  ]), ['5:R1']);
});
t2('13 Pending / empty / whitespace / missing → sent', () => {
  assert.deepEqual(sent([
    { ...base, ID: 1, Expiry_Date: R1D, Mail_R1_Status: 'Pending' },
    { ...base, ID: 2, Expiry_Date: R2D, Mail_R2_Status: '' },
    { ...base, ID: 3, Expiry_Date: R2D, Mail_R2_Status: '  ', Mail_R1_Status: 'Sent' },
    { ...base, ID: '4', Expiry_Date: R1D, Mail_R1_Status: undefined }
  ]), ['1:R1', '2:R2', '3:R2', '4:R1']);
});
t2('14 ไม่ทำสัญญา stops R1 and R2; ทำสัญญาแล้ว still sends; legacy ปิดงาน/ไม่สนใจ kept', () => {
  assert.deepEqual(sent([
    { ...base, ID: 1, Expiry_Date: R1D, Customer_Status: 'ไม่ทำสัญญา' },
    { ...base, ID: 2, Expiry_Date: R2D, Customer_Status: 'ไม่ทำสัญญา' },
    { ...base, ID: 3, Expiry_Date: R2D, Customer_Status: 'ทำสัญญาแล้ว' },
    { ...base, ID: 4, Expiry_Date: R1D, Customer_Status: 'ไม่ติดต่อ / ปิดงาน' },
    { ...base, ID: 5, Expiry_Date: R2D, Customer_Status: 'ยังไม่สนใจ' },
    { ...base, ID: 6, Expiry_Date: R1D, Customer_Status: 'ยังไม่สนใจ' },
    { ...base, ID: 7, Expiry_Date: R1D, Customer_Status: '' }
  ]), ['3:R2', '6:R1', '7:R1']);
});
t2('15 multi-email → one item, normalized "a, b"; any invalid → skip row', () => {
  const out = filter([
    { ...base, ID: 1, Expiry_Date: R1D, Email: ' a@x.com ,B@y.co.th,' },
    { ...base, ID: 2, Expiry_Date: R1D, Email: 'a@x.com, bad email@y.com' },
    { ...base, ID: 3, Expiry_Date: R1D, Email: 'a@x.com; b@y.com' },
    { ...base, ID: 4, Expiry_Date: R1D, Email: 'a@x.com, nope' },
    { ...base, ID: 5, Expiry_Date: R1D, Email: '' }
  ]);
  assert.equal(out.length, 1); assert.equal(out[0].json.resolved_email, 'a@x.com, B@y.co.th'); assert.equal(out[0].json.customer_id, '1');
});
t2('15b Build Mail Template send_to = full list (one mail to both)', () => {
  const [rec] = filter([{ ...base, ID: 9, Expiry_Date: R2D, Email: 'a@x.com, b@y.com' }]);
  const tplCode = wo.nodes.find(n => n.name === '4.1-4.2 Build Mail Template').parameters.jsCode;
  const $ = n => ({
    'Global Config': { first: () => ({ json: { test_recipient_email: '' } }) },
    'Pick Templates': { first: () => ({ json: { R2: { subject: 'S {{customerName}}', html: '<p>{{policyNo}}</p>' } } }) },
    'Collect Attachments': { first: () => ({ json: { attachment_names: '' }, binary: {} }) }
  })[n];
  const out = new Function('$', '$input', tplCode)($, { item: rec });
  assert.equal(out.json.send_to, 'a@x.com, b@y.com'); assert.equal(out.json.mail_round, 'R2');
});
t2('16 window/expiry logic unchanged (no expiry / past / >R1 / Data_Status)', () => {
  assert.deepEqual(sent([
    { ...base, ID: 1, Expiry_Date: '' }, { ...base, ID: 2, Expiry_Date: inDays(-1) }, { ...base, ID: 3, Expiry_Date: inDays(200) },
    { ...base, ID: 4, Expiry_Date: inDays(180) }, { ...base, ID: 5, Expiry_Date: inDays(90) }, { ...base, ID: 6, Expiry_Date: inDays(91) },
    { ...base, ID: 7, Expiry_Date: R1D, Data_Status: 'ข้อมูลไม่ครบ' }, { ...base, ID: 8, Expiry_Date: R1D, Data_Status: 'Invalid' }
  ]), ['4:R1', '5:R2', '6:R1']);
});
t2('17 update nodes match on ID and write only Mail_R* + ID', () => {
  const gc = wo.nodes.find(n => n.name === 'Global Config').parameters.values.string;
  assert.equal(gc.find(x => x.name === 'sheet_name')?.value, 'Master_Data');
  for (const name of ['4.3.T Record Success (Service Account)', '4.3.F Record Failure (Service Account)']) {
    const p = wo.nodes.find(n => n.name === name).parameters;
    assert.deepEqual(p.columns.matchingColumns, ['ID']);
    assert.deepEqual(Object.keys(p.columns.value).sort(), ['ID', 'Mail_R1_Date', 'Mail_R1_Status', 'Mail_R2_Date', 'Mail_R2_Status']);
    assert.equal(p.sheetName.value, "={{ $('Global Config').first().json.sheet_name }}");
  }
});
console.log('--- A2 ---\n' + results2.join('\n'));
if (results2.some(r => r.startsWith('FAIL'))) process.exit(1);
