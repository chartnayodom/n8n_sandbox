const ExcelJS = require('exceljs');

// 19 คอลัมน์ระบบของ Master_Data (A..S) — ชื่อ EN/TH ตรงกับแถว 1 และแถว 2 ของชีตจริง
const EXPORT_COLUMNS = [
  { field: 'id', header: 'ID', th: 'ลำดับ (Index)', width: 12 },
  { field: 'customerCode', header: 'Customer_ID', th: 'รหัสลูกค้า', width: 18 },
  { field: 'name', header: 'Customer_Name', th: 'ชื่อลูกค้า', width: 28 },
  { field: 'email', header: 'Email', th: 'อีเมล', width: 30 },
  { field: 'phone', header: 'Phone', th: 'เบอร์ติดต่อ', width: 16 },
  { field: 'type', header: 'Insurance_Type', th: 'ประเภทประกัน', width: 22 },
  { field: 'policy', header: 'Policy_No', th: 'เลขที่กรมธรรม์', width: 18 },
  { field: 'expiry', header: 'Expiry_Date', th: 'วันที่สิ้นสุดความคุ้มครอง', width: 18 },
  { field: 'dataStatus', header: 'Data_Status', th: 'สถานะข้อมูล', width: 16 },
  { field: 'reviewReason', header: 'Review_Reason', th: 'เหตุผลที่ต้องตรวจสอบ', width: 26 },
  { field: 'mailR1Status', header: 'Mail_R1_Status', th: 'สถานะอีเมลรอบ 1', width: 16 },
  { field: 'mailR1Date', header: 'Mail_R1_Date', th: 'วันที่ส่งอีเมลรอบ 1', width: 18 },
  { field: 'mailR2Status', header: 'Mail_R2_Status', th: 'สถานะอีเมลรอบ 2', width: 16 },
  { field: 'mailR2Date', header: 'Mail_R2_Date', th: 'วันที่ส่งอีเมลรอบ 2', width: 18 },
  { field: 'customerStatus', header: 'Customer_Status', th: 'สถานะลูกค้า', width: 24 },
  { field: 'nextFollowup', header: 'Next_Followup_Date', th: 'วันที่ติดต่อครั้งถัดไป', width: 18 },
  { field: 'assignedAgent', header: 'Assigned_Agent', th: 'ผู้รับผิดชอบ', width: 18 },
  { field: 'notes', header: 'Notes', th: 'บันทึกเพิ่มเติม', width: 28 },
  { field: 'currentInsurer', header: 'Current_Insurer', th: 'บริษัทประกันปัจจุบัน', width: 22 }
];

// ฟิลด์ที่อนุญาตให้อัปเดตผ่าน Import เท่านั้น (ห้ามแตะ ID, Customer_ID, Mail_R1/R2 และคอลัมน์ธุรกิจ T..AM)
const UPDATABLE_FIELDS = [
  'name', 'email', 'phone', 'type', 'policy', 'expiry',
  'dataStatus', 'reviewReason', 'customerStatus',
  'nextFollowup', 'assignedAgent', 'notes', 'currentInsurer'
];
const DATE_FIELDS = new Set(['expiry', 'nextFollowup', 'mailR1Date', 'mailR2Date']);
const PREVIEW_LIMIT = 100;

const TEMPLATE_EXAMPLE_ROW = {
  id: '',
  customerCode: '',
  name: 'ตัวอย่าง บริษัท เอ บี ซี จำกัด',
  email: 'contact@example.com',
  phone: '0812345678',
  type: 'ประกันสุขภาพกลุ่ม',
  policy: 'POL-2026-001',
  expiry: '2027-06-30',
  dataStatus: 'Valid',
  reviewReason: '',
  mailR1Status: '',
  mailR1Date: '',
  mailR2Status: '',
  mailR2Date: '',
  customerStatus: 'ขอข้อมูล ยังไม่ได้จองงาน',
  nextFollowup: '2026-12-20',
  assignedAgent: '',
  notes: 'ตัวอย่างแถวข้อมูล (ลบหรือแก้ไขก่อนนำเข้า)',
  currentInsurer: 'AIA'
};

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function formatIsoDate(y, m, d) {
  if (y > 2400) y -= 543;
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function excelSerialToIso(serial) {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 100000) return null;
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
  return formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

// แปลง Excel Date / serial date / yyyy-mm-dd / dd/mm/yyyy / ปี พ.ศ. -> yyyy-mm-dd
// ถ้าแปลงไม่ได้ให้คืนข้อความเดิม (trimmed) เพื่อให้ dataIssues แจ้งเหตุผลได้
function normalizeExcelDate(value) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !isNaN(value.getTime())) {
    return formatIsoDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()) || '';
  }
  if (typeof value === 'number') {
    return excelSerialToIso(value) || String(value);
  }
  const s = String(value).trim();
  if (!s) return '';

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const iso = excelSerialToIso(Number(s));
    if (iso) return iso;
  }

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    return formatIsoDate(+m[1], +m[2], +m[3]) || s;
  }

  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[T\s].*)?$/);
  if (m) {
    let d = +m[1];
    let mo = +m[2];
    const y = +m[3];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return formatIsoDate(y, mo, d) || s;
  }

  return s;
}

// ดึงค่าดิบจาก ExcelJS cell (รองรับ hyperlink ของคอลัมน์ Email, richText, formula result; กัน [object Object] จาก formula ที่ไม่มี result)
function cellToRaw(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) return val.richText.map(r => r.text || '').join('');
    if ('result' in val) return cellToRaw(val.result);
    if ('text' in val) return cellToRaw(val.text);
    return '';
  }
  return val;
}

function cellToString(val) {
  const raw = cellToRaw(val);
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date) return normalizeExcelDate(raw);
  return String(raw).trim();
}

// สร้างไฟล์ .xlsx (แถว 1 หัว EN, แถว 2 หัว TH, แถว 3+ ข้อมูลเป็นข้อความทั้งหมดเพื่อกัน scientific notation/formula)
async function buildMasterWorkbook(rows = [], { templateOnly = false } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AutoMail Insurance';
  wb.created = new Date();

  const ws = wb.addWorksheet('Master_Data', {
    views: [{ state: 'frozen', ySplit: 2 }]
  });

  ws.columns = EXPORT_COLUMNS.map(col => ({
    key: col.field,
    width: col.width,
    style: { numFmt: '@' }
  }));

  const row1 = ws.addRow(EXPORT_COLUMNS.map(c => c.header));
  row1.height = 22;
  row1.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const row2 = ws.addRow(EXPORT_COLUMNS.map(c => c.th));
  row2.height = 20;
  row2.eachCell(cell => {
    cell.font = { color: { argb: 'FF475569' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const dataList = templateOnly ? [TEMPLATE_EXAMPLE_ROW] : (Array.isArray(rows) ? rows : []);
  for (const item of dataList) {
    ws.addRow(EXPORT_COLUMNS.map(c => String(item?.[c.field] ?? '')));
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// RFC 4180 CSV parser (รองรับ UTF-8 BOM, ข้อความไทย, อีเมลคั่นด้วย "," ในเครื่องหมายคำพูด, CRLF/LF)
function parseCsvRows(buffer) {
  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const HEADER_TO_FIELD = new Map();
const THAI_HEADER_SET = new Set(['ลำดับ', 'ลำดับ (Index)']);
for (const col of EXPORT_COLUMNS) {
  HEADER_TO_FIELD.set(col.header.toLowerCase(), col.field);
  HEADER_TO_FIELD.set(col.th.toLowerCase(), col.field);
  THAI_HEADER_SET.add(col.th);
}
HEADER_TO_FIELD.set('ลำดับ', 'id');

function isThaiHeaderRow(rawRow, colMap) {
  let matches = 0;
  for (const [colIdx, field] of colMap.entries()) {
    const val = cellToString(rawRow[colIdx]);
    if (!val) continue;
    const colDef = EXPORT_COLUMNS.find(c => c.field === field);
    if (colDef && (val === colDef.th || (field === 'id' && val === 'ลำดับ'))) {
      matches++;
    }
  }
  if (matches >= 2) return true;
  // เผื่อไฟล์มีแค่ 1-2 คอลัมน์แต่แถว 2 เป็นหัวไทยตรงๆ
  for (const [colIdx, field] of colMap.entries()) {
    const val = cellToString(rawRow[colIdx]);
    if (field === 'id' && (val === 'ลำดับ (Index)' || val === 'ลำดับ')) return true;
    if (field === 'email' && val === 'อีเมล') return true;
    if (field === 'customerCode' && val === 'รหัสลูกค้า') return true;
  }
  return false;
}

// อ่านไฟล์ .xlsx หรือ .csv -> { rows, unknownHeaders }
async function parseMasterExcel(buffer, fileName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw badRequest('ไฟล์ว่างเปล่า');
  }

  const lowerName = String(fileName || '').trim().toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
  if (extMatch && extMatch[1] !== 'xlsx' && extMatch[1] !== 'csv') {
    throw badRequest('รองรับเฉพาะไฟล์ .xlsx และ .csv เท่านั้น');
  }
  const isZipMagic = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4B && buffer[2] === 0x03 && buffer[3] === 0x04;
  const isXlsx = extMatch ? extMatch[1] === 'xlsx' : isZipMagic;

  let grid = []; // [{ sourceRow, cells }]
  if (isXlsx) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer);
    } catch {
      throw badRequest('ไม่สามารถอ่านไฟล์ .xlsx ได้ (ไฟล์อาจเสียหายหรือไม่ใช่รูปแบบ Excel)');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw badRequest('ไม่พบชีตข้อมูลในไฟล์ Excel');
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      // ExcelJS row.values เป็น 1-based array
      const cells = [];
      for (let c = 1; c <= row.cellCount; c++) {
        cells.push(row.getCell(c).value);
      }
      grid.push({ sourceRow: rowNumber, cells });
    });
  } else {
    const csvRows = parseCsvRows(buffer);
    csvRows.forEach((cells, idx) => {
      if (cells.some(v => String(v || '').trim() !== '')) {
        grid.push({ sourceRow: idx + 1, cells });
      }
    });
  }

  if (grid.length === 0) throw badRequest('ไม่พบข้อมูลในไฟล์');

  const headerRow = grid[0];
  const colMap = new Map(); // colIndex -> field
  const unknownHeaders = [];

  headerRow.cells.forEach((rawCell, idx) => {
    const label = cellToString(rawCell);
    if (!label) return;
    const field = HEADER_TO_FIELD.get(label.toLowerCase());
    if (field && ![...colMap.values()].includes(field)) {
      colMap.set(idx, field);
    } else if (!field) {
      unknownHeaders.push(label);
    }
  });

  if (colMap.size === 0) {
    throw badRequest('ไม่พบหัวคอลัมน์ที่รองรับในแถวแรก (กรุณาใช้ไฟล์ตัวอย่างจากระบบ)');
  }

  const presentFields = [...colMap.values()];
  let startIdx = 1;
  if (grid.length > 1 && isThaiHeaderRow(grid[1].cells, colMap)) {
    startIdx = 2;
  }

  const rows = [];
  for (let i = startIdx; i < grid.length; i++) {
    const { sourceRow, cells } = grid[i];
    const item = { _sourceRow: sourceRow, _presentFields: presentFields };
    let hasValue = false;

    for (const [colIdx, field] of colMap.entries()) {
      const raw = cellToRaw(cells[colIdx]);
      const val = DATE_FIELDS.has(field) ? normalizeExcelDate(raw) : cellToString(raw);
      item[field] = val;
      if (val !== '') hasValue = true;
    }

    if (!hasValue) continue;
    rows.push(item);
  }

  return { rows, unknownHeaders };
}

// วางแผนนำเข้าข้อมูล (pure function ไม่มี I/O ใช้ร่วมกันทั้ง dry-run และ apply จริง)
function planMasterImport(existingRows, parsedRows, helpers) {
  const {
    splitEmails,
    normalizeEmails,
    dataIssues,
    resolveDataStatus,
    CUSTOMER_STATUSES,
    CONTRACTED,
    bkkYear = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).slice(0, 4)
  } = helpers;

  const byId = new Map();
  const byCode = new Map();
  const emailOwner = new Map(); // lowerEmail -> { ownerKey, label }

  let maxId = 0;
  let maxSeq = 0;

  for (const r of existingRows) {
    const idStr = String(r.id || '').trim();
    if (idStr) {
      byId.set(idStr, r);
      const n = Number(idStr);
      if (n > maxId) maxId = n;
    }
    const code = String(r.customerCode || '').trim();
    if (code) {
      byCode.set(code.toLowerCase(), r);
      const seq = Number((code.match(/(\d+)\s*$/) || [])[1]) || 0;
      if (seq > maxSeq) maxSeq = seq;
    }
    for (const e of splitEmails(r.email)) {
      const lower = e.toLowerCase();
      if (!emailOwner.has(lower)) {
        emailOwner.set(lower, { ownerKey: `existing:${idStr}`, label: `Master Data (ID ${idStr})` });
      }
    }
  }

  const creates = [];
  const updates = [];
  const errors = [];
  const previewPrimary = []; // create / update / error (แสดงก่อนเสมอใน preview)
  const previewUnchanged = [];
  const matchedExistingIds = new Set();
  let unchangedCount = 0;

  const pushError = (row, found, reason) => {
    const entry = {
      sourceRow: row._sourceRow,
      action: 'error',
      id: found ? found.id : (row.id || ''),
      customerCode: found ? found.customerCode : (row.customerCode || ''),
      name: row.name ?? (found ? found.name : ''),
      email: row.email ?? (found ? found.email : ''),
      changedFields: [],
      reason
    };
    errors.push({
      sourceRow: entry.sourceRow,
      id: entry.id,
      customerCode: entry.customerCode,
      name: entry.name,
      email: entry.email,
      reason
    });
    if (previewPrimary.length < PREVIEW_LIMIT) previewPrimary.push(entry);
  };

  for (const row of parsedRows) {
    const present = new Set(row._presentFields || Object.keys(row));
    const rawId = String(row.id || '').trim();
    const rawCode = String(row.customerCode || '').trim();

    let found = null;
    if (/^[1-9]\d*$/.test(rawId) && byId.has(rawId)) {
      found = byId.get(rawId);
    } else if (rawCode && byCode.has(rawCode.toLowerCase())) {
      found = byCode.get(rawCode.toLowerCase());
    }

    if (found) {
      if (matchedExistingIds.has(found.id)) {
        pushError(row, found, `รายการซ้ำกันในไฟล์นำเข้า (ID ${found.id})`);
        continue;
      }

      const ownerKey = `existing:${found.id}`;
      let nextEmail = found.email;

      if (present.has('email')) {
        const rawEmail = String(row.email || '').trim();
        const emailList = splitEmails(rawEmail);
        if (!rawEmail || emailList.length === 0) {
          pushError(row, found, 'กรุณาระบุอีเมล');
          continue;
        }
        let dupErr = null;
        for (const e of emailList) {
          const owner = emailOwner.get(e.toLowerCase());
          if (owner && owner.ownerKey !== ownerKey) {
            dupErr = `อีเมล ${e.toLowerCase()} ซ้ำกับ ${owner.label}`;
            break;
          }
        }
        if (dupErr) {
          pushError(row, found, dupErr);
          continue;
        }
        nextEmail = normalizeEmails(rawEmail);
      }

      if (present.has('customerStatus')) {
        const cs = String(row.customerStatus || '').trim();
        if (cs !== found.customerStatus) {
          if (cs === CONTRACTED) {
            pushError(row, found, 'ตั้งสถานะ "ทำสัญญาแล้ว" ได้จากปุ่ม "ทำสัญญาแล้ว" เท่านั้น (ต้องระบุ Policy No และวันหมดอายุ)');
            continue;
          }
          if (cs !== '' && !CUSTOMER_STATUSES.includes(cs)) {
            pushError(row, found, `สถานะลูกค้าไม่ถูกต้อง: ${cs}`);
            continue;
          }
        }
      }

      const candidate = {};
      for (const f of UPDATABLE_FIELDS) {
        if (f === 'email' || f === 'dataStatus' || f === 'reviewReason') continue;
        if (present.has(f)) candidate[f] = String(row[f] ?? '');
      }
      if (present.has('email')) candidate.email = nextEmail;

      const nextExpiry = present.has('expiry') ? String(row.expiry ?? '') : found.expiry;
      const emailChanged = present.has('email') && nextEmail !== found.email;
      const expiryChanged = present.has('expiry') && nextExpiry !== found.expiry;
      const dataStatusChanged = present.has('dataStatus') && String(row.dataStatus ?? '') !== found.dataStatus;

      if (emailChanged || expiryChanged || dataStatusChanged) {
        const chosenStatus = present.has('dataStatus') ? String(row.dataStatus ?? '') : found.dataStatus;
        const [dataStatus, reviewReason] = resolveDataStatus(chosenStatus, dataIssues({ email: nextEmail, expiry: nextExpiry }));
        candidate.dataStatus = dataStatus;
        candidate.reviewReason = reviewReason;
      } else if (present.has('reviewReason') && String(row.reviewReason ?? '') !== found.reviewReason) {
        candidate.reviewReason = String(row.reviewReason ?? '');
      }

      const changed = {};
      for (const [f, v] of Object.entries(candidate)) {
        if (v !== String(found[f] ?? '')) changed[f] = v;
      }

      matchedExistingIds.add(found.id);
      if (present.has('email')) {
        for (const oldE of splitEmails(found.email)) {
          const lower = oldE.toLowerCase();
          if (emailOwner.get(lower)?.ownerKey === ownerKey) emailOwner.delete(lower);
        }
        for (const newE of splitEmails(nextEmail)) {
          emailOwner.set(newE.toLowerCase(), { ownerKey, label: `ไฟล์นำเข้าแถว ${row._sourceRow}` });
        }
      }

      const changedFields = Object.keys(changed);
      if (changedFields.length === 0) {
        unchangedCount++;
        if (previewUnchanged.length < PREVIEW_LIMIT) {
          previewUnchanged.push({
            sourceRow: row._sourceRow,
            action: 'unchanged',
            id: found.id,
            customerCode: found.customerCode,
            name: found.name,
            email: found.email,
            changedFields: [],
            reason: ''
          });
        }
      } else {
        updates.push({
          rowIndex: found._rowIndex,
          id: found.id,
          customerCode: found.customerCode,
          sourceRow: row._sourceRow,
          fields: changed
        });
        if (previewPrimary.length < PREVIEW_LIMIT) {
          previewPrimary.push({
            sourceRow: row._sourceRow,
            action: 'update',
            id: found.id,
            customerCode: found.customerCode,
            name: candidate.name ?? found.name,
            email: candidate.email ?? found.email,
            changedFields,
            reason: ''
          });
        }
      }
    } else {
      // CREATE
      const rawEmail = String(row.email || '').trim();
      const emailList = splitEmails(rawEmail);
      if (!rawEmail || emailList.length === 0) {
        pushError(row, null, 'กรุณาระบุอีเมล');
        continue;
      }

      let dupErr = null;
      for (const e of emailList) {
        const owner = emailOwner.get(e.toLowerCase());
        if (owner) {
          dupErr = `อีเมล ${e.toLowerCase()} ซ้ำกับ ${owner.label}`;
          break;
        }
      }
      if (dupErr) {
        pushError(row, null, dupErr);
        continue;
      }

      const cs = String(row.customerStatus || '').trim();
      if (cs === CONTRACTED) {
        pushError(row, null, 'ตั้งสถานะ "ทำสัญญาแล้ว" ได้จากปุ่ม "ทำสัญญาแล้ว" เท่านั้น (ต้องระบุ Policy No และวันหมดอายุ)');
        continue;
      }
      if (cs !== '' && !CUSTOMER_STATUSES.includes(cs)) {
        pushError(row, null, `สถานะลูกค้าไม่ถูกต้อง: ${cs}`);
        continue;
      }

      const email = normalizeEmails(rawEmail);
      const expiry = String(row.expiry || '');
      const [dataStatus, reviewReason] = resolveDataStatus(String(row.dataStatus || ''), dataIssues({ email, expiry }));

      const newId = String(++maxId);
      const newCode = `CUS-${bkkYear}-${String(++maxSeq).padStart(6, '0')}`;
      const ownerKey = `new:${newId}`;

      for (const e of splitEmails(email)) {
        emailOwner.set(e.toLowerCase(), { ownerKey, label: `ไฟล์นำเข้าแถว ${row._sourceRow}` });
      }

      const item = {
        id: newId,
        customerCode: newCode,
        name: String(row.name || ''),
        email,
        phone: String(row.phone || ''),
        type: String(row.type || ''),
        policy: String(row.policy || ''),
        expiry,
        dataStatus,
        reviewReason,
        mailR1Status: '',
        mailR1Date: '',
        mailR2Status: '',
        mailR2Date: '',
        customerStatus: cs,
        nextFollowup: String(row.nextFollowup || ''),
        assignedAgent: String(row.assignedAgent || ''),
        notes: String(row.notes || ''),
        currentInsurer: String(row.currentInsurer || '')
      };

      creates.push({ sourceRow: row._sourceRow, item });
      if (previewPrimary.length < PREVIEW_LIMIT) {
        previewPrimary.push({
          sourceRow: row._sourceRow,
          action: 'create',
          id: newId,
          customerCode: newCode,
          name: item.name,
          email: item.email,
          changedFields: [],
          reason: reviewReason || ''
        });
      }
    }
  }

  const preview = previewPrimary.length >= PREVIEW_LIMIT
    ? previewPrimary.slice(0, PREVIEW_LIMIT)
    : [...previewPrimary, ...previewUnchanged.slice(0, PREVIEW_LIMIT - previewPrimary.length)];

  return {
    summary: {
      total: parsedRows.length,
      create: creates.length,
      update: updates.length,
      unchanged: unchangedCount,
      error: errors.length
    },
    creates,
    updates,
    errors,
    preview
  };
}

module.exports = {
  EXPORT_COLUMNS,
  UPDATABLE_FIELDS,
  normalizeExcelDate,
  buildMasterWorkbook,
  parseMasterExcel,
  planMasterImport
};
