import { useState, useRef } from 'react';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(xlsx|csv)$/i;

const ACTION_BADGE = {
  create: { label: 'เพิ่มใหม่', cls: 'bg-emerald-100 text-emerald-800' },
  update: { label: 'อัปเดต', cls: 'bg-sky-100 text-sky-800' },
  unchanged: { label: 'ไม่เปลี่ยน', cls: 'bg-slate-100 text-slate-600' },
  error: { label: 'ข้าม (ผิดพลาด)', cls: 'bg-rose-100 text-rose-800' }
};

const readFileAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });

// Modal สำหรับ Import ข้อมูล Master Data จากไฟล์ .xlsx / .csv พร้อม Dry-run Preview ก่อนยืนยัน
export default function MasterExcelModal({ open, onClose, api, showToast, onImported }) {
  const [fileInfo, setFileInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [parseError, setParseError] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  if (!open) return null;

  const resetState = () => {
    setFileInfo(null);
    setPreviewData(null);
    setParseError('');
    setLoading(false);
    setApplying(false);
    setDragging(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleClose = () => {
    if (applying) return;
    resetState();
    onClose?.();
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (!ALLOWED_EXT_RE.test(file.name)) {
      setParseError('รองรับเฉพาะไฟล์ .xlsx หรือ .csv เท่านั้น');
      setPreviewData(null);
      setFileInfo(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setParseError('ไฟล์มีขนาดใหญ่เกิน 20 MB');
      setPreviewData(null);
      setFileInfo(null);
      return;
    }

    setParseError('');
    setPreviewData(null);
    setLoading(true);
    try {
      const fileBase64 = await readFileAsBase64(file);
      const info = { fileName: file.name, fileBase64 };
      setFileInfo(info);

      const res = await api('/api/master-data/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64, fileName: file.name, dryRun: true })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setParseError(data.error || 'ตรวจสอบไฟล์ไม่สำเร็จ');
        return;
      }
      setPreviewData(data);
    } catch (err) {
      setParseError('เกิดข้อผิดพลาดในการตรวจสอบไฟล์: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!fileInfo || !previewData || applying) return;
    setApplying(true);
    setParseError('');
    try {
      const res = await api('/api/master-data/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: fileInfo.fileBase64,
          fileName: fileInfo.fileName,
          dryRun: false
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const msg = data.error || 'นำเข้าข้อมูลไม่สำเร็จ';
        setParseError(msg);
        showToast?.(msg, 'error');
        return;
      }
      const s = data.summary || {};
      showToast?.(
        `นำเข้าข้อมูลเรียบร้อย: เพิ่มใหม่ ${s.create || 0} รายการ · อัปเดต ${s.update || 0} รายการ${s.error ? ` · ข้าม ${s.error} รายการ` : ''}`
      );
      resetState();
      onImported?.();
      onClose?.();
    } catch (err) {
      const msg = 'เกิดข้อผิดพลาด: ' + err.message;
      setParseError(msg);
      showToast?.(msg, 'error');
    } finally {
      setApplying(false);
    }
  };

  const summary = previewData?.summary || null;
  const previewRows = (previewData?.preview || []).slice(0, 100);
  const errors = previewData?.errors || [];
  const unknownHeaders = previewData?.unknownHeaders || [];
  const actionableCount = (summary?.create || 0) + (summary?.update || 0);

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[calc(100dvh-2rem)] flex flex-col border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 md:px-6 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="font-bold text-base text-slate-800">นำเข้าข้อมูล Master Data (Excel / CSV)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ระบบจะตรวจสอบตัวอย่างก่อนบันทึกจริง ไม่แตะคอลัมน์ธุรกิจ T..AM และไม่ทับสถานะการส่งอีเมล R1/R2 เดิม
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={applying}
            aria-label="ปิด"
            className="text-slate-400 hover:text-slate-600 disabled:opacity-40 text-lg leading-none px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 md:p-6 overflow-y-auto space-y-4 text-xs flex-1 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-3">
            <div className="text-slate-600">
              จับคู่ลูกค้าเดิมด้วย <span className="font-mono font-semibold text-slate-800">ID</span> หรือ{' '}
              <span className="font-mono font-semibold text-slate-800">Customer_ID</span> (ถ้าไม่ตรงจะเพิ่มเป็นลูกค้าใหม่)
            </div>
            <a
              href="/api/master-data/import-template"
              download="master-data-template.xlsx"
              className="px-3 py-1.5 bg-white hover:bg-slate-100 text-rose-600 border border-rose-200 rounded-xl font-semibold whitespace-nowrap"
            >
              ดาวน์โหลดไฟล์ตัวอย่าง (.xlsx)
            </a>
          </div>

          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer?.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => !loading && !applying && inputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-rose-400 bg-rose-50/50'
                : 'border-slate-200 hover:border-rose-300 bg-slate-50/40'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            {loading ? (
              <div className="py-2 text-slate-600 font-semibold">กำลังอ่านและตรวจสอบไฟล์ {fileInfo?.fileName}...</div>
            ) : fileInfo ? (
              <div className="space-y-1">
                <div className="font-bold text-slate-800 text-sm">{fileInfo.fileName}</div>
                <div className="text-slate-500">คลิกหรือลากไฟล์ใหม่มาวางเพื่อเปลี่ยนไฟล์</div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="font-bold text-slate-700 text-sm">คลิกเลือกไฟล์ หรือลากไฟล์ .xlsx / .csv มาวางที่นี่</div>
                <div className="text-slate-400">รองรับไฟล์ที่ส่งออกจากระบบโดยตรง (ข้ามแถวหัวภาษาไทยแถว 2 อัตโนมัติ) · สูงสุด 20 MB</div>
              </div>
            )}
          </div>

          {parseError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-medium">
              {parseError}
            </div>
          )}

          {summary && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">เพิ่มใหม่</div>
                  <div className="text-xl font-extrabold text-emerald-800 mt-0.5">{summary.create || 0}</div>
                </div>
                <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-3">
                  <div className="text-[11px] font-semibold text-sky-700">อัปเดต</div>
                  <div className="text-xl font-extrabold text-sky-800 mt-0.5">{summary.update || 0}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-semibold text-slate-600">ไม่เปลี่ยนแปลง</div>
                  <div className="text-xl font-extrabold text-slate-700 mt-0.5">{summary.unchanged || 0}</div>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-3">
                  <div className="text-[11px] font-semibold text-rose-700">ผิดพลาด/ข้าม</div>
                  <div className="text-xl font-extrabold text-rose-800 mt-0.5">{summary.error || 0}</div>
                </div>
              </div>

              {unknownHeaders.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl">
                  <span className="font-semibold">คอลัมน์ที่ไม่รู้จัก (ระบบจะข้าม):</span>{' '}
                  <span className="font-mono">{unknownHeaders.join(', ')}</span>
                </div>
              )}

              {errors.length > 0 && (
                <div className="border border-rose-200 rounded-2xl overflow-hidden">
                  <div className="bg-rose-50 px-3.5 py-2 font-bold text-rose-800 border-b border-rose-200">
                    รายการที่พบข้อผิดพลาด ({errors.length} แถว — ระบบจะข้ามแถวเหล่านี้)
                  </div>
                  <ul className="max-h-36 overflow-y-auto divide-y divide-rose-100 bg-white">
                    {errors.map((err, idx) => (
                      <li key={`${err.sourceRow}-${idx}`} className="px-3.5 py-2 flex items-start gap-2 text-rose-700">
                        <span className="font-mono font-bold shrink-0">แถว {err.sourceRow}:</span>
                        <span className="flex-1">
                          {err.reason}
                          {(err.name || err.email) && (
                            <span className="text-slate-500"> ({[err.name, err.email].filter(Boolean).join(' · ')})</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {previewRows.length > 0 && (
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="bg-slate-50 px-3.5 py-2 font-bold text-slate-700 border-b border-slate-200 flex items-center justify-between">
                    <span>ตัวอย่างรายการที่จะดำเนินการ</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      แสดง {previewRows.length} จากทั้งหมด {summary.total ?? previewRows.length} แถว
                    </span>
                  </div>
                  <div className="overflow-auto max-h-64">
                    <table className="w-full text-left text-xs min-w-[580px]">
                      <thead className="sticky top-0 bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 w-14">แถว</th>
                          <th className="p-2.5 w-28">สถานะ</th>
                          <th className="p-2.5">รหัส / ชื่อลูกค้า</th>
                          <th className="p-2.5">อีเมล</th>
                          <th className="p-2.5">รายละเอียด / ฟิลด์ที่เปลี่ยน</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewRows.map((row, idx) => {
                          const badge = ACTION_BADGE[row.action] || { label: row.action, cls: 'bg-slate-100 text-slate-700' };
                          const detail = row.reason
                            || (Array.isArray(row.changedFields) && row.changedFields.length
                              ? `เปลี่ยน: ${row.changedFields.join(', ')}`
                              : row.action === 'create'
                                ? 'เพิ่มแถวใหม่'
                                : '-');
                          return (
                            <tr key={`${row.sourceRow}-${idx}`} className="hover:bg-slate-50/60">
                              <td className="p-2.5 font-mono text-slate-400">{row.sourceRow}</td>
                              <td className="p-2.5">
                                <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </td>
                              <td className="p-2.5">
                                <div className="font-semibold text-slate-800">{row.name || '-'}</div>
                                {(row.customerCode || row.id) && (
                                  <div className="font-mono text-[11px] text-slate-400">{row.customerCode || row.id}</div>
                                )}
                              </td>
                              <td className="p-2.5 text-slate-600 break-all">{row.email || '-'}</td>
                              <td className="p-2.5 text-slate-600">{detail}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 md:px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-slate-50/50">
          <span className="text-[11px] text-slate-500">
            หมายเหตุ: สถานะ &ldquo;ทำสัญญาแล้ว&rdquo; ตั้งได้เฉพาะปุ่มทำสัญญาแล้วในระบบเท่านั้น
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={applying}
              className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={!fileInfo || !summary || actionableCount === 0 || loading || applying}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
            >
              {applying
                ? 'กำลังนำเข้าข้อมูล...'
                : `ยืนยันนำเข้าข้อมูล (เพิ่ม ${summary?.create || 0} / อัปเดต ${summary?.update || 0})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
