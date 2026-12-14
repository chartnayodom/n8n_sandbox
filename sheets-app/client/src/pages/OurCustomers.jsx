import { useState, useMemo } from 'react';
import { CONTRACT_STATUS, expiryMonthKey } from '../lib/customers';
import ExpiryMonthCards from '../components/ExpiryMonthCards';
import BroadcastComposer from '../components/BroadcastComposer';
import EmailList from '../components/EmailList';
import ColumnFilterRow, { useColumnFilters } from '../components/ColumnFilterRow';

// Our Customers (ลูกค้าของฉัน): ลูกค้าที่ Customer Status = ทำสัญญาแล้ว + เลือกหลายรายเพื่อ Broadcast
export default function OurCustomers({ masterData, todayIso, canEdit, templates, api, showToast, onSent }) {
  const [typeFilter, setTypeFilter] = useState('');
  const [month, setMonth] = useState(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [composing, setComposing] = useState(false);

  const ours = useMemo(() => masterData.filter(m => m.customerStatus === CONTRACT_STATUS), [masterData]);
  const types = [...new Set(ours.map(m => m.type).filter(Boolean))];
  const columns = useMemo(() => [
    ...(canEdit ? [{ key: '_select', type: 'none', className: 'pl-5 w-10' }] : []),
    { key: 'customerCode', type: 'text', placeholder: 'รหัส...', accessor: m => m.customerCode || m.id, className: canEdit ? '' : 'pl-5' },
    { key: 'name', type: 'text', placeholder: 'ชื่อลูกค้า...' },
    { key: 'email', type: 'text', placeholder: 'อีเมล...' },
    { key: 'type', type: 'select', placeholder: 'ทุกประเภท' },
    { key: 'policy', type: 'text', placeholder: 'เลขกรมธรรม์...' },
    { key: 'expiry', type: 'text', placeholder: 'วันหมดอายุ...' },
    { key: 'dataStatus', type: 'select', placeholder: 'ทุกสถานะ', className: 'pr-5' }
  ], [canEdit]);
  const colFilters = useColumnFilters(columns);

  const q = query.trim().toLowerCase();
  const baseRows = ours.filter(m =>
    (!typeFilter || m.type === typeFilter) &&
    (!month || expiryMonthKey(m.expiry, todayIso) === month) &&
    (!q || [m.customerCode, m.name, m.email, m.policy, m.phone].join(' ').toLowerCase().includes(q))
  );
  const rows = colFilters.apply(baseRows);
  const recipients = ours.filter(m => selected.has(m.id));
  const allRowsSelected = rows.length > 0 && rows.every(m => selected.has(m.id));
  const toggle = id => setSelected(s => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const toggleAll = () => setSelected(s => {
    const n = new Set(s);
    rows.forEach(m => (allRowsSelected ? n.delete(m.id) : n.add(m.id)));
    return n;
  });

  return (
    <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="page-title">Our Customers (ลูกค้าของฉัน)</h2>
          <p className="text-xs text-slate-500">ลูกค้าที่ทำสัญญากับเราแล้ว ยังได้รับอีเมลแจ้งเตือนก่อนกรมธรรม์หมดอายุตามปกติ</p>
        </div>
        {canEdit && (
          <button
            onClick={() => setComposing(true)}
            disabled={!recipients.length}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
          >
            Broadcast ({recipients.length})
          </button>
        )}
      </div>

      <ExpiryMonthCards customers={ours} todayIso={todayIso} value={month} onChange={setMonth} />

      <div className="flex flex-wrap gap-2 text-xs items-center">
        <select aria-label="ประเภทประกัน" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white">
          <option value="">ทุกประเภทประกัน</option>
          {types.map(t => <option key={t}>{t}</option>)}
        </select>
        <input
          type="search"
          aria-label="ค้นหาลูกค้า"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหา รหัส / ชื่อ / อีเมล / เลขกรมธรรม์"
          className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white min-w-[220px]"
        />
        <span className="text-slate-500">แสดง {rows.length} จาก {ours.length} ราย{canEdit && ` · เลือกแล้ว ${recipients.length} ราย`}</span>
        {canEdit && selected.size > 0 && (
          <button onClick={() => setSelected(new Set())} className="text-rose-600 font-semibold cursor-pointer">ล้างที่เลือก</button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto min-h-0 lg:min-h-[200px]">
        <table className="w-full text-left text-xs min-w-[720px]">
          <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
            <tr>
              {canEdit && (
                <th className="p-3.5 pl-5 w-10">
                  <input type="checkbox" aria-label="เลือกทั้งหมดที่แสดง" checked={allRowsSelected} onChange={toggleAll} className="w-4 h-4 accent-rose-600 cursor-pointer" />
                </th>
              )}
              <th className={`p-3.5 ${canEdit ? '' : 'pl-5'}`}>รหัสลูกค้า</th>
              <th className="p-3.5">ชื่อลูกค้า</th>
              <th className="p-3.5">อีเมล</th>
              <th className="p-3.5">ประเภทประกัน</th>
              <th className="p-3.5">เลขที่กรมธรรม์</th>
              <th className="p-3.5">วันหมดอายุ</th>
              <th className="p-3.5 text-center pr-5">สถานะข้อมูล</th>
            </tr>
            <ColumnFilterRow
              columns={columns}
              rows={ours}
              filters={colFilters.filters}
              onChange={colFilters.setFilter}
              onClear={colFilters.clearFilters}
              activeCount={colFilters.activeCount}
            />
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(m => (
              <tr key={m.id} className="hover:bg-slate-50/80">
                {canEdit && (
                  <td className="p-3.5 pl-5">
                    <input type="checkbox" aria-label={`เลือก ${m.name || m.email}`} checked={selected.has(m.id)} onChange={() => toggle(m.id)} className="w-4 h-4 accent-rose-600 cursor-pointer" />
                  </td>
                )}
                <td className={`p-3.5 text-slate-400 font-mono whitespace-nowrap ${canEdit ? '' : 'pl-5'}`}>{m.customerCode || m.id}</td>
                <td className="p-3.5 font-bold text-slate-800">{m.name || '-'}</td>
                <td className="p-3.5 text-slate-600"><EmailList value={m.email} /></td>
                <td className="p-3.5 text-slate-600">{m.type || '-'}</td>
                <td className="p-3.5 text-slate-600 font-mono">{m.policy || '-'}</td>
                <td className="p-3.5 text-slate-600">{m.expiry || '-'}</td>
                <td className="p-3.5 text-center pr-5">
                  <span className={`${m.dataStatus === 'Valid' ? 'badge-sent' : 'badge-review'} px-2.5 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap`}>{m.dataStatus || '-'}</span>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={canEdit ? 8 : 7} className="p-6 text-center text-slate-400">ไม่มีลูกค้าที่ตรงกับตัวกรอง</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {composing && (
        <BroadcastComposer
          recipients={recipients}
          templates={templates}
          api={api}
          showToast={showToast}
          onClose={() => setComposing(false)}
          onSent={onSent}
        />
      )}
    </div>
  );
}
