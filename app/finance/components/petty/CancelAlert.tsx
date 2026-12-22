'use client';

import { useEffect, useState } from 'react';
import { Banknote, Bell, Check, CircleX, Copy, Send, ShieldCheck, Undo2, type LucideIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ACTIVITY_TABS, activityTab, inActivityTab, timeAgo, type ActivityTab } from '@/lib/finance/petty-activity';
import type { PettyActivityItem } from '@/app/finance/types-petty';
import { CLAIM_LOG_LABELS } from '@/lib/finance/petty-worklist';
import { showAlert } from '../../api';
import { getPettyActivity } from '../../petty-api';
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
      caption="ใบนี้อยู่ในรอบที่บัญชีตรวจแล้ว ระบบขึ้นที่กระดิ่งความเคลื่อนไหวหน้าบัญชีให้แล้ว ส่งข้อความนี้เข้ากลุ่มบัญชีเพิ่มได้">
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

// จำในเครื่องว่าเห็นแถวไหนแล้ว (แจ้งอย่างเดียว ไม่มีรับทราบ — ผู้ใช้สั่ง 22/12/2026)
// จำเป็นชุด key ไม่ใช่เวลา: transaction ที่เริ่มก่อนแต่ commit ทีหลังจะได้ไม่ถูกนับว่าอ่านแล้ว
const SEEN_KEY = 'petty-activity-seen';
const SEEN_MAX = 1000;
function readSeen(): Set<string> | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch { return null; }
}
function writeSeen(keys: Iterable<string>) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...keys].slice(-SEEN_MAX))); } catch { /* โหมดส่วนตัว */ }
}

const LABEL_EXTRA: Record<string, string> = { SET_WHT: 'บันทึกหัก ณ ที่จ่าย', SEND_BACK: 'บัญชีส่งกลับแก้ไข' };
const actionLabel = (action: string) => LABEL_EXTRA[action] ?? CLAIM_LOG_LABELS[action] ?? action;
const SHOW_FORMS = 3;

// ไอคอน + สีวงกลมตามแท็บ — สีโทนเดียวกับป้ายสถานะ ไม่ใช้ไอคอนเงา/ทอง (UI ภายใน)
const TAB_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  clear: { icon: Send, tone: 'bg-sky-50 text-sky-700 ring-sky-100' },
  review: { icon: ShieldCheck, tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  fix: { icon: Undo2, tone: 'bg-amber-50 text-amber-700 ring-amber-100' },
  pay: { icon: Banknote, tone: 'bg-violet-50 text-violet-700 ring-violet-100' },
  cancel: { icon: CircleX, tone: 'bg-rose-50 text-rose-700 ring-rose-100' },
};
const OTHER_LOOK = { icon: Bell, tone: 'bg-slate-50 text-slate-600 ring-slate-100' };

function ActivityRow({ item, fresh }: { item: PettyActivityItem; fresh: boolean }) {
  const tab = activityTab(item.action);
  const { icon: Icon, tone } = (tab && TAB_LOOK[tab]) || OTHER_LOOK;
  return (
    <li className={`relative flex gap-3 px-4 py-3 transition-colors hover:bg-[#f7f9fc] ${fresh ? 'bg-brand-50/50' : ''}`}>
      <span className={`mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full ring-4 ${tone}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold text-ink-900">
            {actionLabel(item.action)}
            {item.batch_no && <span className="ml-1.5 text-xs font-normal text-ink-500">รอบ {item.batch_no}</span>}
          </p>
          <time dateTime={item.at ?? undefined} title={thDateTime(item.at)} className="shrink-0 text-xs text-ink-400">
            {timeAgo(item.at)}
          </time>
        </div>
        <p className="mt-0.5 text-ink-700">
          {item.form_ids.slice(0, SHOW_FORMS).map((f, n) => (
            <span key={f}>{n > 0 && ', '}
              <a href={`/finance/petty/${encodeURIComponent(f)}`} className="font-medium text-brand-700 hover:underline">{f}</a>
            </span>
          ))}
          {item.count > SHOW_FORMS && <span className="text-ink-500"> +{item.count - SHOW_FORMS} ใบ</span>}
          <span className="ml-1.5 tabular-nums text-ink-500">· {baht2(item.amount)} ฿</span>
        </p>
        {item.remark && <p className="mt-0.5 line-clamp-2 text-ink-600">“{item.remark}”</p>}
        <p className="mt-0.5 text-xs text-ink-500">โดย {item.actor_name ?? item.actor ?? '-'}</p>
      </div>
      {fresh && <span className="absolute right-2 top-1/2 size-2 -translate-y-1/2 rounded-full bg-rose-500" aria-label="ใหม่" />}
    </li>
  );
}

/** หน้างานเงินสดย่อยของบัญชี: กระดิ่งความเคลื่อนไหวของใบที่เข้ารอบเคลียร์แล้ว 30 วัน แบ่งแท็บตามสถานะ
 *  ป้ายแดง = แถวที่ยังไม่เคยเห็น · เปิดดู = อ่านแล้ว (จุด "ใหม่" ค้างไว้จนปิด) */
export function PettyActivityBell() {
  const [items, setItems] = useState<PettyActivityItem[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ActivityTab>('all');

  useEffect(() => {
    let alive = true;
    getPettyActivity().then(page => {
      if (!alive) return;
      let known = readSeen();
      if (!known) { // ครั้งแรกในเครื่องนี้: ของเก่าไม่นับเป็นใหม่ ป้ายจะได้ไม่ขึ้นเป็นร้อย
        known = new Set(page.items.map(i => i.key));
        writeSeen(known);
      }
      setSeen(known);
      setItems(page.items);
    }, () => { /* โหลดไม่ได้ = ไม่โชว์ป้าย ไม่กวนงานหลัก */ });
    return () => { alive = false; };
  }, []);

  const isNew = (i: PettyActivityItem) => !seen.has(i.key);
  const count = items.filter(isNew).length;
  const shown = items.filter(i => inActivityTab(i.action, tab));
  const counts = Object.fromEntries(ACTIVITY_TABS.map(t => [t.key, items.filter(i => inActivityTab(i.action, t.key)).length]));
  const newIn = (t: ActivityTab) => items.some(i => isNew(i) && inActivityTab(i.action, t));

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) writeSeen([...seen, ...items.map(i => i.key)]);
    else setSeen(readSeen() ?? new Set());
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={count ? `ความเคลื่อนไหว ใหม่ ${count} รายการ` : 'ความเคลื่อนไหว'} title="ความเคลื่อนไหว"
          className={`relative inline-flex size-10 items-center justify-center rounded-full border bg-white text-ink-700 shadow-sm transition-all hover:-translate-y-px hover:text-brand-700 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30 active:translate-y-0 ${open ? 'border-brand-200 text-brand-700' : 'border-[#dbe4f3]'}`}>
          <Bell className={`size-[18px] origin-top ${count ? 'motion-safe:animate-[bell-swing_1.6s_ease-in-out_3]' : ''}`} aria-hidden />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-5 text-white ring-2 ring-white">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8}
        className="w-[min(440px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border-[#e3e9f4] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between px-4 pb-2 pt-3.5">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-ink-900">ความเคลื่อนไหว</h2>
            <p className="text-xs text-ink-500">ใบที่เข้ารอบเคลียร์แล้ว · 30 วันล่าสุด</p>
          </div>
          {count > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">ใหม่ {count}</span>}
        </div>
        <div role="tablist" aria-label="แบ่งตามสถานะ" className={`flex gap-1 overflow-x-auto border-b ${LINE} px-3 pb-2`}>
          {ACTIVITY_TABS.map(t => {
            const on = t.key === tab;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={`relative shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors ${on
                  ? 'bg-ink-900 font-semibold text-white' : 'text-ink-600 hover:bg-[#f1f4f9]'}`}>
                {t.label}
                <span className={`ml-1 tabular-nums ${on ? 'text-white/70' : 'text-ink-400'}`}>{counts[t.key]}</span>
                {!on && newIn(t.key) && <span className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-rose-500" aria-hidden />}
              </button>
            );
          })}
        </div>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <span className="inline-flex size-11 items-center justify-center rounded-full bg-[#f1f4f9] text-ink-400"><Bell className="size-5" aria-hidden /></span>
            <p className="text-sm text-ink-500">ยังไม่มีความเคลื่อนไหวในแท็บนี้</p>
          </div>
        ) : (
          <ul className={`max-h-[min(520px,65vh)] divide-y overflow-y-auto overscroll-contain ${LINE}`}>
            {shown.map(i => <ActivityRow key={i.key} item={i} fresh={isNew(i)} />)}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
