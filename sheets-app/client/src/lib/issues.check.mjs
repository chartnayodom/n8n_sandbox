import assert from 'node:assert/strict';
import {
  toIsoDate,
  bangkokTodayIso,
  diffIsoDays,
  DUE_ORDER,
  classifyCallQueue
} from './customers.js';
import {
  DEFAULT_SIMPLE,
  buildHtmlFromSimple,
  extractSimpleFromHtml,
  extractBestEffortFromHtml
} from './templateHtml.js';
import {
  filterRowsByColumns,
  collectColumnOptions
} from './tableFilter.js';
import {
  SENT_CATEGORIES,
  SENT_CATEGORY_LABELS,
  sentCategoryLabel,
  classifySentEmail,
  isSentFailed,
  getSentEmails,
  countSentEmails
} from './sentEmails.js';

// ==========================================
// Issue #1: toIsoDate, bangkokTodayIso, diffIsoDays, classifyCallQueue
// ==========================================
assert.equal(toIsoDate('2026-06-05'), '2026-06-05');
assert.equal(toIsoDate('2026-6-5'), '2026-06-05');
assert.equal(toIsoDate('2026-06-05 14:30:00'), '2026-06-05');
assert.equal(toIsoDate('2026-06-05T14:30:00Z'), '2026-06-05');
assert.equal(toIsoDate('2569-06-05'), '2026-06-05'); // BE yyyy-mm-dd
assert.equal(toIsoDate('05/06/2026'), '2026-06-05'); // dd/mm/yyyy CE
assert.equal(toIsoDate('05/06/2569'), '2026-06-05'); // dd/mm/yyyy BE
assert.equal(toIsoDate('09/15/2025'), '2025-09-15'); // mm/dd/yyyy auto-swap
assert.equal(toIsoDate('09-15-2568'), '2025-09-15'); // mm-dd-yyyy BE auto-swap
assert.equal(toIsoDate('2024-02-29'), '2024-02-29'); // leap year valid

// Invalid dates rejected
assert.equal(toIsoDate('2025-02-29'), '');
assert.equal(toIsoDate('2026-02-31'), '');
assert.equal(toIsoDate('31/02/2026'), '');
assert.equal(toIsoDate('03/11/0206'), '');
assert.equal(toIsoDate('02/04/-2025'), '');
assert.equal(toIsoDate('-'), '');
assert.equal(toIsoDate('ขอเสนอ+'), '');
assert.equal(toIsoDate(''), '');
assert.equal(toIsoDate(null), '');

// bangkokTodayIso (UTC 2026-12-12T18:00:00Z = Bangkok 2026-12-13 01:00:00)
assert.equal(bangkokTodayIso(new Date('2026-12-12T18:00:00Z')), '2026-12-13');
assert.equal(bangkokTodayIso(new Date('2026-12-12T16:59:59Z')), '2026-12-12');

// diffIsoDays
assert.equal(diffIsoDays('2026-12-13', '2026-12-12'), 1);
assert.equal(diffIsoDays('2026-12-13', '2026-12-03'), 10);
assert.equal(diffIsoDays('2026-12-13', '2026-12-13'), 0);
assert.equal(diffIsoDays('2026-12-12', '2026-12-13'), -1);

// DUE_ORDER
assert.deepEqual(DUE_ORDER, {
  TODAY: 0,
  MISSED_YESTERDAY: 1,
  OVERDUE: 2,
  NEVER: 3,
  CALLED_TODAY: 4,
  LATER: 5,
  NONE: 6
});

// classifyCallQueue — all 7 states
const TODAY = '2026-12-13';
assert.deepEqual(
  classifyCallQueue({ nextFollowup: '2026-12-13' }, [], TODAY),
  { next: '2026-12-13', calledToday: false, overdueDays: 0, due: 'TODAY' }
);
assert.deepEqual(
  classifyCallQueue(
    { nextFollowup: '2026-12-13' },
    [{ timestamp: '2026-12-13 09:15:00' }],
    TODAY
  ),
  { next: '2026-12-13', calledToday: true, overdueDays: 0, due: 'CALLED_TODAY' }
);
assert.deepEqual(
  classifyCallQueue(
    { nextFollowup: '2026-12-10' },
    [{ timestamp: '2026-12-13 10:00:00' }],
    TODAY
  ),
  { next: '2026-12-10', calledToday: true, overdueDays: 3, due: 'CALLED_TODAY' }
);
assert.deepEqual(
  classifyCallQueue({ nextFollowup: '2026-12-12' }, [], TODAY),
  { next: '2026-12-12', calledToday: false, overdueDays: 1, due: 'MISSED_YESTERDAY' }
);
assert.deepEqual(
  classifyCallQueue({ nextFollowup: '2026-12-08' }, [], TODAY),
  { next: '2026-12-08', calledToday: false, overdueDays: 5, due: 'OVERDUE' }
);
assert.deepEqual(
  classifyCallQueue({ nextFollowup: '-' }, [], TODAY),
  { next: '', calledToday: false, overdueDays: 0, due: 'NEVER' }
);
assert.deepEqual(
  classifyCallQueue({ nextFollowup: '2026-12-20' }, [], TODAY),
  { next: '2026-12-20', calledToday: false, overdueDays: 0, due: 'LATER' }
);
assert.deepEqual(
  classifyCallQueue(
    { nextFollowup: '' },
    [{ timestamp: '2026-12-01 11:00:00' }],
    TODAY
  ),
  { next: '', calledToday: false, overdueDays: 0, due: 'NONE' }
);

// ==========================================
// Issue #2: templateHtml.js (TPL-03 AIA exact round-trip + TPL-05 standard + CRLF + best-effort)
// ==========================================
const LIVE_TPL03_AIA_HTML = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>แจ้งข้อมูลการทำประกันภัย</title>
</head>
<body style="margin:0; padding:0; background-color:#F2F2F2; font-family:'AIA Everest', Arial, Helvetica, sans-serif; color:#333D47; line-height:1.6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F2F2F2; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:4px; overflow:hidden;">

          <!-- Top brand bar -->
          <tr>
            <td style="background-color:#D31145; height:6px; line-height:6px; font-size:0;">&nbsp;</td>
          </tr>

          <!-- Header with logo -->
          <tr>
            <td style="padding:24px 32px 20px 32px; border-bottom:1px solid #E6E6E6;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="width:50%;">
                    <img src="https://cdn2.downdetector.com/static/uploads/logo/AIA.png" alt="AIA" height="44" style="display:block; height:44px; width:auto; border:0;" />
                  </td>
                  <td valign="middle" align="right" style="font-size:12px; color:#8C8C8C;">
                    Healthier, Longer, Better Lives
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Title -->
          <tr>
            <td style="padding:28px 32px 8px 32px;">
              <h1 style="margin:0; font-size:22px; font-weight:700; color:#D31145; line-height:1.4;">แจ้งข้อมูลการทำประกันภัย</h1>
            </td>
          </tr>

          <!-- Greeting + message -->
          <tr>
            <td style="padding:8px 32px 0 32px;">
              <p style="margin:0 0 12px 0; font-size:15px; font-weight:700; color:#333D47;">เรียน คุณ {{insuranceName}},</p>
              <div style="margin:0; font-size:14px; color:#554F4A; white-space:pre-line;">ขอส่งข้อมูลสำหรับการทำประกันภัยเพิ่มเติม ของบริษัท {{customerName}} ตามรายละเอียดตามเอกสารแนบ

หากพบข้อมูลที่ขาดหายไป โปรดแจ้งที่คุณใบปอ
Email : test@gmail.com
Tel : 023456789</div>
            </td>
          </tr>

          <!-- Key info card -->
          <tr>
            <td style="padding:24px 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F7F7; border-left:4px solid #D31145; border-radius:2px;">
                <tr>
                  <td style="padding:18px 20px 6px 20px; font-size:12px; font-weight:700; color:#D31145; letter-spacing:0.5px;">ข้อมูลสำคัญ</td>
                </tr>
                <tr>
                  <td style="padding:6px 20px; border-bottom:1px solid #E6E6E6;">
                    <div style="font-size:12px; color:#8C8C8C;">หมายเลขการจอง / กรมธรรม์</div>
                    <div style="font-size:15px; font-weight:700; color:#333D47;">{{bookingNo}}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 20px 6px 20px; border-bottom:1px solid #E6E6E6;">
                    <div style="font-size:12px; color:#8C8C8C;">วันหมดอายุความคุ้มครอง</div>
                    <div style="font-size:15px; font-weight:700; color:#333D47;">{{policyExpiry}}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 20px 18px 20px;">
                    <div style="font-size:12px; color:#8C8C8C;">เอกสารแนบที่เกี่ยวข้อง</div>
                    <div style="font-size:14px; color:#333D47;">{{driveLinks}}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Spacer -->
          <tr><td style="height:24px; line-height:24px; font-size:0;">&nbsp;</td></tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#333D47; padding:20px 32px; text-align:center;">
              <p style="margin:0 0 4px 0; font-size:12px; color:#FFFFFF; font-weight:700;">AutoMail Insurance Automation System</p>
              <p style="margin:0; font-size:11px; color:#BFC3C7;"></p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

const parsedAia = extractSimpleFromHtml(LIVE_TPL03_AIA_HTML);
assert.ok(parsedAia, 'TPL-03 AIA HTML must parse in Easy Mode');
assert.equal(parsedAia.layout, 'aia');
assert.equal(parsedAia.title, 'แจ้งข้อมูลการทำประกันภัย');
assert.equal(parsedAia.titleColor, '#D31145');
assert.equal(parsedAia.greeting, 'เรียน คุณ {{insuranceName}},');
assert.equal(parsedAia.showBooking, true);
assert.equal(parsedAia.showExpiry, true);
assert.equal(parsedAia.showDrive, true);
assert.equal(parsedAia.footer, 'AutoMail Insurance Automation System');
assert.equal(parsedAia.footerSub, '');
assert.equal(buildHtmlFromSimple(parsedAia), LIVE_TPL03_AIA_HTML, 'TPL-03 AIA round-trip must match byte-for-byte');

// CRLF tolerance on AIA HTML
const parsedAiaCrlf = extractSimpleFromHtml(LIVE_TPL03_AIA_HTML.replace(/\n/g, '\r\n'));
assert.ok(parsedAiaCrlf, 'TPL-03 AIA HTML with CRLF must parse');
assert.equal(parsedAiaCrlf.layout, 'aia');

// Editing AIA template (e.g. toggling showDrive off + changing body) still round-trips cleanly
const editedAiaHtml = buildHtmlFromSimple({
  ...parsedAia,
  messageBody: 'ข้อความใหม่สำหรับบริษัทประกัน',
  showDrive: false,
  footerSub: 'โทร 02-000-0000'
});
const reparsedEditedAia = extractSimpleFromHtml(editedAiaHtml);
assert.ok(reparsedEditedAia);
assert.equal(reparsedEditedAia.layout, 'aia');
assert.equal(reparsedEditedAia.showDrive, false);
assert.equal(reparsedEditedAia.footerSub, 'โทร 02-000-0000');

// Standard layout (TPL-05 style) round-trip
const tpl05Simple = {
  ...DEFAULT_SIMPLE,
  layout: 'standard',
  title: 'ดูแลความอุ่นใจ ก่อนประกันหมดอายุ',
  titleColor: '#dc2626',
  greeting: 'เรียน คุณ {{customerName}},',
  messageBody: 'กรมธรรม์ของท่านจะหมดอายุในอีก {{daysRemaining}} วัน',
  showBooking: false,
  showExpiry: true,
  showDrive: true,
  footer: 'AutoMail Insurance Automation System'
};
const tpl05Html = buildHtmlFromSimple(tpl05Simple);
const parsedStd = extractSimpleFromHtml(tpl05Html);
assert.ok(parsedStd, 'Standard TPL-05 HTML must parse');
assert.equal(parsedStd.layout, 'standard');
assert.equal(parsedStd.showBooking, false);
assert.equal(buildHtmlFromSimple(parsedStd), tpl05Html);

// Standard layout with CRLF
assert.ok(extractSimpleFromHtml(tpl05Html.replace(/\n/g, '\r\n')));

// Arbitrary custom HTML returns null in strict extractor, succeeds in best-effort extractor
const customHtml = `<html><body><h2 style="color:#123456">หัวข้อพิเศษ</h2><p>สวัสดีคุณ {{customerName}}</p><div>เนื้อหาทดสอบ {{bookingNo}}</div><p>ลงท้าย</p></body></html>`;
assert.equal(extractSimpleFromHtml(customHtml), null);
const bestEffort = extractBestEffortFromHtml(customHtml);
assert.equal(bestEffort.layout, 'standard');
assert.equal(bestEffort.title, 'หัวข้อพิเศษ');
assert.equal(bestEffort.titleColor, '#123456');
assert.equal(bestEffort.greeting, 'สวัสดีคุณ {{customerName}}');
assert.equal(bestEffort.showBooking, true);
assert.equal(bestEffort.showExpiry, false);
assert.equal(bestEffort.footer, 'ลงท้าย');
assert.ok(bestEffort.messageBody.includes('เนื้อหาทดสอบ'));

// ==========================================
// Issue #3: filterRowsByColumns & collectColumnOptions
// ==========================================
const sampleRows = [
  { id: '1', name: 'บริษัท เอ บี ซี จำกัด', email: 'abc@test.com', type: 'ประกันสุขภาพกลุ่ม', status: 'Valid' },
  { id: '2', name: 'หจก. เดลต้า', email: 'DELTA@example.com', type: 'ประกันชีวิตกลุ่ม', status: 'ข้อมูลไม่ครบ' },
  { id: '3', name: 'บจก. เอ บี ซี พลัส', email: null, type: 'ประกันสุขภาพกลุ่ม', status: 'Valid' }
];
const sampleCols = [
  { key: 'name', type: 'text' },
  { key: 'email', type: 'text' },
  { key: 'type', type: 'select' },
  { key: 'status', type: 'select' },
  { key: '_action', type: 'none' }
];

assert.equal(filterRowsByColumns(sampleRows, sampleCols, {}).length, 3);
assert.equal(filterRowsByColumns(sampleRows, sampleCols, { email: 'delta' }).length, 1);
assert.equal(filterRowsByColumns(sampleRows, sampleCols, { name: 'เอ บี ซี', type: 'ประกันสุขภาพกลุ่ม' }).length, 2);
assert.equal(
  filterRowsByColumns(sampleRows, sampleCols, { name: 'เอ บี ซี', email: 'abc' }).map(r => r.id).join(','),
  '1'
);
assert.equal(filterRowsByColumns(sampleRows, sampleCols, { status: 'ข้อมูลไม่ครบ' })[0].id, '2');
assert.equal(filterRowsByColumns(sampleRows, sampleCols, { email: 'nonexistent' }).length, 0);

// Custom accessor + custom match
const customCols = [
  { key: 'code', type: 'text', accessor: r => `CUS-${r.id}` },
  { key: 'hasEmail', type: 'select', match: (r, v) => (v === 'yes' ? Boolean(r.email) : !r.email) }
];
assert.equal(filterRowsByColumns(sampleRows, customCols, { code: 'cus-2' })[0].id, '2');
assert.equal(filterRowsByColumns(sampleRows, customCols, { hasEmail: 'no' })[0].id, '3');

// collectColumnOptions
const typeOpts = collectColumnOptions(sampleRows, { key: 'type' });
assert.equal(typeOpts.length, 2);
assert.ok(typeOpts.includes('ประกันสุขภาพกลุ่ม'));
assert.ok(typeOpts.includes('ประกันชีวิตกลุ่ม'));

// ==========================================
// Issue #4: sentEmails.js (classifySentEmail, getSentEmails, countSentEmails)
// ==========================================
assert.equal(sentCategoryLabel(SENT_CATEGORIES.REMINDER), SENT_CATEGORY_LABELS.REMINDER);
assert.equal(sentCategoryLabel(SENT_CATEGORIES.BROADCAST), 'Broadcast');
assert.equal(sentCategoryLabel(SENT_CATEGORIES.FORWARD), 'ส่งต่อบริษัทประกัน');
assert.equal(sentCategoryLabel('UNKNOWN'), SENT_CATEGORY_LABELS.OTHER);

// R1/R2 reminders (Sent & Failed, Thai & R1/R2 prefix)
assert.equal(classifySentEmail({ mailRound: 'ครั้งที่ 1 (90 วัน)', status: 'Sent' }), 'REMINDER');
assert.equal(classifySentEmail({ mailRound: 'ครั้งที่ 2 (30 วัน)', status: 'Failed' }), 'REMINDER');
assert.equal(classifySentEmail({ mailRound: 'ครั้งที่1', status: 'Sent' }), 'REMINDER');
assert.equal(classifySentEmail({ mailRound: 'R1', status: 'Sent' }), 'REMINDER');
assert.equal(classifySentEmail({ mailRound: 'r2 (แจ้งเตือน)', status: 'Failed' }), 'REMINDER');

// Broadcast (case-insensitive, Sent & Failed)
assert.equal(classifySentEmail({ mailRound: 'BROADCAST', status: 'Sent' }), 'BROADCAST');
assert.equal(classifySentEmail({ mailRound: ' broadcast ', status: 'Failed' }), 'BROADCAST');

// Forward to insurer (auto & re-forward, Forwarded / Sent / Failed)
assert.equal(classifySentEmail({ mailRound: 'ส่งต่อบริษัทประกัน (อัตโนมัติ)', status: 'Forwarded' }), 'FORWARD');
assert.equal(classifySentEmail({ mailRound: 'ส่งต่อบริษัทประกัน (Re-forward)', status: 'Sent' }), 'FORWARD');
assert.equal(classifySentEmail({ mailRound: 'ส่งต่อบริษัทประกัน (อัตโนมัติ)', status: 'Failed' }), 'FORWARD');

// Other outbound (non-inbound with Sent / Forwarded)
assert.equal(classifySentEmail({ mailRound: '', status: 'Sent' }), 'OTHER');
assert.equal(classifySentEmail({ mailRound: 'แจ้งพิเศษ', status: 'Forwarded' }), 'OTHER');

// Inbound / Needs Review / Manually Forwarded / Pending must be excluded (null)
assert.equal(classifySentEmail({ mailRound: 'Needs Review (อีเมลขาเข้า)', status: 'Needs Review' }), null);
assert.equal(classifySentEmail({ mailRound: 'Needs Review (อีเมลขาเข้า)', status: 'Manually Forwarded' }), null);
assert.equal(classifySentEmail({ mailRound: 'Needs Review (อีเมลขาเข้า)', status: 'Closed' }), null);
assert.equal(classifySentEmail({ mailRound: 'อีเมลขาเข้า (ยังไม่ได้ส่งต่อ)', status: 'Pending' }), null);
assert.equal(classifySentEmail({ mailRound: 'อีเมลขาเข้า (ส่งต่อแล้ว)', status: 'Forwarded' }), null);
assert.equal(classifySentEmail({ mailRound: '', status: 'Pending' }), null);
assert.equal(classifySentEmail({ mailRound: '', status: 'Failed' }), null);
assert.equal(classifySentEmail(null), null);
assert.equal(classifySentEmail({}), null);

// isSentFailed
assert.equal(isSentFailed({ status: 'Failed' }), true);
assert.equal(isSentFailed({ status: ' Failed ' }), true);
assert.equal(isSentFailed({ status: 'Sent' }), false);
assert.equal(isSentFailed({}), false);

// getSentEmails: filters, attaches _sentCategory, newest-first (reversed), does not mutate input
const rawLogs = [
  { id: 'LOG-1', mailRound: 'ครั้งที่ 1 (90 วัน)', status: 'Sent' },
  { id: 'LOG-2', mailRound: 'Needs Review (อีเมลขาเข้า)', status: 'Needs Review' },
  { id: 'LOG-3', mailRound: 'Needs Review (อีเมลขาเข้า)', status: 'Manually Forwarded' },
  { id: 'LOG-4', mailRound: 'ส่งต่อบริษัทประกัน (Re-forward)', status: 'Sent' },
  { id: 'LOG-5', mailRound: 'BROADCAST', status: 'Failed' },
  { id: 'LOG-6', mailRound: 'ส่งต่อบริษัทประกัน (อัตโนมัติ)', status: 'Failed' },
  { id: 'LOG-7', mailRound: 'อีเมลขาเข้า (ยังไม่ได้ส่งต่อ)', status: 'Pending' },
  { id: 'LOG-8', mailRound: '', status: 'Sent' },
  { id: 'LOG-9', mailRound: 'R2', status: 'Failed' }
];
const rawSnapshot = rawLogs.map(r => r.id);
const sent = getSentEmails(rawLogs);
assert.deepEqual(rawLogs.map(r => r.id), rawSnapshot, 'getSentEmails must not mutate input');
assert.deepEqual(sent.map(r => r.id), ['LOG-9', 'LOG-8', 'LOG-6', 'LOG-5', 'LOG-4', 'LOG-1']);
assert.deepEqual(sent.map(r => r._sentCategory), ['REMINDER', 'OTHER', 'FORWARD', 'BROADCAST', 'FORWARD', 'REMINDER']);
assert.deepEqual(getSentEmails(null), []);

// countSentEmails
assert.deepEqual(countSentEmails(sent), {
  ALL: 6,
  REMINDER: 2,
  BROADCAST: 1,
  FORWARD: 2,
  FAILED: 3
});
assert.deepEqual(countSentEmails([]), { ALL: 0, REMINDER: 0, BROADCAST: 0, FORWARD: 0, FAILED: 0 });

console.log('ALL CLIENT LIB CHECKS PASSED');
