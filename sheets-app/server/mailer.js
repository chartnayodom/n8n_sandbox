// ส่งอีเมล Broadcast จาก server โดยตรงด้วย nodemailer (ดู docs/adr/0001-broadcast-sent-by-server.md)
// ตั้งค่าใน .env: SMTP_HOST (ค่าเริ่มต้น smtp.gmail.com), SMTP_PORT (ค่าเริ่มต้น 465), SMTP_USER / SMTP_PASSWORD (ค่าเริ่มต้น = IMAP_USER / IMAP_PASSWORD)
const nodemailer = require('nodemailer');

function smtpConfig() {
  const user = process.env.SMTP_USER || process.env.IMAP_USER;
  const pass = process.env.SMTP_PASSWORD || process.env.IMAP_PASSWORD;
  if (!user || !pass) {
    throw Object.assign(new Error('ยังไม่ได้ตั้งค่า SMTP_USER / SMTP_PASSWORD (หรือ IMAP_USER / IMAP_PASSWORD) ใน .env ของ server'), { status: 503 });
  }
  const port = Number(process.env.SMTP_PORT || 465);
  return {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user, pass: pass.replace(/\s+/g, '') } // App Password ของ Gmail แสดงแบบมีเว้นวรรค
  };
}

// attachDataUrls: รูป data: ใน html ถูกแปลงเป็นไฟล์แนบ inline (CID) เพราะ Gmail/Outlook บล็อกรูป data:
function createMailer() {
  return nodemailer.createTransport(smtpConfig(), { attachDataUrls: true });
}

module.exports = { smtpConfig, createMailer };
