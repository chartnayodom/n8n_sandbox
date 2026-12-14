import { useState, useMemo, useCallback, useDeferredValue } from 'react';
import { filterRowsByColumns, collectColumnOptions } from '../lib/tableFilter';

// Hook จัดการ state ฟิลเตอร์รายคอลัมน์ + useDeferredValue สำหรับตารางขนาดใหญ่
// oxlint-disable-next-line react/only-export-components
export function useColumnFilters(columns) {
  const [filters, setFilters] = useState({});
  const deferredFilters = useDeferredValue(filters);

  const setFilter = useCallback((key, value) => {
    setFilters(prev => {
      const next = { ...prev };
      if (value == null || value === '') delete next[key];
      else next[key] = value;
      return next;
    });
  }, []);

  const clearFilters = useCallback(() => setFilters({}), []);

  const activeCount = useMemo(
    () => Object.values(filters).filter(v => v != null && String(v).trim() !== '').length,
    [filters]
  );

  const filterKey = useMemo(() => JSON.stringify(deferredFilters), [deferredFilters]);

  const apply = useCallback(
    (rows) => filterRowsByColumns(rows, columns, deferredFilters),
    [columns, deferredFilters]
  );

  return { filters, deferredFilters, setFilter, clearFilters, activeCount, filterKey, apply };
}

const normalizeOptions = (rawOptions, rows, col, currentVal) => {
  const base = Array.isArray(rawOptions)
    ? rawOptions.map(opt => (typeof opt === 'string' ? { value: opt, label: opt } : opt))
    : collectColumnOptions(rows || [], col).map(v => ({ value: v, label: v }));

  if (currentVal && !base.some(opt => opt.value === currentVal)) {
    return [{ value: currentVal, label: currentVal }, ...base];
  }
  return base;
};

// แถวฟิลเตอร์ใต้หัวตาราง (<thead />) สำหรับทุกตาราง
export function ColumnFilterRow({ columns, rows, filters = {}, onChange, onClear, activeCount }) {
  const count = activeCount ?? Object.values(filters).filter(v => v != null && String(v).trim() !== '').length;

  const clearSlotIndex = useMemo(() => {
    const explicit = columns.findIndex(c => c.clearSlot);
    if (explicit !== -1) return explicit;
    for (let i = columns.length - 1; i >= 0; i -= 1) {
      if (columns[i].type === 'none') return i;
    }
    return -1;
  }, [columns]);

  const optionsByKey = useMemo(() => {
    const map = {};
    for (const col of columns) {
      if (col.type === 'select') {
        map[col.key] = normalizeOptions(col.options, rows, col, filters[col.key] || '');
      }
    }
    return map;
  }, [columns, rows, filters]);

  const clearButton = count > 0 && onClear ? (
    <button
      type="button"
      onClick={onClear}
      className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg border border-rose-200 bg-white whitespace-nowrap cursor-pointer shrink-0"
    >
      ล้าง ({count})
    </button>
  ) : null;

  return (
    <tr className="bg-slate-50/90 border-b border-slate-200">
      {columns.map((col, idx) => {
        const val = filters[col.key] ?? '';
        const isLastCol = idx === columns.length - 1;
        const showInlineClear = clearSlotIndex === -1 && isLastCol && clearButton;

        return (
          <th key={col.key} className={`px-2 py-1.5 font-normal align-middle ${col.className || ''}`}>
            {col.type === 'none' ? (
              idx === clearSlotIndex ? clearButton : null
            ) : col.type === 'select' ? (
              <div className={showInlineClear ? 'flex items-center gap-1' : undefined}>
                <select
                  aria-label={col.label || col.placeholder || `กรอง ${col.key}`}
                  value={val}
                  onChange={(e) => onChange(col.key, e.target.value)}
                  className="text-xs py-1 px-2 rounded-lg border border-slate-200 bg-white w-full font-normal text-slate-700 focus:border-rose-400 focus:outline-none"
                >
                  <option value="">{col.placeholder || 'ทั้งหมด'}</option>
                  {(optionsByKey[col.key] || []).map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {showInlineClear}
              </div>
            ) : (
              <div className={showInlineClear ? 'flex items-center gap-1' : 'relative'}>
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    aria-label={col.label || col.placeholder || `กรอง ${col.key}`}
                    value={val}
                    onChange={(e) => onChange(col.key, e.target.value)}
                    placeholder={col.placeholder || 'กรอง...'}
                    className={`text-xs py-1 px-2 ${val ? 'pr-6' : ''} rounded-lg border border-slate-200 bg-white w-full font-normal text-slate-700 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none`}
                  />
                  {val && (
                    <button
                      type="button"
                      aria-label={`ล้างตัวกรอง ${col.key}`}
                      onClick={() => onChange(col.key, '')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs leading-none px-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
                {showInlineClear}
              </div>
            )}
          </th>
        );
      })}
    </tr>
  );
}

export default ColumnFilterRow;
