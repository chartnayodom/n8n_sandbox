// ตัวช่วยที่ใช้ร่วมกันระหว่าง App.jsx, ExpiryMonthCards และ OurCustomers
export const CONTRACT_STATUS = 'ทำสัญญาแล้ว'; // ตั้งได้ทางเดียวผ่าน POST /api/master-data/:id/contract

const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

// วันที่ในชีตอาจเป็น yyyy-mm-dd หรือ dd/mm/yyyy (พ.ศ. ได้) แปลงเป็น yyyy-mm-dd เพื่อเทียบกับวันนี้
export const toIsoDate = value => {
  const s = String(value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (!m) return '';
  const year = +m[3] > 2400 ? +m[3] - 543 : +m[3];
  return `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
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
