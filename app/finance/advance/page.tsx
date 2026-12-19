'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Plus } from 'lucide-react';
import { tabCount, type AdvanceSummary } from '@/lib/finance/advanceQuery';
import { AdvanceListView, type AdvanceListTab } from '../components/AdvanceListView';
import { AdvanceSheet } from '../components/AdvanceSheet';
import { FinanceCanvas, FinanceHeading, SummaryTiles } from '../components/FinanceShell';
import type { AdvanceItem } from '../types';

const TABS: AdvanceListTab[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'pending', label: 'รออนุมัติ', status: ['PENDING_APPROVAL'] },
  { key: 'pay', label: 'รอจ่าย', status: ['AWAITING_VOUCHER', 'AWAITING_PAYMENT'] },
  { key: 'clear', label: 'ต้องเคลียร์', status: ['AWAITING_CLEARING', 'SENT_BACK'] },
  { key: 'returned', label: 'ต้องแก้ไข', status: ['RETURNED'] },
  { key: 'clearapprove', label: 'รออนุมัติเคลียร์', status: ['CLEARING_APPROVAL'] },
  { key: 'review', label: 'รอบัญชีตรวจ', status: ['AWAITING_REVIEW'] },
  { key: 'closed', label: 'ปิดแล้ว', status: ['CLOSED_PENDING_PROOF', 'CLOSED', 'REJECTED', 'CANCELLED'] },
];

type Scope = 'mine' | 'dept';

export default function MyAdvancesPage() {
  // ทั้งแผนก = ใบของคนแผนกเดียวกัน ดูอย่างเดียว เหมือนเงินสดย่อย (ผู้ใช้สั่ง 19/12/2026) · BE คัดแผนกจากรหัสใน session
  const [scope, setScope] = useState<Scope>('mine');
  const [summary, setSummary] = useState<AdvanceSummary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tab, setTab] = useState('all');
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleOpen = (item: AdvanceItem) => { setOpenFormId(item.form_id); setSheetOpen(true); };
  const handleClose = () => setSheetOpen(false);
  const handleChanged = () => setRefreshKey(k => k + 1);

  const count = (...statuses: string[]) => statuses.reduce((n, s) => n + (summary?.counts?.[s] ?? 0), 0);
  const stats = [
    { label: 'คำขอทั้งหมด', value: tabCount({}, summary) ?? 0 },
    { label: 'รออนุมัติ', value: count('PENDING_APPROVAL') },
    { label: 'รอรับเงิน', value: count('AWAITING_VOUCHER', 'AWAITING_PAYMENT') },
    { label: 'ต้องเคลียร์', value: count('AWAITING_CLEARING', 'SENT_BACK') },
    { label: 'เกินกำหนดเคลียร์', value: summary?.overdue ?? 0, alert: true },
  ];

  return (
    <FinanceCanvas title="ติดตามคำขอ Advance">
      <FinanceHeading
        icon={ClipboardCheck}
        title={scope === 'dept' ? 'คำขอเบิกเงิน Advance ของแผนก' : 'คำขอเบิกเงิน Advance ของฉัน'}
        caption={scope === 'dept'
          ? 'ใบของทุกคนในแผนกเดียวกับคุณ — เปิดดูได้อย่างเดียว'
          : 'ติดตามสถานะ รับเงิน และส่งเคลียร์เงินทดรองจ่าย'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ScopeSwitch value={scope} onChange={s => { setScope(s); setTab('all'); setSummary(null); }} />
            <Link href="/finance/advance/new" className="v2-btn text-sm">
              <Plus className="h-4 w-4" /> ขอเบิกเงิน
            </Link>
          </div>
        }
      />
      <SummaryTiles items={stats} />
      <AdvanceListView
        key={scope}
        mode="mine"
        mineScope={scope}
        tabs={TABS}
        activeTab={tab}
        onTabChange={setTab}
        onOpen={handleOpen}
        refreshKey={refreshKey}
        onSummary={setSummary}
      />

      <AdvanceSheet mode="mine" formId={openFormId} isOpen={sheetOpen} onClose={handleClose} onChanged={handleChanged} />
    </FinanceCanvas>
  );
}

function ScopeSwitch({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  const opts: [Scope, string][] = [['mine', 'ของฉัน'], ['dept', 'ทั้งแผนก']];
  return (
    <div role="radiogroup" aria-label="ใบของใคร" className="inline-flex rounded-lg border border-white/40 bg-white/10 p-0.5">
      {opts.map(([key, label]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}
          className={`rounded-md px-3 py-1 text-sm transition-colors ${value === key ? 'bg-white font-medium text-brand-700' : 'text-white hover:bg-white/15'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
