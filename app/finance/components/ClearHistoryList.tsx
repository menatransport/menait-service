'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, Search, XCircle } from 'lucide-react';
import { Mascot } from '@/components/mascot';
import { MascotLoader } from '@/components/loading';
import { formatBaht, formatDate, settleLabel, type AdvanceStatus } from '@/lib/finance/status';
import type { ClearHistoryItem } from '../types';
import { AdvanceSheet } from './AdvanceSheet';
import { StatusBadge } from './StatusBadge';

const CARD = 'rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5';
const BTN_VIEW = 'inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-white px-4 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-50';

function Money({ label, value, strong = false }: { label: string; value: number | string | null | undefined; strong?: boolean }) {
  const n = value === null || value === undefined ? null : Number(value);
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`tabular-nums ${strong ? 'font-display text-xl font-semibold text-brand-800' : 'text-sm text-gray-800'}`}>
        {formatBaht(n)} <span className="text-xs font-normal text-gray-500">บาท</span>
      </p>
    </div>
  );
}

/** ตัวกรองแท็บเคลียร์ที่อนุมัติแล้ว: เลขใบ ชื่อ รหัส แผนกผู้เบิก */
export function matchesClearHistory(item: ClearHistoryItem, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return [item.form_id, item.requester_name, item.requester_employee_id, item.requester_department]
    .some(v => (v ?? '').toLowerCase().includes(t));
}

/**
 * แท็บเคลียร์ที่อนุมัติแล้ว — ใบที่เราอนุมัติ/ไม่อนุมัติการเคลียร์ไปแล้ว ใบละแถว (การกดล่าสุดของเรา)
 * พร้อมสถานะใบตอนนี้ ให้รู้ว่าไปถึงบัญชี/ปิดแล้วหรือยัง (ผู้ใช้สั่ง 19/12/2026)
 */
export function ClearHistoryList() {
  const [items, setItems] = useState<ClearHistoryItem[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/finance/clear-approvals/history', { cache: 'no-store' })
      .then(async r => {
        const data = await r.json().catch(() => null);
        if (!r.ok) throw new Error(data?.error || `เกิดข้อผิดพลาด (${r.status})`);
        return data;
      })
      .then((rows: ClearHistoryItem[]) => { if (alive) setItems(Array.isArray(rows) ? rows : []); })
      .catch((e: Error) => { if (alive) { setError(e.message); setItems([]); } });
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => (items ?? []).filter(i => matchesClearHistory(i, q)), [items, q]);

  if (items === null) return <div className="py-8"><MascotLoader text="กำลังโหลดรายการ" size={80} /></div>;
  if (error) return <p className="text-sm text-rose-600">{error}</p>;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <label className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="ค้นหาเลขใบ ชื่อ แผนก"
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
        </label>
        <p className="text-xs text-gray-500">{q ? `เจอ ${shown.length} จาก ${items.length} ใบ` : `ทั้งหมด ${items.length} ใบ`}</p>
      </div>
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <Mascot size={80} />
          <p className="text-sm text-ink-500">{q ? 'ไม่พบใบที่ค้นหา' : 'ยังไม่มีใบเคลียร์ที่คุณอนุมัติ/ไม่อนุมัติ'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {shown.map(item => {
            const settle = item.settle_amount === null || item.settle_amount === undefined ? null : Number(item.settle_amount);
            const approved = item.action === 'APPROVED';
            return (
              <div key={item.form_id} className={CARD}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <p className="text-sm font-semibold text-brand-800">{item.form_id}</p>
                    <p className="text-xs text-gray-500">
                      {item.requester_name?.trim() || item.requester_employee_id}{item.requester_department ? ` · ${item.requester_department}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {approved ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-mint-700">
                        <CheckCircle2 className="h-3 w-3" /> อนุมัติเคลียร์แล้ว
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                        <XCircle className="h-3 w-3" /> ไม่อนุมัติเคลียร์
                      </span>
                    )}
                    {item.status && <StatusBadge status={item.status as AdvanceStatus} overdue={!!item.overdue} />}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Money label="ยอดใช้จริง" value={item.amount_actual} strong />
                  <Money label="จ่ายไปแล้ว" value={item.amount_paid} />
                  {settle !== null && settle !== 0
                    ? <Money label={settleLabel(settle) === 'รับคืน' ? 'คืนบริษัท' : 'บริษัทจ่ายเพิ่ม'} value={Math.abs(settle)} />
                    : <div><p className="text-xs text-gray-500">ส่วนต่าง</p><p className="text-sm text-gray-800">{settle === null ? '-' : 'พอดี'}</p></div>}
                  <div className="min-w-0">
                    <p className="text-xs text-gray-500">วันที่ดำเนินการ</p>
                    <p className="text-sm text-gray-800">{formatDate(item.acted_at)}</p>
                  </div>
                  {item.remark && (
                    <div className="col-span-2 min-w-0 sm:col-span-4">
                      <p className="text-xs text-gray-500">หมายเหตุ</p>
                      <p className="whitespace-pre-wrap text-sm text-gray-800">{item.remark}</p>
                    </div>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-gray-500">{[`ขั้นที่ ${item.step}`, item.clause ? `TOA ข้อ ${item.clause}` : ''].filter(Boolean).join(' · ')}</p>
                  <button type="button" onClick={() => setOpenId(item.form_id)} className={BTN_VIEW}>
                    <Eye className="h-4 w-4" /> ดูรายละเอียด
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <AdvanceSheet mode="mine" formId={openId} isOpen={openId !== null} hideFullPage onClose={() => setOpenId(null)} />
    </>
  );
}
