import { useRef, useState } from 'react';
import { splitEmails } from '../lib/customers';

const MAX_BYTES = 20 * 1024 * 1024; // ขนาดรวมรูป + ไฟล์แนบ ตามที่ server ตรวจ (413)
const PLACEHOLDERS = ['{{customerName}}', '{{policyNo}}', '{{policyExpiry}}', '{{insuranceType}}'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fill = (text, c, html) => {
  const v = { customerName: c.name, policyNo: c.policy, policyExpiry: c.expiry, insuranceType: c.type };
  return String(text).replace(/{{(customerName|policyNo|policyExpiry|insuranceType)}}/g, (_, k) => (html ? esc(v[k]) : v[k] || ''));
};
const readDataUrl = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});
const btn = 'px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer';

// Broadcast: เขียนอีเมลเอง ส่งแยกทีละรายถึง Our Customer ที่เลือก (POST /api/broadcast)
export default function BroadcastComposer({ recipients, templates, api, showToast, onClose, onSent }) {
  const editorRef = useRef(null);
  const rangeRef = useRef(null);
  const [step, setStep] = useState('compose'); // compose | confirm | result
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [result, setResult] = useState(null);
  const first = recipients[0];
  const emailCount = recipients.reduce((n, r) => n + splitEmails(r.email).length, 0); // รายที่มีหลายอีเมล = ฉบับเดียวถึงทุกอีเมล
  const totalBytes = Math.ceil((html.length + attachments.reduce((s, a) => s + a.base64.length, 0)) * 3 / 4);

  // ปุ่ม toolbar / input สี / prompt ทำให้ editor เสีย selection → จำ range ไว้แล้วคืนก่อนสั่ง execCommand
  const saveRange = () => {
    const sel = window.getSelection();
    if (sel.rangeCount && editorRef.current.contains(sel.anchorNode)) rangeRef.current = sel.getRangeAt(0);
  };
  const exec = (cmd, value) => {
    editorRef.current.focus();
    const sel = window.getSelection();
    if (rangeRef.current) { sel.removeAllRanges(); sel.addRange(rangeRef.current); }
    document.execCommand(cmd, false, value);
    saveRange();
    setHtml(editorRef.current.innerHTML);
  };

  const addLink = () => {
    const url = window.prompt('URL ของลิงก์', 'https://');
    if (url) exec('createLink', url);
  };
  const addImage = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) exec('insertHTML', `<img src="${await readDataUrl(file)}" style="max-width:100%">`);
  };
  const addFiles = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    const added = await Promise.all(files.map(async f => ({
      name: f.name,
      mimeType: f.type || 'application/octet-stream',
      base64: (await readDataUrl(f)).split(',')[1] || ''
    })));
    setAttachments(list => [...list, ...added]);
  };
  const applyTemplate = (id) => {
    const t = templates.find(x => x.id === id);
    if (!t) return;
    setSubject(t.subject || '');
    editorRef.current.innerHTML = t.htmlContent || '';
    setHtml(t.htmlContent || '');
  };

  const toConfirm = () => {
    if (!subject.trim() || (!editorRef.current.innerText.trim() && !html.includes("<img"))) {
      showToast('กรุณากรอกหัวข้อและเนื้อหาอีเมล', 'error');
      return;
    }
    if (totalBytes > MAX_BYTES) {
      showToast(`ขนาดรูปและไฟล์แนบรวม ${(totalBytes / 1048576).toFixed(1)} MB เกิน 20 MB`, 'error');
      return;
    }
    setStep('confirm');
  };

  // กันกดยืนยันซ้ำระหว่างส่ง (กดสองครั้ง = ลูกค้าได้อีเมลสองฉบับ)
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (sending) return;
    setSending(true);
    try {
      const res = await api('/api/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, html, attachments, customerIds: recipients.map(r => r.id) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || `ส่ง Broadcast ไม่สำเร็จ (HTTP ${res.status})`, 'error');
        setStep('compose');
        return;
      }
      setResult({ sent: data.sent || [], failed: data.failed || [] });
      setStep('result');
      onSent();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const nameOf = id => {
    const c = recipients.find(r => String(r.id) === String(id));
    return c ? c.name || c.email : id;
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[calc(100dvh-2rem)] flex flex-col border border-slate-200">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50 rounded-t-3xl shrink-0">
          <h3 className="font-bold text-sm text-slate-800">Broadcast อีเมลถึงลูกค้าของฉัน ({recipients.length} ราย)</h3>
          <button onClick={onClose} aria-label="ปิด" className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
        </div>

        {/* ซ่อน (ไม่ unmount) ตอนยืนยัน เพื่อให้เนื้อหาใน editor ยังอยู่เมื่อกดกลับไปแก้ */}
        <div className={`p-5 overflow-y-auto text-xs ${step === 'compose' ? 'grid lg:grid-cols-2 gap-4' : 'hidden'}`}>
          <div className="space-y-3 min-w-0">
            {templates.length > 0 && (
              <div>
                <label htmlFor="bc-template" className="block font-semibold text-slate-700 mb-1">เริ่มจากเทมเพลต (ไม่บังคับ)</label>
                <select id="bc-template" defaultValue="" onChange={(e) => applyTemplate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                  <option value="">— ไม่ใช้เทมเพลต —</option>
                  {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="bc-subject" className="block font-semibold text-slate-700 mb-1">หัวข้ออีเมล *</label>
              <input id="bc-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500" />
            </div>
            <div>
              <div className="flex flex-wrap gap-1.5 mb-1.5" role="toolbar" aria-label="จัดรูปแบบข้อความ">
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('bold')} className={`${btn} font-bold`} aria-label="ตัวหนา">B</button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('italic')} className={`${btn} italic`} aria-label="ตัวเอียง">I</button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('underline')} className={`${btn} underline`} aria-label="ขีดเส้นใต้">U</button>
                <label className={`${btn} flex items-center gap-1`}>สี
                  <input type="color" defaultValue="#e11d48" onChange={(e) => exec('foreColor', e.target.value)} className="w-5 h-4 p-0 border-0 cursor-pointer" />
                </label>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={addLink} className={btn}>ลิงก์</button>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('insertUnorderedList')} className={btn}>• รายการ</button>
                <label className={btn}>+ รูปภาพ<input type="file" accept="image/*" onChange={addImage} className="hidden" /></label>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                {PLACEHOLDERS.map(p => (
                  <button key={p} type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('insertText', p)} className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-mono text-[11px] cursor-pointer hover:bg-rose-100">+ {p}</button>
                ))}
              </div>
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="เนื้อหาอีเมล"
                onInput={(e) => setHtml(e.currentTarget.innerHTML)}
                onKeyUp={saveRange}
                onMouseUp={saveRange}
                onBlur={saveRange}
                className="min-h-[220px] max-h-[40vh] overflow-y-auto px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:text-rose-600 [&_a]:underline"
              />
            </div>
            <div>
              <label className={`${btn} inline-block`}>+ แนบไฟล์<input type="file" multiple onChange={addFiles} className="hidden" /></label>
              <ul className="mt-1.5 space-y-1">
                {attachments.map((a, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2 py-1">
                    <span className="truncate">📎 {a.name} <span className="text-slate-400">({(a.base64.length * 3 / 4 / 1024).toFixed(0)} KB)</span></span>
                    <button type="button" onClick={() => setAttachments(list => list.filter((_, j) => j !== i))} className="text-red-500 font-semibold cursor-pointer">ลบ</button>
                  </li>
                ))}
              </ul>
              <p className={`mt-1 text-[11px] ${totalBytes > MAX_BYTES ? 'text-red-600 font-semibold' : 'text-slate-400'}`}>
                ขนาดรวมรูป + ไฟล์แนบ ~{(totalBytes / 1048576).toFixed(1)} / 20 MB
              </p>
            </div>
          </div>

          <div className="min-w-0 flex flex-col gap-2">
            <div className="font-semibold text-slate-700">ตัวอย่างสำหรับ {first.name || first.email}</div>
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl break-all"><span className="text-slate-400">ถึง:</span> {splitEmails(first.email).join(', ') || '-'}</div>
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"><span className="text-slate-400">หัวข้อ:</span> {fill(subject, first, false)}</div>
            <iframe
              title="ตัวอย่างอีเมล"
              sandbox=""
              srcDoc={`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;font:14px/1.6 system-ui,sans-serif;color:#1e293b;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${fill(html, first, true)}`}
              className="w-full flex-1 min-h-[260px] border border-slate-200 rounded-xl bg-white"
            />
          </div>
        </div>

        {step === 'confirm' && (
          <div className="p-6 text-sm space-y-2">
            <p>ยืนยันส่งอีเมล <strong>"{subject}"</strong> ถึงลูกค้า <strong>{recipients.length} ราย</strong> (ส่งแยกทีละราย ผู้รับไม่เห็นอีเมลของกันและกัน)</p>
            <p className="text-xs text-slate-500">รวม {emailCount} อีเมล (ลูกค้าที่มีหลายอีเมลได้รับฉบับเดียวถึงทุกอีเมลของรายนั้น) · ไฟล์แนบ {attachments.length} ไฟล์ · ขนาดรวม ~{(totalBytes / 1048576).toFixed(1)} MB · ลูกค้าที่ข้อมูลไม่ Valid จะไม่ถูกส่งและแสดงในรายการล้มเหลว</p>
          </div>
        )}

        {step === 'result' && result && (
          <div className="p-6 text-sm space-y-3 overflow-y-auto">
            <p>ส่งสำเร็จ <strong className="text-emerald-600">{result.sent.length}</strong> ราย · ล้มเหลว <strong className="text-red-600">{result.failed.length}</strong> ราย</p>
            {result.failed.length > 0 && (
              <ul className="text-xs space-y-1">
                {result.failed.map(f => <li key={f.id} className="bg-red-50 text-red-700 rounded-lg px-2 py-1">{nameOf(f.id)}: {f.error}</li>)}
              </ul>
            )}
          </div>
        )}

        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 shrink-0 text-xs">
          {step === 'compose' && (<>
            <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer">ยกเลิก</button>
            <button type="button" onClick={toConfirm} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer">ถัดไป</button>
          </>)}
          {step === 'confirm' && (<>
            <button type="button" onClick={() => setStep('compose')} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer">กลับไปแก้ไข</button>
            <button type="button" onClick={send} disabled={sending} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 disabled:cursor-wait text-white rounded-xl font-bold cursor-pointer">{sending ? 'กำลังส่ง...' : `ยืนยันส่ง ${recipients.length} ราย`}</button>
          </>)}
          {step === 'result' && (
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold cursor-pointer">ปิด</button>
          )}
        </div>
      </div>
    </div>
  );
}
