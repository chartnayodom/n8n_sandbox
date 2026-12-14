// One-time migration (contract docs/sessions/2026-12-01-integrated-sheet-contract.md §5)
// แถวที่ Data_Status = Valid, มีอีเมล, Expiry อยู่ใน (0, r2_days_before] วันนับจากวันนี้ (เวลาไทย) และ Mail_R2_Status ว่าง
// → เขียน Skipped ลง Mail_R2_Status (ลูกค้าเดิมที่เลยช่วงไปแล้ว ไม่ต้องได้ R2 ตอนเปิดระบบ)
// ค่าเริ่มต้น dry-run (พิมพ์แค่จำนวน + ID) ต้องใส่ --apply จึงเขียน และเขียนเป็น batchUpdate เดียว (โควตา 60 write/นาที)
// รายงานเพิ่ม (ไม่แก้): ช่อง Email ที่ไม่ตรงรูปแบบมาตรฐาน "a@x.com, b@y.com"
// Run: node scripts/migrate-skip-r2.js [--apply]
const path = require('path');
const serverDir = path.join(__dirname, '..', 'sheets-app', 'server');
require(path.join(serverDir, 'node_modules', 'dotenv')).config({ path: path.join(serverDir, '.env'), quiet: true });
const g = require(path.join(serverDir, 'googleSheets'));

const apply = process.argv.includes('--apply');
const DAY_MS = 24 * 60 * 60 * 1000;

// เหมือน parseSheetDate ใน workflow AutoMailOutbound: yyyy-mm-dd, dd/mm/yyyy (สลับถ้าเป็น mm/dd), ปี พ.ศ.
function parseSheetDate(raw) {
  const s = String(raw).trim();
  let y, m, d;
  let hit = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (hit) { y = +hit[1]; m = +hit[2]; d = +hit[3]; }
  else if ((hit = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) {
    d = +hit[1]; m = +hit[2]; y = +hit[3];
    if (m > 12 && d <= 12) [d, m] = [m, d];
  } else return null;
  if (y > 2400) y -= 543;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

(async () => {
  const r2 = (await g.getConfig()).system.r2_days_before;
  if (!/^\d+$/.test(r2 || '') || +r2 < 1) throw new Error(`config SYSTEM r2_days_before ต้องเป็นจำนวนวันเต็มบวก (ค่าปัจจุบัน: "${r2 ?? ''}")`);

  const [ty, tm, td] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).split('-').map(Number);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const inR2Window = expiry => {
    const ms = parseSheetDate(expiry);
    if (ms === null) return false;
    const days = Math.round((ms - todayMs) / DAY_MS);
    return days > 0 && days <= +r2;
  };

  const master = await g.readMaster();
  const due = c => c.email.trim() && !c.mailR2Status.trim() && inR2Window(c.expiry);
  const targets = master.rows.filter(c => c.dataStatus.trim() === 'Valid' && due(c));
  // ข้อมูลประกอบ: n8n outbound ถือว่า Data_Status ว่าง = Valid แถวเหล่านี้ script ไม่แตะ (ตาม contract)
  const blankStatus = master.rows.filter(c => !c.dataStatus.trim() && due(c));
  const nonCanonical = master.rows.filter(c => c.email.trim() && !(g.emailsValid(c.email) && g.normalizeEmails(c.email) === c.email));

  console.log(`วันนี้ (เวลาไทย): ${ty}-${String(tm).padStart(2, '0')}-${String(td).padStart(2, '0')}, r2_days_before = ${r2}`);
  console.log(`ลูกค้าทั้งหมด: ${master.rows.length} แถว`);
  console.log(`ต้องตั้ง Mail_R2_Status = Skipped: ${targets.length} แถว`);
  console.log(`  ID: ${targets.map(c => c.id).join(', ') || '-'}`);
  console.log(`(ไม่แตะ) เข้าเงื่อนไขแต่ Data_Status ว่าง: ${blankStatus.length} แถว ID: ${blankStatus.map(c => c.id).join(', ') || '-'}`);
  console.log(`(รายงาน) Email ไม่ตรงรูปแบบมาตรฐาน "a@x.com, b@y.com": ${nonCanonical.length} แถว`);
  console.log(`  ID: ${nonCanonical.map(c => c.id).join(', ') || '-'}`);

  if (!apply) {
    console.log('dry-run: ยังไม่ได้เขียนอะไร ใส่ --apply เพื่อเขียน');
    return;
  }
  await g.writeMasterCells(master, targets.map(c => ({ rowIndex: c._rowIndex, fields: { mailR2Status: 'Skipped' } })), 'RAW');
  console.log(`เขียน Skipped แล้ว ${targets.length} แถว (batchUpdate 1 ครั้ง)`);
})().catch(e => { console.error(e.message); process.exit(1); });
