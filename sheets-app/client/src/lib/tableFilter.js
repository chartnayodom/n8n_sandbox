// ตัวกรองตารางรายคอลัมน์ (pure JS ไม่มี React เพื่อทดสอบใน Node ได้โดยตรง)

const getCellValue = (row, col) => {
  const raw = typeof col.accessor === 'function' ? col.accessor(row) : row?.[col.key];
  return raw == null ? '' : String(raw).trim();
};

export const filterRowsByColumns = (rows, columns, filters) => {
  if (!Array.isArray(rows) || !rows.length) return [];
  const active = (columns || []).filter(
    col => col && col.type !== 'none' && filters?.[col.key] != null && String(filters[col.key]).trim() !== ''
  );
  if (!active.length) return rows;

  return rows.filter(row =>
    active.every(col => {
      const filterVal = String(filters[col.key]);
      if (typeof col.match === 'function') return Boolean(col.match(row, filterVal));
      const val = getCellValue(row, col);
      if (col.type === 'select') return val === filterVal;
      return val.toLowerCase().includes(filterVal.trim().toLowerCase());
    })
  );
};

export const collectColumnOptions = (rows, col) => {
  if (!Array.isArray(rows) || !col) return [];
  const set = new Set();
  for (const row of rows) {
    const val = getCellValue(row, col);
    if (val) set.add(val);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'th'));
};
