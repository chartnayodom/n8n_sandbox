// ปุ่มก่อนหน้า/ถัดไป + "หน้า x / y" + จำนวนทั้งหมด (ใช้กับผลของ usePage)
export default function Pager({ page, pages, total, setPage }) {
  const btn = 'px-3 py-1 rounded-lg border border-slate-200 bg-white font-semibold cursor-pointer hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-2 border-t border-slate-200 text-xs text-slate-600 shrink-0">
      <span>ทั้งหมด {total.toLocaleString()} ราย</span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1} className={btn}>‹ ก่อนหน้า</button>
        <span className="whitespace-nowrap">หน้า {page} / {pages}</span>
        <button type="button" onClick={() => setPage(page + 1)} disabled={page >= pages} className={btn}>ถัดไป ›</button>
      </div>
    </div>
  );
}
