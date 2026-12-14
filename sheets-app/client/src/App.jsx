import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { CONTRACT_STATUS, bangkokTodayIso, DUE_ORDER, classifyCallQueue, expiryMonthKey, splitEmails, emailListError } from './lib/customers';
import { DEFAULT_SIMPLE, buildHtmlFromSimple, extractSimpleFromHtml, extractBestEffortFromHtml } from './lib/templateHtml';
import { usePage } from './lib/paging';
import ExpiryMonthCards from './components/ExpiryMonthCards';
import ContractModal from './components/ContractModal';
import Pager from './components/Pager';
import EmailList from './components/EmailList';
import ForwardRoutes from './components/ForwardRoutes';
import ColumnFilterRow, { useColumnFilters } from './components/ColumnFilterRow';
import MasterExcelModal from './components/MasterExcelModal';
import OurCustomers from './pages/OurCustomers';
import SentEmails from './pages/SentEmails';
import { getSentEmails } from './lib/sentEmails';

const INSURANCE_TYPES = ['ประกันสุขภาพกลุ่ม', 'ประกันชีวิตกลุ่ม', 'ประกันอุบัติเหตุกลุ่ม'];
// ต้องตรงกับ CUSTOMER_STATUSES ฝั่ง server ตามลำดับ (contract 2026-12-01 §4) ; 'ไม่ทำสัญญา' หยุดอีเมลแจ้งเตือนทุกรอบ
// 'ทำสัญญาแล้ว' ตั้งได้ทางเดียวผ่าน ContractModal (POST /api/master-data/:id/contract) ห้ามส่งผ่าน call-logs
const DEFAULT_CUSTOMER_STATUS = 'ขอข้อมูล ยังไม่ได้จองงาน';
const CUSTOMER_STATUSES = [DEFAULT_CUSTOMER_STATUS, 'ขอข้อมูล จองงานแล้ว', 'ข้อมูลไม่ครบ', 'ข้อมูลครบ', 'เข้าพบ งานต่ออายุ', 'ส่ง QT Dummy แล้ว', 'ทำข้อเสนอ', 'พิจารณาข้อเสนอ', 'ไม่ทำสัญญา', CONTRACT_STATUS];
const CUSTOMER_STATUS_BADGES = {
  [DEFAULT_CUSTOMER_STATUS]: 'bg-slate-100 text-slate-700',
  'ขอข้อมูล จองงานแล้ว': 'bg-indigo-100 text-indigo-800',
  'ข้อมูลไม่ครบ': 'bg-amber-100 text-amber-800',
  'ข้อมูลครบ': 'bg-teal-100 text-teal-800',
  'เข้าพบ งานต่ออายุ': 'bg-violet-100 text-violet-800',
  'ส่ง QT Dummy แล้ว': 'bg-cyan-100 text-cyan-800',
  'ทำข้อเสนอ': 'bg-rose-100 text-rose-800',
  'พิจารณาข้อเสนอ': 'bg-emerald-100 text-emerald-800',
  'ไม่ทำสัญญา': 'bg-red-100 text-red-800',
  [CONTRACT_STATUS]: 'bg-sky-100 text-sky-800'
};
const isClosedStatus = s => s === 'ไม่ทำสัญญา' || (s || '').includes('ปิดงาน'); // หยุดทุกรอบ (ค่าเดิม 'ปิดงาน' ยังนับ)
const isMailSent = status => ['Sent', 'สำเร็จ'].includes((status || '').trim());
const customerCode = c => c.customerCode || c.id; // รหัสลูกค้า (Customer_ID) ไม่มี = ใช้ ID
// ข้อมูลไม่ครบ = ไม่ส่งอีเมลแจ้งเตือน (ระบบตั้งเอง หรือ server แนบ dataIssues มา)
const isIncomplete = item => item.dataStatus === 'ข้อมูลไม่ครบ' || (item.dataIssues || []).length > 0;
const PREVIEW_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const PREVIEW_FRAME_TYPES = ['application/pdf', 'text/plain'];
const CUSTOMER_STATUS_HINTS = { 'ไม่ทำสัญญา': ' (หยุดส่งอีเมลทุกรอบ)', [CONTRACT_STATUS]: ' (กรอกเลขกรมธรรม์ + วันหมดอายุใหม่)' };
// Session Timeout: ไม่มีการใช้งาน (คลิก/พิมพ์) 2 ชม. = ออกจากระบบ เตือนก่อน 5 นาที ต่ออายุที่ server ไม่เกินทุก 5 นาที
// เวลาใช้งานล่าสุดเก็บใน localStorage เพื่อให้ทุกแท็บใช้ค่าเดียวกัน (ใช้แท็บไหนก็ไม่ถูกออก)
const IDLE_MS = 2 * 60 * 60 * 1000;
const IDLE_WARN_MS = 5 * 60 * 1000;
const PING_MS = 5 * 60 * 1000;
const ACTIVITY_KEY = 'automail_last_activity';
const ADMIN_TABS = ['templates', 'settings'];

// ---- หน้าอ่านอีเมล (แบบ Outlook: รายการซ้าย + อ่านขวา) ----
// เนื้อหาอีเมลมาจากผู้ส่งภายนอก จึงแสดงใน iframe sandbox (ไม่รัน script, เข้าถึงหน้าเว็บ/cookie ไม่ได้) + CSP ห้ามโหลดอะไรจากภายนอก
// รูปจากภายนอกถูกบล็อกจนผู้ใช้กด "แสดงรูปภาพ" (กัน tracking pixel แจ้งผู้ส่งว่าเปิดอ่าน)
const REMOTE_IMG = /<img\b[^>]*\bsrc\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\//i;
const MAIL_BODY_LIMIT = 40000; // workflow 02 ตัดเนื้อหาที่ความยาวนี้ (ขีดจำกัดเซลล์ Google Sheets)
const mailDoc = (html, allowImages) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${allowImages ? ' https: http:' : ''}">
<base target="_blank"><style>body{margin:0;padding:20px 24px;font:14px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;color:#1e293b;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap}</style>
</head><body>${String(html).replace(/<meta[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi, '')}</body></html>`;
const AVATAR_COLORS = ['bg-slate-900', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600', 'bg-violet-600', 'bg-cyan-700', 'bg-fuchsia-600', 'bg-teal-600'];
const avatarColor = s => AVATAR_COLORS[[...String(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length];
const isInbound = item => String(item.mailRound || '').includes('ขาเข้า');
// ไอคอนเส้น (stroke) จาก mockup "AIA by ใบปอ" — ใช้แทน emoji ในเมนูหลัก
const ICON = {
  dashboard: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z',
  sent: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  'needs-review': 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.01',
  'master-data': 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  'our-customers': 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  'follow-up': 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  templates: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
  settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  'activity-logs': 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  check: 'M20 6L9 17l-5-5'
};
const Icon = ({ name, size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d={ICON[name]} /></svg>
);
// เวลาในรายการแบบ Gmail: วันนี้ = HH:mm, วันอื่น = วัน เดือนย่อ (timestamp ในชีตเป็น "yyyy-m-d H:mm:ss")
const listTime = ts => {
  const m = String(ts || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (!m) return ts || '';
  const today = bangkokTodayIso();
  if (`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` === today) return `${m[4].padStart(2, '0')}:${m[5]}`;
  return new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
};

// นิยามคอลัมน์สำหรับฟิลเตอร์รายคอลัมน์ (ColumnFilterRow + useColumnFilters)
const DASHBOARD_EMAIL_COLS = [
  { key: 'timestamp', type: 'text', label: 'วันที่/เวลา', placeholder: 'วันที่/เวลา...' },
  { key: 'recipientEmail', type: 'text', label: 'อีเมลผู้รับ', placeholder: 'อีเมล...' },
  { key: 'subject', type: 'text', label: 'หัวข้อ', placeholder: 'หัวข้อ...' },
  { key: 'status', type: 'select', label: 'สถานะ' },
  { key: '_action', type: 'none', clearSlot: true }
];

const MASTER_COLS = [
  { key: 'customerCode', type: 'text', label: 'รหัสลูกค้า', placeholder: 'รหัส...', accessor: item => customerCode(item) },
  { key: 'email', type: 'text', label: 'อีเมล', placeholder: 'อีเมล...' },
  { key: 'phone', type: 'text', label: 'เบอร์โทร', placeholder: 'เบอร์โทร...' },
  { key: 'name', type: 'text', label: 'ชื่อ/หมายเหตุ', placeholder: 'ชื่อ/หมายเหตุ...', accessor: item => `${item.name || ''} ${item.notes || ''}`.trim() },
  { key: 'type', type: 'select', label: 'ประเภทประกัน' },
  { key: 'expiry', type: 'text', label: 'วันหมดอายุ', placeholder: 'วันหมดอายุ...' },
  { key: 'dataStatus', type: 'select', label: 'สถานะข้อมูล', accessor: item => (isIncomplete(item) ? 'ข้อมูลไม่ครบ' : item.dataStatus || 'Valid') },
  { key: 'customerStatus', type: 'select', label: 'สถานะลูกค้า', accessor: item => item.customerStatus || '' },
  { key: '_action', type: 'none', clearSlot: true }
];

const FOLLOW_DUE_OPTIONS = [
  { value: 'TODAY', label: 'ต้องโทรวันนี้ (ยังไม่โทร)' },
  { value: 'CALLED_TODAY', label: 'โทรแล้ววันนี้' },
  { value: 'MISSED_YESTERDAY', label: 'โทรไม่ทัน (เมื่อวาน)' },
  { value: 'OVERDUE', label: 'เลยกำหนด (>1 วัน)' },
  { value: 'NEVER', label: 'ยังไม่เคยโทร' },
  { value: 'LATER', label: 'นัดล่วงหน้า' },
  { value: 'NONE', label: 'ไม่มีนัด' }
];

const TEMPLATE_COLS = [
  { key: 'name', type: 'text', label: 'ชื่อเทมเพลต', placeholder: 'ชื่อเทมเพลต...' },
  { key: 'subject', type: 'text', label: 'หัวข้อ', placeholder: 'หัวข้อ...' },
  { key: 'recipientType', type: 'select', label: 'ประเภท' },
  { key: 'status', type: 'select', label: 'สถานะ' },
  { key: '_action', type: 'none', clearSlot: true }
];

const DRIVE_COLS = [
  { key: 'name', type: 'text', label: 'ชื่อเอกสาร', placeholder: 'ชื่อเอกสาร...' },
  { key: 'url', type: 'text', label: 'URL', placeholder: 'URL...' },
  { key: 'description', type: 'text', label: 'คำอธิบาย', placeholder: 'คำอธิบาย...' },
  { key: '_action', type: 'none', clearSlot: true }
];

const USER_COLS = [
  { key: 'email', type: 'text', label: 'อีเมล', placeholder: 'อีเมล...' },
  { key: 'name', type: 'text', label: 'ชื่อผู้ใช้งาน', placeholder: 'ชื่อผู้ใช้งาน...' },
  { key: 'role', type: 'select', label: 'ระดับสิทธิ์', options: ['Admin', 'Staff', 'Viewer'] },
  { key: '_action', type: 'none', clearSlot: true }
];

const LOG_COLS = [
  { key: 'timestamp', type: 'text', label: 'เวลา', placeholder: 'เวลา...' },
  { key: 'user', type: 'select', label: 'ผู้ทำรายการ' },
  { key: 'action', type: 'select', label: 'ประเภท Action' },
  { key: 'details', type: 'text', label: 'รายละเอียด', placeholder: 'รายละเอียด...' },
  { key: 'status', type: 'select', label: 'สถานะ' }
];

const EMPTY_MAIL_FILTER = { party: '', subject: '', status: '', mailRound: '', attachment: '' };

const TEMPLATE_PLACEHOLDERS = [
  { token: '{{customerName}}' },
  { token: '{{insuranceName}}', title: 'ชื่อบริษัทประกันปลายทาง (ใช้ในเทมเพลตส่งต่อบริษัทประกัน)' },
  { token: '{{bookingNo}}' },
  { token: '{{policyNo}}', title: 'เลขที่กรมธรรม์' },
  { token: '{{insuranceType}}', title: 'ประเภทประกัน' },
  { token: '{{policyExpiry}}' },
  { token: '{{driveLinks}}' },
  { token: '{{daysRemaining}}', title: 'จำนวนวันที่เหลือก่อนกรมธรรม์หมดอายุ ณ วันที่ส่ง' }
];

export default function App() {
  // Current User & Auth State: undefined = กำลังตรวจ session, null = ยังไม่ login
  const [currentUser, setCurrentUser] = useState(undefined);
  const [authEmailInput, setAuthEmailInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState(null);
  const isAdmin = currentUser?.role === 'Admin';
  const canEdit = !!currentUser && currentUser.role !== 'Viewer';

  // Loading overlay: นับ request เขียนข้อมูลที่ยังรอผล (> 0 = แสดง overlay กันกดซ้ำ)
  const [busyCount, setBusyCount] = useState(0);
  const [idleWarning, setIdleWarning] = useState(false);

  const endSession = (message) => {
    setCurrentUser(null);
    setIdleWarning(false);
    if (message) setAuthError(message);
  };

  // ทุก request ไป /api ผ่านตัวนี้: request เขียนข้อมูลแสดง overlay, 401 = session หมด → กลับหน้า login
  const api = async (url, opts = {}) => {
    const write = (opts.method || 'GET') !== 'GET' && url !== '/api/auth/ping';
    if (write) setBusyCount(n => n + 1);
    try {
      const res = await fetch(url, opts);
      if (res.status === 401 && url !== '/api/auth/login') {
        const data = await res.clone().json().catch(() => ({}));
        endSession(data.error || 'หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่');
      }
      return res;
    } finally {
      if (write) setBusyCount(n => n - 1);
    }
  };

  // เปิดหน้าเว็บ: ถาม server ว่ายังมี session อยู่ไหม
  useEffect(() => {
    fetch('/api/auth/ping', { method: 'POST' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setCurrentUser(d?.user || null))
      .catch(() => setCurrentUser(null));
  }, []);

  // จับการใช้งาน → ต่ออายุ session, ตรวจเวลาว่างทุก 15 วินาที
  useEffect(() => {
    if (!currentUser) return;
    let lastPing = Date.now();
    const lastActivity = () => Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now();
    const onActivity = () => {
      const now = Date.now();
      localStorage.setItem(ACTIVITY_KEY, String(now));
      setIdleWarning(false);
      if (now - lastPing < PING_MS) return;
      lastPing = now;
      api('/api/auth/ping', { method: 'POST' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => d && setCurrentUser(u => (u && (u.role !== d.user.role || u.name !== d.user.name) ? d.user : u)))
        .catch(() => {});
    };
    onActivity();
    const timer = setInterval(() => {
      const idle = Date.now() - lastActivity();
      if (idle >= IDLE_MS) {
        fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        endSession('หมดเวลาใช้งานเนื่องจากไม่มีการใช้งานเกิน 2 ชั่วโมง กรุณาเข้าสู่ระบบใหม่');
      } else {
        setIdleWarning(idle >= IDLE_MS - IDLE_WARN_MS);
      }
    }, 15000);
    window.addEventListener('click', onActivity);
    window.addEventListener('keydown', onActivity);
    return () => {
      clearInterval(timer);
      window.removeEventListener('click', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [currentUser?.email]);

  // Navigation Tabs: dashboard | inbox | needs-review | master-data | templates | settings | activity-logs
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [navOpen, setNavOpen] = useState(false); // drawer เมนูบนจอ < 1024px
  const [settingsSubTab, setSettingsSubTab] = useState('insurance'); // general | insurance | drive-links | users
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Data States
  const [dashboardData, setDashboardData] = useState({
    metrics: { total: 0, forwarded: 0, review: 0, pending: 0 },
    recentEmails: []
  });
  const [masterData, setMasterData] = useState([]);
  const [emails, setEmails] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [config, setConfig] = useState({
    system: {},
    driveLinks: [],
    users: []
  });

  // Selected Email for Detail Modal
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [reforwarding, setReforwarding] = useState(false);

  // Inbox & Needs Review filters
  const [inboxFilter, setInboxFilter] = useState('ALL');
  const [inboxFieldFilter, setInboxFieldFilter] = useState(EMPTY_MAIL_FILTER);
  const [reviewFieldFilter, setReviewFieldFilter] = useState(EMPTY_MAIL_FILTER);

  // เนื้อหาอีเมลที่เปิดอ่าน (โหลดทีละฉบับจาก /api/emails/:id/body)
  const [mailBody, setMailBody] = useState({ id: null, html: '', loading: false, error: '' });
  const [showImages, setShowImages] = useState(false);
  useEffect(() => {
    const id = selectedEmail?.id;
    setShowImages(false);
    if (!id) return;
    let cancelled = false;
    setMailBody({ id, html: '', loading: true, error: '' });
    api(`/api/emails/${encodeURIComponent(id)}/body`)
      .then(async r => {
        const d = await r.json().catch(() => ({}));
        if (!cancelled) setMailBody({ id, html: d.html || '', loading: false, error: r.ok ? '' : d.error || 'โหลดเนื้อหาอีเมลไม่สำเร็จ' });
      })
      .catch(err => !cancelled && setMailBody({ id, html: '', loading: false, error: err.message }));
    return () => { cancelled = true; };
  }, [selectedEmail?.id]);

  // Customer Modal (Add & Edit)
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const emptyCustomerForm = { name: '', email: '', phone: '', type: '', policy: '', currentInsurer: '', dataStatus: 'Valid', customerStatus: DEFAULT_CUSTOMER_STATUS, notes: '', expiry: '' };
  const [customerForm, setCustomerForm] = useState(emptyCustomerForm);
  const [masterFilter, setMasterFilter] = useState('ALL'); // ALL | INCOMPLETE | INVALID
  const [expiryMonth, setExpiryMonth] = useState(null); // Expiry Month 'YYYY-MM' | 'LATER' | null (AND กับ masterFilter)
  const [contractTarget, setContractTarget] = useState(null); // ลูกค้าที่กำลังบันทึก "ทำสัญญาแล้ว"
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Renew Modal (ต่ออายุกรมธรรม์: เจ้าหน้าที่กรอกวันหมดอายุใหม่เอง)
  const [renewTarget, setRenewTarget] = useState(null);
  const [renewExpiry, setRenewExpiry] = useState('');

  // ตัวอย่างไฟล์แนบ (ดึงจาก Google Drive ผ่าน /api/attachments โดยไม่ต้องเปิดหน้า Google Drive)
  const [previewFile, setPreviewFile] = useState(null);
  const attachmentUrl = (log, file, index) => (file.id
    ? `/api/attachments/${encodeURIComponent(file.id)}`
    : `/api/emails/${encodeURIComponent(log.id)}/attachments/${index}`);

  // ติดตามลูกค้า (คิวโทร + บันทึกการโทร)
  const [callLogs, setCallLogs] = useState([]);
  const [followFilter, setFollowFilter] = useState('ALL'); // ALL | TODAY | OVERDUE | NEVER | R1 | R2
  const [followSelectedId, setFollowSelectedId] = useState(null);
  const [callForm, setCallForm] = useState({ callResult: 'ติดต่อได้', customerStatus: DEFAULT_CUSTOMER_STATUS, nextFollowup: '', assignedAgent: '', notes: '' });

  // Template Modal (Add & Edit)
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [templateEditorMode, setTemplateEditorMode] = useState('simple'); // 'simple' | 'visual' | 'html'
  const [templateForm, setTemplateForm] = useState({
    id: '',
    name: '',
    subject: '',
    recipientType: 'ส่งถึงลูกค้า',
    status: 'Active',
    description: '',
    htmlContent: ''
  });

  // Simple Form Fields for users without HTML knowledge
  const [simpleTemplate, setSimpleTemplate] = useState(DEFAULT_SIMPLE);

  // New User Access Modal (inside Settings)
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState({ email: '', name: '', role: 'Viewer', description: '' });
  const [editingUserEmail, setEditingUserEmail] = useState(null); // null = เพิ่มใหม่, อีเมล = แก้ไขแถวนั้น
  const openUserModal = (u) => {
    setEditingUserEmail(u ? u.email : null);
    setUserForm(u ? { email: u.email, name: u.name || '', role: u.role, description: u.description || '' } : { email: '', name: '', role: 'Viewer', description: '' });
    setIsUserModalOpen(true);
  };

  // New Drive Link Modal (inside Settings)
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [driveForm, setDriveForm] = useState({ name: '', url: '', description: '' });

  // Notification Toast
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3800);
  };

  // วันนี้ (เวลาไทย) อัปเดตเมื่อรีเฟรชข้อมูลหรือกลับมาเปิดแท็บ (กันค้างข้ามเที่ยงคืน)
  const [todayIso, setTodayIso] = useState(() => bangkokTodayIso());
  useEffect(() => {
    const refreshToday = () => {
      if (document.visibilityState === 'visible') setTodayIso(bangkokTodayIso());
    };
    document.addEventListener('visibilitychange', refreshToday);
    window.addEventListener('visibilitychange', refreshToday);
    window.addEventListener('focus', refreshToday);
    return () => {
      document.removeEventListener('visibilitychange', refreshToday);
      window.removeEventListener('visibilitychange', refreshToday);
      window.removeEventListener('focus', refreshToday);
    };
  }, []);

  // Fetch All Initial Data
  const fetchAllData = async () => {
    setTodayIso(bangkokTodayIso());
    try {
      setRefreshing(true);
      // config / templates เป็นของ Admin เท่านั้น (server ตอบ 403) role อื่นไม่ต้องดึง
      const SKIP = 'skip';
      const [dashRes, masterRes, emailRes, tplRes, confRes, logRes, callRes] = await Promise.all([
        api('/api/dashboard').catch(() => null),
        api('/api/master-data').catch(() => null),
        api('/api/emails').catch(() => null),
        isAdmin ? api('/api/templates').catch(() => null) : SKIP,
        isAdmin ? api('/api/config').catch(() => null) : SKIP,
        api('/api/activity-logs').catch(() => null),
        api('/api/call-logs').catch(() => null)
      ]);
      setLoadError([dashRes, masterRes, emailRes, tplRes, confRes, logRes, callRes].some(r => r !== SKIP && (!r || !r.ok)));
      if (!isAdmin) {
        // ล้างข้อมูลของ Admin คนก่อนที่อาจค้างใน state (login สลับคนบนเครื่องเดียวกัน)
        setTemplates([]);
        setConfig({ system: {}, driveLinks: [], users: [] });
      }

      if (dashRes && dashRes.ok) {
        const d = await dashRes.json();
        setDashboardData(d);
      }
      if (masterRes && masterRes.ok) {
        const m = await masterRes.json();
        if (m.data) setMasterData(m.data);
      }
      if (emailRes && emailRes.ok) {
        const e = await emailRes.json();
        if (e.data) setEmails(e.data);
      }
      if (tplRes && tplRes.ok) {
        const t = await tplRes.json();
        if (t.data) setTemplates(t.data);
      }
      if (confRes && confRes.ok) {
        const c = await confRes.json();
        if (c.data) setConfig(c.data);
      }
      if (logRes && logRes.ok) {
        const l = await logRes.json();
        if (l.data) setActivityLogs(l.data);
      }
      if (callRes && callRes.ok) {
        const c = await callRes.json();
        if (c.data) setCallLogs(c.data);
      }
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser?.email, currentUser?.role]);

  // role ถูกลดสิทธิ์ระหว่างเปิดหน้า Settings/Template อยู่ → กลับหน้าแรก
  useEffect(() => {
    if (currentUser && !isAdmin && ADMIN_TABS.includes(currentTab)) setCurrentTab('dashboard');
  }, [currentUser?.role, currentTab]);

  // Handle Google Auth Login
  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);

    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmailInput.trim() })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setAuthError(data.message || 'ไม่สามารถเข้าสู่ระบบได้ กรุณาตรวจสอบสิทธิ์');
        return;
      }

      setCurrentUser(data.user);
      showToast(`ยินดีต้อนรับคุณ ${data.user.name} (${data.user.role})`);
    } catch (err) {
      setAuthError('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์: ' + err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    endSession(null);
  };

  // Re-forward Email
  const handleReForward = async (logId) => {
    try {
      setReforwarding(true);
      const res = await api('/api/emails/re-forward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: logId })
      });
      const data = await res.json();
      if (data.success) {
        showToast('ส่งต่ออีเมลไปยังบริษัทประกันผ่าน n8n สำเร็จ!');
        fetchAllData();
      } else {
        showToast(data.error || 'ส่งต่อไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      setReforwarding(false);
    }
  };

  // ปิดรายการ Needs Review (ไม่ส่งต่อ ไม่เพิ่มเข้า Master Data)
  const handleCloseEmail = async (logId) => {
    if (!window.confirm('ปิดรายการนี้โดยไม่ส่งต่อและไม่เพิ่มผู้ส่งเข้า Master Data ใช่หรือไม่?')) return;
    try {
      const res = await api(`/api/emails/${encodeURIComponent(logId)}/close`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast('ปิดรายการเรียบร้อย');
        fetchAllData();
      } else {
        showToast(data.error || 'ปิดรายการไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // Quick Whitelist sender from Needs Review
  const handleQuickWhitelist = async (senderEmail, customerName) => {
    try {
      const res = await api('/api/emails/whitelist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: senderEmail, name: customerName })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`เพิ่ม ${senderEmail} เข้า Master Data แล้ว อีเมลครั้งถัดไปจะส่งต่ออัตโนมัติ (ฉบับนี้ยังต้องกดส่งต่อหรือปิดรายการ)`);
        fetchAllData();
      } else {
        showToast(data.error || 'อนุมัติไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // Customer Management (Add/Edit)
  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    const emailError = emailListError(customerForm.email);
    if (emailError) {
      showToast(emailError, 'error');
      return;
    }
    try {
      const res = await api(editingCustomer ? `/api/master-data/${editingCustomer.id}` : '/api/master-data', {
        method: editingCustomer ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        // server ไม่รับ 'ทำสัญญาแล้ว' ผ่าน PUT → ตัดฟิลด์ออก (undefined = คงสถานะเดิม, ส่งค่าว่างจะล้างสถานะ)
        body: JSON.stringify({
          ...customerForm,
          email: splitEmails(customerForm.email).join(', '),
          customerStatus: customerForm.customerStatus === CONTRACT_STATUS ? undefined : customerForm.customerStatus
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'บันทึกไม่สำเร็จ', 'error');
        return;
      }
      showToast(editingCustomer ? 'แก้ไขข้อมูลลูกค้าสำเร็จ' : 'เพิ่มลูกค้าใหม่ลง Master Data เรียบร้อย');
      setIsCustomerModalOpen(false);
      fetchAllData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const handleRenew = async (e) => {
    e.preventDefault();
    try {
      const res = await api(`/api/master-data/${renewTarget.id}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiry: renewExpiry })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'ต่ออายุไม่สำเร็จ', 'error');
        return;
      }
      showToast(`ต่ออายุ ${renewTarget.name || renewTarget.email} สำเร็จ ระบบจะเริ่มรอบแจ้งเตือนใหม่`);
      setRenewTarget(null);
      fetchAllData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // Template Management (Save & Delete)
  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    if (!templateForm.name?.trim()) {
      showToast('กรุณากรอกชื่อเทมเพลต', 'error');
      return;
    }
    if (!templateForm.subject?.trim()) {
      showToast('กรุณากรอกหัวข้ออีเมล (Subject)', 'error');
      return;
    }
    try {
      const res = await api('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...templateForm,
          name: templateForm.name.trim(),
          subject: templateForm.subject.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success !== false) {
        showToast('บันทึกเทมเพลตอีเมลสำเร็จ');
        setIsTemplateModalOpen(false);
        fetchAllData();
      } else {
        showToast(data.error || 'บันทึกเทมเพลตไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const handleDeleteTemplate = async (id) => {
    if (!window.confirm('คุณแน่ใจหรือไม่ว่าต้องการลบเทมเพลตนี้?')) return;
    try {
      const res = await api(`/api/templates/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success !== false) {
        showToast('ลบเทมเพลตเรียบร้อย');
        fetchAllData();
      } else {
        showToast(data.error || 'ลบเทมเพลตไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // Master Data Export Excel (.xlsx)
  const handleExportExcel = async (rowsToExport) => {
    if (!rowsToExport || rowsToExport.length === 0) {
      showToast('ไม่มีข้อมูลลูกค้าสำหรับส่งออก', 'error');
      return;
    }
    try {
      setExportingExcel(true);
      const res = await api('/api/master-data/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: rowsToExport })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'ส่งออกไฟล์ Excel ไม่สำเร็จ', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `master-data-${todayIso}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`ส่งออกไฟล์ Excel สำเร็จ (${rowsToExport.length} รายการ)`);
    } catch (err) {
      showToast('ส่งออกไฟล์ Excel ไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  // Config Management (System, Drive links, Users)
  const handleSaveSystemConfig = async () => {
    // เกณฑ์รอบเดียวกับที่ workflow 01 ตรวจ (ว่างทั้งคู่ = ยังไม่ตั้ง, workflow จะหยุดและแจ้ง error)
    const r1 = String(config.system.r1_days_before ?? '').trim();
    const r2 = String(config.system.r2_days_before ?? '').trim();
    if ((r1 || r2) && !(/^\d+$/.test(r1) && /^\d+$/.test(r2) && +r2 >= 1 && +r2 < +r1)) {
      showToast('จำนวนวัน R1/R2 ต้องเป็นจำนวนเต็มบวก และ R2 ต้องน้อยกว่า R1 (แท็บ ข้อมูลระบบ)', 'error');
      return;
    }
    try {
      const results = await Promise.all([
        ...[
          ['r1_days_before', r1, 'R1: ส่งเมลแจ้งเตือนเมื่อเหลือไม่เกินกี่วันก่อนหมดอายุ'],
          ['r2_days_before', r2, 'R2: ส่งเมลแจ้งเตือนเมื่อเหลือไม่เกินกี่วันก่อนหมดอายุ'],
          ['admin_report_email', config.system.admin_report_email || '', 'ผู้รับรายงานสรุปการส่งประจำวัน (คั่นด้วย , ว่าง = ไม่ส่ง)'],
          ['review_alert_email', config.system.review_alert_email || '', 'ผู้รับแจ้งเตือนเมื่อมีอีเมล Needs Review (คั่นด้วย , ว่าง = ไม่ส่ง)']
        ].map(([key, value, description]) => api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key, value, description })
        })),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'insurance_name', value: config.system.insurance_name, description: 'ชื่อบริษัทประกัน' })
        }),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'insurance_email', value: config.system.insurance_email, description: 'อีเมลบริษัทประกัน' })
        }),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'auto_forward', value: String(config.system.auto_forward), description: 'Auto forward status' })
        }),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'n8n_webhook_url', value: config.system.n8n_webhook_url, description: 'n8n Webhook URL' })
        }),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'subject_prefixes', value: config.system.subject_prefixes || '', description: 'prefix หัวข้ออีเมลที่ส่งต่อบริษัทประกันได้ (คั่นด้วย ,)' })
        }),
        api('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'SYSTEM', key: 'attachment_folder_id', value: config.system.attachment_folder_id || '', description: 'ID โฟลเดอร์ Google Drive เก็บไฟล์แนบอีเมลขาเข้า' })
        })
      ]);
      if (results.some(r => !r.ok)) throw new Error('บางรายการบันทึกไม่สำเร็จ');
      showToast('บันทึกการตั้งค่าระบบลงชีต config เรียบร้อย');
      fetchAllData();
    } catch (err) {
      showToast('บันทึกการตั้งค่าไม่สำเร็จ: ' + err.message, 'error');
    }
  };

  // เพิ่ม/แก้ไขสิทธิ์: server บันทึกแบบ upsert ตามอีเมล (category USER_ACCESS) จึงใช้ endpoint เดียวกัน
  const handleAddUserAccess = async (e) => {
    e.preventDefault();
    const email = userForm.email.trim().toLowerCase();
    if (!editingUserEmail && config.users.some(u => u.email.toLowerCase() === email)) {
      showToast(`${userForm.email} มีในรายชื่ออยู่แล้ว กด "แก้ไข" ที่แถวนั้นแทน`, 'error');
      return;
    }
    try {
      const res = await api('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'USER_ACCESS',
          key: userForm.email.trim(),
          value: userForm.name.trim(),
          permissionRole: userForm.role,
          description: userForm.description
        })
      });
      if (res.ok) {
        showToast(editingUserEmail
          ? `แก้ไขสิทธิ์ ${userForm.email} เป็น ${userForm.role} แล้ว (ถ้าผู้ใช้ login อยู่ จะมีผลภายใน 5 นาที)`
          : `เพิ่มสิทธิ์ผู้ใช้งาน ${userForm.email} สำเร็จ`);
        setIsUserModalOpen(false);
        fetchAllData();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'บันทึกสิทธิ์ไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const handleDeleteUserAccess = async (email) => {
    if (!window.confirm(`คุณต้องการลบสิทธิ์ผู้ใช้ ${email} หรือไม่?`)) return;
    try {
      const res = await api(`/api/config/USER_ACCESS/${encodeURIComponent(email)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('ลบสิทธิ์ผู้ใช้เรียบร้อย');
        fetchAllData();
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const handleAddDriveLink = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'DRIVE_LINK',
          key: driveForm.name.trim(),
          value: driveForm.url.trim(),
          description: driveForm.description
        })
      });
      if (res.ok) {
        showToast(`บันทึกลิงก์ Google Drive ${driveForm.name} สำเร็จ`);
        setIsDriveModalOpen(false);
        setDriveForm({ name: '', url: '', description: '' });
        fetchAllData();
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const handleDeleteDriveLink = async (name) => {
    if (!window.confirm(`ต้องการลบลิงก์ ${name} หรือไม่?`)) return;
    try {
      const res = await api(`/api/config/DRIVE_LINK/${encodeURIComponent(name)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('ลบลิงก์สำเร็จ');
        fetchAllData();
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // ==========================================
  // ติดตามลูกค้า (Flow ขั้นตอน 4-5): คิวโทรหลังส่งอีเมล R1/R2 + บันทึกผลการโทร
  // ==========================================
  // คิวโทร = ลูกค้าที่ได้รับอีเมล R1/R2 แล้ว และสถานะยังไม่ใช่ ไม่ทำสัญญา จำแนก Call Queue Status และเรียงตามลำดับความสำคัญ
  // คำนวณใหม่เฉพาะเมื่อข้อมูลเปลี่ยน (~10,000 แถว) ไม่ใช่ทุกครั้งที่พิมพ์ค้นหา
  const followQueue = useMemo(() => {
    const callsById = {};
    callLogs.forEach(c => { (callsById[c.customerId] = callsById[c.customerId] || []).push(c); });
    return masterData
      .filter(m => (isMailSent(m.mailR1Status) || isMailSent(m.mailR2Status)) && !isClosedStatus(m.customerStatus))
      .map(m => {
        const calls = callsById[m.id] || [];
        const { next, calledToday, overdueDays, due } = classifyCallQueue(m, calls, todayIso);
        const round = isMailSent(m.mailR2Status) ? 'R2' : 'R1';
        const mailDate = round === 'R2' ? m.mailR2Date : m.mailR1Date;
        return { ...m, next, calledToday, overdueDays, due, calls, round, lastMail: `${round} ส่งแล้ว${mailDate ? ` · ${mailDate}` : ''}` };
      })
      .sort((a, b) => DUE_ORDER[a.due] - DUE_ORDER[b.due] || (a.next || '').localeCompare(b.next || ''));
  }, [masterData, callLogs, todayIso]);
  const followCounts = useMemo(() => ({
    ALL: followQueue.length,
    TODAY: followQueue.filter(f => f.due === 'TODAY').length,
    CALLED_TODAY: followQueue.filter(f => f.due === 'CALLED_TODAY').length,
    MISSED_YESTERDAY: followQueue.filter(f => f.due === 'MISSED_YESTERDAY').length,
    OVERDUE_ALL: followQueue.filter(f => f.due === 'MISSED_YESTERDAY' || f.due === 'OVERDUE').length,
    NEVER: followQueue.filter(f => f.due === 'NEVER').length
  }), [followQueue]);
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase()); // พิมพ์ลื่น ไม่รอกรองตารางใหญ่
  const followSelected = followQueue.find(f => f.id === followSelectedId) || null;
  const hideWhenPanel = followSelected ? 'min-[1200px]:max-2xl:hidden' : '';
  const followCols = useMemo(() => [
    { key: 'customer', type: 'text', label: 'ลูกค้า', placeholder: 'ชื่อ/รหัส/ประเภท...', accessor: f => [f.name, customerCode(f), f.type, f.email].filter(Boolean).join(' ') },
    { key: 'phone', type: 'text', label: 'เบอร์โทร', placeholder: 'เบอร์โทร...', className: hideWhenPanel },
    { key: 'round', type: 'select', label: 'อีเมลล่าสุด', options: ['R1', 'R2'], className: hideWhenPanel },
    { key: 'expiry', type: 'text', label: 'วันหมดอายุ', placeholder: 'วันหมดอายุ...', className: hideWhenPanel },
    { key: 'customerStatus', type: 'select', label: 'สถานะลูกค้า' },
    { key: 'due', type: 'select', label: 'คิวโทร', options: FOLLOW_DUE_OPTIONS },
    { key: '_action', type: 'none', clearSlot: true }
  ], [hideWhenPanel]);
  const followColFilter = useColumnFilters(followCols);
  const applyFollowFilter = followColFilter.apply;
  const followBaseRows = useMemo(() => followQueue.filter(f => {
    const q = deferredSearch;
    if (q && ![f.customerCode, f.name, f.phone, f.email].join(' ').toLowerCase().includes(q)) return false;
    if (followFilter === 'R1' || followFilter === 'R2') return f.round === followFilter;
    if (followFilter === 'OVERDUE_ALL') return f.due === 'MISSED_YESTERDAY' || f.due === 'OVERDUE';
    return followFilter === 'ALL' || f.due === followFilter;
  }), [followQueue, deferredSearch, followFilter]);
  const followRows = useMemo(() => applyFollowFilter(followBaseRows), [applyFollowFilter, followBaseRows]);
  const followPage = usePage(followRows, `${followFilter}|${deferredSearch}|${followColFilter.filterKey}`);
  // ประวัติลูกค้า = การโทร + อีเมลที่เกี่ยวกับลูกค้ารายนี้ เรียงล่าสุดก่อน
  const followHistory = followSelected
    ? [
        ...followSelected.calls.map(c => ({
          key: c.id,
          time: c.timestamp,
          kind: 'call',
          title: `โทร: ${c.callResult || '-'}${c.customerInterest ? ` → ${c.customerInterest}` : ''}`,
          detail: [c.agentName, c.nextAppointment ? `นัด ${c.nextAppointment}` : '', c.notes].filter(Boolean).join(' · ')
        })),
        ...emails
          .filter(e => e.customerId === followSelected.id || splitEmails(e.recipientEmail).some(x => splitEmails(followSelected.email).some(y => y.toLowerCase() === x.toLowerCase())))
          .map(e => ({ key: e.id, time: e.timestamp, kind: 'mail', title: `อีเมล: ${e.mailRound || e.subject} (${e.status || '-'})`, detail: e.subject }))
      ].sort((a, b) => String(b.time).localeCompare(String(a.time)))
    : [];
  const customerStatusBadge = status => CUSTOMER_STATUS_BADGES[status]
    || (isClosedStatus(status) ? 'bg-red-100 text-red-800' : (status || '').includes('ไม่สนใจ') ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-700');
  const dueLabel = f =>
    f.due === 'TODAY' ? { text: 'ต้องโทรวันนี้ (ยังไม่โทร)', cls: 'bg-amber-100 text-amber-800' }
    : f.due === 'CALLED_TODAY' ? { text: f.next ? `โทรแล้ววันนี้ · นัด ${f.next}` : 'โทรแล้ววันนี้', cls: 'bg-emerald-100 text-emerald-800' }
    : f.due === 'MISSED_YESTERDAY' ? { text: 'โทรไม่ทันเมื่อวาน (เลย 1 วัน)', cls: 'bg-rose-100 text-rose-800 font-semibold' }
    : f.due === 'OVERDUE' ? { text: `เลยกำหนด ${f.overdueDays} วัน (${f.next})`, cls: 'bg-red-100 text-red-800' }
    : f.due === 'NEVER' ? { text: 'ยังไม่เคยโทร', cls: 'bg-rose-100 text-rose-800' }
    : f.due === 'LATER' ? { text: `นัด ${f.next}`, cls: 'bg-slate-100 text-slate-700' }
    : { text: '-', cls: 'text-slate-400' };

  const openCallForm = f => {
    setFollowSelectedId(f.id);
    setCallForm({
      callResult: 'ติดต่อได้',
      customerStatus: f.customerStatus || '',
      nextFollowup: f.next || '',
      assignedAgent: f.assignedAgent || currentUser?.name || '',
      notes: ''
    });
  };

  const handleSaveCall = async (e) => {
    e.preventDefault();
    if (!followSelected) return;
    try {
      const res = await api('/api/call-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // ลูกค้าที่ทำสัญญาแล้ว: ส่งสถานะว่าง = server คงสถานะเดิม (call-logs ไม่รับ 'ทำสัญญาแล้ว')
        body: JSON.stringify({ ...callForm, customerStatus: callForm.customerStatus === CONTRACT_STATUS ? '' : callForm.customerStatus, customerId: followSelected.id })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'บันทึกการโทรไม่สำเร็จ', 'error');
        return;
      }
      showToast(`บันทึกการโทรของ ${followSelected.name || followSelected.email} แล้ว`);
      setCallForm(form => ({ ...form, notes: '' }));
      fetchAllData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  // Per-column filters for remaining tables
  const dashEmailFilter = useColumnFilters(DASHBOARD_EMAIL_COLS);
  const masterColFilter = useColumnFilters(MASTER_COLS);
  const templateColFilter = useColumnFilters(TEMPLATE_COLS);
  const driveColFilter = useColumnFilters(DRIVE_COLS);
  const userColFilter = useColumnFilters(USER_COLS);
  const logColFilter = useColumnFilters(LOG_COLS);
  const applyDashEmailFilter = dashEmailFilter.apply;
  const applyMasterFilter = masterColFilter.apply;
  const applyTemplateFilter = templateColFilter.apply;
  const applyDriveFilter = driveColFilter.apply;
  const applyUserFilter = userColFilter.apply;
  const applyLogFilter = logColFilter.apply;

  const masterEmailSet = useMemo(() => new Set(masterData.flatMap(m => splitEmails(m.email).map(e => e.toLowerCase()))), [masterData]);
  const isForwarded = status => ['Sent', 'Forwarded', 'Manually Forwarded'].includes(status);
  // Needs Review = อีเมลขาเข้าที่ไม่ผ่านเงื่อนไขส่งต่ออัตโนมัติ (ผู้ส่งไม่อยู่ใน Master Data หรือไม่ใช่การตอบกลับและหัวข้อไม่มี prefix)
  // ออกจากรายการเมื่อเจ้าหน้าที่ส่งต่อเอง (Manually Forwarded) หรือปิดรายการ (Closed)
  const isNeedsReview = item => item.status === 'Needs Review';
  const inMaster = email => masterEmailSet.has((email || '').trim().toLowerCase());
  const dataProblems = item => item.reviewReason || (item.dataIssues || []).join(', ');
  const dataBadge = item => (isIncomplete(item) ? 'badge-review' : item.dataStatus === 'Invalid' ? 'badge-failed' : 'badge-sent');
  const masterCounts = useMemo(() => ({
    INCOMPLETE: masterData.filter(isIncomplete).length,
    INVALID: masterData.filter(m => m.dataStatus === 'Invalid').length
  }), [masterData]);
  const masterBaseRows = useMemo(() => masterData.filter(item =>
    (masterFilter === 'INCOMPLETE' ? isIncomplete(item) : masterFilter === 'INVALID' ? item.dataStatus === 'Invalid' : true) &&
    (!expiryMonth || expiryMonthKey(item.expiry, todayIso) === expiryMonth) &&
    (!deferredSearch || [item.customerCode, item.name, item.email, item.phone, item.policy, item.notes].join(' ').toLowerCase().includes(deferredSearch))
  ), [masterData, masterFilter, expiryMonth, todayIso, deferredSearch]);
  const filteredMaster = useMemo(() => applyMasterFilter(masterBaseRows), [applyMasterFilter, masterBaseRows]);
  const masterPage = usePage(filteredMaster, `${masterFilter}|${expiryMonth}|${deferredSearch}|${masterColFilter.filterKey}`);
  const isPendingStatus = status => status === 'Pending' || status === 'Failed'; // ค้างส่ง / รอ Retry

  // Filter Emails (Dashboard, Inbox, Needs Review)
  const matchesGlobalEmailSearch = (item, q) => {
    if (!q) return true;
    return (
      (item.customerName || '').toLowerCase().includes(q) ||
      (item.recipientEmail || '').toLowerCase().includes(q) ||
      (item.subject || '').toLowerCase().includes(q) ||
      (item.id || '').toLowerCase().includes(q)
    );
  };

  const applyMailFieldFilter = (list, f) => list.filter(item => {
    if (f.party) {
      const p = f.party.trim().toLowerCase();
      if (!`${item.customerName || ''} ${item.recipientEmail || ''}`.toLowerCase().includes(p)) return false;
    }
    if (f.subject && !(item.subject || '').toLowerCase().includes(f.subject.trim().toLowerCase())) return false;
    if (f.status && (item.status || '') !== f.status) return false;
    if (f.mailRound && (item.mailRound || '') !== f.mailRound) return false;
    if (f.attachment === 'HAS' && !(item.attachments || []).length) return false;
    if (f.attachment === 'NONE' && (item.attachments || []).length > 0) return false;
    return true;
  });

  const dashboardBaseEmails = useMemo(
    () => emails.filter(item => matchesGlobalEmailSearch(item, deferredSearch)),
    [emails, deferredSearch]
  );
  const dashboardEmails = useMemo(
    () => applyDashEmailFilter(dashboardBaseEmails),
    [applyDashEmailFilter, dashboardBaseEmails]
  );

  const allNeedsReviewEmails = useMemo(() => emails.filter(isNeedsReview), [emails]);
  const sentEmails = useMemo(() => getSentEmails(emails), [emails]);

  const filteredEmails = useMemo(() => {
    const base = emails.filter(item => {
      if (!matchesGlobalEmailSearch(item, deferredSearch)) return false;
      if (inboxFilter === 'FORWARDED') return isForwarded(item.status);
      if (inboxFilter === 'REVIEW') return isNeedsReview(item);
      if (inboxFilter === 'PENDING') return isPendingStatus(item.status);
      return true;
    });
    return applyMailFieldFilter(base, inboxFieldFilter);
  }, [emails, deferredSearch, inboxFilter, inboxFieldFilter]);

  const needsReviewEmails = useMemo(() => {
    const base = allNeedsReviewEmails.filter(item => matchesGlobalEmailSearch(item, deferredSearch));
    return applyMailFieldFilter(base, reviewFieldFilter);
  }, [allNeedsReviewEmails, deferredSearch, reviewFieldFilter]);

  const filteredTemplates = useMemo(() => applyTemplateFilter(templates), [applyTemplateFilter, templates]);
  const filteredDriveLinks = useMemo(() => applyDriveFilter(config.driveLinks || []), [applyDriveFilter, config.driveLinks]);
  const filteredUsers = useMemo(() => applyUserFilter(config.users || []), [applyUserFilter, config.users]);
  const filteredActivityLogs = useMemo(() => applyLogFilter(activityLogs), [applyLogFilter, activityLogs]);

  const renderMailFilterBar = (filter, setFilter, sourceList) => {
    const statuses = [...new Set(sourceList.map(e => (e.status || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th'));
    const rounds = [...new Set(sourceList.map(e => (e.mailRound || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th'));
    const active = Object.values(filter).filter(v => String(v || '').trim() !== '').length;
    return (
      <div className="bg-white rounded-2xl border border-slate-200 px-3 py-2 flex flex-wrap items-center gap-2 text-xs shrink-0">
        <input
          type="text"
          aria-label="กรองผู้รับหรือผู้ส่ง"
          value={filter.party}
          onChange={(e) => setFilter(prev => ({ ...prev, party: e.target.value }))}
          placeholder="ผู้รับ / ผู้ส่ง..."
          className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:border-rose-400 focus:outline-none"
        />
        <input
          type="text"
          aria-label="กรองหัวข้ออีเมล"
          value={filter.subject}
          onChange={(e) => setFilter(prev => ({ ...prev, subject: e.target.value }))}
          placeholder="หัวข้ออีเมล..."
          className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:border-rose-400 focus:outline-none"
        />
        <select
          aria-label="กรองสถานะอีเมล"
          value={filter.status}
          onChange={(e) => setFilter(prev => ({ ...prev, status: e.target.value }))}
          className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:border-rose-400 focus:outline-none"
        >
          <option value="">สถานะ: ทั้งหมด</option>
          {statuses.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          aria-label="กรองรอบส่งอีเมล"
          value={filter.mailRound}
          onChange={(e) => setFilter(prev => ({ ...prev, mailRound: e.target.value }))}
          className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:border-rose-400 focus:outline-none"
        >
          <option value="">รอบส่ง: ทั้งหมด</option>
          {rounds.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        <select
          aria-label="กรองไฟล์แนบ"
          value={filter.attachment}
          onChange={(e) => setFilter(prev => ({ ...prev, attachment: e.target.value }))}
          className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:border-rose-400 focus:outline-none"
        >
          <option value="">ไฟล์แนบ: ทั้งหมด</option>
          <option value="HAS">มีไฟล์แนบ</option>
          <option value="NONE">ไม่มีไฟล์แนบ</option>
        </select>
        {active > 0 && (
          <button
            type="button"
            onClick={() => setFilter(EMPTY_MAIL_FILTER)}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            ล้างฟิลเตอร์ ({active})
          </button>
        )}
      </div>
    );
  };

  const pct = n => (dashboardData.metrics.total ? `${((n / dashboardData.metrics.total) * 100).toFixed(1)}%` : '0%');

  // ==========================================
  // TEMPLATE BUILDER & EASY EDITOR HELPERS
  // ==========================================
  // เปิดโหมดง่ายพร้อมค่าจาก HTML (รองรับทั้งธีมมาตรฐานและธีม AIA); ถ้าเป็น HTML พิเศษอื่นเปิดโหมด HTML หรือถามยืนยันก่อนดึงข้อความเมื่อผู้ใช้กดสลับเอง
  const openSimpleEditor = (html, { interactive = false } = {}) => {
    if (!html) {
      setSimpleTemplate(DEFAULT_SIMPLE);
      setTemplateForm(prev => ({ ...prev, htmlContent: buildHtmlFromSimple(DEFAULT_SIMPLE) }));
      setTemplateEditorMode('simple');
      return;
    }
    const parsed = extractSimpleFromHtml(html);
    if (parsed) {
      setSimpleTemplate(parsed);
      setTemplateEditorMode('simple');
      return;
    }
    if (interactive) {
      if (window.confirm('เทมเพลตนี้เป็น HTML พิเศษ ต้องการดึงข้อความมาแก้ในโหมดง่ายหรือไม่? (รูปแบบ HTML เดิมบางส่วนจะเปลี่ยน)')) {
        const best = extractBestEffortFromHtml(html);
        setSimpleTemplate(best);
        setTemplateForm(prev => ({ ...prev, htmlContent: buildHtmlFromSimple(best) }));
        setTemplateEditorMode('simple');
      }
      return;
    }
    setSimpleTemplate(DEFAULT_SIMPLE);
    setTemplateEditorMode('html');
    showToast('เทมเพลตนี้เป็น HTML พิเศษ — เปิดในโหมด HTML แทน (กด "แก้ไขแบบง่าย" เพื่อดึงข้อความได้)', 'info');
  };

  const handleSimpleChange = (field, value) => {
    const updated = { ...simpleTemplate, [field]: value };
    setSimpleTemplate(updated);
    setTemplateForm(prev => ({
      ...prev,
      htmlContent: buildHtmlFromSimple(updated)
    }));
  };

  const templatePresets = [
    { ...DEFAULT_SIMPLE, name: 'แจ้งข้อมูลทำประกัน', subject: 'ขอข้อมูลเพื่อดำเนินการของทำประกัน [{{bookingNo}}]' },
    {
      name: 'ขอบคุณและยืนยันรับเอกสาร',
      title: 'ขอบคุณที่ไว้วางใจทำประกันภัยกับเรา',
      titleColor: '#059669',
      greeting: 'เรียน คุณ {{customerName}},',
      subject: 'ได้รับข้อมูลและเอกสารของท่านเรียบร้อยแล้ว [{{bookingNo}}]',
      messageBody: 'เจ้าหน้าที่ได้รับเอกสารและหลักฐานการสมัครทำประกันภัยของท่านเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างการตรวจสอบความถูกต้องและออกกรมธรรม์ โดยจะแจ้งผลให้ทราบภายใน 1-2 วันทำการ ขอบคุณค่ะ',
      showBooking: true,
      showExpiry: true,
      showDrive: false,
      footer: 'ฝ่ายบริการลูกค้าและรับประกันภัย • AutoMail Insurance'
    },
    {
      name: 'ขอเอกสารเพิ่มเติม',
      title: 'แจ้งขอเอกสารเพิ่มเติมสำหรับการทำประกันภัย',
      titleColor: '#d97706',
      greeting: 'เรียน คุณ {{customerName}},',
      subject: 'แจ้งขอเอกสารเพิ่มเติมสำหรับการทำประกันภัย [{{bookingNo}}]',
      messageBody: 'จากการตรวจสอบข้อมูลเบื้องต้น เจ้าหน้าที่ขอความอนุเคราะห์ให้ท่านจัดส่งเอกสารเพิ่มเติม (สำเนาบัตรประชาชน หรือ รายการตรวจสภาพ) เพื่อนำไปประกอบการพิจารณาอนุมัติความคุ้มครอง ขอบคุณค่ะ',
      showBooking: true,
      showExpiry: true,
      showDrive: true,
      footer: 'ฝ่ายพิจารณารับประกันภัย • AutoMail Insurance'
    },
    {
      name: 'ส่งต่อบริษัทประกัน (Fwd)',
      title: 'ส่งต่อข้อมูลลูกค้าและเอกสารเพื่อออกกรมธรรม์',
      titleColor: '#7c3aed',
      greeting: 'เรียน เจ้าหน้าที่ฝ่ายพิจารณารับประกันภัย,',
      subject: 'Fwd: ข้อมูลลูกค้าและเอกสาร [{{bookingNo}}]',
      messageBody: 'ขอส่งต่อข้อมูลการทำประกันภัยของลูกค้าที่ผ่านการตรวจสอบ Whitelist กับ Master Data เรียบร้อยแล้ว รายละเอียดและลิงก์เอกสารจาก Google Drive แนบมาพร้อมนี้ รบกวนดำเนินการออกกรมธรรม์ต่อไปค่ะ',
      showBooking: true,
      showExpiry: true,
      showDrive: true,
      footer: 'ระบบส่งต่ออัตโนมัติ AutoMail Insurance & Routing System'
    }
  ];

  const applyTemplatePreset = (preset) => {
    const html = templateForm.htmlContent;
    const parsed = html ? extractSimpleFromHtml(html) : null;
    if (html && !parsed && !window.confirm('HTML ที่เขียนเองของเทมเพลตนี้จะถูกแทนที่ด้วยแม่แบบ ต้องการดำเนินการต่อหรือไม่?')) return;
    const activeSimple = templateEditorMode === 'simple' ? simpleTemplate : parsed;
    const preservedLayout = activeSimple?.layout || 'standard';
    const nextSimple = {
      layout: preservedLayout,
      title: preset.title,
      titleColor: preservedLayout === 'aia' ? (activeSimple?.titleColor || '#D31145') : preset.titleColor,
      greeting: preset.greeting,
      messageBody: preset.messageBody,
      showBooking: preset.showBooking,
      showExpiry: preset.showExpiry,
      showDrive: preset.showDrive,
      footer: preset.footer,
      footerSub: preservedLayout === 'aia' ? (activeSimple?.footerSub || '') : ''
    };
    setTemplateEditorMode('simple');
    setSimpleTemplate(nextSimple);
    setTemplateForm(prev => ({
      ...prev,
      name: prev.id ? prev.name : preset.name,
      subject: preset.subject,
      htmlContent: buildHtmlFromSimple(nextSimple)
    }));
    showToast(`โหลดข้อความแม่แบบ: ${preset.name}`);
  };

  // Placeholder insertion for Template Editor
  const insertPlaceholder = (ph) => {
    if (templateEditorMode === 'simple') {
      const newBody = simpleTemplate.messageBody + ' ' + ph;
      handleSimpleChange('messageBody', newBody);
    } else {
      setTemplateForm(prev => ({
        ...prev,
        htmlContent: prev.htmlContent + ph
      }));
    }
    showToast(`แทรกตัวแปร ${ph} เรียบร้อย`);
  };

  // Loading overlay ระหว่างรอผล API ของปุ่ม action (กันกดซ้ำ)
  const spinner = <span aria-hidden="true" className="w-6 h-6 border-[3px] border-rose-600 border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />;
  const loadingOverlay = (message) => (
    <div role="status" aria-live="polite" className="fixed inset-0 z-[100] bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl px-6 py-5 shadow-xl flex items-center gap-3 text-sm font-semibold text-slate-700">
        {spinner}
        <span>{message}</span>
      </div>
    </div>
  );
  const busyOverlay = busyCount > 0 && loadingOverlay('กำลังดำเนินการ กรุณารอสักครู่...');

  // ---- กล่องอีเมลแบบ Outlook: รายการซ้าย + อ่านขวา (จอเล็กแสดงทีละฝั่ง) ใช้ทั้งหน้า Inbox และ Needs Review ----
  const statusBadge = s => (isForwarded(s) ? 'badge-sent' : s === 'Needs Review' ? 'badge-review' : s === 'Failed' ? 'badge-failed' : 'badge-pending');
  const openEmail = selectedEmail && (emails.find(e => e.id === selectedEmail.id) || selectedEmail); // ใช้สถานะล่าสุดหลังรีเฟรช
  const mailbox = (list, emptyText) => {
    const m = openEmail;
    const items = [...list].reverse(); // ชีตเรียงเก่า → ใหม่ แสดงใหม่สุดก่อน
    const nameOf = item => item.customerName || item.recipientEmail || '(ไม่ทราบชื่อ)';
    const bodyReady = m && mailBody.id === m.id && !mailBody.loading;
    const blockedImages = bodyReady && !showImages && REMOTE_IMG.test(mailBody.html);
    return (
      <div className="flex-1 min-h-[320px] flex bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <ul aria-label="รายการอีเมล" className={`${m ? 'hidden lg:block' : 'block'} w-full lg:w-[360px] shrink-0 lg:border-r border-slate-200 overflow-y-auto divide-y divide-slate-100`}>
          {items.length === 0 && <li className="p-8 text-center text-xs text-slate-500">{emptyText}</li>}
          {items.map(item => {
            const active = m?.id === item.id;
            const name = nameOf(item);
            return (
              <li key={item.id || item._rowIndex}>
                <button
                  onClick={() => setSelectedEmail(item)}
                  aria-current={active || undefined}
                  className={`w-full text-left pl-3 pr-4 py-3 flex gap-3 border-l-4 cursor-pointer transition-colors ${active ? 'bg-rose-50 border-rose-600' : 'border-transparent hover:bg-slate-50'}`}
                >
                  <span aria-hidden="true" className={`w-9 h-9 rounded-full ${avatarColor(item.recipientEmail)} text-white font-bold text-sm flex items-center justify-center shrink-0`}>
                    {name[0].toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`text-[13px] truncate ${isNeedsReview(item) ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>{name}</span>
                      <span className="text-[11px] text-slate-500 shrink-0">{listTime(item.timestamp)}</span>
                    </span>
                    <span className="block text-xs text-slate-800 truncate">{item.subject || '(ไม่มีหัวข้อ)'}</span>
                    <span className="flex items-center gap-1.5 mt-1 min-w-0">
                      <span className={`${statusBadge(item.status)} px-1.5 rounded text-[10px] font-bold shrink-0`}>{item.status || '-'}</span>
                      {(item.attachments || []).length > 0 && <span className="text-[11px] text-slate-500 shrink-0" title="มีไฟล์แนบ">📎 {item.attachments.length}</span>}
                      <span className="text-[11px] text-slate-500 truncate">{item.errorDetail || item.mailRound}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <section aria-label="อ่านอีเมล" className={`${m ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col`}>
          {!m ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-400">
              <span className="text-4xl" aria-hidden="true">✉️</span>
              <span className="text-sm">เลือกอีเมลจากรายการเพื่ออ่าน</span>
            </div>
          ) : (
            <>
              <div className="px-4 lg:px-6 pt-4 pb-3 border-b border-slate-200 space-y-3">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <button onClick={() => setSelectedEmail(null)} className="lg:hidden px-3 py-1.5 border border-slate-200 rounded-lg font-semibold text-slate-700 cursor-pointer">← กลับ</button>
                  <div className="flex-1" />
                  {canEdit && isNeedsReview(m) && !inMaster(m.recipientEmail) && (
                    <button onClick={() => handleQuickWhitelist(m.recipientEmail, m.customerName)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">+ เพิ่มผู้ส่งเข้า Master Data</button>
                  )}
                  {canEdit && isNeedsReview(m) && (
                    <button onClick={() => handleCloseEmail(m.id)} className="px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg font-semibold cursor-pointer">ปิดรายการ</button>
                  )}
                  {canEdit && (
                    <button onClick={() => handleReForward(m.id)} disabled={reforwarding} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold cursor-pointer disabled:opacity-50">
                      {reforwarding ? 'กำลังส่งต่อ...' : 'ส่งต่อบริษัทประกัน'}
                    </button>
                  )}
                  <button onClick={() => setSelectedEmail(null)} aria-label="ปิดหน้าอ่านอีเมล" className="hidden lg:flex w-8 h-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer">✕</button>
                </div>

                <div className="flex items-start gap-3">
                  <h3 className="flex-1 min-w-0 text-lg font-bold text-slate-900 break-words">{m.subject || '(ไม่มีหัวข้อ)'}</h3>
                  <span className={`${statusBadge(m.status)} px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 mt-1`}>{m.status || '-'}</span>
                </div>

                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className={`w-10 h-10 rounded-full ${avatarColor(m.recipientEmail)} text-white font-bold flex items-center justify-center shrink-0`}>
                    {nameOf(m)[0].toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="truncate">
                      <span className="font-bold text-sm text-slate-900">{nameOf(m)}</span>{' '}
                      <span className="text-slate-500">&lt;{m.recipientEmail || '-'}&gt;</span>
                    </div>
                    <div className="text-slate-500 truncate">{isInbound(m) ? 'ผู้ส่ง · อีเมลขาเข้า' : `ส่งถึงลูกค้า · ${m.mailRound || '-'}`}</div>
                  </div>
                  <div className="text-xs text-slate-500 shrink-0">{m.timestamp}</div>
                </div>

                {m.errorDetail && (
                  <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">เหตุผล: {m.errorDetail}</div>
                )}

                {(m.attachments || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {m.attachments.map((file, index) => (
                      <div key={file.id || `${file.name}-${index}`} className="flex items-center gap-2 border border-slate-200 rounded-lg pl-3 pr-1 py-1 text-xs max-w-full">
                        <span aria-hidden="true">📎</span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-800 truncate max-w-[220px]">{file.name}</span>
                          <span className="block text-[10px] text-slate-500">{file.mimeType}{file.size ? ` • ${file.size}` : ''}</span>
                        </span>
                        <button onClick={() => setPreviewFile({ ...file, url: attachmentUrl(m, file, index) })} className="px-2 py-1 text-rose-700 hover:bg-rose-50 rounded font-semibold cursor-pointer">ดู</button>
                        <a href={`${attachmentUrl(m, file, index)}?download=1`} className="px-2 py-1 text-slate-700 hover:bg-slate-100 rounded font-semibold">ดาวน์โหลด</a>
                      </div>
                    ))}
                  </div>
                )}

                <details className="text-xs">
                  <summary className="cursor-pointer text-slate-500 hover:text-slate-700">ข้อมูลระบบ</summary>
                  <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 mt-2">
                    {[['Log ID', m.id], ['Customer ID', m.customerId], ['รอบการส่ง', m.mailRound], ['Message ID', m.messageId]].map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="text-slate-800 font-mono break-all">{value || '-'}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>

              {blockedImages && (
                <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center gap-3">
                  <span className="flex-1">บล็อกรูปภาพจากภายนอกไว้ เพื่อไม่ให้ผู้ส่งรู้ว่าเปิดอ่านอีเมลนี้แล้ว</span>
                  <button onClick={() => setShowImages(true)} className="px-3 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg font-semibold cursor-pointer">แสดงรูปภาพ</button>
                </div>
              )}
              {bodyReady && mailBody.html.length >= MAIL_BODY_LIMIT && (
                <div className="px-6 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900">เนื้อหาถูกตัดที่ 40,000 ตัวอักษร (ขีดจำกัดเซลล์ Google Sheets) ส่วนท้ายอาจแสดงไม่ครบ</div>
              )}

              <div className="flex-1 min-h-0 flex">
                {!bodyReady ? (
                  <div role="status" className="flex-1 flex items-center justify-center gap-3 text-sm text-slate-500">{spinner} กำลังโหลดเนื้อหาอีเมล...</div>
                ) : mailBody.error ? (
                  <div className="flex-1 flex items-center justify-center text-sm text-red-600 p-6 text-center">{mailBody.error}</div>
                ) : !mailBody.html ? (
                  <div className="flex-1 flex items-center justify-center text-sm text-slate-500">ไม่มีเนื้อหาอีเมลบันทึกไว้ในชีต</div>
                ) : (
                  <iframe
                    key={`${m.id}-${showImages}`}
                    title={`เนื้อหาอีเมล: ${m.subject || ''}`}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    srcDoc={mailDoc(mailBody.html, showImages)}
                    className="flex-1 w-full border-0 bg-white"
                  />
                )}
              </div>
            </>
          )}
        </section>
      </div>
    );
  };

  // ==========================================
  // RENDER: CHECKING SESSION
  // ==========================================
  if (currentUser === undefined) {
    return <div className="min-h-screen bg-rose-50">{loadingOverlay('กำลังตรวจสอบการเข้าสู่ระบบ...')}</div>;
  }

  // ==========================================
  // RENDER: LOGIN SCREEN (Page A)
  // ==========================================
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-rose-50 flex items-center justify-center p-4">
        {busyOverlay}
        <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 bg-white rounded-3xl shadow-[0_20px_60px_rgba(225,29,72,.12)] overflow-hidden">
          {/* Left Branding Hero */}
          <div className="bg-rose-600 p-6 md:p-10 text-white flex flex-col justify-between relative overflow-hidden">
            <div className="relative z-10">
              <div className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center mb-6 border border-white/20 shadow-inner">
                <span className="text-3xl">✉️</span>
              </div>
              <h1 className="font-display text-3xl font-bold mb-2">AutoMail Insurance</h1>
              <p className="text-rose-100 font-medium text-sm leading-relaxed mb-6">
                Insurance Email Automation & Routing System<br />
                ระบบตรวจสอบอีเมลจาก Master Data และส่งต่อไปยังบริษัทประกันภัยอัตโนมัติ
              </p>

              <div className="space-y-3 pt-4 border-t border-white/15 text-xs text-rose-50">
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-rose-500/40 flex items-center justify-center font-bold">⚡</span>
                  <span>ตรวจจับอีเมลเข้าอัตโนมัติผ่าน IMAP Trigger</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-rose-500/40 flex items-center justify-center font-bold">🛡️</span>
                  <span>ตรวจสอบสิทธิ์ Whitelist กับ Master Data</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-rose-500/40 flex items-center justify-center font-bold">✈️</span>
                  <span>ส่งต่อข้อมูลและไฟล์แนบไปยังบริษัทประกันทันที</span>
                </div>
              </div>
            </div>

            <div className="relative z-10 pt-8 text-[11px] text-rose-200">
              🔒 สิทธิ์เข้าใช้งานตามรายชื่อ User Access ในชีต config
            </div>
          </div>

          {/* Right Login Action Card */}
          <div className="p-6 md:p-10 flex flex-col justify-center">
            <div className="mb-6">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-600 bg-rose-50 px-2.5 py-1 rounded-md">
                Management Portal
              </span>
              <h2 className="text-2xl font-bold text-slate-800 mt-2">เข้าสู่ระบบ</h2>
              <p className="text-xs text-slate-500 mt-1">
                ลงชื่อเข้าใช้ด้วยอีเมลที่ Admin เพิ่มไว้ในรายชื่อ User Access
              </p>
            </div>

            {authError && (
              <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-start gap-2.5">
                <span className="text-base">⚠️</span>
                <div>
                  <div className="font-bold">แจ้งเตือนการเข้าสู่ระบบ</div>
                  <div className="text-[11px] mt-0.5">{authError}</div>
                </div>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  อีเมลเจ้าหน้าที่
                </label>
                <input
                  type="email"
                  required
                  value={authEmailInput}
                  onChange={(e) => setAuthEmailInput(e.target.value)}
                  placeholder="name@gmail.com หรือ email บริษัท"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 focus:outline-none transition-all shadow-xs"
                />
              </div>

              <div className="pt-3">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-3 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm shadow-rose-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                >
                  {authLoading ? (
                    <span>กำลังตรวจสอบสิทธิ์...</span>
                  ) : (
                    <>
                      <span>เข้าสู่ระบบ</span>
                      <span>→</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="mt-8 pt-6 border-t border-slate-100 text-center">
              <span className="text-[11px] text-slate-400">
                ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งานเกิน 2 ชั่วโมง
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // RENDER: MAIN APPLICATION (Logged In)
  // ==========================================
  return (
    <div className="flex min-h-screen lg:h-dvh lg:overflow-hidden bg-rose-50 font-sans text-slate-800">
      {busyOverlay}

      {/* เตือนก่อน Session Timeout 5 นาที (คลิกที่ไหนก็ได้ = ใช้งานต่อ) */}
      {idleWarning && (
        <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100%-2rem)] bg-amber-50 border border-amber-300 text-amber-900 rounded-xl shadow-lg px-4 py-3 text-xs flex items-center gap-3">
          <span>ไม่มีการใช้งานเกือบ 2 ชั่วโมง ระบบจะออกจากระบบอัตโนมัติภายใน 5 นาที</span>
          <button className="shrink-0 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold cursor-pointer">ใช้งานต่อ</button>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-xl text-xs font-medium flex items-center gap-2.5 transition-all transform animate-bounce ${
          toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white'
        }`}>
          <span>{{ error: '⚠️', info: 'ℹ️' }[toast.type] || '✅'}</span>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* LEFT SIDEBAR NAVIGATION: จอ ≥1024px ติดซ้ายถาวร, จอเล็กกว่าเป็น drawer เปิดจากปุ่มเมนูบน header */}
      {navOpen && <div aria-hidden="true" onClick={() => setNavOpen(false)} className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" />}
      <aside
        onKeyDown={e => e.key === 'Escape' && setNavOpen(false)}
        className={`fixed inset-y-0 left-0 z-40 w-[272px] shrink-0 p-3 transition-transform motion-reduce:transition-none lg:sticky lg:top-0 lg:h-screen lg:pr-0 lg:translate-x-0 lg:visible ${navOpen ? 'translate-x-0' : '-translate-x-full invisible'}`}
      >
        <div className="h-full bg-white rounded-[26px] px-3 py-4 flex flex-col gap-4">
          {/* Brand Header */}
          <div className="flex items-center gap-3 px-2 shrink-0">
            <div className="w-10 h-10 rounded-2xl bg-rose-600 flex items-center justify-center text-white -rotate-[8deg] shadow-[0_8px_18px_rgba(225,29,72,.35)] shrink-0">
              <Icon name="mail" size={22} />
            </div>
            <div className="leading-tight flex-1">
              <div className="font-display font-bold text-lg text-slate-900">Auto<span className="text-rose-600">Mail</span></div>
              <div className="text-xs text-slate-500">Insurance Portal</div>
            </div>
            <button onClick={() => setNavOpen(false)} aria-label="ปิดเมนู" className="lg:hidden w-10 h-10 rounded-full text-slate-500 hover:bg-rose-50 cursor-pointer">✕</button>
          </div>

          {/* Navigation Links (เลื่อนในตัวเองเมื่อจอเตี้ย ให้ส่วนผู้ใช้/ออกจากระบบด้านล่างเห็นเสมอ) */}
          <nav aria-label="เมนูหลัก" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 text-[13.5px] font-medium">
            {[
              { key: 'dashboard', label: 'หน้าแรก (Dashboard)' },
              { key: 'inbox', label: 'รายการอีเมล (Inbox)', count: emails.length },
              { key: 'sent', label: 'อีเมลที่ส่งไป (Sent)', count: sentEmails.length },
              { key: 'needs-review', label: 'Needs Review', count: allNeedsReviewEmails.length, hot: true },
              { key: 'master-data', label: 'Master Data (ลูกค้า)' },
              { key: 'our-customers', label: 'Our Customers (ลูกค้าของฉัน)' },
              { key: 'follow-up', label: 'ติดตามลูกค้า', count: followCounts.TODAY + followCounts.OVERDUE_ALL, hot: true },
              { key: 'templates', label: 'เทมเพลตอีเมล (Template)', admin: true },
              { key: 'settings', label: 'ตั้งค่าระบบ (Settings)', admin: true },
              { key: 'activity-logs', label: 'ประวัติการทำงาน' }
            ].filter(n => !n.admin || isAdmin).map(n => {
              const on = currentTab === n.key;
              return (
                <button
                  key={n.key}
                  onClick={() => { setCurrentTab(n.key); setNavOpen(false); }}
                  aria-current={on ? 'page' : undefined}
                  className={`w-full h-10 shrink-0 flex items-center gap-2.5 px-3 rounded-full transition-colors cursor-pointer text-left ${
                    on ? 'bg-rose-600 text-white font-semibold shadow-[0_8px_20px_rgba(225,29,72,.35)]' : 'text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                  }`}
                >
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${on ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-600'}`}>
                    <Icon name={n.key} />
                  </span>
                  <span className="flex-1 min-w-0 truncate">{n.label}</span>
                  {n.count > 0 && (
                    <span className={`text-xs font-bold leading-5 px-2 rounded-full ${
                      on ? 'bg-white text-rose-600' : n.hot ? 'bg-slate-900 text-white' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {n.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer / User Profile */}
          <div className="shrink-0 flex flex-col gap-3">
            {followCounts.OVERDUE_ALL > 0 && (
              <button
                onClick={() => { setFollowFilter('OVERDUE_ALL'); setCurrentTab('follow-up'); setNavOpen(false); }}
                className="relative overflow-hidden rounded-2xl bg-rose-600 hover:bg-rose-700 text-white p-3.5 flex items-center gap-3 text-left cursor-pointer"
              >
                <span aria-hidden="true" className="absolute -right-6 -top-6 w-20 h-20 rounded-full bg-white/15"></span>
                <span className="relative font-display text-[28px] font-bold leading-none">{followCounts.OVERDUE_ALL}</span>
                <span className="relative text-[13px] font-semibold leading-snug">ลูกค้าเลยกำหนดนัดโทร<br /><span className="font-normal underline underline-offset-2">ไปที่คิวโทร →</span></span>
              </button>
            )}

            <div className="flex items-center gap-2.5 px-1.5 py-1">
              <div className="w-10 h-10 rounded-full bg-slate-900 text-white font-display font-bold flex items-center justify-center text-[15px] shrink-0">
                {currentUser.name ? currentUser.name[0].toUpperCase() : 'U'}
              </div>
              <div className="flex-1 min-w-0 leading-tight">
                <div className="text-sm font-semibold text-slate-900 truncate" title={currentUser.email}>{currentUser.name}</div>
                <button
                  onClick={fetchAllData}
                  disabled={refreshing}
                  title="รีเฟรชข้อมูลจาก Google Sheets"
                  className={`max-w-full flex items-center gap-1.5 text-xs cursor-pointer hover:text-rose-600 ${loadError ? 'text-red-600' : 'text-slate-500'}`}
                >
                  <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${loadError ? 'bg-red-500' : 'bg-emerald-600'}`}></span>
                  <span className="truncate">
                    {loadError ? 'โหลด Sheets ไม่สำเร็จ' : refreshing ? 'กำลังซิงค์...' : 'Sheets ซิงก์แล้ว'}
                  </span>
                  <Icon name="refresh" size={12} className={`shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <button
                onClick={handleLogout}
                title="ออกจากระบบ"
                aria-label="ออกจากระบบ"
                className="w-[38px] h-[38px] shrink-0 rounded-full bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <Icon name="logout" size={17} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">

        {/* TOP HEADER BAR */}
        <header className="h-14 shrink-0 bg-rose-50/90 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <button
            data-menu-toggle
            onClick={() => setNavOpen(true)}
            aria-label="เปิดเมนู"
            aria-expanded={navOpen}
            className="lg:hidden w-10 h-10 shrink-0 rounded-full bg-white text-rose-600 flex items-center justify-center cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="relative flex-1 max-w-[520px] flex items-center">
            <Icon name="search" size={18} className="absolute left-[18px] text-rose-600" />
            <input
              type="search"
              aria-label="ค้นหา"
              placeholder="ค้นหา Booking No., อีเมล, หัวข้อ..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-12 pr-4 bg-white border-2 border-transparent rounded-full text-sm focus:border-rose-300 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline text-sm font-semibold text-slate-700">{currentUser.name}</span>
            <span className="h-10 px-4 inline-flex items-center rounded-full bg-slate-900 text-white text-[13px] font-semibold">
              {currentUser.role}
            </span>
          </div>
        </header>

        {/* VIEW CONTENTS */}
        <main className="p-4 lg:px-6 lg:pt-2 lg:pb-5 flex-1 min-h-0 flex flex-col">

          {/* ========================================================================= */}
          {/* TAB 1: DASHBOARD (หน้าแรก)                                                */}
          {/* ========================================================================= */}
          {currentTab === 'dashboard' && (
            <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
              <section aria-labelledby="pg-title" className="relative overflow-hidden shrink-0 rounded-2xl bg-rose-600 text-white px-5 py-3.5 lg:px-6">
                <div aria-hidden="true" className="absolute -right-10 -top-16 w-44 h-44 rounded-full bg-white/10"></div>
                <div className="relative flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h2 id="pg-title" className="font-display text-xl lg:text-2xl font-bold leading-tight">ภาพรวมระบบ (Dashboard)</h2>
                  <p className="text-sm text-rose-50">สรุปสถานะการรับและส่งต่ออีเมลประกันภัยอัตโนมัติ</p>
                </div>
              </section>

              {/* 4 Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-500">อีเมลทั้งหมด</div>
                    <div className="font-display text-2xl font-bold leading-tight text-slate-800 mt-1">{dashboardData.metrics.total}</div>
                  </div>
                  <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-rose-50 text-rose-600 items-center justify-center text-xl">
                    <Icon name="mail" size={22} />
                  </div>
                </div>

                <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-500">ส่งต่อบริษัทประกันแล้ว</div>
                    <div className="font-display text-2xl font-bold leading-tight text-emerald-600 mt-1">{dashboardData.metrics.forwarded}</div>
                    <div className="text-[11px] text-slate-400">{pct(dashboardData.metrics.forwarded)} ของทั้งหมด</div>
                  </div>
                  <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-emerald-50 text-emerald-600 items-center justify-center text-xl">
                    <Icon name="check" size={22} />
                  </div>
                </div>

                <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Needs Review</div>
                    <div className="font-display text-2xl font-bold leading-tight text-amber-500 mt-1">{allNeedsReviewEmails.length}</div>
                    <div className="text-[11px] text-amber-600 font-medium">ไม่อยู่ใน Master Data</div>
                  </div>
                  <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-amber-50 text-amber-600 items-center justify-center text-xl">
                    <Icon name="needs-review" size={22} />
                  </div>
                </div>

                <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-500">รอดำเนินการ</div>
                    <div className="font-display text-2xl font-bold leading-tight text-rose-600 mt-1">{dashboardData.metrics.pending}</div>
                    <div className="text-[11px] text-slate-400">{pct(dashboardData.metrics.pending)} ของทั้งหมด</div>
                  </div>
                  <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-slate-100 text-slate-600 items-center justify-center text-xl">
                    <Icon name="activity-logs" size={22} />
                  </div>
                </div>
              </div>

              {/* Recent Emails Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col min-h-0 lg:min-h-[200px]">
                <div className="px-5 py-3.5 shrink-0 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-slate-800">รายการอีเมลล่าสุด</h3>
                    <p className="text-[11px] text-slate-400">อีเมลที่เข้ามาในระบบล่าสุดผ่าน IMAP Listener</p>
                  </div>
                  <button
                    onClick={() => setCurrentTab('inbox')}
                    className="text-xs text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                  >
                    ดูทั้งหมดใน Inbox →
                  </button>
                </div>

                <div className="overflow-auto min-h-0">
                  <table className="w-full text-left text-xs min-w-[720px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="p-3.5 pl-5">วันที่/เวลา</th>
                        <th className="p-3.5">อีเมลผู้รับ</th>
                        <th className="p-3.5">หัวข้อ</th>
                        <th className="p-3.5">สถานะ</th>
                        <th className="p-3.5 text-right pr-5">การดำเนินการ</th>
                      </tr>
                      <ColumnFilterRow
                        columns={DASHBOARD_EMAIL_COLS}
                        rows={dashboardBaseEmails}
                        filters={dashEmailFilter.filters}
                        onChange={dashEmailFilter.setFilter}
                        onClear={dashEmailFilter.clearFilters}
                        activeCount={dashEmailFilter.activeCount}
                      />
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboardEmails.slice(0, 6).map((item, idx) => (
                        <tr key={item.id || idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3.5 pl-5 text-slate-500 whitespace-nowrap">{item.timestamp}</td>
                          <td className="p-3.5 font-medium text-slate-800">{item.recipientEmail}</td>
                          <td className="p-3.5 text-slate-700 font-medium truncate max-w-xs">{item.subject}</td>
                          <td className="p-3.5">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isForwarded(item.status) ? 'badge-sent' :
                              item.status === 'Needs Review' ? 'badge-review' : 'badge-pending'
                            }`}>
                              {item.status || '-'}
                            </span>
                          </td>
                          <td className="p-3.5 text-right pr-5">
                            <button
                              onClick={() => { setInboxFilter('ALL'); setSelectedEmail(item); setCurrentTab('inbox'); }}
                              className="px-3 py-1 whitespace-nowrap bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 rounded-lg font-medium transition-colors cursor-pointer"
                            >
                              ดูรายละเอียด
                            </button>
                          </td>
                        </tr>
                      ))}
                      {dashboardEmails.length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-slate-400">ไม่พบรายการที่ตรงกับตัวกรอง</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: INBOX (รายการอีเมล)                                                 */}
          {/* ========================================================================= */}
          {currentTab === 'inbox' && (
            <div className="flex flex-col gap-4 h-[calc(100dvh-5.5rem)] min-h-[420px] lg:h-auto lg:min-h-0 lg:flex-1">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <h2 className="page-title">รายการอีเมล (Inbox)</h2>
                  <p className="text-xs text-slate-500">จัดการอีเมลขาเข้าทั้งหมดและตรวจสอบสถานะการส่งต่อ</p>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                  <button
                    onClick={() => setInboxFilter('ALL')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      inboxFilter === 'ALL' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ทั้งหมด ({emails.length})
                  </button>
                  <button
                    onClick={() => setInboxFilter('FORWARDED')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      inboxFilter === 'FORWARDED' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ส่งต่อแล้ว ({emails.filter(e => isForwarded(e.status)).length})
                  </button>
                  <button
                    onClick={() => setInboxFilter('REVIEW')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      inboxFilter === 'REVIEW' ? 'bg-white text-amber-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Needs Review ({allNeedsReviewEmails.length})
                  </button>
                  <button
                    onClick={() => setInboxFilter('PENDING')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      inboxFilter === 'PENDING' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    รอดำเนินการ ({emails.filter(e => isPendingStatus(e.status)).length})
                  </button>
                </div>
              </div>

              {renderMailFilterBar(inboxFieldFilter, setInboxFieldFilter, emails)}

              {mailbox(filteredEmails, 'ไม่มีอีเมลในตัวกรองนี้')}
            </div>
          )}

          {currentTab === 'sent' && (
            <SentEmails
              sentEmails={sentEmails}
              searchQuery={searchQuery}
              canEdit={canEdit}
              api={api}
              mailDoc={mailDoc}
              REMOTE_IMG={REMOTE_IMG}
              MAIL_BODY_LIMIT={MAIL_BODY_LIMIT}
              statusBadge={statusBadge}
              attachmentUrl={attachmentUrl}
              onPreviewFile={setPreviewFile}
              onReForward={handleReForward}
              reforwarding={reforwarding}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 3: NEEDS REVIEW (คัดกรองเมลไม่อยู่ใน Whitelist)                         */}
          {/* ========================================================================= */}
          {currentTab === 'needs-review' && (
            <div className="flex flex-col gap-4 h-[calc(100dvh-5.5rem)] min-h-[420px] lg:h-auto lg:min-h-0 lg:flex-1">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="page-title">Needs Review (ไม่พบใน Master Data)</h2>
                  <p className="text-xs text-slate-500">อีเมลขาเข้าที่ระบบไม่ส่งต่ออัตโนมัติ เจ้าหน้าที่ต้องตรวจสอบก่อน (ตรวจสอบ → ส่งต่ออีกครั้ง / เพิ่มผู้ส่งเข้า Master Data / ปิดรายการ)</p>
                </div>
                <div className="bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold">
                  {needsReviewEmails.length === allNeedsReviewEmails.length
                    ? `${allNeedsReviewEmails.length} รายการรอการตรวจสอบ`
                    : `แสดง ${needsReviewEmails.length} / ${allNeedsReviewEmails.length} รายการรอการตรวจสอบ`}
                </div>
              </div>

              {renderMailFilterBar(reviewFieldFilter, setReviewFieldFilter, allNeedsReviewEmails)}

              {mailbox(needsReviewEmails, 'ไม่มีอีเมลที่รอตรวจสอบ')}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 4: MASTER DATA (รายการลูกค้าที่ได้รับอนุญาต)                             */}
          {/* ========================================================================= */}
          {currentTab === 'master-data' && (
            <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="page-title">Master Data (รายการอีเมลที่อนุญาต)</h2>
                  <p className="text-xs text-slate-500">รายชื่อลูกค้าและคู่ค้าที่ระบบอนุญาตให้ Auto Forward ไปยังบริษัทประกัน</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={exportingExcel || filteredMaster.length === 0}
                    onClick={() => handleExportExcel(filteredMaster)}
                    className="px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {exportingExcel
                      ? 'กำลังส่งออก...'
                      : filteredMaster.length !== masterData.length
                        ? `Export (${filteredMaster.length})`
                        : `Export Excel (${masterData.length})`}
                  </button>
                  {filteredMaster.length !== masterData.length && (
                    <button
                      type="button"
                      disabled={exportingExcel || masterData.length === 0}
                      onClick={() => handleExportExcel(masterData)}
                      className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Export ทั้งหมด ({masterData.length})
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setIsExcelImportOpen(true)}
                      className="px-3.5 py-2 bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                    >
                      Import Excel
                    </button>
                  )}
                  {canEdit && (
                  <button
                    onClick={() => {
                      setEditingCustomer(null);
                      setCustomerForm(emptyCustomerForm);
                      setIsCustomerModalOpen(true);
                    }}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                  >
                    + เพิ่มรายการ
                  </button>
                  )}
                </div>
              </div>

              <ExpiryMonthCards customers={masterData} todayIso={todayIso} value={expiryMonth} onChange={setExpiryMonth} />

              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  ['ALL', `ทั้งหมด (${masterData.length})`],
                  ['INCOMPLETE', `ข้อมูลไม่ครบ (${masterCounts.INCOMPLETE})`],
                  ['INVALID', `Invalid (${masterCounts.INVALID})`]
                ].map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setMasterFilter(key)}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer border ${masterFilter === key ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
                {masterFilter === 'INCOMPLETE' && (
                  <span className="self-center text-slate-500">ลูกค้ากลุ่มนี้จะไม่ได้รับอีเมลแจ้งเตือนจนกว่าจะแก้อีเมลหรือเพิ่มวันหมดอายุ (กดปุ่ม ต่ออายุ เพื่อใส่วันหมดอายุ)</span>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col min-h-0 lg:min-h-[200px]">
                <div className="overflow-auto min-h-0">
                <table className="w-full text-left text-xs min-w-[720px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 pl-5">รหัสลูกค้า</th>
                      <th className="p-3.5">อีเมล (Whitelist)</th>
                      <th className="p-3.5">เบอร์โทร</th>
                      <th className="p-3.5">ชื่อ / หมายเหตุ</th>
                      <th className="p-3.5">ประเภทประกัน</th>
                      <th className="p-3.5">วันหมดอายุ</th>
                      <th className="p-3.5 text-center">สถานะ</th>
                      <th className="p-3.5 text-center">สถานะลูกค้า</th>
                      <th className="p-3.5 text-right pr-5">จัดการ</th>
                    </tr>
                    <ColumnFilterRow
                      columns={MASTER_COLS}
                      rows={masterBaseRows}
                      filters={masterColFilter.filters}
                      onChange={masterColFilter.setFilter}
                      onClear={masterColFilter.clearFilters}
                      activeCount={masterColFilter.activeCount}
                    />
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {masterPage.rows.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 pl-5 text-slate-400 font-mono whitespace-nowrap">{customerCode(item) || '-'}</td>
                        <td className="p-3.5 font-bold text-slate-800"><EmailList value={item.email} /></td>
                        <td className="p-3.5 text-slate-600 max-w-[180px] truncate" title={item.phone || ''}>{item.phone || '-'}</td>
                        <td className="p-3.5 text-slate-700">{item.name || item.notes || '-'}</td>
                        <td className="p-3.5 text-slate-600">{item.type || '-'}</td>
                        <td className="p-3.5 text-slate-600">{item.expiry || '-'}</td>
                        <td className="p-3.5 text-center">
                          <span className={`${dataBadge(item)} px-2.5 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap`}>
                            {isIncomplete(item) ? 'ข้อมูลไม่ครบ' : item.dataStatus || 'Valid'}
                          </span>
                          {isIncomplete(item) && <div className="text-[11px] text-amber-700">{dataProblems(item)}</div>}
                        </td>
                        <td className="p-3.5 text-center">
                          {item.customerStatus
                            ? <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap ${customerStatusBadge(item.customerStatus)}`}>{item.customerStatus}</span>
                            : <span className="text-slate-400">-</span>}
                        </td>
                        <td className="p-3.5 text-right pr-5 whitespace-nowrap">
                          {canEdit && (<>
                          <button
                            onClick={() => {
                              setRenewTarget(item);
                              setRenewExpiry('');
                            }}
                            className="px-3 py-1 text-emerald-600 hover:bg-emerald-50 rounded-lg font-semibold cursor-pointer"
                          >
                            ต่ออายุ
                          </button>
                          {item.customerStatus !== CONTRACT_STATUS && (
                            <button
                              onClick={() => setContractTarget(item)}
                              className="px-3 py-1 text-sky-700 hover:bg-sky-50 rounded-lg font-semibold cursor-pointer"
                            >
                              ทำสัญญาแล้ว
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEditingCustomer(item);
                              setCustomerForm({
                                name: item.name,
                                email: item.email,
                                phone: item.phone,
                                type: item.type,
                                policy: item.policy,
                                currentInsurer: item.currentInsurer,
                                dataStatus: item.dataStatus,
                                customerStatus: item.customerStatus,
                                notes: item.notes,
                                expiry: item.expiry
                              });
                              setIsCustomerModalOpen(true);
                            }}
                            className="px-3 py-1 text-rose-600 hover:bg-rose-50 rounded-lg font-semibold cursor-pointer"
                          >
                            แก้ไข
                          </button>
                          </>)}
                        </td>
                      </tr>
                    ))}
                    {!masterPage.total && (
                      <tr><td colSpan={9} className="p-6 text-center text-slate-400">ไม่มีลูกค้าที่ตรงกับตัวกรอง</td></tr>
                    )}
                  </tbody>
                </table>
                </div>
                <Pager {...masterPage} />
              </div>
            </div>
          )}

          {currentTab === 'our-customers' && (
            <OurCustomers
              masterData={masterData}
              todayIso={todayIso}
              canEdit={canEdit}
              templates={templates}
              api={api}
              showToast={showToast}
              onSent={fetchAllData}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB: FOLLOW-UP (ติดตามลูกค้า: คิวโทร + บันทึกการโทร)                        */}
          {/* ========================================================================= */}
          {currentTab === 'follow-up' && (
            <div className="flex flex-col gap-4 lg:flex-1 min-[1200px]:min-h-0">
              <div>
                <h2 className="page-title">ติดตามลูกค้า</h2>
                <p className="text-xs text-slate-500">คิวโทรหลังส่งอีเมลแจ้งเตือน R1/R2 และบันทึกผลการโทร (บันทึกลงชีต Call_Logs และอัปเดตสถานะลูกค้าใน Master Data)</p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  ['TODAY', 'ต้องโทรวันนี้ (ยังไม่โทร)', 'text-amber-600'],
                  ['CALLED_TODAY', 'โทรแล้ววันนี้', 'text-emerald-600'],
                  ['MISSED_YESTERDAY', 'โทรไม่ทัน (เมื่อวาน)', 'text-rose-600'],
                  ['OVERDUE_ALL', 'เลยกำหนดทั้งหมด', 'text-red-600'],
                  ['NEVER', 'ยังไม่เคยโทร', 'text-rose-700']
                ].map(([key, label, color]) => (
                  <button
                    key={key}
                    onClick={() => setFollowFilter(key)}
                    className={`text-left bg-white border rounded-2xl px-4 py-3 cursor-pointer ${followFilter === key ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-200 hover:border-slate-300'}`}
                  >
                    <div className="text-xs text-slate-500">{label}</div>
                    <div className={`text-2xl font-black leading-tight ${color}`}>{followCounts[key]}</div>
                  </button>
                ))}
              </div>

              <div className="flex flex-col min-[1200px]:flex-row gap-4 items-start min-[1200px]:items-stretch min-[1200px]:flex-1 min-[1200px]:min-h-0">
                {/* แผงบันทึกการโทรเปิดอยู่บนจอ ≥1200px (เช่น 1275px ที่ Windows 150%) → ซ่อนคอลัมน์รองให้ตารางไม่เบียด, ข้อมูลเดียวกันอยู่ในแผงแล้ว */}
                <div className="flex-1 min-w-0 w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col min-[1200px]:min-h-0">
                  <div className="flex flex-wrap gap-1.5 p-3 border-b border-slate-200 text-xs">
                    {[
                      ['ALL', `ทั้งหมด (${followCounts.ALL})`],
                      ['TODAY', `ต้องโทรวันนี้ (ยังไม่โทร) (${followCounts.TODAY})`],
                      ['CALLED_TODAY', `โทรแล้ววันนี้ (${followCounts.CALLED_TODAY})`],
                      ['MISSED_YESTERDAY', `โทรไม่ทัน (เมื่อวาน) (${followCounts.MISSED_YESTERDAY})`],
                      ['OVERDUE_ALL', `เลยกำหนดทั้งหมด (${followCounts.OVERDUE_ALL})`],
                      ['NEVER', `ยังไม่เคยโทร (${followCounts.NEVER})`],
                      ['R1', 'หลังส่ง R1'],
                      ['R2', 'หลังส่ง R2']
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => setFollowFilter(key)}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer border ${followFilter === key ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="relative overflow-auto min-h-0">
                    <table className={`w-full text-left text-xs min-w-[720px] ${followSelected ? 'min-[1200px]:max-2xl:min-w-0' : ''}`}>
                      <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="p-3.5 pl-5">ลูกค้า</th>
                          <th className={`p-3.5 ${hideWhenPanel}`}>เบอร์โทร</th>
                          <th className={`p-3.5 ${hideWhenPanel}`}>อีเมลล่าสุด</th>
                          <th className={`p-3.5 ${hideWhenPanel}`}>วันหมดอายุ</th>
                          <th className="p-3.5">สถานะลูกค้า</th>
                          <th className="p-3.5">นัดครั้งถัดไป / คิวโทร</th>
                          <th className="p-3.5 pr-5"><span className="sr-only">การดำเนินการ</span></th>
                        </tr>
                        <ColumnFilterRow
                          columns={followCols}
                          rows={followBaseRows}
                          filters={followColFilter.filters}
                          onChange={followColFilter.setFilter}
                          onClear={followColFilter.clearFilters}
                          activeCount={followColFilter.activeCount}
                        />
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {followRows.length === 0 && (
                          <tr><td colSpan={7} className="p-6 text-center text-slate-400">ไม่มีลูกค้าในคิวนี้</td></tr>
                        )}
                        {followPage.rows.map(f => {
                          const due = dueLabel(f);
                          return (
                            <tr key={f.id} className={followSelectedId === f.id ? 'bg-rose-50/70' : 'hover:bg-slate-50/80'}>
                              <td className="p-3.5 pl-5 min-w-[150px]">
                                <div className="font-bold text-slate-800">{f.name || <EmailList value={f.email} />}</div>
                                <div className="text-[11px] text-slate-500"><span className="font-mono">{customerCode(f)}</span> · {f.type || '-'}</div>
                              </td>
                              <td className={`p-3.5 whitespace-nowrap ${hideWhenPanel}`}>{f.phone || '-'}</td>
                              <td className={`p-3.5 whitespace-nowrap ${hideWhenPanel}`}>{f.lastMail}</td>
                              <td className={`p-3.5 whitespace-nowrap ${hideWhenPanel}`}>{f.expiry || '-'}</td>
                              <td className="p-3.5"><span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap ${customerStatusBadge(f.customerStatus)}`}>{f.customerStatus || '-'}</span></td>
                              <td className="p-3.5 whitespace-nowrap"><span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${due.cls}`}>{due.text}</span></td>
                              <td className="p-3.5 pr-5 text-right">
                                {canEdit && <button
                                  onClick={() => openCallForm(f)}
                                  className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap cursor-pointer ${followSelectedId === f.id ? 'bg-rose-600 text-white' : 'border border-rose-200 text-rose-700 hover:bg-rose-50'}`}
                                >
                                  บันทึกการโทร
                                </button>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pager {...followPage} />
                  <p className="px-4 py-3 border-t border-slate-200 text-[11px] text-slate-500">แสดงลูกค้าที่ได้รับอีเมล R1/R2 แล้ว และสถานะยังไม่ใช่ "ไม่ทำสัญญา" เรียง ต้องโทรวันนี้ → โทรไม่ทัน (เมื่อวาน) → เลยกำหนด → ยังไม่เคยโทร → โทรแล้ววันนี้ → นัดล่วงหน้า</p>
                </div>

                {followSelected && (
                  <aside className="w-full min-[1200px]:w-[340px] shrink-0 bg-white rounded-2xl border border-slate-200 shadow-xs min-[1200px]:overflow-y-auto">
                    <div className="p-4 border-b border-slate-200 flex justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">บันทึกการโทร</div>
                        <div className="text-base font-bold text-slate-800">{followSelected.name || followSelected.email}</div>
                        <div className="text-xs text-slate-600"><span className="font-mono">{customerCode(followSelected)}</span> · {followSelected.phone || 'ไม่มีเบอร์โทร'} · {followSelected.policy || '-'} · หมดอายุ {followSelected.expiry || '-'}</div>
                      </div>
                      <button onClick={() => setFollowSelectedId(null)} aria-label="ปิดแผงบันทึกการโทร" className="w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
                    </div>

                    <form onSubmit={handleSaveCall} className="p-4 space-y-3 text-xs">
                      <fieldset>
                        <legend className="font-semibold text-slate-700 mb-1.5">ผลการโทร</legend>
                        <div className="flex flex-wrap gap-1.5">
                          {['ติดต่อได้', 'ไม่รับสาย', 'เบอร์ไม่ถูกต้อง'].map(r => (
                            <button
                              key={r}
                              type="button"
                              aria-pressed={callForm.callResult === r}
                              onClick={() => setCallForm({ ...callForm, callResult: r })}
                              className={`px-3 py-1.5 rounded-lg border cursor-pointer ${callForm.callResult === r ? 'border-rose-600 bg-rose-50 text-rose-700 font-bold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                      <div>
                        <label htmlFor="call-status" className="block font-semibold text-slate-700 mb-1">สถานะลูกค้า</label>
                        <select
                          id="call-status"
                          value={callForm.customerStatus}
                          onChange={(e) => (e.target.value === CONTRACT_STATUS
                            ? setContractTarget(followSelected)
                            : setCallForm({ ...callForm, customerStatus: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                        >
                          {!callForm.customerStatus && <option value="">— ยังไม่ระบุ —</option>}
                          {CUSTOMER_STATUSES.map(st => (
                            <option key={st} value={st}>{st}{CUSTOMER_STATUS_HINTS[st] || ''}</option>
                          ))}
                          {callForm.customerStatus && !CUSTOMER_STATUSES.includes(callForm.customerStatus) && <option>{callForm.customerStatus}</option>}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="call-next" className="block font-semibold text-slate-700 mb-1">นัดครั้งถัดไป</label>
                          <input
                            id="call-next"
                            type="date"
                            min={followSelected?.next && callForm.nextFollowup === followSelected.next && followSelected.next < todayIso ? followSelected.next : todayIso}
                            value={callForm.nextFollowup}
                            onChange={(e) => setCallForm({ ...callForm, nextFollowup: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                          />
                        </div>
                        <div>
                          <label htmlFor="call-agent" className="block font-semibold text-slate-700 mb-1">ผู้รับผิดชอบ</label>
                          <input
                            id="call-agent"
                            type="text"
                            value={callForm.assignedAgent}
                            onChange={(e) => setCallForm({ ...callForm, assignedAgent: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="call-notes" className="block font-semibold text-slate-700 mb-1">บันทึก</label>
                        <textarea
                          id="call-notes"
                          rows={3}
                          value={callForm.notes}
                          onChange={(e) => setCallForm({ ...callForm, notes: e.target.value })}
                          placeholder="สรุปสิ่งที่คุยกับลูกค้า"
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400">ไม่ใส่วันนัด = ล้างวันนัดเดิมของลูกค้ารายนี้</p>
                      <div className="flex justify-end gap-2 pt-1">
                        <button type="button" onClick={() => setFollowSelectedId(null)} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer">ยกเลิก</button>
                        <button type="submit" className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-xs cursor-pointer">บันทึกผลการโทร</button>
                      </div>
                    </form>

                    <div className="p-4 border-t border-slate-200">
                      <h3 className="text-xs font-bold text-slate-700 mb-2">ประวัติลูกค้า</h3>
                      {followHistory.length === 0 ? (
                        <p className="text-xs text-slate-400">ยังไม่มีประวัติ</p>
                      ) : (
                        <ol className="space-y-2.5">
                          {followHistory.map(h => (
                            <li key={h.key} className="flex gap-2.5 text-xs">
                              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${h.kind === 'call' ? 'bg-rose-600' : 'bg-emerald-600'}`}></span>
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-800">{h.title}</div>
                                <div className="text-[11px] text-slate-500 break-words">{h.time}{h.detail ? ` · ${h.detail}` : ''}</div>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </aside>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: EMAIL TEMPLATES (เทมเพลตอีเมล HTML)                                  */}
          {/* ========================================================================= */}
          {currentTab === 'templates' && isAdmin && (
            <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="page-title">เทมเพลตอีเมล (Email Templates)</h2>
                  <p className="text-xs text-slate-500">จัดการเนื้อหาอีเมลและโค้ด HTML สำหรับส่งแจ้งลูกค้าและบริษัทประกัน</p>
                </div>
                <button
                  onClick={() => {
                    setSimpleTemplate(DEFAULT_SIMPLE);
                    setTemplateEditorMode('simple');
                    setTemplateForm({
                      id: '',
                      name: '',
                      subject: 'ขอข้อมูลเพื่อดำเนินการของทำประกัน [{{bookingNo}}]',
                      recipientType: 'ส่งถึงลูกค้า',
                      status: 'Active',
                      description: 'เทมเพลตสำหรับส่งแจ้งข้อมูลลูกค้า',
                      htmlContent: buildHtmlFromSimple(DEFAULT_SIMPLE)
                    });
                    setIsTemplateModalOpen(true);
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  + สร้างเทมเพลต
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto min-h-0 lg:min-h-[200px]">
                <table className="w-full text-left text-xs min-w-[720px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 pl-5">ชื่อเทมเพลต</th>
                      <th className="p-3.5">หัวข้อ (Subject)</th>
                      <th className="p-3.5">ประเภท</th>
                      <th className="p-3.5 text-center">สถานะ</th>
                      <th className="p-3.5 text-right pr-5">จัดการ</th>
                    </tr>
                    <ColumnFilterRow
                      columns={TEMPLATE_COLS}
                      rows={templates}
                      filters={templateColFilter.filters}
                      onChange={templateColFilter.setFilter}
                      onClear={templateColFilter.clearFilters}
                      activeCount={templateColFilter.activeCount}
                    />
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTemplates.map((t, idx) => (
                      <tr key={t.id || idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 pl-5 font-bold text-slate-800">{t.name}</td>
                        <td className="p-3.5 text-slate-700 font-medium">{t.subject}</td>
                        <td className="p-3.5">
                          <span className="bg-rose-50 text-rose-700 px-2 py-0.5 rounded text-xs font-medium">
                            {t.recipientType}
                          </span>
                        </td>
                        <td className="p-3.5 text-center">
                          <span className="badge-sent px-2 py-0.5 rounded-full font-bold text-[11px]">
                            {t.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right pr-5 space-x-2 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setTemplateForm(t);
                              openSimpleEditor(t.htmlContent);
                              setIsTemplateModalOpen(true);
                            }}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 rounded-lg font-semibold cursor-pointer transition-colors"
                          >
                            ✏️ แก้ไขเทมเพลต
                          </button>
                          <button
                            onClick={() => handleDeleteTemplate(t.id)}
                            className="px-2.5 py-1 text-red-500 hover:bg-red-50 rounded-lg font-medium cursor-pointer"
                          >
                            ลบ
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredTemplates.length === 0 && (
                      <tr><td colSpan={5} className="p-6 text-center text-slate-400">ไม่พบเทมเพลตที่ตรงกับตัวกรอง</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 6: SYSTEM SETTINGS (ตั้งค่าระบบ - ชีต config)                            */}
          {/* ========================================================================= */}
          {currentTab === 'settings' && isAdmin && (
            <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
              <div>
                <h2 className="page-title">ตั้งค่าระบบ (System Settings)</h2>
                <p className="text-xs text-slate-500">ซิงค์การตั้งค่าทั้งหมดลงใน Google Sheet แผ่นงาน: <code className="bg-rose-50 text-rose-700 px-1.5 py-0.5 rounded font-mono font-bold">config</code></p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden lg:min-h-0 lg:flex-1 grid grid-cols-1 md:grid-cols-[220px_1fr]">
                {/* Left Sub-tabs */}
                <div className="p-2.5 border-b md:border-b-0 md:border-r border-slate-200 flex md:flex-col gap-1 overflow-x-auto text-[13.5px] font-semibold">
                  <button
                    onClick={() => setSettingsSubTab('insurance')}
                    className={`shrink-0 whitespace-nowrap md:w-full text-left min-h-11 px-4 py-2.5 rounded-full transition-colors cursor-pointer ${
                      settingsSubTab === 'insurance' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                    }`}
                  >
                    อีเมลบริษัทประกัน
                  </button>
                  <button
                    onClick={() => setSettingsSubTab('general')}
                    className={`shrink-0 whitespace-nowrap md:w-full text-left min-h-11 px-4 py-2.5 rounded-full transition-colors cursor-pointer ${
                      settingsSubTab === 'general' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                    }`}
                  >
                    ข้อมูลทั่วไป & Webhook
                  </button>
                  <button
                    onClick={() => setSettingsSubTab('drive-links')}
                    className={`shrink-0 whitespace-nowrap md:w-full text-left min-h-11 px-4 py-2.5 rounded-full transition-colors cursor-pointer ${
                      settingsSubTab === 'drive-links' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                    }`}
                  >
                    ไฟล์แนบ Google Drive
                  </button>
                  <button
                    onClick={() => setSettingsSubTab('users')}
                    className={`shrink-0 whitespace-nowrap md:w-full text-left min-h-11 px-4 py-2.5 rounded-full transition-colors cursor-pointer ${
                      settingsSubTab === 'users' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                    }`}
                  >
                    จัดการสิทธิ์ผู้ใช้งาน (Users)
                  </button>
                </div>

                {/* Subtab Contents */}
                <div className="p-4 lg:p-6 min-w-0 space-y-5 lg:overflow-y-auto">
                  {/* Subtab 1: Insurance Email */}
                  {settingsSubTab === 'insurance' && (
                    <div className="space-y-4 max-w-lg">
                      <div className="border-b border-slate-100 pb-3">
                        <h3 className="font-bold text-sm text-slate-800">อีเมลบริษัทประกัน (กำหนดเพียง 1 รายการ)</h3>
                        <p className="text-xs text-slate-500">สำหรับส่งต่อ (Auto Forward) อีเมลที่ผ่านการตรวจสอบจาก Master Data</p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อบริษัทประกัน</label>
                        <input
                          type="text"
                          value={config.system.insurance_name || ''}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, insurance_name: e.target.value } })}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">อีเมลผู้รับ</label>
                        <input
                          type="email"
                          value={config.system.insurance_email || ''}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, insurance_email: e.target.value } })}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500"
                        />
                        <span className="text-[11px] text-slate-400 mt-1 block">กำหนดค่าอีเมลระบบปลายทาง</span>
                      </div>

                      <div className="pt-3 flex items-center justify-between border-t border-slate-100">
                        <div>
                          <div className="text-xs font-bold text-slate-800">เปิดใช้งาน Auto Forward</div>
                          <div className="text-[11px] text-slate-500">ส่งต่ออัตโนมัติเมื่อมีเมลตรงกับ Master Data</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={String(config.system.auto_forward).toLowerCase() === 'true'}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, auto_forward: e.target.checked ? 'true' : 'false' } })}
                          className="w-5 h-5 accent-rose-600 rounded cursor-pointer"
                        />
                      </div>

                      <div className="pt-3 border-t border-slate-100">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Prefix หัวข้ออีเมลที่ส่งต่อได้</label>
                        <input
                          type="text"
                          value={config.system.subject_prefixes || ''}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, subject_prefixes: e.target.value } })}
                          placeholder="[PorInsurance], [แจ้งเตือนครบกำหนด"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500 font-mono"
                        />
                        <span className="text-[11px] text-slate-400 mt-1 block">คั่นด้วยเครื่องหมาย , ใช้กับผู้ส่งที่อยู่ใน Master Data และไม่ใช่การตอบกลับอีเมลของระบบ ถ้าหัวข้อไม่มี prefix จะเข้า Needs Review</span>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">ID โฟลเดอร์ Google Drive เก็บไฟล์แนบ</label>
                        <input
                          type="text"
                          value={config.system.attachment_folder_id || ''}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, attachment_folder_id: e.target.value } })}
                          placeholder="ส่วนท้ายของลิงก์โฟลเดอร์ เช่น drive.google.com/drive/folders/<ID>"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500 font-mono"
                        />
                        <span className="text-[11px] text-slate-400 mt-1 block">ต้องแชร์โฟลเดอร์ให้อีเมล Service Account ของระบบ (ผู้มีสิทธิ์อ่าน) เพื่อให้เปิดดูไฟล์ในเว็บได้ ว่าง = ไม่เก็บไฟล์แนบ</span>
                      </div>

                      <div className="pt-3">
                        <button
                          onClick={handleSaveSystemConfig}
                          className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                        >
                          บันทึกการตั้งค่า
                        </button>
                      </div>
                    </div>
                  )}
                  {settingsSubTab === 'insurance' && (
                    <ForwardRoutes
                      routes={config.forwardRoutes || []}
                      typeOptions={[...new Set([...INSURANCE_TYPES, ...masterData.map(m => (m.type || '').trim())].filter(Boolean))]}
                      api={api}
                      showToast={showToast}
                      onSaved={fetchAllData}
                    />
                  )}

                  {/* Subtab 2: General & Webhook */}
                  {settingsSubTab === 'general' && (
                    <div className="space-y-4 max-w-lg">
                      <div className="border-b border-slate-100 pb-3">
                        <h3 className="font-bold text-sm text-slate-800">ข้อมูลระบบและ n8n Webhook</h3>
                        <p className="text-xs text-slate-500">ตั้งค่า Endpoint สำหรับสั่ง Re-forward และ Timezone</p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">n8n Re-forward Webhook URL</label>
                        <input
                          type="url"
                          value={config.system.n8n_webhook_url || ''}
                          onChange={(e) => setConfig({ ...config, system: { ...config.system, n8n_webhook_url: e.target.value } })}
                          placeholder="http://localhost:5678/webhook/re-forward"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500 font-mono"
                        />
                      </div>

                      <div className="pt-3 border-t border-slate-100 space-y-4">
                        <h4 className="font-bold text-xs text-slate-800">รอบแจ้งเตือนและอีเมลแจ้งเจ้าหน้าที่</h4>
                        {[
                          ['r1_days_before', 'R1: ส่งเมื่อเหลือไม่เกิน (วัน)', 'number', '180', 'ค่าแนะนำ 180 วัน (≈ 6 เดือน) ลูกค้าที่เพิ่มเข้ามาหลังช่วง R1 จะได้แค่ R2'],
                          ['r2_days_before', 'R2: ส่งเมื่อเหลือไม่เกิน (วัน)', 'number', '90', 'ค่าแนะนำ 90 วัน (≈ 3 เดือน) ต้องน้อยกว่า R1'],
                          ['admin_report_email', 'ผู้รับรายงานสรุปการส่งประจำวัน', 'text', 'admin@example.com, boss@example.com', 'คั่นด้วย , ได้หลายอีเมล ว่าง = ไม่ส่งรายงาน'],
                          ['review_alert_email', 'ผู้รับแจ้งเตือนอีเมล Needs Review', 'text', 'staff@example.com', 'คั่นด้วย , ได้หลายอีเมล ว่าง = ไม่ส่งแจ้งเตือน']
                        ].map(([key, label, type, placeholder, hint]) => (
                          <div key={key}>
                            <label htmlFor={`cfg-${key}`} className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
                            <input
                              id={`cfg-${key}`}
                              type={type}
                              min={type === 'number' ? 1 : undefined}
                              value={config.system[key] ?? ''}
                              onChange={(e) => setConfig({ ...config, system: { ...config.system, [key]: e.target.value } })}
                              placeholder={placeholder}
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500 font-mono"
                            />
                            <span className="text-[11px] text-slate-400 mt-1 block">{hint}</span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-3">
                        <button
                          onClick={handleSaveSystemConfig}
                          className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                        >
                          บันทึกการตั้งค่า
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Subtab 3: Google Drive Links */}
                  {settingsSubTab === 'drive-links' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <h3 className="font-bold text-sm text-slate-800">เอกสารแนบเมลแจ้งเตือน (Google Drive)</h3>
                          <p className="text-xs text-slate-500">ทุกไฟล์ในรายการนี้ถูกแนบเป็นไฟล์ไปกับเมล R1 และ R2 ทุกฉบับ ต้องแชร์ไฟล์ให้อีเมล Service Account ถ้าดึงไฟล์ใดไม่ได้ ระบบจะไม่ส่งเมลรอบนั้น</p>
                        </div>
                        <button
                          onClick={() => setIsDriveModalOpen(true)}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          + เพิ่มลิงก์ Drive
                        </button>
                      </div>

                      <div className="overflow-x-auto border border-slate-100 rounded-xl"><table className="w-full text-left text-xs min-w-[560px]">
                        <thead className="bg-slate-50 font-semibold text-slate-500">
                          <tr>
                            <th className="p-3">ชื่อเอกสาร</th>
                            <th className="p-3">URL บน Google Drive</th>
                            <th className="p-3">คำอธิบาย</th>
                            <th className="p-3 text-right">ลบ</th>
                          </tr>
                          <ColumnFilterRow
                            columns={DRIVE_COLS}
                            rows={config.driveLinks || []}
                            filters={driveColFilter.filters}
                            onChange={driveColFilter.setFilter}
                            onClear={driveColFilter.clearFilters}
                            activeCount={driveColFilter.activeCount}
                          />
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredDriveLinks.map((d, idx) => (
                            <tr key={d.name || idx} className="hover:bg-slate-50/50">
                              <td className="p-3 font-bold text-slate-800">{d.name}</td>
                              <td className="p-3 text-rose-600 font-mono truncate max-w-xs">
                                <a href={d.url} target="_blank" rel="noreferrer" className="hover:underline">
                                  {d.url}
                                </a>
                              </td>
                              <td className="p-3 text-slate-500">{d.description}</td>
                              <td className="p-3 text-right">
                                <button
                                  onClick={() => handleDeleteDriveLink(d.name)}
                                  className="text-red-500 hover:text-red-700 font-semibold cursor-pointer"
                                >
                                  ลบ
                                </button>
                              </td>
                            </tr>
                          ))}
                          {filteredDriveLinks.length === 0 && (
                            <tr><td colSpan={4} className="p-5 text-center text-slate-400">ไม่พบลิงก์เอกสารที่ตรงกับตัวกรอง</td></tr>
                          )}
                        </tbody>
                      </table></div>
                    </div>
                  )}

                  {/* Subtab 4: User Access Management */}
                  {settingsSubTab === 'users' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <h3 className="font-bold text-sm text-slate-800">จัดการสิทธิ์บุคคลที่เข้าถึงได้ (User Permissions)</h3>
                          <p className="text-xs text-slate-500">กำหนดรายชื่ออีเมลและ Role (Admin / Staff / Viewer) ที่สามารถล็อกอินเข้าระบบได้</p>
                        </div>
                        <button
                          onClick={() => openUserModal(null)}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          + เพิ่มผู้ใช้งาน
                        </button>
                      </div>

                      <div className="overflow-x-auto border border-slate-100 rounded-xl"><table className="w-full text-left text-xs min-w-[560px]">
                        <thead className="bg-slate-50 font-semibold text-slate-500">
                          <tr>
                            <th className="p-3">อีเมล</th>
                            <th className="p-3">ชื่อผู้ใช้งาน</th>
                            <th className="p-3">ระดับสิทธิ์ (Role)</th>
                            <th className="p-3 text-right">จัดการ</th>
                          </tr>
                          <ColumnFilterRow
                            columns={USER_COLS}
                            rows={config.users || []}
                            filters={userColFilter.filters}
                            onChange={userColFilter.setFilter}
                            onClear={userColFilter.clearFilters}
                            activeCount={userColFilter.activeCount}
                          />
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredUsers.map((u, idx) => (
                            <tr key={u.email || idx} className="hover:bg-slate-50/50">
                              <td className="p-3 font-bold text-slate-800">{u.email}</td>
                              <td className="p-3 text-slate-700">{u.name}</td>
                              <td className="p-3">
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  u.role === 'Admin' ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : u.role === 'Staff' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-700'
                                }`}>
                                  {u.role}
                                </span>
                              </td>
                              <td className="p-3 text-right space-x-3 whitespace-nowrap">
                                <button
                                  onClick={() => openUserModal(u)}
                                  className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                                >
                                  แก้ไข
                                </button>
                                {u.email !== currentUser.email && (
                                  <button
                                    onClick={() => handleDeleteUserAccess(u.email)}
                                    className="text-red-500 hover:text-red-700 font-semibold cursor-pointer"
                                  >
                                    ลบสิทธิ์
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                          {filteredUsers.length === 0 && (
                            <tr><td colSpan={4} className="p-5 text-center text-slate-400">ไม่พบผู้ใช้งานที่ตรงกับตัวกรอง</td></tr>
                          )}
                        </tbody>
                      </table></div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 7: ACTIVITY LOGS (ประวัติการทำงาน)                                      */}
          {/* ========================================================================= */}
          {currentTab === 'activity-logs' && (
            <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
              <div>
                <h2 className="page-title">ประวัติการทำงาน (Activity Logs)</h2>
                <p className="text-xs text-slate-500">Audit trail บันทึกทุกเหตุการณ์ การล็อกอิน การส่งต่ออีเมล และการปรับแต่งค่าในระบบ</p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto min-h-0 lg:min-h-[200px]">
                <table className="w-full text-left text-xs min-w-[720px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 pl-5">เวลา</th>
                      <th className="p-3.5">ผู้ทำรายการ</th>
                      <th className="p-3.5">ประเภท Action</th>
                      <th className="p-3.5">รายละเอียด</th>
                      <th className="p-3.5 text-center">สถานะ</th>
                    </tr>
                    <ColumnFilterRow
                      columns={LOG_COLS}
                      rows={activityLogs}
                      filters={logColFilter.filters}
                      onChange={logColFilter.setFilter}
                      onClear={logColFilter.clearFilters}
                      activeCount={logColFilter.activeCount}
                    />
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {filteredActivityLogs.map((log, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 pl-5 text-slate-400 font-mono whitespace-nowrap">{log.timestamp}</td>
                        <td className="p-3.5 font-bold text-slate-800">{log.user}</td>
                        <td className="p-3.5">
                          <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px]">
                            {log.action}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-600">{log.details}</td>
                        <td className="p-3.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'Success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            log.status === 'Warning' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                            'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {filteredActivityLogs.length === 0 && (
                      <tr><td colSpan={5} className="p-6 text-center text-slate-400">ไม่พบประวัติการทำงานที่ตรงกับตัวกรอง</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 2: CUSTOMER MODAL (Add / Edit)                                      */}
      {/* ========================================================================= */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md md:max-w-2xl w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-bold text-sm text-slate-800">
                {editingCustomer ? `แก้ไขข้อมูลลูกค้า ${customerCode(editingCustomer)}` : 'เพิ่มลูกค้าใหม่ลง Master Data (ระบบออกรหัสลูกค้าให้อัตโนมัติ)'}
              </h3>
              <button onClick={() => setIsCustomerModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
            </div>

            <form onSubmit={handleSaveCustomer} className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ชื่อบริษัท / องค์กร *</label>
                <input
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  placeholder="เช่น คุณสมชาย เจริญสุข หรือ บริษัท คู่ค้า จำกัด"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">อีเมล Whitelist *</label>
                <input
                  type="text"
                  inputMode="email"
                  required
                  value={customerForm.email}
                  onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
                  placeholder="a@example.com, b@example.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
                {customerForm.email && emailListError(customerForm.email)
                  ? <span className="text-[11px] text-red-600 mt-1 block">{emailListError(customerForm.email)}</span>
                  : <span className="text-[11px] text-slate-400 mt-1 block">หลายอีเมลให้คั่นด้วย ", " (จุลภาค + เว้นวรรค) เช่น a@x.com, b@y.com ระบบส่งฉบับเดียวถึงทุกอีเมล</span>}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                <input
                  type="text"
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                  placeholder="081-234-5678"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ประเภทประกัน</label>
                <select
                  value={customerForm.type || ''}
                  onChange={(e) => setCustomerForm({ ...customerForm, type: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                >
                  <option value="">— ไม่ระบุ —</option>
                  {/* คงค่าเดิมในชีตที่ไม่อยู่ในรายการไว้ ไม่ให้ถูกทับตอนบันทึก */}
                  {[...new Set([...INSURANCE_TYPES, customerForm.type].filter(Boolean))].map(t => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">เลขที่กรมธรรม์ (Policy No)</label>
                <input
                  type="text"
                  value={customerForm.policy || ''}
                  onChange={(e) => setCustomerForm({ ...customerForm, policy: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">บริษัทประกันปัจจุบัน (Current Insurer)</label>
                <input
                  type="text"
                  value={customerForm.currentInsurer || ''}
                  onChange={(e) => setCustomerForm({ ...customerForm, currentInsurer: e.target.value })}
                  placeholder="บริษัทที่ลูกค้าถือกรมธรรม์อยู่ตอนนี้ (ไม่บังคับ)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">สถานะข้อมูล (Data Status)</label>
                <select
                  value={customerForm.dataStatus || ''}
                  onChange={(e) => setCustomerForm({ ...customerForm, dataStatus: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                >
                  {!customerForm.dataStatus && <option value="">— ไม่ระบุ —</option>}
                  <option value="Valid">Valid (ส่งอีเมลแจ้งเตือนได้)</option>
                  <option value="Invalid">Invalid (ห้ามส่งอีเมล)</option>
                  {!['', 'Valid', 'Invalid'].includes(customerForm.dataStatus || '') && <option>{customerForm.dataStatus}</option>}
                </select>
                <span className="text-[11px] text-slate-400 mt-1 block">ถ้าอีเมลไม่ถูกต้องหรือไม่มีวันหมดอายุ ระบบจะตั้งเป็น "ข้อมูลไม่ครบ" ให้อัตโนมัติ และกลับเป็น Valid เมื่อข้อมูลครบ</span>
              </div>

              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">หมายเหตุ</label>
                <textarea
                  rows={2}
                  value={customerForm.notes || ''}
                  onChange={(e) => setCustomerForm({ ...customerForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {editingCustomer && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">สถานะลูกค้า (หลังโทรติดตาม)</label>
                  <select
                    value={customerForm.customerStatus || ''}
                    onChange={(e) => setCustomerForm({ ...customerForm, customerStatus: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="">— ยังไม่ระบุ —</option>
                    {/* 'ทำสัญญาแล้ว' ตั้งผ่านปุ่มในตารางเท่านั้น (แสดงไว้เฉพาะเมื่อเป็นค่าปัจจุบัน) */}
                    {CUSTOMER_STATUSES.filter(st => st !== CONTRACT_STATUS || editingCustomer.customerStatus === CONTRACT_STATUS).map(st => (
                      <option key={st} value={st}>{st}{CUSTOMER_STATUS_HINTS[st] || ''}</option>
                    ))}
                    {customerForm.customerStatus && !CUSTOMER_STATUSES.includes(customerForm.customerStatus) && (
                      <option>{customerForm.customerStatus}</option>
                    )}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">วันหมดอายุความคุ้มครอง</label>
                {editingCustomer ? (
                  <p className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600">
                    {customerForm.expiry || '-'} <span className="text-slate-400">(แก้ไขผ่านปุ่ม "ต่ออายุ" ในตารางเท่านั้น)</span>
                  </p>
                ) : (
                  <input
                    type="date"
                    value={customerForm.expiry}
                    onChange={(e) => setCustomerForm({ ...customerForm, expiry: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                  />
                )}
              </div>

              <div className="md:col-span-2 pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCustomerModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-xs cursor-pointer"
                >
                  บันทึกลง Google Sheet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ATTACHMENT PREVIEW (แสดงไฟล์แนบจาก Google Drive ภายในเว็บ)            */}
      {/* ========================================================================= */}
      {previewFile && (
        <div className="fixed inset-0 bg-slate-900/70 z-[60] flex items-center justify-center p-4" onClick={() => setPreviewFile(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-800 truncate">{previewFile.name}</div>
              <div className="flex items-center gap-2 shrink-0">
                <a href={`${previewFile.url}?download=1`} className="px-3 py-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-xs font-semibold">ดาวน์โหลด</a>
                <button onClick={() => setPreviewFile(null)} className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-auto">
              {PREVIEW_IMAGE_TYPES.includes(previewFile.mimeType) ? (
                <img src={previewFile.url} alt={previewFile.name} className="max-w-full max-h-full object-contain" />
              ) : PREVIEW_FRAME_TYPES.includes(previewFile.mimeType) ? (
                <iframe src={previewFile.url} title={previewFile.name} className="w-full h-full bg-white" />
              ) : (
                <div className="text-center text-xs text-slate-500 p-6">
                  <p className="mb-3">ไฟล์ชนิดนี้ ({previewFile.mimeType}) แสดงตัวอย่างในเว็บไม่ได้</p>
                  <a href={`${previewFile.url}?download=1`} className="px-4 py-2 bg-rose-600 text-white rounded-lg font-bold">ดาวน์โหลดไฟล์</a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {contractTarget && (
        <ContractModal
          customer={contractTarget}
          todayIso={todayIso}
          api={api}
          showToast={showToast}
          onClose={() => setContractTarget(null)}
          onDone={fetchAllData}
        />
      )}

      <MasterExcelModal
        open={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
        api={api}
        showToast={showToast}
        onImported={fetchAllData}
      />

      {/* ========================================================================= */}
      {/* MODAL: RENEW (ต่ออายุกรมธรรม์)                                              */}
      {/* ========================================================================= */}
      {renewTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-bold text-sm text-slate-800">ต่ออายุกรมธรรม์: {renewTarget.name || renewTarget.email}</h3>
              <button onClick={() => setRenewTarget(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleRenew} className="space-y-3 text-xs">
              <p className="text-slate-500">วันหมดอายุปัจจุบัน: <strong className="text-slate-700">{renewTarget.expiry || '-'}</strong></p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">วันหมดอายุกรมธรรม์ใหม่ *</label>
                <input
                  type="date"
                  required
                  value={renewExpiry}
                  onChange={(e) => setRenewExpiry(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-100 rounded-lg p-2">
                การต่ออายุจะล้างสถานะการส่งอีเมลรอบ 6 และ 3 เดือน, สถานะลูกค้า และวันนัดติดตาม เพื่อเริ่มรอบแจ้งเตือนใหม่
              </p>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-xs cursor-pointer"
                >
                  ยืนยันต่ออายุ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: TEMPLATE SPLIT HTML EDITOR & LIVE PREVIEW MODAL (Page 6)          */}
      {/* ========================================================================= */}
      {isTemplateModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[calc(100dvh-2rem)] flex flex-col overflow-y-auto md:overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
              <div className="flex items-center flex-wrap gap-x-3 gap-y-1 min-w-0">
                <h3 className="font-bold text-sm text-slate-800">
                  {templateForm.id ? `แก้ไขเทมเพลต: ${templateForm.name}` : 'สร้างเทมเพลตอีเมลใหม่'}
                </h3>
                <span className="text-[11px] bg-rose-100 text-rose-700 px-2.5 py-0.5 rounded-full font-bold">
                  {templateEditorMode === 'simple' ? 'โหมดแก้ไขแบบง่าย (No HTML)' : 'โหมดโค้ด HTML ขั้นสูง'}
                </span>
                {templateEditorMode === 'simple' && simpleTemplate.layout === 'aia' && (
                  <span className="text-[11px] bg-red-50 text-red-700 border border-red-200 px-2.5 py-0.5 rounded-full font-bold">
                    ธีม AIA (คงโลโก้และโครงสร้างอัตโนมัติ)
                  </span>
                )}
              </div>
              <button onClick={() => setIsTemplateModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
            </div>

            {/* Template Form Meta */}
            <div className="p-5 border-b border-slate-100 bg-white grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ชื่อเทมเพลต *</label>
                <input
                  type="text"
                  required
                  value={templateForm.name}
                  onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                  placeholder="เช่น ส่งข้อมูลลูกค้า หรือ แจ้งเอกสารเพิ่ม"
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">หัวข้ออีเมล (Subject) *</label>
                <input
                  type="text"
                  required
                  value={templateForm.subject}
                  onChange={(e) => setTemplateForm({ ...templateForm, subject: e.target.value })}
                  placeholder="เช่น ขอข้อมูลเพื่อดำเนินการทำประกัน [{{bookingNo}}]"
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ประเภทผู้รับ</label>
                <select
                  value={templateForm.recipientType}
                  onChange={(e) => setTemplateForm({ ...templateForm, recipientType: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500"
                >
                  <option>ส่งถึงลูกค้า</option>
                  <option>ส่งถึงบริษัทประกัน</option>
                </select>
              </div>
            </div>

            {/* Editor Mode Tabs & Quick Presets Toolbar */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2 text-xs">
              {/* Mode Switcher */}
              <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => templateEditorMode !== 'simple' && openSimpleEditor(templateForm.htmlContent, { interactive: true })}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    templateEditorMode === 'simple'
                      ? 'bg-white text-rose-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>🎨</span>
                  <span>แก้ไขแบบง่าย (ไม่ต้องใช้ HTML)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTemplateEditorMode('html')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    templateEditorMode === 'html'
                      ? 'bg-white text-rose-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>💻</span>
                  <span>โค้ด HTML ขั้นสูง</span>
                </button>
              </div>

              {/* Quick Presets for non-technical users */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-slate-500 text-[11px]">เลือกข้อความแม่แบบ:</span>
                {templatePresets.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => applyTemplatePreset(preset)}
                    className="px-2.5 py-1 bg-white border border-slate-200 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Split View: Editor Pane (Left) vs Live HTML Preview (Right) */}
            <div className="grid grid-cols-1 md:grid-cols-2 shrink-0 md:shrink md:flex-1 md:min-h-[300px] md:overflow-hidden divide-y md:divide-y-0 md:divide-x divide-slate-200">

              {/* LEFT PANE: SIMPLE FORM OR RAW HTML */}
              {templateEditorMode === 'simple' ? (
                <div className="p-5 flex flex-col bg-slate-50/70 overflow-y-auto space-y-4 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <span className="font-bold text-slate-700 flex items-center gap-1.5">
                      <span>📝</span>
                      <span>กรอกข้อความที่ต้องการ (ระบบจะจัดรูปแบบ HTML ให้สวยงามอัตโนมัติ)</span>
                    </span>
                  </div>

                  {/* 1. Header Title & Color */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      1. หัวเรื่องหลักในอีเมล
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={simpleTemplate.title}
                        onChange={(e) => handleSimpleChange('title', e.target.value)}
                        placeholder="เช่น แจ้งข้อมูลการทำประกันภัย"
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 font-semibold text-slate-800"
                      />
                      {/* Color Palette */}
                      <div className="flex items-center gap-1 bg-white border border-slate-200 p-1.5 rounded-xl">
                        {[
                          { color: '#D31145', label: 'แดง AIA' },
                          { color: '#2563eb', label: 'น้ำเงิน' },
                          { color: '#059669', label: 'เขียว' },
                          { color: '#d97706', label: 'ส้ม' },
                          { color: '#dc2626', label: 'แดง' },
                          { color: '#7c3aed', label: 'ม่วง' }
                        ].map((c) => (
                          <button
                            key={c.color}
                            type="button"
                            title={c.label}
                            onClick={() => handleSimpleChange('titleColor', c.color)}
                            className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                              simpleTemplate.titleColor === c.color ? 'ring-2 ring-offset-1 ring-slate-700 scale-110' : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 2. Greeting */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">2. คำขึ้นต้นจดหมาย</label>
                      <button
                        type="button"
                        onClick={() => handleSimpleChange('greeting', 'เรียน คุณ {{customerName}},')}
                        className="text-[10px] text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        + ใส่ชื่อลูกค้าอัตโนมัติ
                      </button>
                    </div>
                    <input
                      type="text"
                      value={simpleTemplate.greeting}
                      onChange={(e) => handleSimpleChange('greeting', e.target.value)}
                      placeholder="เช่น เรียน คุณ {{customerName}}, หรือ เรียน ท่านผู้เอาประกันภัย,"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 font-medium"
                    />
                  </div>

                  {/* 3. Message Content */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">3. ข้อความรายละเอียดอีเมล</label>
                      <span className="text-[10px] text-slate-400">พิมพ์ภาษาไทยธรรมดา เคาะขึ้นบรรทัดใหม่ได้เลย</span>
                    </div>
                    <textarea
                      rows={5}
                      value={simpleTemplate.messageBody}
                      onChange={(e) => handleSimpleChange('messageBody', e.target.value)}
                      placeholder="พิมพ์ข้อความที่ต้องการแจ้งลูกค้าที่นี่..."
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 leading-relaxed text-slate-700 resize-none font-normal"
                    />
                  </div>

                  {/* 4. Highlighted Data Cards Options */}
                  <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
                    <label className="block font-semibold text-slate-700 text-xs">
                      4. ข้อมูลสำคัญที่จะแสดงในกล่องไฮไลท์ (เปิด/ปิด ได้ตามต้องการ)
                    </label>
                    <div className="grid grid-cols-1 gap-2 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={simpleTemplate.showBooking}
                          onChange={(e) => handleSimpleChange('showBooking', e.target.checked)}
                          className="w-4 h-4 accent-rose-600 rounded"
                        />
                        <span>📋 แสดงหมายเลขการจอง / กรมธรรม์: <code className="bg-slate-100 text-rose-600 px-1 py-0.5 rounded font-mono">{'{{bookingNo}}'}</code></span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={simpleTemplate.showExpiry}
                          onChange={(e) => handleSimpleChange('showExpiry', e.target.checked)}
                          className="w-4 h-4 accent-rose-600 rounded"
                        />
                        <span>📅 แสดงวันหมดอายุความคุ้มครอง: <code className="bg-slate-100 text-rose-600 px-1 py-0.5 rounded font-mono">{'{{policyExpiry}}'}</code></span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={simpleTemplate.showDrive}
                          onChange={(e) => handleSimpleChange('showDrive', e.target.checked)}
                          className="w-4 h-4 accent-rose-600 rounded"
                        />
                        <span>📎 แสดงชื่อไฟล์เอกสารที่แนบไปกับเมล: <code className="bg-slate-100 text-rose-600 px-1 py-0.5 rounded font-mono">{'{{driveLinks}}'}</code></span>
                      </label>
                    </div>
                  </div>

                  {/* 5. Footer */}
                  <div className="space-y-2">
                    <label className="block font-semibold text-slate-700">
                      5. ข้อความปิดท้าย / ลายเซ็นต์
                    </label>
                    <input
                      type="text"
                      value={simpleTemplate.footer}
                      onChange={(e) => handleSimpleChange('footer', e.target.value)}
                      placeholder="เช่น AutoMail Insurance Automation System • ติดต่อฝ่ายบริการลูกค้า"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 text-slate-600"
                    />
                    {simpleTemplate.layout === 'aia' && (
                      <input
                        type="text"
                        value={simpleTemplate.footerSub || ''}
                        onChange={(e) => handleSimpleChange('footerSub', e.target.value)}
                        placeholder="ข้อความรองท้ายอีเมล (ธีม AIA)"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 text-slate-500 text-[11px]"
                      />
                    )}
                  </div>

                  {/* Placeholders Toolbar */}
                  <div className="pt-2 border-t border-slate-200 flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-slate-500 text-[11px]">แทรกตัวแปรลงในข้อความ:</span>
                    {TEMPLATE_PLACEHOLDERS.map(p => (
                      <button
                        key={p.token}
                        type="button"
                        title={p.title}
                        onClick={() => insertPlaceholder(p.token)}
                        className="px-2 py-0.5 bg-white border border-slate-300 rounded-md text-[11px] font-mono hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        + {p.token}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                /* RAW HTML SOURCE CODE EDITOR */
                <div className="p-4 flex flex-col bg-slate-900 text-slate-100">
                  <div className="text-[11px] font-bold text-slate-400 mb-2 flex items-center justify-between">
                    <span>HTML SOURCE CODE EDITOR</span>
                    <span className="text-[10px] text-emerald-400 font-mono">Live code</span>
                  </div>
                  <textarea
                    value={templateForm.htmlContent}
                    onChange={(e) => setTemplateForm({ ...templateForm, htmlContent: e.target.value })}
                    placeholder="เขียนโค้ด HTML ที่นี่..."
                    className="flex-1 w-full min-h-[240px] bg-slate-950 text-emerald-300 font-mono text-xs p-3 rounded-xl border border-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 resize-none"
                  />
                  <div className="pt-2 flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-slate-400 font-mono">แทรกตัวแปร:</span>
                    {TEMPLATE_PLACEHOLDERS.map(p => (
                      <button
                        key={p.token}
                        type="button"
                        title={p.title}
                        onClick={() => insertPlaceholder(p.token)}
                        className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-mono hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        + {p.token}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* RIGHT PANE: LIVE HTML PREVIEW */}
              <div className="p-5 flex flex-col bg-slate-100/60 overflow-y-auto">
                <div className="text-[11px] font-bold text-slate-500 mb-3 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span>👁️</span>
                    <span>LIVE PREVIEW (ตัวอย่างอีเมลจริงที่จะถูกส่งออก)</span>
                  </span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                    อัปเดตเรียลไทม์
                  </span>
                </div>
                <div
                  className="flex-1 p-5 border border-slate-200 rounded-2xl bg-white shadow-sm overflow-y-auto"
                  dangerouslySetInnerHTML={{
                    __html: (templateForm.htmlContent || '')
                      .replace(/{{customerName}}/g, 'คุณสมชาย เจริญสุข')
                      .replace(/{{insuranceName}}/g, config.system?.insurance_name || 'บริษัทประกัน')
                      .replace(/{{bookingNo}}/g, 'BK-2026-001')
                      .replace(/{{policyNo}}/g, 'POL-2026-8899')
                      .replace(/{{insuranceType}}/g, 'ประกันสุขภาพกลุ่ม')
                      .replace(/{{policyExpiry}}/g, '31/12/2026')
                      .replace(/{{daysRemaining}}/g, '172')
                      .replace(/{{roundLabel}}/g, 'รอบ 1 (6 เดือน)')
                      .replace(/{{monthsAhead}}/g, '6')
                      .replace(/{{referenceId}}/g, 'REF-2026-001')
                      .replace(/{{driveLinks}}/g, (config.driveLinks.map(d => d.name).join(', ') || 'แบบฟอร์ม.pdf') + ' (แนบเป็นไฟล์)')
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-3 justify-between items-center shrink-0">
              <span className="text-[11px] text-slate-500">
                💡 ข้อความทั้งหมดจะถูกแปลงเป็น HTML คุณภาพสูงและบันทึกลง Google Sheet
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsTemplateModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-semibold hover:bg-white cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  บันทึกเทมเพลต
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: ADD USER ACCESS MODAL (Settings)                                 */}
      {/* ========================================================================= */}
      {isUserModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
            <h3 className="font-bold text-sm text-slate-800 mb-4">{editingUserEmail ? 'แก้ไขสิทธิ์ผู้ใช้งาน (Sheet config)' : 'เพิ่มสิทธิ์ผู้ใช้งานใหม่ (Sheet config)'}</h3>
            <form onSubmit={handleAddUserAccess} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">อีเมล *</label>
                <input
                  type="email"
                  required
                  readOnly={!!editingUserEmail}
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="user@example.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 read-only:bg-slate-100 read-only:text-slate-500"
                />
                {editingUserEmail && <p className="text-[11px] text-slate-500 mt-1">อีเมลแก้ไม่ได้ ถ้าต้องการเปลี่ยนอีเมล ให้ลบสิทธิ์แล้วเพิ่มใหม่</p>}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ชื่อผู้ใช้งาน *</label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  placeholder="ชื่อ-นามสกุล หรือตำแหน่ง"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ระดับสิทธิ์ (Role)</label>
                <select
                  value={userForm.role}
                  disabled={editingUserEmail === currentUser.email}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="Viewer">Viewer (ดูข้อมูลได้อย่างเดียว)</option>
                  <option value="Staff">Staff (ทำงานประจำวันได้ ยกเว้นตั้งค่าและเทมเพลต)</option>
                  <option value="Admin">Admin (จัดการระบบและสิทธิ์ได้)</option>
                </select>
                {editingUserEmail === currentUser.email && (
                  <p className="text-[11px] text-slate-500 mt-1">เปลี่ยน Role ของตัวเองไม่ได้ เพื่อกันไม่ให้ระบบไม่เหลือ Admin ให้ Admin คนอื่นเปลี่ยนให้</p>
                )}
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-3.5 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {editingUserEmail ? 'บันทึกการแก้ไข' : 'เพิ่มสิทธิ์'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: ADD DRIVE LINK MODAL (Settings)                                  */}
      {/* ========================================================================= */}
      {isDriveModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
            <h3 className="font-bold text-sm text-slate-800 mb-4">เพิ่มลิงก์ Google Drive (Sheet config)</h3>
            <form onSubmit={handleAddDriveLink} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ชื่อเอกสาร / คีย์ *</label>
                <input
                  type="text"
                  required
                  value={driveForm.name}
                  onChange={(e) => setDriveForm({ ...driveForm, name: e.target.value })}
                  placeholder="เช่น Policy_Form.docx"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">URL Google Drive *</label>
                <input
                  type="url"
                  required
                  value={driveForm.url}
                  onChange={(e) => setDriveForm({ ...driveForm, url: e.target.value })}
                  placeholder="https://drive.google.com/file/d/..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">คำอธิบาย</label>
                <input
                  type="text"
                  value={driveForm.description}
                  onChange={(e) => setDriveForm({ ...driveForm, description: e.target.value })}
                  placeholder="เช่น แบบฟอร์มขอทำประกันฉบับปี 2026"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsDriveModalOpen(false)}
                  className="px-3.5 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  บันทึกลิงก์
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
