import { useState, useMemo } from 'react';
import ColumnFilterRow, { useColumnFilters } from './ColumnFilterRow';

const EMAIL_RE = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const EMPTY = { type: '', emails: '', description: '' };

// Forward Route: ปลายทางส่งต่ออีเมลตอบกลับตาม Insurance Type (แถว FORWARD_ROUTE ในชีต config)
export default function ForwardRoutes({ routes, typeOptions, api, showToast, onSaved }) {
  const [form, setForm] = useState(null); // null = ปิด modal
  const [editing, setEditing] = useState(false);

  const columns = useMemo(() => [
    { key: 'type', type: 'select', placeholder: 'ทุกประเภท' },
    { key: 'emails', type: 'text', placeholder: 'กรองอีเมล...' },
    { key: 'description', type: 'text', placeholder: 'กรองคำอธิบาย...' },
    { key: '_actions', type: 'none', className: 'text-right' }
  ], []);
  const colFilters = useColumnFilters(columns);
  const filteredRoutes = colFilters.apply(routes);

  const open = r => {
    setEditing(!!r);
    setForm(r ? { type: r.type, emails: r.emails, description: r.description || '' } : EMPTY);
  };

  const save = async (e) => {
    e.preventDefault();
    const type = form.type.trim();
    const emails = form.emails.split(',').map(s => s.trim()).filter(Boolean);
    if (!emails.length || emails.some(m => !EMAIL_RE.test(m))) {
      showToast('อีเมลปลายทางไม่ถูกต้อง (คั่นหลายอีเมลด้วย ,)', 'error');
      return;
    }
    if (!editing && routes.some(r => r.type.trim().toLowerCase() === type.toLowerCase())) {
      showToast(`${type} มี Forward Route อยู่แล้ว กด "แก้ไข" ที่แถวนั้นแทน`, 'error');
      return;
    }
    try {
      const res = await api('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'FORWARD_ROUTE', key: type, value: emails.join(', '), description: form.description })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'บันทึก Forward Route ไม่สำเร็จ', 'error');
        return;
      }
      showToast(`บันทึก Forward Route ${type} เรียบร้อย`);
      setForm(null);
      onSaved();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  const remove = async (type) => {
    if (!window.confirm(`ต้องการลบ Forward Route ของ ${type} หรือไม่? (อีเมลของประเภทนี้จะไปที่อีเมลผู้รับเริ่มต้นแทน)`)) return;
    try {
      const res = await api(`/api/config/FORWARD_ROUTE/${encodeURIComponent(type)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('ลบ Forward Route เรียบร้อย');
        onSaved();
      } else {
        showToast('ลบ Forward Route ไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  return (
    <div className="space-y-3 pt-5 border-t border-slate-100">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-bold text-sm text-slate-800">Forward Route (ส่งต่อตามประเภทประกัน)</h3>
          <p className="text-xs text-slate-500">อีเมลตอบกลับของลูกค้าจะส่งต่อไปตามประเภทประกันของลูกค้า ประเภทที่ไม่มีในตารางนี้ (หรือว่าง) จะส่งไปที่ "อีเมลผู้รับ" ด้านบน (insurance_email)</p>
        </div>
        <button onClick={() => open(null)} className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer">
          + เพิ่ม Forward Route
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-100 rounded-xl"><table className="w-full text-left text-xs min-w-[560px]">
        <thead className="bg-slate-50 font-semibold text-slate-500">
          <tr>
            <th className="p-3">ประเภทประกัน</th>
            <th className="p-3">อีเมลปลายทาง</th>
            <th className="p-3">คำอธิบาย</th>
            <th className="p-3 text-right">จัดการ</th>
          </tr>
          <ColumnFilterRow
            columns={columns}
            rows={routes}
            filters={colFilters.filters}
            onChange={colFilters.setFilter}
            onClear={colFilters.clearFilters}
            activeCount={colFilters.activeCount}
          />
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filteredRoutes.map(r => (
            <tr key={r.type} className="hover:bg-slate-50/50">
              <td className="p-3 font-bold text-slate-800">{r.type}</td>
              <td className="p-3 font-mono text-slate-700 break-all">{r.emails}</td>
              <td className="p-3 text-slate-500">{r.description}</td>
              <td className="p-3 text-right whitespace-nowrap">
                <button onClick={() => open(r)} className="px-2 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer">แก้ไข</button>
                <button onClick={() => remove(r.type)} className="px-2 text-red-500 hover:text-red-700 font-semibold cursor-pointer">ลบ</button>
              </td>
            </tr>
          ))}
          {!filteredRoutes.length && (
            <tr><td colSpan={4} className="p-4 text-center text-slate-400">
              {routes.length ? 'ไม่พบรายการตามตัวกรอง' : 'ยังไม่มี Forward Route ทุกประเภทส่งไปที่อีเมลผู้รับเริ่มต้น'}
            </td></tr>
          )}
        </tbody>
      </table></div>

      {form && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
            <h3 className="font-bold text-sm text-slate-800 mb-4">{editing ? `แก้ไข Forward Route: ${form.type}` : 'เพิ่ม Forward Route'}</h3>
            <form onSubmit={save} className="space-y-3 text-xs">
              <div>
                <label htmlFor="fr-type" className="block font-semibold text-slate-700 mb-1">ประเภทประกัน (Insurance Type) *</label>
                <input
                  id="fr-type"
                  type="text"
                  required
                  list="fr-type-options"
                  readOnly={editing}
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  placeholder="เลือกจากรายการ หรือพิมพ์เอง"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 read-only:bg-slate-50"
                />
                <datalist id="fr-type-options">
                  {typeOptions.map(t => <option key={t} value={t} />)}
                </datalist>
                <span className="text-[11px] text-slate-400 mt-1 block">ต้องตรงกับค่าประเภทประกันใน Master Data (ไม่สนตัวพิมพ์เล็ก/ใหญ่)</span>
              </div>
              <div>
                <label htmlFor="fr-emails" className="block font-semibold text-slate-700 mb-1">อีเมลปลายทาง *</label>
                <input
                  id="fr-emails"
                  type="text"
                  required
                  value={form.emails}
                  onChange={(e) => setForm({ ...form, emails: e.target.value })}
                  placeholder="claims@insurer.co.th, team@insurer.co.th"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500 font-mono"
                />
              </div>
              <div>
                <label htmlFor="fr-desc" className="block font-semibold text-slate-700 mb-1">คำอธิบาย</label>
                <input
                  id="fr-desc"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setForm(null)} className="px-3.5 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer">ยกเลิก</button>
                <button type="submit" className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer">บันทึก</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
