// ดึงไฟล์แนบของอีเมลขาเข้าจากกล่องจดหมายโดยตรงด้วย Message-ID (IMAP) ไม่ต้องเก็บสำเนาไว้ใน Google Drive
// ตั้งค่าใน .env: IMAP_USER, IMAP_PASSWORD (App Password), IMAP_HOST (ค่าเริ่มต้น imap.gmail.com), IMAP_PORT (ค่าเริ่มต้น 993)
const { ImapFlow } = require('imapflow');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function imapConfig() {
  const user = process.env.IMAP_USER;
  const pass = process.env.IMAP_PASSWORD;
  if (!user || !pass) throw httpError(503, 'ยังไม่ได้ตั้งค่า IMAP_USER / IMAP_PASSWORD ใน .env ของ server');
  return {
    host: process.env.IMAP_HOST || 'imap.gmail.com',
    port: Number(process.env.IMAP_PORT || 993),
    secure: true,
    auth: { user, pass: pass.replace(/\s+/g, '') }, // App Password ของ Gmail แสดงแบบมีเว้นวรรค
    logger: false
  };
}

// ส่วนของอีเมลที่เป็นไฟล์แนบ เรียงตามลำดับในอีเมล (ลำดับเดียวกับ attachment_0, attachment_1 ... ใน n8n)
function attachmentParts(node, out = []) {
  if (!node) return out;
  if (node.childNodes && node.childNodes.length) {
    node.childNodes.forEach(child => attachmentParts(child, out));
    return out;
  }
  const name = node.dispositionParameters?.filename || node.parameters?.name;
  if (node.disposition === 'attachment' || name) {
    out.push({ part: node.part || '1', name: name || 'file', mimeType: node.type || 'application/octet-stream', size: node.size });
  }
  return out;
}

// หาส่วนเนื้อหาของอีเมล (text/html ก่อน, fallback text/plain) ข้ามไฟล์แนบ
const MAX_BODY_BYTES = 512 * 1024;
const escapeHtml = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

function decodeBodyBuffer(buf, charset) {
  try {
    return new TextDecoder(charset || 'utf-8').decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

function findBodyPart(node) {
  let html = null;
  let plain = null;
  const walk = n => {
    if (!n || (n.disposition || '').toLowerCase() === 'attachment') return;
    if (n.childNodes && n.childNodes.length) {
      for (const child of n.childNodes) {
        walk(child);
        if (html) return;
      }
      return;
    }
    const mimeType = (n.type || '').toLowerCase();
    const info = { part: n.part || '1', mimeType, charset: n.parameters?.charset || 'utf-8' };
    if (mimeType === 'text/html' && !html) html = info;
    else if (mimeType === 'text/plain' && !plain) plain = info;
  };
  walk(node);
  return html || plain;
}

// เปิดอีเมลตาม Message-ID: คืน uid, รายการไฟล์แนบ และ close() ที่ต้องเรียกเมื่อใช้เสร็จ
async function openMessage(messageId) {
  const id = String(messageId || '').replace(/[<>]/g, '').trim();
  if (!id) throw httpError(404, 'รายการนี้ไม่มี Message-ID');

  const client = new ImapFlow(imapConfig());
  await client.connect();
  let lock;
  const close = async () => {
    try { if (lock) lock.release(); } catch { /* ปล่อยแล้ว */ }
    await client.logout().catch(() => {});
  };
  try {
    // Gmail: โฟลเดอร์ "All Mail" (special-use \All) รวมอีเมลที่เก็บถาวรแล้ว ชื่อโฟลเดอร์เปลี่ยนตามภาษาบัญชี จึงหาจาก flag
    const boxes = await client.list();
    const all = boxes.find(b => b.specialUse === '\\All');
    lock = await client.getMailboxLock(all ? all.path : 'INBOX');

    const uids = await client.search({ header: { 'message-id': id } }, { uid: true });
    if (!uids || !uids.length) throw httpError(404, 'ไม่พบอีเมลนี้ในกล่องจดหมาย (อาจถูกลบไปแล้ว)');
    const uid = String(uids[uids.length - 1]);

    const msg = await client.fetchOne(uid, { bodyStructure: true }, { uid: true });
    return { client, uid, bodyStructure: msg && msg.bodyStructure, parts: attachmentParts(msg && msg.bodyStructure), close };
  } catch (err) {
    await close();
    throw err;
  }
}

// หาไฟล์แนบตามชื่อไฟล์ก่อน ไม่เจอค่อยใช้ลำดับ
const findPart = (parts, { index, name }) => (name && parts.find(p => p.name === name)) || parts[index];

// เปิดไฟล์แนบ 1 ไฟล์: คืน stream ของเนื้อไฟล์ (ถอดรหัส base64 แล้ว) และ close() ที่ต้องเรียกเมื่อส่งไฟล์เสร็จ
async function openMailAttachment(messageId, { index, name }) {
  const m = await openMessage(messageId);
  try {
    const target = findPart(m.parts, { index, name });
    if (!target) throw httpError(404, 'ไม่พบไฟล์แนบนี้ในอีเมล');
    const { content } = await m.client.download(m.uid, target.part, { uid: true });
    return { name: target.name, mimeType: target.mimeType, stream: content, close: m.close };
  } catch (err) {
    await m.close();
    throw err;
  }
}

// ดึงไฟล์แนบทุกไฟล์ตามรายการใน Email_Logs (คอลัมน์ Attachments) เป็น base64 สำหรับ Re-forward
// ขาดไฟล์ใดไฟล์หนึ่ง = throw ทั้งหมด เพื่อไม่ให้บริษัทประกันได้รับเอกสารไม่ครบ
async function fetchMailAttachments(messageId, metas) {
  if (!metas.length) return [];
  const m = await openMessage(messageId);
  try {
    const missing = metas.filter((meta, i) => !findPart(m.parts, { index: meta.index ?? i, name: meta.name }));
    if (missing.length) throw httpError(404, `ไม่พบไฟล์แนบในอีเมลต้นฉบับ: ${missing.map(x => x.name).join(', ')}`);

    const files = [];
    for (const [i, meta] of metas.entries()) {
      const p = findPart(m.parts, { index: meta.index ?? i, name: meta.name });
      const { content } = await m.client.download(m.uid, p.part, { uid: true });
      const chunks = [];
      for await (const c of content) chunks.push(c);
      files.push({ name: p.name, mimeType: p.mimeType, data: Buffer.concat(chunks).toString('base64') });
    }
    return files;
  } finally {
    await m.close();
  }
}

// ดึงเนื้อหาอีเมล (HTML หรือ plain text) จากกล่องจดหมายด้วย Message-ID (fallback เมื่อ Email_Logs!K ว่าง)
async function fetchMailBody(messageId) {
  const m = await openMessage(messageId);
  try {
    const target = findBodyPart(m.bodyStructure);
    if (!target) return { html: '', mimeType: '' };
    const { content } = await m.client.download(m.uid, target.part, { uid: true });
    if (!content) return { html: '', mimeType: target.mimeType };
    const chunks = [];
    let total = 0;
    for await (const c of content) {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      if (total + buf.length >= MAX_BODY_BYTES) {
        chunks.push(buf.subarray(0, MAX_BODY_BYTES - total));
        content.destroy?.();
        break;
      }
      chunks.push(buf);
      total += buf.length;
    }
    const text = decodeBodyBuffer(Buffer.concat(chunks), target.charset);
    const html = target.mimeType === 'text/plain' ? `<pre>${escapeHtml(text)}</pre>` : text;
    return { html, mimeType: target.mimeType };
  } finally {
    await m.close();
  }
}

module.exports = { openMailAttachment, fetchMailAttachments, attachmentParts, findBodyPart, fetchMailBody };
