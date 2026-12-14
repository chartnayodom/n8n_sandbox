// รัน jsCode ของ Route Inbound Mail / Build Re-forward จากไฟล์ workflow กับข้อมูลจำลอง
const fs = require('fs');
const assert = require('assert');
const w = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const code = name => w.nodes.find(n => n.name === name).parameters.jsCode;

function run(name, data) {
  const $ = n => {
    if (!(n in data)) throw new Error('no node data: ' + n);
    const items = data[n].map(x => (x.json ? x : { json: x }));
    return { all: () => items, first: () => items[0] };
  };
  return new Function('$', 'Buffer', code(name))($, Buffer);
}

const pngB64 = Buffer.from('fake-png-signature-logo-bytes-123').toString('base64');
const pngBytes = Buffer.from(pngB64, 'base64').length;
const pdf = { mimeType: 'application/pdf', fileName: 'claim.pdf', data: 'filesystem', id: 'filesystem-v2:x', bytes: 5000 };
const inlinePng = { mimeType: 'image/png', fileName: 'image001.png', data: 'filesystem', id: 'filesystem-v2:y', bytes: pngBytes };
const inlinePngMem = { mimeType: 'image/png', data: pngB64 }; // โหมด in-memory ไม่มี bytes

const config = [
  { Category: 'SYSTEM', Key: 'insurance_email', Value: 'default@ins.com' },
  { Category: 'SYSTEM', Key: 'auto_forward', Value: 'TRUE' },
  { Category: 'SYSTEM', Key: 'subject_prefixes', Value: '[claim]' },
  { Category: 'SYSTEM', Key: 'review_alert_email', Value: 'alert@us.com' },
  { Category: ' forward_route ', Key: '  ประกันสุขภาพกลุ่ม ', Value: ' A@health.com ,b@health.com, ' },
  { Category: 'FORWARD_ROUTE', Key: 'Group Life', Value: 'life@ins.com' }
];
const master = [
  { ID: '1', Customer_Name: 'บริษัท ก', Email: 'hr@a.com', Insurance_Type: 'ประกันสุขภาพกลุ่ม' },
  { ID: '2', Customer_Name: 'บริษัท ข', Email: 'hr@b.com', Insurance_Type: 'ประกันอัคคีภัย' },
  { ID: '3', Customer_Name: 'บริษัท ค', Email: 'hr@c.com', Insurance_Type: 'group life' },
  { ID: 'ลำดับ (Index)', Customer_Name: 'ชื่อลูกค้า', Email: 'thaihdr@x.com', Insurance_Type: 'Group Life' }, // แถวหัวไทย (ใส่อีเมลไว้เพื่อพิสูจน์ว่าถูกข้าม)
  { ID: 7, Customer_Name: 'บริษัท ง', Email: 'Boss@D.com, Hr@D.com', Insurance_Type: 'Group Life' },
  { ID: '5', Customer_Name: 'บริษัท จ', Email: 'shared@e.com', Insurance_Type: 'ประกันอัคคีภัย' },
  { ID: '4', Customer_Name: 'บริษัท ฉ', Email: 'x@f.com, SHARED@e.com', Insurance_Type: 'Group Life' }
];
const logs = [
  { Log_ID: 'L1', Message_ID: '<r1-msg@us>', Mail_Round: 'R1' },
  { Log_ID: 'L2', Message_ID: '<bc-msg@us>', Mail_Round: 'BROADCAST' }
];
const mail = (from, extra, binary) => ({ json: { from: { value: [{ address: from, name: 'HR' }], text: from }, subject: 'Re: แจ้งเตือน', messageId: '<in-' + Math.random() + '@c>', html: '<p>hi</p>', ...extra }, binary });

function route(mails, { gc = {}, cfg = config } = {}) {
  return run('Route Inbound Mail', {
    'Global Config': [{ sender_email: 'us@us.com', ignore_senders: 'us@us.com', test_forward_email: '', ...gc }],
    'Read config': cfg, 'Read Master_Data': master, 'Read Email_Logs': logs,
    'Listener: IMAP Email Trigger': mails
  });
}
const results = [];
const t = (label, fn) => { try { fn(); results.push('PASS ' + label); } catch (e) { results.push('FAIL ' + label + ' :: ' + e.message); } };
const sigHtml = `<p>regards</p><img src="data:image/png;base64,${pngB64}"><img src="data:image/png;base64,${pngB64}">`;

t('1 reply + PDF + routed type (trim/case, comma list)', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'forward'); assert.equal(r.json.forward_to, 'a@health.com, b@health.com');
  assert.ok(r.json.forward_to.includes('b@health.com'));
  results.push('   forward_to=' + JSON.stringify(r.json.forward_to));
});
t('1b case-insensitive type match "group life" → Group Life route', () => {
  const [r] = route([mail('hr@c.com', { references: '<x@y> <r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'forward'); assert.equal(r.json.forward_to, 'life@ins.com');
});
t('2 reply with no attachment → Needs Review ไม่มีไฟล์แนบ', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' }, undefined)]);
  assert.equal(r.json.route, 'review'); assert.equal(r.json.log_status, 'Needs Review'); assert.equal(r.json.reason, 'ไม่มีไฟล์แนบ');
  assert.equal(r.json.review_alert_email, 'alert@us.com'); assert.equal(r.json.log_round, 'Needs Review (อีเมลขาเข้า)');
});
t('3 only inline signature image (filesystem mode, bytes) → Needs Review', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>', html: sigHtml }, { attachment_0: inlinePng })]);
  assert.equal(r.json.route, 'review'); assert.equal(r.json.reason, 'ไม่มีไฟล์แนบ');
});
t('3b only inline image (in-memory mode, no bytes) → Needs Review', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>', html: sigHtml }, { attachment_0: inlinePngMem })]);
  assert.equal(r.json.reason, 'ไม่มีไฟล์แนบ');
});
t('3c inline image + PDF → forward', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>', html: sigHtml }, { attachment_0: inlinePng, attachment_1: pdf })]);
  assert.equal(r.json.route, 'forward');
});
t('3d image attached (not in html) → counts as real attachment → forward', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: inlinePng })]);
  assert.equal(r.json.route, 'forward');
});
t('4 type without route → insurance_email', () => {
  const [r] = route([mail('hr@b.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'forward'); assert.equal(r.json.forward_to, 'default@ins.com');
});
t('4b test_forward_email overrides route', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })], { gc: { test_forward_email: 'tester@us.com' } });
  assert.equal(r.json.forward_to, 'tester@us.com'); assert.ok(r.json.forward_subject.startsWith('[TEST] '));
});
t('5 reply to BROADCAST Message_ID → not a reply → Needs Review (no prefix)', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<bc-msg@us>' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'review'); assert.ok(r.json.reason.includes('ไม่ใช่การตอบกลับ'), r.json.reason);
});
t('5b BROADCAST reply but subject has prefix → forward via prefix', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<bc-msg@us>', subject: '[Claim] เคลม' }, { attachment_0: pdf })]);
  assert.equal(r.json.route, 'forward');
});
const cfgOff = config.map(c => (c.Key === 'auto_forward' ? { ...c, Value: 'FALSE' } : c));
t('6 auto_forward off + no attachment → Needs Review', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' })], { cfg: cfgOff });
  assert.equal(r.json.log_status, 'Needs Review'); assert.equal(r.json.reason, 'ไม่มีไฟล์แนบ');
});
t('6b auto_forward off + attachment → Pending', () => {
  const [r] = route([mail('hr@a.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })], { cfg: cfgOff });
  assert.equal(r.json.route, 'hold'); assert.equal(r.json.log_status, 'Pending');
});
t('7 sender = route email → ignored', () => {
  assert.equal(route([mail('life@ins.com', { inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]).length, 0);
});
t('7b already-logged message id (incl. broadcast) → ignored', () => {
  assert.equal(route([mail('hr@a.com', { messageId: '<bc-msg@us>', inReplyTo: '<r1-msg@us>' }, { attachment_0: pdf })]).length, 0);
});

// --- Build Re-forward ---
const tpl = [{ Template_Name: 'ส่งต่อบริษัทประกัน', Subject: 'Fwd {{customerName}}', HTML_Content: '<p>{{insuranceType}}</p>', Status: 'Active' }];
const reLogs = [
  { Log_ID: 'IN1', Customer_ID: '1', Customer_Name: 'บริษัท ก', Recipient_Email: 'hr@a.com', Subject: 's', Attachments: '[]', Original_Body: '<p>x</p>' },
  { Log_ID: 'IN2', Customer_ID: '', Customer_Name: 'บริษัท ข', Recipient_Email: 'HR@b.com', Subject: 's', Attachments: '[]' }
];
const reforward = (logId, test = '') => run('Build Re-forward', {
  'Re-forward Config': [{ sender_email: 'us@us.com', test_forward_email: test, template_name_forward: 'ส่งต่อบริษัทประกัน' }],
  'Webhook: Re-forward': [{ body: { action: 're-forward', logId, attachments: [{ name: 'a.pdf', mimeType: 'application/pdf', data: 'QQ==' }] } }],
  'Read config (Re-forward)': config, 'Read Email_Logs (Re-forward)': reLogs, 'Read Templates (Re-forward)': tpl, 'Read Master_Data (Re-forward)': master
});
t('8 Re-forward with route', () => {
  const [r] = reforward('IN1'); assert.equal(r.json.forward_to, 'a@health.com, b@health.com');
  assert.equal(r.json.attach_names, 'attachment_0');
});
t('8b Re-forward no route (lookup by email) → insurance_email', () => {
  const [r] = reforward('IN2'); assert.equal(r.json.forward_to, 'default@ins.com');
});
t('8c Re-forward test override', () => {
  const [r] = reforward('IN1', 'tester@us.com'); assert.equal(r.json.forward_to, 'tester@us.com');
});
t('8d Re-forward no destination → throws', () => {
  assert.throws(() => run('Build Re-forward', {
    'Re-forward Config': [{ test_forward_email: '', template_name_forward: 'ส่งต่อบริษัทประกัน' }],
    'Webhook: Re-forward': [{ body: { action: 're-forward', logId: 'IN2', attachments: [] } }],
    'Read config (Re-forward)': [], 'Read Email_Logs (Re-forward)': reLogs, 'Read Templates (Re-forward)': tpl, 'Read Master_Data (Re-forward)': master
  }), /insurance_email/);
});

console.log(results.join('\n'));
if (results.some(r => r.startsWith('FAIL'))) process.exitCode = 1;
eval(fs.readFileSync(__dirname + '/a2_test_extra.js', 'utf8'));
