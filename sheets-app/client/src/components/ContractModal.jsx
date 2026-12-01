import { useState } from 'react';

// ตั้งสถานะ "ทำสัญญาแล้ว": กรอกเลขกรมธรรม์ + วันหมดอายุใหม่ (ต้องหลังวันนี้) → POST /api/master-data/:id/contract
export default function ContractModal({ customer, todayIso, api, showToast, onClose, onDone }) {
  const [policyNo, setPolicyNo] = useState(customer.policy || '');
  const [expiry, setExpiry] = useState('');
  const tomorrow = (() => {
    const [y, m, d] = todayIso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  })();

  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await api(`/api/master-data/${encodeURIComponent(customer.id)}/contract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policyNo: policyNo.trim(), expiry })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'บันทึกการทำสัญญาไม่สำเร็จ', 'error');
        return;
      }
      showToast(`บันทึก ${customer.name || customer.email} เป็น "ทำสัญญาแล้ว" เรียบร้อย`);
      onClose();
      onDone();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 md:p-6 border border-slate-200">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
          <h3 className="font-bold text-sm text-slate-800">ทำสัญญาแล้ว: <span className="font-mono text-slate-500">{customer.customerCode || customer.id}</span> {customer.name || customer.email}</h3>
          <button onClick={onClose} aria-label="ปิด" className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
        </div>
        <form onSubmit={submit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="contract-policy" className="block font-semibold text-slate-700 mb-1">เลขที่กรมธรรม์ (Policy No) *</label>
            <input
              id="contract-policy"
              type="text"
              required
              value={policyNo}
              onChange={(e) => setPolicyNo(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
            />
          </div>
          <div>
            <label htmlFor="contract-expiry" className="block font-semibold text-slate-700 mb-1">วันหมดอายุกรมธรรม์ใหม่ *</label>
            <input
              id="contract-expiry"
              type="date"
              required
              min={tomorrow}
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500"
            />
          </div>
          <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-100 rounded-lg p-2">
            ระบบจะบันทึกเลขกรมธรรม์และวันหมดอายุใหม่ ล้างสถานะการส่งอีเมลรอบ 6 และ 3 เดือน แล้วย้ายลูกค้าไปหน้า Our Customers
          </p>
          <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer">
              ยกเลิก
            </button>
            <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-xs cursor-pointer">
              ยืนยันทำสัญญา
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
