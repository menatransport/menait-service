'use client';

import { useEffect, useState } from 'react';
import { Bell, Check, Copy, Send } from 'lucide-react';
import type { PettyCancelAlert } from '@/app/finance/types-petty';
import { showAlert } from '../../api';
import { getCancelAlerts } from '../../petty-api';
import { baht2, Button, LINE } from './ui';

/**
 * แจ้งบัญชีเมื่อใบเงินสดย่อยถูกยกเลิก (ผู้ใช้สั่ง 22/12/2026) แบบ RC Alert ของ hr-service:
 * ตัวอย่างข้อความเป็นบับเบิลแชท → คัดลอก หรือเปิดแชร์ LINE · ส่งเองจากเครื่อง ระบบไม่ยิง LINE ให้
 */

const LINE_GREEN = 'bg-[#06c755] text-white hover:bg-[#05b34c]';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function shareToLine(text: string) {
  window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

/** บับเบิลข้อความ + คัดลอก + ส่งทาง LINE */
function LineMessage({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      showAlert({ icon: 'error', title: 'คัดลอกไม่สำเร็จ', text: 'เลือกข้อความแล้วคัดลอกเองได้' });
    }
  }
  return (
    <div>
      <div className={`rounded-xl border ${LINE} bg-[#f4f6fa] p-3`}>
        <p className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm leading-6 text-ink-900 shadow-sm select-text">
          {text}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button onClick={() => void copy()}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
        </Button>
        <button type="button" onClick={() => { void copyText(text); shareToLine(text); }}
          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors ${LINE_GREEN}`}>
          <Send className="size-4" aria-hidden /> ส่งทาง LINE
        </button>
      </div>
    </div>
  );
}

function Shell({ title, caption, onClose, children }: {
  title: string; caption?: string; onClose: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/30 p-0 sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-labelledby="cancel-alert-title" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
        onClick={e => e.stopPropagation()}>
        <h2 id="cancel-alert-title" className="font-display text-base font-semibold text-ink-900">{title}</h2>
        {caption && <p className="mt-1 text-xs text-ink-500">{caption}</p>}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

/** หลังกดยกเลิกใบที่ถึงบัญชีแล้ว: ข้อความสำเร็จรูปให้คนกดส่งแจ้งบัญชี */
export function CancelAlertDialog({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <Shell title="ยกเลิกใบแล้ว แจ้งบัญชี" onClose={onClose}
      caption="ใบนี้อยู่ในรอบที่บัญชีตรวจแล้ว ระบบขึ้นแจ้งที่กระดิ่งหน้าบัญชีให้แล้ว ส่งข้อความนี้เข้ากลุ่มบัญชีเพิ่มได้">
      <LineMessage text={text} />
      <div className="mt-2 flex justify-end"><Button onClick={onClose}>ปิด</Button></div>
    </Shell>
  );
}

const thDateTime = (iso: string | null) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// จำในเครื่องว่าเปิดอ่านถึงใบไหนแล้ว (แจ้งอย่างเดียว ไม่มีรับทราบ — ผู้ใช้สั่ง 22/12/2026)
const SEEN_KEY = 'petty-cancel-alert-seen';
const readSeen = () => { try { return localStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; } };
const writeSeen = (iso: string) => { try { localStorage.setItem(SEEN_KEY, iso); } catch { /* โหมดส่วนตัว */ } };

/** หน้างานเงินสดย่อยของบัญชี: กระดิ่ง + ป้ายแดง = ใบที่ถูกยกเลิกที่ยังไม่ได้เปิดอ่าน (30 วันล่าสุด) */
export function CancelAlertBell() {
  const [items, setItems] = useState<PettyCancelAlert[]>([]);
  const [seen, setSeen] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    getCancelAlerts().then(page => {
      if (!alive) return;
      setSeen(readSeen());
      setItems(page.items);
    }, () => { /* โหลดไม่ได้ = ไม่โชว์ป้าย ไม่กวนงานหลัก */ });
    return () => { alive = false; };
  }, []);

  const isNew = (a: PettyCancelAlert) => !!a.cancelled_at && a.cancelled_at > seen;
  const count = items.filter(isNew).length;

  function openList() {
    setOpen(true);
    const newest = items[0]?.cancelled_at; // BE เรียงใหม่สุดก่อน
    if (newest && newest > seen) writeSeen(newest); // เปิดดู = อ่านแล้ว · ป้าย "ใหม่" ยังโชว์จนปิดกล่อง
  }
  function close() {
    setOpen(false);
    setSeen(readSeen());
  }

  return (
    <>
      <button type="button" onClick={openList} aria-label={count ? `แจ้งยกเลิกใบ ใหม่ ${count} ใบ` : 'แจ้งยกเลิกใบ'}
        className="relative inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-[#dbe4f3] bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 transition-colors hover:bg-[#f7f9fc]">
        <Bell className="size-4" aria-hidden /> แจ้งยกเลิก
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-5 text-white">
            {count}
          </span>
        )}
      </button>
      {open && (
        <Shell title="ใบเงินสดย่อยที่ถูกยกเลิก" onClose={close}
          caption="ใบที่ยกเลิกหลังส่งถึงบัญชีแล้ว 30 วันล่าสุด · ใบหลุดออกจากรอบเคลียร์ ยอดรอบนับใหม่ให้แล้ว">
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-500">ไม่มีใบที่ถูกยกเลิกใน 30 วันนี้</p>
          ) : (
            <ul className={`divide-y ${LINE} rounded-xl border ${LINE}`}>
              {items.map(a => (
                <li key={a.form_id} className={`px-3.5 py-3 text-sm ${isNew(a) ? 'bg-rose-50/50' : ''}`}>
                  <a href={`/finance/petty/${encodeURIComponent(a.form_id)}`} className="font-semibold text-brand-700 hover:underline">{a.form_id}</a>
                  <span className="ml-2 tabular-nums text-ink-900">{baht2(a.amount)} บาท</span>
                  {a.batch_no && <span className="ml-2 text-xs text-ink-500">รอบ {a.batch_no}</span>}
                  {isNew(a) && <span className="ml-2 rounded bg-rose-600 px-1.5 text-[11px] font-semibold leading-5 text-white">ใหม่</span>}
                  <p className="mt-0.5 text-ink-700">เหตุผล: {a.reason ?? '-'}</p>
                  <p className="text-xs text-ink-500">ยกเลิกโดย {a.cancelled_by_name ?? a.cancelled_by ?? '-'} · {thDateTime(a.cancelled_at)}</p>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex justify-end"><Button onClick={close}>ปิด</Button></div>
        </Shell>
      )}
    </>
  );
}
