const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');
require('dotenv').config({ path: path.join(__dirname, '.env') }); // อ่าน .env ข้างไฟล์นี้เสมอ ไม่ขึ้นกับว่าเปิดจากโฟลเดอร์ไหน

const {
  isConfigured,
  describeMasterSheet,
  verifyUserAccess,
  findAccessUser,
  getConfig,
  saveConfigItem,
  deleteConfigItem,
  getMasterData,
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
  getActivityLogs
} = require('./googleSheets');
const { openMailAttachment, fetchMailBody } = require('./mailbox');
const { EXPORT_COLUMNS, buildMasterWorkbook, parseMasterExcel } = require('./masterExcel');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '30mb' })); // Broadcast ส่งไฟล์แนบ/รูปเป็น base64 (รวมไม่เกิน 20MB)

// 0. Status check
app.get('/api/status', (req, res) => {
  const configured = isConfigured();
  res.json({
    status: 'ok',
    configured,
    mode: configured ? 'live' : 'mock',
    message: configured
      ? 'Connected to Google Sheets API & Drive API'
      : 'Running in Demo Mode'
  });
});

// ==========================================
// A. AUTHENTICATION & SESSION (สิทธิ์จากแถว USER_ACCESS ในชีต config)
// ==========================================
// session อยู่ใน cookie httpOnly (เบราว์เซอร์ส่งให้เองทุก request รวม <img>/<iframe> ไฟล์แนบ)
// หมดอายุเมื่อไม่มี request ติดกัน 2 ชม. และตรวจชีตซ้ำทุก 5 นาที (ถูกลบสิทธิ์ = ออก, role เปลี่ยน = ใช้ role ใหม่)
// ponytail: session อยู่ใน memory รีสตาร์ท/deploy ใหม่ = ทุกคน login ใหม่ ย้ายไป store ภายนอกเมื่อรันหลาย instance
const IDLE_MS = 2 * 60 * 60 * 1000;
const RECHECK_MS = 5 * 60 * 1000;
const sessions = new Map(); // sid -> { email, name, role, lastSeen, checkedAt }
const ADMIN_ONLY = /^\/(config|templates)(\/|$)/; // Settings + Email Template

const getSid = req => (/(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '') || [])[1];
const publicUser = s => ({ email: s.email, name: s.name, role: s.role });

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุอีเมล' });
    }

    const verification = await verifyUserAccess(email);
    if (!verification.allowed) {
      return res.status(403).json(verification);
    }

    const now = Date.now();
    for (const [id, s] of sessions) if (now - s.lastSeen > IDLE_MS) sessions.delete(id); // กวาด session ที่หมดอายุ
    const sid = crypto.randomBytes(32).toString('hex');
    const session = { email: verification.email, name: verification.name, role: verification.role, lastSeen: now, checkedAt: now };
    sessions.set(sid, session);
    res.cookie('sid', sid, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });
    res.json({ success: true, user: publicUser(session) });
  } catch (err) {
    console.error('Authentication Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ทุก /api ที่ลงทะเบียนหลังจากนี้ต้องมี session
app.use('/api', async (req, res, next) => {
  const sid = getSid(req);
  const s = sid && sessions.get(sid);
  const now = Date.now();
  if (!s || now - s.lastSeen > IDLE_MS) {
    if (sid) sessions.delete(sid);
    return res.status(401).json({ error: 'หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่' });
  }
  if (now - s.checkedAt > RECHECK_MS) {
    try {
      const user = await findAccessUser(s.email);
      if (!user) {
        sessions.delete(sid);
        return res.status(401).json({ error: 'บัญชีนี้ถูกยกเลิกสิทธิ์แล้ว' });
      }
      Object.assign(s, user, { checkedAt: now });
    } catch (err) {
      console.error('Session recheck failed (ใช้สิทธิ์เดิมไปก่อน):', err.message);
    }
  }
  s.lastSeen = now;
  req.user = s;
  if (ADMIN_ONLY.test(req.path) && s.role !== 'Admin') {
    return res.status(403).json({ error: 'เฉพาะ Admin เท่านั้น' });
  }
  if (s.role === 'Viewer' && req.method !== 'GET' && !req.path.startsWith('/auth/') && req.path !== '/master-data/export') {
    return res.status(403).json({ error: 'สิทธิ์ Viewer ดูข้อมูลได้อย่างเดียว' });
  }
  next();
});

// ต่ออายุ session (หน้าเว็บเรียกเมื่อผู้ใช้คลิก/พิมพ์) และคืนข้อมูลผู้ใช้ปัจจุบัน
app.post('/api/auth/ping', (req, res) => res.json({ user: publicUser(req.user) }));

app.post('/api/auth/logout', (req, res) => {
  sessions.delete(getSid(req));
  res.clearCookie('sid', { path: '/' });
  res.json({ success: true });
});

// ==========================================
// 1. DASHBOARD SUMMARY
// ==========================================
app.get('/api/dashboard', async (req, res) => {
  try {
    const summary = await getDashboardSummary();
    res.json(summary);
  } catch (err) {
    console.error('Error fetching dashboard summary:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. MASTER DATA (Customers & Whitelist)
// ==========================================
app.get('/api/master-data', async (req, res) => {
  try {
    const data = await getMasterData();
    res.json({ data });
  } catch (err) {
    console.error('Error fetching master data:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/master-data', async (req, res) => {
  try {
    const result = await addMasterData(req.body);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error adding master data:', err);
    res.status(500).json({ error: err.message });
  }
});

// ดาวน์โหลดไฟล์ตัวอย่าง .xlsx (19 คอลัมน์ระบบ + แถวหัวไทย + 1 แถวตัวอย่าง)
app.get('/api/master-data/import-template', async (req, res) => {
  try {
    const buf = await buildMasterWorkbook([], { templateOnly: true });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="master-data-template.xlsx"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch (err) {
    console.error('Error building master data template:', err);
    res.status(500).json({ error: err.message });
  }
});

// ส่งออก Master Data เป็น .xlsx (รองรับ { rows } สำหรับส่งออกรายการที่กรองอยู่ทันที หรือ { ids } / ว่างสำหรับดึงจากชีต)
app.post('/api/master-data/export', async (req, res) => {
  try {
    let data;
    if (Array.isArray(req.body?.rows) && req.body.rows.length > 0) {
      data = req.body.rows.map(r => {
        const clean = {};
        for (const col of EXPORT_COLUMNS) clean[col.field] = String(r?.[col.field] ?? '');
        return clean;
      });
    } else {
      data = await getMasterData();
      if (Array.isArray(req.body?.ids) && req.body.ids.length > 0) {
        const idSet = new Set(req.body.ids.map(x => String(x)));
        data = data.filter(r => idSet.has(String(r.id)));
      }
    }
    const buf = await buildMasterWorkbook(data, { templateOnly: false });
    const dateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="master-data-${dateStr}.xlsx"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch (err) {
    console.error('Error exporting master data:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// นำเข้า Master Data จาก .xlsx / .csv (Viewer ถูกบล็อกโดย middleware ด้านบน)
const IMPORT_MAX_BYTES = 20 * 1024 * 1024;
app.post('/api/master-data/import', async (req, res) => {
  try {
    const { fileBase64, fileName = '', dryRun = true } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({ error: 'กรุณาเลือกไฟล์สำหรับนำเข้า' });
    }
    const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64) return res.status(400).json({ error: 'ไฟล์ว่างเปล่า' });

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) return res.status(400).json({ error: 'ไฟล์ว่างเปล่า' });
    if (buffer.length > IMPORT_MAX_BYTES) return res.status(400).json({ error: 'ขนาดไฟล์ต้องไม่เกิน 20MB' });

    const parsed = await parseMasterExcel(buffer, fileName);
    const result = await importMasterData(parsed.rows, {
      dryRun: Boolean(dryRun),
      actor: req.user?.name || req.user?.email || 'Admin'
    });
    res.json({ ...result, unknownHeaders: parsed.unknownHeaders });
  } catch (err) {
    console.error('Error importing master data:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

app.put('/api/master-data/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await updateMasterData(id, req.body);
    res.json(result);
  } catch (err) {
    console.error('Error updating master data:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/master-data/:id/renew', async (req, res) => {
  try {
    const result = await renewMasterData(req.params.id, req.body.expiry);
    res.json(result);
  } catch (err) {
    console.error('Error renewing customer:', err);
    res.status(400).json({ error: err.message });
  }
});

// ทำสัญญาแล้ว (ทางเดียวที่ตั้งสถานะ ทำสัญญาแล้ว ได้) body: { policyNo, expiry: 'yyyy-mm-dd' }
app.post('/api/master-data/:id/contract', async (req, res) => {
  try {
    res.json(await contractMasterData(req.params.id, req.body));
  } catch (err) {
    console.error('Error contracting customer:', err);
    res.status(400).json({ error: err.message });
  }
});

// Broadcast ถึง Our Customer (Admin + Staff; Viewer ถูกบล็อกโดย middleware) ตอบ { sent, failed }
app.post('/api/broadcast', async (req, res) => {
  try {
    res.json(await broadcast(req.body));
  } catch (err) {
    console.error('Error broadcasting:', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// ==========================================
// 3. EMAIL LOGS & ACTIONS
// ==========================================
app.get('/api/emails', async (req, res) => {
  try {
    const logs = await getEmailLogs();
    res.json({ data: logs });
  } catch (err) {
    console.error('Error fetching email logs:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/emails', async (req, res) => {
  try {
    const result = await addEmailLog(req.body);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error adding email log:', err);
    res.status(500).json({ error: err.message });
  }
});

// Re-forward Email
app.post('/api/emails/re-forward', async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) return res.status(400).json({ error: 'Email Log ID is required' });
    const result = await reForwardEmail(id);
    res.json(result);
  } catch (err) {
    console.error('Error re-forwarding email:', err);
    res.status(500).json({ error: err.message });
  }
});

// เนื้อหาอีเมลสำหรับหน้าอ่านอีเมล (HTML จากผู้ส่งภายนอก หน้าเว็บแสดงใน iframe sandbox เท่านั้น)
// อ่านจาก Email_Logs!K ก่อน ถ้าว่างและมี Message_ID ให้ fallback ดึงจาก IMAP (All Mail)
app.get('/api/emails/:id/body', async (req, res) => {
  try {
    const log = (await getEmailLogs()).find(l => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: `ไม่พบรายการ ${req.params.id}` });
    const sheetHtml = await getEmailBody(log._rowIndex);
    if (sheetHtml) return res.json({ html: sheetHtml, source: 'sheet' });
    if (!log.messageId) return res.json({ html: '', source: 'none' });
    try {
      const mail = await fetchMailBody(log.messageId);
      return res.json({ html: mail.html || '', source: mail.html ? 'imap' : 'none' });
    } catch (imapErr) {
      return res.json({ html: '', source: 'none', note: imapErr.message });
    }
  } catch (err) {
    console.error('Error fetching email body:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ปิดรายการ Needs Review (ไม่ส่งต่อ ไม่เพิ่มเข้า Master Data)
app.post('/api/emails/:id/close', async (req, res) => {
  try {
    res.json(await setEmailLogStatus(req.params.id, 'Closed'));
  } catch (err) {
    console.error('Error closing email log:', err);
    res.status(400).json({ error: err.message });
  }
});

// ส่งไฟล์แนบให้เบราว์เซอร์: แสดงในหน้าเฉพาะชนิดที่ปลอดภัย (ไฟล์มาจากผู้ส่งภายนอก) ชนิดอื่นบังคับดาวน์โหลด ?download=1 = ดาวน์โหลด
function sendAttachment(req, res, file, onDone = () => {}) {
  const inline = INLINE_TYPES.includes(file.mimeType) && !req.query.download;
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // ตัวแสดง PDF ของเบราว์เซอร์ทำงานไม่ได้ภายใต้ CSP sandbox จึงใส่เฉพาะชนิดอื่น
  if (file.mimeType !== 'application/pdf') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  res.on('close', onDone);
  file.stream.on('error', err => {
    console.error('Error streaming attachment:', err.message);
    res.destroy(err);
  });
  file.stream.pipe(res);
}

// ไฟล์แนบที่อยู่ใน Google Drive (ใช้เมื่อเปิดการอัปโหลดใน workflow 02)
app.get('/api/attachments/:fileId', async (req, res) => {
  try {
    sendAttachment(req, res, await getAttachment(req.params.fileId));
  } catch (err) {
    console.error('Error fetching attachment:', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// ไฟล์แนบที่ดึงจากกล่องจดหมายด้วย Message-ID ของรายการใน Email_Logs (ไม่ต้องเก็บสำเนาใน Drive)
app.get('/api/emails/:id/attachments/:index', async (req, res) => {
  try {
    const log = (await getEmailLogs()).find(l => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: `ไม่พบรายการ ${req.params.id}` });
    const index = Number(req.params.index);
    const meta = log.attachments[index];
    if (!Number.isInteger(index) || !meta) return res.status(404).json({ error: 'ไม่พบไฟล์แนบนี้ในรายการ' });
    const file = await openMailAttachment(log.messageId, { index, name: meta.name });
    sendAttachment(req, res, file, file.close);
  } catch (err) {
    console.error('Error fetching mailbox attachment:', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Quick Whitelist sender from Needs Review
app.post('/api/emails/whitelist', async (req, res) => {
  try {
    const { email, name } = req.body;
    if (!email) return res.status(400).json({ error: 'Sender email is required' });
    const result = await quickWhitelistSender(email, name);
    res.json(result);
  } catch (err) {
    console.error('Error quick whitelisting sender:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3.5 CALL LOGS (โทรติดตามลูกค้า)
// ==========================================
app.get('/api/call-logs', async (req, res) => {
  try {
    res.json({ data: await getCallLogs() });
  } catch (err) {
    console.error('Error fetching call logs:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/call-logs', async (req, res) => {
  try {
    res.status(201).json(await addCallLog(req.body));
  } catch (err) {
    console.error('Error adding call log:', err);
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 4. TEMPLATES (CRUD)
// ==========================================
app.get('/api/templates', async (req, res) => {
  try {
    const templates = await getTemplates();
    res.json({ data: templates });
  } catch (err) {
    console.error('Error fetching templates:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/templates', async (req, res) => {
  try {
    const result = await saveTemplate(req.body);
    res.json(result);
  } catch (err) {
    console.error('Error saving template:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/templates/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await deleteTemplate(id);
    res.json(result);
  } catch (err) {
    console.error('Error deleting template:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. CONFIG / SYSTEM SETTINGS (sheet config)
// ==========================================
app.get('/api/config', async (req, res) => {
  try {
    const config = await getConfig();
    res.json({ data: config });
  } catch (err) {
    console.error('Error fetching config:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config', async (req, res) => {
  try {
    const { category, key, value, permissionRole, description } = req.body;
    if (!category || !key) {
      return res.status(400).json({ error: 'Category and Key are required' });
    }
    const result = await saveConfigItem({ category, key, value, permissionRole, description });
    res.json(result);
  } catch (err) {
    console.error('Error saving config item:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/config/:category/:key', async (req, res) => {
  try {
    const { category, key } = req.params;
    const result = await deleteConfigItem(category, key);
    res.json(result);
  } catch (err) {
    console.error('Error deleting config item:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. ACTIVITY LOGS
// ==========================================
app.get('/api/activity-logs', (req, res) => {
  res.json({ data: getActivityLogs() });
});

// Legacy backward-compatibility endpoint
app.get('/api/sheets', async (req, res) => {
  try {
    const data = await getMasterData();
    res.json({ isMock: false, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// เสิร์ฟหน้าเว็บที่ build แล้ว (Docker image คัดลอก client/dist มาไว้ที่ public/) ตอนพัฒนาใช้ vite dev server แทน
const STATIC_DIR = process.env.STATIC_DIR || path.join(__dirname, 'public');
if (fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
  app.use(express.static(STATIC_DIR));
  // หน้าเว็บเป็น SPA: ทุก GET ที่ไม่ใช่ /api ส่ง index.html
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(STATIC_DIR, 'index.html')) : next()));
}

app.listen(PORT, () => {
  console.log(`🚀 AutoMail Insurance Backend running on http://localhost:${PORT}`);
  console.log(`📡 Google Sheets Config Status: ${isConfigured() ? 'LIVE (Google Sheets & Drive Connected)' : 'DEMO MODE'}`);
  if (!isConfigured()) return;
  describeMasterSheet()
    .then(s => console.log(s.found
      ? `📄 Master Data: ไฟล์ "${s.file}" → แท็บ "${s.tab}" (${s.rows} แถว)`
      : `⚠️ Master Data: ไม่พบแท็บ "${s.tab}" ในไฟล์ "${s.file}" — หน้า Master Data จะโหลดไม่ได้`))
    .catch(err => console.log(`⚠️ Master Data: เปิดไฟล์ชีตไม่ได้ (${err.message})`));
});
