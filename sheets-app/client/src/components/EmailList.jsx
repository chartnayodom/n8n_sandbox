import { splitEmails } from '../lib/customers';

// Contact Email หลายอีเมล: แสดงอีเมลแรก + "+N" (ชี้ค้างเพื่อดูทั้งหมด)
export default function EmailList({ value }) {
  const list = splitEmails(value);
  if (!list.length) return '-';
  return (
    <span title={list.join(', ')} className="break-all">
      {list[0]}
      {list.length > 1 && <span className="ml-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-semibold whitespace-nowrap">+{list.length - 1}</span>}
    </span>
  );
}
