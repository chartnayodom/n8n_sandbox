// โครงสร้างและตัวแปลง HTML สำหรับโหมดแก้ไขแบบง่ายของเทมเพลตอีเมล (รองรับทั้งธีมมาตรฐานและธีม AIA)

export const DEFAULT_SIMPLE = {
  layout: 'standard',
  title: 'แจ้งข้อมูลการทำประกันภัย',
  titleColor: '#2563eb',
  greeting: 'เรียน คุณ {{customerName}},',
  messageBody: 'ระบบได้รับข้อมูลการจองทำประกันภัยของท่านเรียบร้อยแล้ว รายละเอียดความคุ้มครองและเอกสารประกอบมีดังต่อไปนี้ หากมีข้อสงสัยหรือต้องการสอบถามเพิ่มเติม สามารถติดต่อเจ้าหน้าที่ได้ตลอดเวลา ขอบคุณค่ะ',
  showBooking: true,
  showExpiry: true,
  showDrive: true,
  footer: 'AutoMail Insurance Automation System • ติดต่อฝ่ายบริการลูกค้า โทร 02-xxx-xxxx',
  footerSub: ''
};

const AIA_LOGO_URL = 'https://cdn2.downdetector.com/static/uploads/logo/AIA.png';

const buildStandardHtml = (st) => {
  return `<!DOCTYPE html>
<html>
<body style="font-family: 'Plus Jakarta Sans', Arial, Helvetica, sans-serif; line-height: 1.6; color: #1e293b; background-color: #f8fafc; margin: 0; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
    <div style="border-bottom: 2px solid ${st.titleColor || '#2563eb'}; padding-bottom: 12px; margin-bottom: 18px;">
      <h2 style="margin: 0; color: ${st.titleColor || '#2563eb'}; font-size: 19px; font-weight: 700;">${st.title || 'แจ้งข้อมูลการทำประกันภัย'}</h2>
    </div>
    <p style="margin: 0 0 14px 0; font-weight: 600; color: #334155; font-size: 14px;">${st.greeting || 'เรียน คุณ {{customerName}},'}</p>
    <div style="margin: 0 0 18px 0; color: #475569; font-size: 13px; white-space: pre-line;">${st.messageBody || ''}</div>
    ${(st.showBooking || st.showExpiry || st.showDrive) ? `
    <div style="background-color: #f8fafc; border-radius: 10px; padding: 14px 18px; margin: 18px 0; border-left: 4px solid ${st.titleColor || '#2563eb'}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;">
      <div style="font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 8px; text-transform: uppercase;">ข้อมูลสำคัญ</div>
      ${st.showBooking ? `<div style="font-size: 13px; margin-bottom: 5px; color: #1e293b;">📋 <strong>หมายเลขการจอง / กรมธรรม์:</strong> {{bookingNo}}</div>` : ''}
      ${st.showExpiry ? `<div style="font-size: 13px; margin-bottom: 5px; color: #1e293b;">📅 <strong>วันหมดอายุความคุ้มครอง:</strong> {{policyExpiry}}</div>` : ''}
      ${st.showDrive ? `<div style="font-size: 13px; color: #1e293b;">📎 <strong>เอกสารแนบที่เกี่ยวข้อง:</strong> {{driveLinks}}</div>` : ''}
    </div>` : ''}
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0 14px 0;" />
    <p style="margin: 0; font-size: 11px; color: #94a3b8; text-align: center;">${st.footer || 'AutoMail Insurance Automation System'}</p>
  </div>
</body>
</html>`;
};

const buildAiaHtml = (st) => {
  const color = st.titleColor || '#D31145';
  const title = st.title || 'แจ้งข้อมูลการทำประกันภัย';
  const greeting = st.greeting || 'เรียน คุณ {{insuranceName}},';
  const body = st.messageBody || '';
  const footer = st.footer || 'AutoMail Insurance Automation System';
  const footerSub = st.footerSub || '';

  const infoItems = [];
  if (st.showBooking) {
    infoItems.push({
      label: 'หมายเลขการจอง / กรมธรรม์',
      value: '{{bookingNo}}',
      valStyle: 'font-size:15px; font-weight:700; color:#333D47;'
    });
  }
  if (st.showExpiry) {
    infoItems.push({
      label: 'วันหมดอายุความคุ้มครอง',
      value: '{{policyExpiry}}',
      valStyle: 'font-size:15px; font-weight:700; color:#333D47;'
    });
  }
  if (st.showDrive) {
    infoItems.push({
      label: 'เอกสารแนบที่เกี่ยวข้อง',
      value: '{{driveLinks}}',
      valStyle: 'font-size:14px; color:#333D47;'
    });
  }

  const infoRowsHtml = infoItems
    .map((item, idx) => {
      const isLast = idx === infoItems.length - 1;
      const tdStyle = idx === 0
        ? (isLast ? 'padding:6px 20px 18px 20px;' : 'padding:6px 20px; border-bottom:1px solid #E6E6E6;')
        : (isLast ? 'padding:10px 20px 18px 20px;' : 'padding:10px 20px 6px 20px; border-bottom:1px solid #E6E6E6;');
      return `                <tr>
                  <td style="${tdStyle}">
                    <div style="font-size:12px; color:#8C8C8C;">${item.label}</div>
                    <div style="${item.valStyle}">${item.value}</div>
                  </td>
                </tr>`;
    })
    .join('\n');

  const keyInfoBlock = infoItems.length
    ? `
          <!-- Key info card -->
          <tr>
            <td style="padding:24px 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F7F7; border-left:4px solid ${color}; border-radius:2px;">
                <tr>
                  <td style="padding:18px 20px 6px 20px; font-size:12px; font-weight:700; color:${color}; letter-spacing:0.5px;">ข้อมูลสำคัญ</td>
                </tr>
${infoRowsHtml}
              </table>
            </td>
          </tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0; padding:0; background-color:#F2F2F2; font-family:'AIA Everest', Arial, Helvetica, sans-serif; color:#333D47; line-height:1.6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F2F2F2; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:4px; overflow:hidden;">

          <!-- Top brand bar -->
          <tr>
            <td style="background-color:${color}; height:6px; line-height:6px; font-size:0;">&nbsp;</td>
          </tr>

          <!-- Header with logo -->
          <tr>
            <td style="padding:24px 32px 20px 32px; border-bottom:1px solid #E6E6E6;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="width:50%;">
                    <img src="${AIA_LOGO_URL}" alt="AIA" height="44" style="display:block; height:44px; width:auto; border:0;" />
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
              <h1 style="margin:0; font-size:22px; font-weight:700; color:${color}; line-height:1.4;">${title}</h1>
            </td>
          </tr>

          <!-- Greeting + message -->
          <tr>
            <td style="padding:8px 32px 0 32px;">
              <p style="margin:0 0 12px 0; font-size:15px; font-weight:700; color:#333D47;">${greeting}</p>
              <div style="margin:0; font-size:14px; color:#554F4A; white-space:pre-line;">${body}</div>
            </td>
          </tr>
${keyInfoBlock}
          <!-- Spacer -->
          <tr><td style="height:24px; line-height:24px; font-size:0;">&nbsp;</td></tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#333D47; padding:20px 32px; text-align:center;">
              <p style="margin:0 0 4px 0; font-size:12px; color:#FFFFFF; font-weight:700;">${footer}</p>
              <p style="margin:0; font-size:11px; color:#BFC3C7;">${footerSub}</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

export const buildHtmlFromSimple = (st) => {
  if (st?.layout === 'aia') return buildAiaHtml(st);
  return buildStandardHtml(st || DEFAULT_SIMPLE);
};

// อ่านค่ากลับจาก HTML (รองรับทั้งธีม standard และธีม AIA) — คืน null ถ้า round-trip ไม่ตรง
export const extractSimpleFromHtml = (html) => {
  if (typeof html !== 'string' || !html) return null;
  const norm = html.replace(/\r\n/g, '\n');
  const trimmed = norm.trim();
  const pick = re => (norm.match(re) || [])[1] ?? '';

  const standard = {
    layout: 'standard',
    title: pick(/<h2[^>]*>([\s\S]*?)<\/h2>/i),
    titleColor: pick(/<h2[^>]*color:\s*(#[0-9a-f]{3,6})/i),
    greeting: pick(/<\/h2>\s*<\/div>\s*<p[^>]*>([\s\S]*?)<\/p>/i),
    messageBody: pick(/<div[^>]*white-space:\s*pre-line[^>]*>([\s\S]*?)<\/div>/i),
    showBooking: norm.includes('หมายเลขการจอง / กรมธรรม์:</strong>'),
    showExpiry: norm.includes('วันหมดอายุความคุ้มครอง:</strong>'),
    showDrive: norm.includes('เอกสารแนบที่เกี่ยวข้อง:</strong>'),
    footer: pick(/<hr[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/i),
    footerSub: ''
  };
  const rebuiltStandard = buildHtmlFromSimple(standard);
  if (rebuiltStandard === norm || rebuiltStandard === trimmed) return standard;

  const aia = {
    layout: 'aia',
    title: pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i),
    titleColor: pick(/<h1[^>]*color:\s*(#[0-9a-f]{3,6})/i) || '#D31145',
    greeting: pick(/<!--\s*Greeting\s*\+\s*message\s*-->[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i),
    messageBody: pick(/<div[^>]*white-space:\s*pre-line[^>]*>([\s\S]*?)<\/div>/i),
    showBooking: norm.includes('หมายเลขการจอง / กรมธรรม์</div>'),
    showExpiry: norm.includes('วันหมดอายุความคุ้มครอง</div>'),
    showDrive: norm.includes('เอกสารแนบที่เกี่ยวข้อง</div>'),
    footer: pick(/<!--\s*Footer\s*-->[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i),
    footerSub: pick(/<!--\s*Footer\s*-->[\s\S]*?<p[^>]*>[\s\S]*?<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>/i)
  };
  const rebuiltAia = buildHtmlFromSimple(aia);
  if (rebuiltAia === norm || rebuiltAia === trimmed) return aia;

  return null;
};

const decodeEntities = s =>
  String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

const stripTags = s =>
  decodeEntities(
    String(s || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// แปลง HTML ที่เขียนเองแบบอื่นมาเป็นโหมดแก้ไขแบบง่าย (ใช้เมื่อผู้ใช้ยืนยันก่อนแปลง)
export const extractBestEffortFromHtml = (html) => {
  const norm = String(html || '').replace(/\r\n/g, '\n');
  const cleaned = norm
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const headingMatch = cleaned.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
  const title = headingMatch ? stripTags(headingMatch[1]) : DEFAULT_SIMPLE.title;
  const colorMatch = headingMatch && headingMatch[0].match(/color:\s*(#[0-9a-f]{3,6})/i);
  const titleColor = colorMatch ? colorMatch[1] : DEFAULT_SIMPLE.titleColor;

  const pMatches = [...cleaned.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => ({ raw: m[0], text: stripTags(m[1]) }))
    .filter(p => p.text);

  const greetingEntry = pMatches.find(p => p.text.length <= 120) || null;
  const footerEntry = pMatches.length > 1 && pMatches[pMatches.length - 1] !== greetingEntry
    ? pMatches[pMatches.length - 1]
    : null;

  const preLineMatch = cleaned.match(/<div[^>]*white-space:\s*pre-line[^>]*>([\s\S]*?)<\/div>/i);
  let messageBody = '';
  if (preLineMatch) {
    messageBody = stripTags(preLineMatch[1]);
  } else {
    let remainder = cleaned;
    if (headingMatch) remainder = remainder.replace(headingMatch[0], '');
    if (greetingEntry) remainder = remainder.replace(greetingEntry.raw, '');
    if (footerEntry) remainder = remainder.replace(footerEntry.raw, '');
    messageBody = stripTags(remainder);
  }

  return {
    ...DEFAULT_SIMPLE,
    layout: 'standard',
    title: title || DEFAULT_SIMPLE.title,
    titleColor,
    greeting: greetingEntry ? greetingEntry.text : DEFAULT_SIMPLE.greeting,
    messageBody,
    showBooking: norm.includes('{{bookingNo}}'),
    showExpiry: norm.includes('{{policyExpiry}}'),
    showDrive: norm.includes('{{driveLinks}}'),
    footer: footerEntry ? footerEntry.text : DEFAULT_SIMPLE.footer,
    footerSub: ''
  };
};
