import { useMemo } from 'react';
import { expiryMonths, expiryMonthKey } from '../lib/customers';

// การ์ด Expiry Month 12 ใบ + หลังจากนั้น: นับจาก customers ที่ส่งมา (หมดอายุหลังวันนี้), กดการ์ดเดิมซ้ำ = ยกเลิกตัวกรอง
export default function ExpiryMonthCards({ customers, todayIso, value, onChange }) {
  const counts = useMemo(() => {
    const n = {};
    customers.forEach(c => {
      const k = expiryMonthKey(c.expiry, todayIso);
      if (k) n[k] = (n[k] || 0) + 1;
    });
    return n;
  }, [customers, todayIso]);
  const cards = [...expiryMonths(todayIso), { key: 'LATER', label: 'หลังจากนั้น' }];
  return (
    <div className="shrink-0 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="กรองตามเดือนที่หมดอายุ">
      {cards.map(c => (
        <button
          key={c.key}
          type="button"
          aria-pressed={value === c.key}
          onClick={() => onChange(value === c.key ? null : c.key)}
          className={`shrink-0 min-w-[116px] text-left bg-white border rounded-2xl px-3 py-2 cursor-pointer ${value === c.key ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-200 hover:border-slate-300'}`}
        >
          <div className="text-[11px] text-slate-500 whitespace-nowrap">{c.label}</div>
          <div className={`font-display text-xl font-bold leading-tight ${counts[c.key] ? 'text-slate-800' : 'text-slate-300'}`}>{counts[c.key] || 0}</div>
        </button>
      ))}
    </div>
  );
}
