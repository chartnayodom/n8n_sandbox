import { useState, useEffect, useMemo, useDeferredValue } from 'react';
import {
  SENT_CATEGORIES,
  SENT_CATEGORY_LABELS,
  sentCategoryLabel,
  isSentFailed,
  countSentEmails
} from '../lib/sentEmails';
import { usePage } from '../lib/paging';
import Pager from '../components/Pager';
import EmailList from '../components/EmailList';
import ColumnFilterRow, { useColumnFilters } from '../components/ColumnFilterRow';

const CATEGORY_OPTIONS = Object.entries(SENT_CATEGORY_LABELS).map(([value, label]) => ({ value, label }));

const CATEGORY_BADGES = {
  REMINDER: 'bg-sky-50 text-sky-700 border border-sky-200',
  BROADCAST: 'bg-violet-50 text-violet-700 border border-violet-200',
  FORWARD: 'bg-teal-50 text-teal-700 border border-teal-200',
  OTHER: 'bg-slate-100 text-slate-700 border border-slate-200'
};

const SENT_COLS = [
  { key: 'timestamp', type: 'text', label: 'วันที่/เวลา', placeholder: 'วันที่...', className: 'pl-4' },
  { key: '_sentCategory', type: 'select', label: 'ประเภท', placeholder: 'ทุกประเภท', options: CATEGORY_OPTIONS },
  {
    key: 'party',
    type: 'text',
    label: 'ลูกค้า / อีเมล',
    placeholder: 'ชื่อ / อีเมล...',
    accessor: item => `${item.customerName || ''} ${item.recipientEmail || ''}`.trim()
  },
  { key: 'mailRound', type: 'select', label: 'รอบการส่ง', placeholder: 'ทุกรอบ' },
  { key: 'subject', type: 'text', label: 'หัวข้อ', placeholder: 'หัวข้อ...' },
  { key: 'status', type: 'select', label: 'สถานะ', placeholder: 'ทุกสถานะ' },
  { key: '_action', type: 'none', clearSlot: true, className: 'pr-4 text-right' }
];

const EMPTY_BODY = { id: null, html: '', source: '', note: '', error: '' };

export default function SentEmails({
  sentEmails,
  searchQuery,
  canEdit,
  api,
  mailDoc,
  REMOTE_IMG,
  MAIL_BODY_LIMIT,
  statusBadge,
  attachmentUrl,
  onPreviewFile,
  onReForward,
  reforwarding
}) {
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [body, setBody] = useState(EMPTY_BODY);
  const [showImages, setShowImages] = useState(false);

  const counts = useMemo(() => countSentEmails(sentEmails), [sentEmails]);
  const deferredSearch = useDeferredValue((searchQuery || '').trim().toLowerCase());
  const colFilter = useColumnFilters(SENT_COLS);
  const applyColFilter = colFilter.apply;

  const baseRows = useMemo(() => sentEmails.filter(item => {
    if (categoryFilter === 'FAILED') {
      if (!isSentFailed(item)) return false;
    } else if (categoryFilter !== 'ALL' && item._sentCategory !== categoryFilter) {
      return false;
    }
    if (deferredSearch) {
      const hay = [item.customerName, item.recipientEmail, item.subject, item.id, item.mailRound]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(deferredSearch)) return false;
    }
    return true;
  }), [sentEmails, categoryFilter, deferredSearch]);

  const rows = useMemo(() => applyColFilter(baseRows), [applyColFilter, baseRows]);
  const page = usePage(rows, `${categoryFilter}|${deferredSearch}|${colFilter.filterKey}`);

  const selected = selectedEmail && (sentEmails.find(e => e.id === selectedEmail.id) || selectedEmail);
  const selectedId = selected?.id || null;

  const openDetail = (item) => {
    setSelectedEmail(item);
    setShowImages(false);
    setBody(EMPTY_BODY);
  };

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    api(`/api/emails/${encodeURIComponent(selectedId)}/body`)
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        setBody({
          id: selectedId,
          html: data.html || '',
          source: data.source || '',
          note: data.note || '',
          error: res.ok ? '' : data.error || 'โหลดเนื้อหาอีเมลไม่สำเร็จ'
        });
      })
      .catch(err => {
        if (!cancelled) {
          setBody({ id: selectedId, html: '', source: '', note: '', error: err.message });
        }
      });
    return () => { cancelled = true; };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedEmail(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  const bodyReady = Boolean(selected) && (!selectedId || body.id === selectedId);
  const blockedImages = bodyReady && !showImages && REMOTE_IMG.test(body.html);
  const isForward = selected?._sentCategory === SENT_CATEGORIES.FORWARD;

  return (
    <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="page-title">อีเมลที่ส่งไป (Sent)</h2>
          <p className="text-xs text-slate-500">รายการอีเมลที่ระบบส่งออกทั้งหมด (แจ้งเตือน R1/R2, Broadcast, ส่งต่อบริษัทประกัน) รวมถึงรายการที่ส่งไม่สำเร็จ</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {[
          ['ALL', `ทั้งหมด (${counts.ALL})`],
          ['REMINDER', `แจ้งเตือน R1/R2 (${counts.REMINDER})`],
          ['BROADCAST', `Broadcast (${counts.BROADCAST})`],
          ['FORWARD', `ส่งต่อประกัน (${counts.FORWARD})`],
          ['FAILED', `ส่งไม่สำเร็จ (${counts.FAILED})`]
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={categoryFilter === key}
            onClick={() => setCategoryFilter(key)}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer border transition-colors ${
              categoryFilter === key
                ? 'bg-rose-600 text-white border-rose-600'
                : key === 'FAILED' && counts.FAILED > 0
                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col min-h-0 lg:flex-1 lg:min-h-[200px]">
        <div className="overflow-auto min-h-0 flex-1">
          <table className="w-full table-fixed text-left text-xs min-w-[740px]">
            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="w-[10%] px-2.5 py-2.5 pl-4 whitespace-nowrap">วันที่/เวลา</th>
                <th className="w-[14%] px-2.5 py-2.5 whitespace-nowrap">ประเภท</th>
                <th className="w-[19%] px-2.5 py-2.5">ลูกค้า / อีเมล</th>
                <th className="w-[14%] px-2.5 py-2.5 whitespace-nowrap">รอบการส่ง</th>
                <th className="w-[22%] px-2.5 py-2.5">หัวข้อ</th>
                <th className="w-[10%] px-2.5 py-2.5 whitespace-nowrap">สถานะ</th>
                <th className="w-[11%] px-2.5 py-2.5 text-right pr-4 whitespace-nowrap">จัดการ</th>
              </tr>
              <ColumnFilterRow
                columns={SENT_COLS}
                rows={baseRows}
                filters={colFilter.filters}
                onChange={colFilter.setFilter}
                onClear={colFilter.clearFilters}
                activeCount={colFilter.activeCount}
              />
            </thead>
            <tbody className="divide-y divide-slate-100">
              {page.rows.map((item, idx) => {
                const attachments = item.attachments || [];
                const cat = item._sentCategory;
                const [tsDate, tsTime] = String(item.timestamp || '').trim().split(/\s+/, 2);
                return (
                  <tr
                    key={item.id || `${item._rowIndex || idx}`}
                    onClick={() => openDetail(item)}
                    className="hover:bg-rose-50/40 transition-colors cursor-pointer"
                  >
                    <td className="px-2.5 py-2.5 pl-4 text-slate-500 font-mono text-[11px] whitespace-nowrap" title={item.timestamp || ''}>
                      <div className="leading-tight">{tsDate || '-'}</div>
                      {tsTime && <div className="text-[10px] text-slate-400 leading-tight">{tsTime}</div>}
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span className={`inline-block max-w-full truncate px-2 py-0.5 rounded-full font-semibold text-[11px] ${CATEGORY_BADGES[cat] || CATEGORY_BADGES.OTHER}`}>
                        {sentCategoryLabel(cat)}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[180px]">
                      {item.customerName && (
                        <div className="font-bold text-slate-800 truncate" title={item.customerName}>{item.customerName}</div>
                      )}
                      <div className="text-slate-600 truncate"><EmailList value={item.recipientEmail} /></div>
                      {cat === SENT_CATEGORIES.FORWARD && (
                        <span className="inline-block mt-0.5 max-w-full truncate text-[10px] font-medium text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                          ลูกค้าต้นทาง · ส่งต่อประกัน
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-600 max-w-[130px]">
                      <div className="truncate" title={item.mailRound || ''}>{item.mailRound || '-'}</div>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[190px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-medium text-slate-800 truncate" title={item.subject || ''}>{item.subject || '(ไม่มีหัวข้อ)'}</span>
                        {attachments.length > 0 && (
                          <span className="text-[11px] text-slate-500 shrink-0" title="มีไฟล์แนบ">
                            📎 {attachments.length}
                          </span>
                        )}
                      </div>
                      {item.errorDetail && (
                        <div className="text-[11px] text-amber-700 truncate mt-0.5" title={item.errorDetail}>
                          {item.errorDetail}
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span className={`${statusBadge(item.status)} inline-block max-w-full truncate px-2 py-0.5 rounded-full font-bold text-[11px]`}>
                        {item.status || '-'}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 text-right pr-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDetail(item);
                        }}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        ดูรายละเอียด
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!page.total && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    ไม่พบอีเมลที่ส่งไปตามตัวกรองที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager {...page} />
      </div>

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sent-detail-title"
          onClick={() => setSelectedEmail(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl h-[85dvh] max-h-[85dvh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 space-y-3 shrink-0 max-h-[45%] overflow-y-auto">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span className={`${statusBadge(selected.status)} px-2.5 py-0.5 rounded-full text-[11px] font-bold`}>
                      {selected.status || '-'}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${CATEGORY_BADGES[selected._sentCategory] || CATEGORY_BADGES.OTHER}`}>
                      {sentCategoryLabel(selected._sentCategory)}
                    </span>
                    <span className="text-xs text-slate-500 font-mono">{selected.timestamp || '-'}</span>
                  </div>
                  <h3 id="sent-detail-title" className="text-base sm:text-lg font-bold text-slate-900 break-words">
                    {selected.subject || '(ไม่มีหัวข้อ)'}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canEdit && isForward && (
                    <button
                      type="button"
                      onClick={() => onReForward(selected.id)}
                      disabled={reforwarding}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {reforwarding ? 'กำลังส่งต่อ...' : 'ส่งต่อบริษัทประกัน'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedEmail(null)}
                    aria-label="ปิดรายละเอียดอีเมล"
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="text-xs bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                  {isForward ? 'ลูกค้าต้นทาง (ส่งต่อบริษัทประกัน)' : 'ส่งถึงลูกค้า'}
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-bold text-sm text-slate-900">
                    {selected.customerName || selected.recipientEmail || '(ไม่ทราบชื่อ)'}
                  </span>
                  <span className="text-slate-500 break-all">&lt;{selected.recipientEmail || '-'}&gt;</span>
                </div>
              </div>

              {selected.errorDetail && (
                <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
                  เหตุผล: {selected.errorDetail}
                </div>
              )}

              {(selected.attachments || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selected.attachments.map((file, index) => (
                    <div
                      key={file.id || `${file.name}-${index}`}
                      className="flex items-center gap-2 border border-slate-200 rounded-lg pl-3 pr-1 py-1 text-xs max-w-full"
                    >
                      <span aria-hidden="true">📎</span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-800 truncate max-w-[220px]">{file.name}</span>
                        <span className="block text-[10px] text-slate-500">
                          {file.mimeType}{file.size ? ` • ${file.size}` : ''}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onPreviewFile({ ...file, url: attachmentUrl(selected, file, index) })}
                        className="px-2 py-1 text-rose-700 hover:bg-rose-50 rounded font-semibold cursor-pointer"
                      >
                        ดู
                      </button>
                      <a
                        href={`${attachmentUrl(selected, file, index)}?download=1`}
                        className="px-2 py-1 text-slate-700 hover:bg-slate-100 rounded font-semibold"
                      >
                        ดาวน์โหลด
                      </a>
                    </div>
                  ))}
                </div>
              )}

              <details className="text-xs">
                <summary className="cursor-pointer text-slate-500 hover:text-slate-700">ข้อมูลระบบ</summary>
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 mt-2">
                  {[
                    ['Log ID', selected.id],
                    ['Customer ID', selected.customerId],
                    ['รอบการส่ง', selected.mailRound],
                    ['Message ID', selected.messageId]
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-slate-500">{label}</dt>
                      <dd className="text-slate-800 font-mono break-all">{value || '-'}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </div>

            {blockedImages && (
              <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center gap-3 shrink-0">
                <span className="flex-1">บล็อกรูปภาพจากภายนอกไว้ เพื่อไม่ให้ผู้ส่งรู้ว่าเปิดอ่านอีเมลนี้แล้ว</span>
                <button
                  type="button"
                  onClick={() => setShowImages(true)}
                  className="px-3 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg font-semibold cursor-pointer"
                >
                  แสดงรูปภาพ
                </button>
              </div>
            )}

            {bodyReady && body.source === 'sheet' && body.html.length >= MAIL_BODY_LIMIT && (
              <div className="px-5 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 shrink-0">
                เนื้อหาถูกตัดที่ 40,000 ตัวอักษร (ขีดจำกัดเซลล์ Google Sheets) ส่วนท้ายอาจแสดงไม่ครบ
              </div>
            )}

            <div className="flex-1 min-h-0 flex bg-white">
              {!bodyReady ? (
                <div role="status" className="flex-1 flex items-center justify-center gap-3 text-sm text-slate-500">
                  <span aria-hidden="true" className="w-5 h-5 border-[3px] border-rose-600 border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
                  <span>กำลังโหลดเนื้อหาอีเมล...</span>
                </div>
              ) : body.error ? (
                <div className="flex-1 flex items-center justify-center text-sm text-red-600 p-6 text-center">
                  {body.error}
                </div>
              ) : !body.html ? (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-500 p-6 text-center">
                  {body.note || 'ไม่มีเนื้อหาอีเมลบันทึกไว้ในชีตหรือกล่องจดหมาย'}
                </div>
              ) : (
                <iframe
                  key={`${selected.id}-${showImages}`}
                  title={`เนื้อหาอีเมล: ${selected.subject || ''}`}
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={mailDoc(body.html, showImages)}
                  className="flex-1 w-full border-0 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
