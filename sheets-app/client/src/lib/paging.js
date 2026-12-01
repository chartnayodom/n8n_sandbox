import { useState } from 'react';

export const PAGE_SIZE = 50;

// แบ่งหน้า rows ที่กรองแล้ว: resetKey เปลี่ยน (ตัวกรอง/ค้นหา) = กลับหน้า 1, ข้อมูลลดลง = ไม่เกินหน้าสุดท้าย
export function usePage(rows, resetKey) {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = state.key === resetKey ? Math.min(state.page, pages) : 1;
  return {
    page,
    pages,
    total: rows.length,
    rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    setPage: p => setState({ key: resetKey, page: p })
  };
}
