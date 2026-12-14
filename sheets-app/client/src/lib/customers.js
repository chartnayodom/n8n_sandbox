// ตัวช่วยที่ใช้ร่วมกันระหว่าง App.jsx, ExpiryMonthCards และ OurCustomers
export const CONTRACT_STATUS = 'ทำสัญญาแล้ว'; // ตั้งได้ทางเดียวผ่าน POST /api/master-data/:id/contract

const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

const validIso = (rawYear, month, day) => {
  const year = rawYear > 2400 ? rawYear - 543 : rawYear;
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return '';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

// วันที่ในชีตอาจเป็น yyyy-mm-dd หรือ d/m/yyyy (พ.ศ. / mm/dd ได้) แปลงเป็น yyyy-mm-dd และปฏิเสธวันที่ผิดปฏิทิน
export const toIsoDate = value => {
  const s = String(value ?? '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[\sT])/);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:$|[\sT])/);
  if (!m) return '';
  const first = +m[1];
  const second = +m[2];
  const [day, month] = second > 12 && first <= 12 ? [second, first] : [first, second];
  return validIso(+m[3], month, day);
};

// วันนี้ในรูปแบบ 'YYYY-MM-DD' ตามเวลาประเทศไทย (Asia/Bangkok)
export const bangkokTodayIso = (now = new Date()) =>
  new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

const isoToUtcMs = iso => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
};

// ผลต่างจำนวนวันระหว่าง ISO date 2 ค่า (laterIso - earlierIso)
export const diffIsoDays = (laterIso, earlierIso) => {
  const a = isoToUtcMs(laterIso);
  const b = isoToUtcMs(earlierIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / 86400000);
};

// ลำดับความสำคัญในคิวติดตามลูกค้า (Call Queue Status)
export const DUE_ORDER = {
  TODAY: 0,
  MISSED_YESTERDAY: 1,
  OVERDUE: 2,
  NEVER: 3,
  CALLED_TODAY: 4,
  LATER: 5,
  NONE: 6
};

// จำแนกสถานะคิวโทรของลูกค้าจากวันนัด (Next_Followup_Date) และประวัติการโทร (Call_Logs)
export const classifyCallQueue = (customer, calls, todayIso) => {
  const list = Array.isArray(calls) ? calls : [];
  const next = toIsoDate(customer?.nextFollowup);
  const calledToday = list.some(c => toIsoDate(c?.timestamp) === todayIso);
  const overdueDays = next && next < todayIso ? diffIsoDays(todayIso, next) : 0;
  const due = calledToday
    ? 'CALLED_TODAY'
    : next === todayIso
      ? 'TODAY'
      : overdueDays === 1
        ? 'MISSED_YESTERDAY'
        : overdueDays > 1
          ? 'OVERDUE'
          : (!next && !list.length)
            ? 'NEVER'
            : (next && next > todayIso)
              ? 'LATER'
              : 'NONE';
  return { next, calledToday, overdueDays, due };
};

// Expiry Month 12 เดือนนับจากเดือนปัจจุบัน: key 'YYYY-MM' (ค.ศ.), ป้าย 'มกราคม/2570' (พ.ศ.)
export const expiryMonths = todayIso => {
  const [y, m] = todayIso.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return { key: d.toISOString().slice(0, 7), label: `${THAI_MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear() + 543}` };
  });
};

// คีย์ Expiry Month ของลูกค้า: null = ไม่มีวันหมดอายุหรือหมดแล้ว (<= วันนี้), 'LATER' = เกิน 12 เดือน
export const expiryMonthKey = (expiry, todayIso) => {
  const iso = toIsoDate(expiry);
  if (!iso || iso <= todayIso) return null;
  const [y, m] = iso.split('-').map(Number);
  const [ty, tm] = todayIso.split('-').map(Number);
  return y * 12 + m - (ty * 12 + tm) >= 12 ? 'LATER' : iso.slice(0, 7);
};

// Contact Email หลายอีเมล: รูปแบบมาตรฐาน 'a@x.com, b@y.com' → split(',') → trim → ตัดค่าว่าง (contract 2026-12-01 §3)
export const splitEmails = value => String(value || '').split(',').map(e => e.trim()).filter(Boolean);
const EMAIL_RE = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;
// '' = ถูกต้อง, อื่น ๆ = ข้อความแจ้งผู้ใช้
export const emailListError = value => {
  const list = splitEmails(value);
  if (!list.length) return 'กรุณากรอกอีเมล';
  const bad = list.find(e => !EMAIL_RE.test(e));
  return bad ? `อีเมล "${bad}" ไม่ถูกต้อง (หลายอีเมลให้คั่นด้วย ", " เช่น a@x.com, b@y.com)` : '';
};
