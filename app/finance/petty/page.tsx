'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Plus } from 'lucide-react';
import { MascotLoader } from '@/components/loading';
import { useSessionContext } from '@/app/context/SessionContext';
import { canSeeOrgClaims, PETTY_ORG_CANCELLABLE, PETTY_OWNER_CANCELLABLE } from '@/lib/finance/petty-access';
import type { PettyClaim, PettyExpenseType, PettyFund } from '@/app/finance/types-petty';
import type { PettyTab } from '@/lib/finance/petty-list';
import { filterByType } from '@/lib/finance/petty-type-filter';
import { formatBaht } from '@/lib/finance/status';
import { showAlert, showSuccess } from '../api';
import { getExpenseTypes, getFunds, listAllClaims } from '../petty-api';
import { CancelAlertDialog } from '../components/petty/CancelAlert';
import { PettyListView } from '../components/petty/PettyListView';
import { actionDoneText, runPettyAction } from '../components/petty/petty-actions';
import { PettySheet } from '../components/petty/PettySheet';
import { TypeFilter, usePettyTypeFilter } from '../components/petty/TypeFilter';
import { FinanceCanvas, FinanceHeading, SummaryTiles } from '../components/FinanceShell';
import { paidBlocksCancel } from '@/lib/finance/petty-edit';

const TITLE = 'ใบเบิกเงินสดย่อยของฉัน';
const CAPTION = 'ใบที่คุณเปิด สถานะ และสิ่งที่ต้องแก้';
const DEPT_CAPTION = 'ใบของคนในแผนกเดียวกัน รวมใบของคุณ · ใบของคนอื่นดูได้อย่างเดียว';
const ORG_CAPTION = 'ใบของทุกคนทุกแผนก · ยกเลิกได้เฉพาะใบที่ยังไม่อนุมัติจ่าย';

type Scope = 'mine' | 'dept' | 'org';

const TABS: PettyTab[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'pending', label: 'รออนุมัติ', statuses: ['PENDING_HEAD', 'PENDING_DIV_MGR', 'PENDING_PATH_EXEC', 'PENDING_APPROVAL'] },
  { key: 'approved', label: 'อนุมัติจ่ายแล้ว', statuses: ['APPROVED', 'CLEAR_PENDING', 'TRANSFERRED'] },
  { key: 'fix', label: 'ตีกลับ', statuses: ['RETURNED', 'SENT_BACK'], tone: 'alert' },
  { key: 'review', label: 'อยู่ที่บัญชี', statuses: ['AWAITING_REVIEW', 'REVIEWED'] },
  { key: 'closed', label: 'ปิดแล้ว', statuses: ['CLOSED'] },
  { key: 'cancelled', label: 'ยกเลิก', statuses: ['CANCELLED'] },
];

export default function MyPettyClaimsPage() {
  // ?type= อ่านผ่าน useSearchParams ต้องมี Suspense ครอบ
  return (
    <Suspense fallback={<MascotLoader />}>
      <MyPettyClaims />
    </Suspense>
  );
}

function MyPettyClaims() {
  const [tab, setTab] = useState('all');
  // ทั้งแผนก = ใบของคนแผนกเดียวกัน ดูอย่างเดียว (ผู้ใช้สั่ง 2/12/2026) · BE คัดแผนกจาก employee_id ใน session
  const [scope, setScope] = useState<Scope>('mine');
  const [claims, setClaims] = useState<PettyClaim[] | null>(null);
  const [types, setTypes] = useState<PettyExpenseType[]>([]);
  const [funds, setFunds] = useState<PettyFund[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [alertText, setAlertText] = useState<string | null>(null);
  // ทั้งองค์กร = เฉพาะผู้ดูแล 3 คน (ผู้ใช้สั่ง 9/12/2026) · BFF/BE ตรวจรหัสซ้ำ
  const { user } = useSessionContext();
  const orgAdmin = canSeeOrgClaims(user);
  const typeFilter = usePettyTypeFilter(types);

  const load = useCallback(async () => {
    setClaims(null);
    try {
      // ทุกหน้า ไม่ใช่แค่ 200 ใบแรก — กรองประเภทแล้วตัวเลขจะได้ครบ
      const [page, t, f] = await Promise.all([listAllClaims({ view: scope }), getExpenseTypes(), getFunds(true)]);
      setClaims(page.items); setTypes(t); setFunds(f);
    } catch (err) {
      setClaims([]);
      showAlert({ icon: 'error', title: 'โหลดรายการไม่สำเร็จ', text: (err as Error).message });
    }
  }, [scope]);
  useEffect(() => { void load(); }, [load]);

  // หน้าโชว์ทันที (แบบหน้า Advance) — ระหว่างโหลดตัวเลขเป็น "-" และตารางหมุนรอ
  // ตัวเลขบนการ์ดสรุปและแท็บนับเฉพาะประเภทที่เลือก จะได้ตรงกับตาราง
  const list = filterByType(claims ?? [], typeFilter.code);
  const count = (...s: PettyClaim['status'][]) => (claims ? list.filter(c => s.includes(c.status)).length : '-');
  const sum = (...s: PettyClaim['status'][]) => list.filter(c => s.includes(c.status)).reduce((a, c) => a + c.amount, 0);
  const stats = [
    { label: 'ใบทั้งหมด', value: claims ? list.length : '-' },
    { label: 'รออนุมัติ', value: count('PENDING_HEAD', 'PENDING_DIV_MGR', 'PENDING_PATH_EXEC', 'PENDING_APPROVAL') },
    { label: 'อนุมัติจ่ายแล้ว รอเคลียร์', value: count('APPROVED', 'CLEAR_PENDING', 'TRANSFERRED') },
    { label: 'ตีกลับ', value: count('RETURNED', 'SENT_BACK'), alert: claims !== null },
    { label: 'ยอดที่ยังไม่ปิด (บาท)', value: claims ? formatBaht(sum('PENDING_HEAD', 'PENDING_DIV_MGR', 'PENDING_PATH_EXEC', 'PENDING_APPROVAL', 'APPROVED', 'CLEAR_PENDING', 'TRANSFERRED', 'AWAITING_REVIEW', 'SENT_BACK', 'REVIEWED')
      + list.filter(c => c.status === 'RETURNED' && c.approved_at).reduce((a, c) => a + c.amount, 0)) : '-' },
  ];

  // ปุ่มยกเลิกท้ายแถวในแท็บตีกลับ (ผู้ใช้สั่ง 7/12/2026) — ผู้เปิดใบหรือคนแผนกเดียวกัน (22/12/2026) · ตีกลับ หรือบัญชีส่งกลับ
  async function cancelClaim(c: PettyClaim) {
    setCancelling(c.form_id);
    try {
      if (await runPettyAction(c, 'cancel', { onDone: out => setAlertText(out?.alert_text ?? null) })) {
        showSuccess(actionDoneText('cancel'), `ใบ ${c.form_id} ย้ายไปแท็บยกเลิก`);
        await load();
      }
    } finally { setCancelling(null); }
  }
  // ทั้งองค์กร: ผู้ดูแลยกเลิกใบของใครก็ได้ที่ยังไม่อนุมัติจ่าย ทุกแท็บ (ผู้ใช้สั่ง 9/12/2026)
  const cancellable = scope === 'org' ? PETTY_ORG_CANCELLABLE : tab === 'fix' ? PETTY_OWNER_CANCELLABLE : [];
  const cancelAction = cancellable.length
    ? (c: PettyClaim) => !cancellable.includes(c.status) || paidBlocksCancel(c) ? null : (
      <button type="button" disabled={cancelling !== null} onClick={() => void cancelClaim(c)}
        className="inline-flex min-h-8 items-center rounded-lg bg-rose-600 px-3 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-50 sm:min-h-7">
        {cancelling === c.form_id ? 'กำลังยกเลิก...' : 'ยกเลิก'}
      </button>
    )
    : undefined;

  return (
    <FinanceCanvas title={TITLE} width="max-w-none">
      <FinanceHeading
        icon={ClipboardCheck}
        title={TITLE}
        caption={scope === 'org' ? ORG_CAPTION : scope === 'dept' ? DEPT_CAPTION : CAPTION}
        actions={(
          <Link href="/finance/petty/new" className="v2-btn text-sm">
            <Plus className="h-4 w-4" /> เปิดใบใหม่
          </Link>
        )}
      />
      <SummaryTiles items={stats} />
      <PettyListView variant="canvas" claims={list} loading={claims === null} types={types} funds={funds} tabs={TABS} activeTab={tab} onTabChange={setTab}
        onOpen={c => { setOpenId(c.form_id); setSheetOpen(true); }} rowAction={cancelAction}
        filters={(
          <div className="flex flex-wrap items-center gap-2">
            <ScopeSwitch value={scope} org={orgAdmin} onChange={s => { setScope(s); setTab('all'); }} />
            <TypeFilter types={types} value={typeFilter.code} onChange={typeFilter.setCode} onCanvas />
          </div>
        )}
        exportFileBase={`${scope === 'org' ? 'เงินสดย่อยทั้งองค์กร' : scope === 'dept' ? 'เงินสดย่อยของแผนก' : 'เงินสดย่อยของฉัน'}${typeFilter.code ? `-${typeFilter.name}` : ''}`}
        hideColumns={scope === 'mine' ? ['creator'] : []} />
      <PettySheet formId={openId} isOpen={sheetOpen} onClose={() => setSheetOpen(false)} onChanged={() => void load()} />
      {alertText && <CancelAlertDialog text={alertText} onClose={() => setAlertText(null)} />}
    </FinanceCanvas>
  );
}

function ScopeSwitch({ value, org, onChange }: { value: Scope; org: boolean; onChange: (s: Scope) => void }) {
  const opts: [Scope, string][] = [['mine', 'ของฉัน'], ['dept', 'ทั้งแผนก'], ...(org ? [['org', 'ทั้งองค์กร'] as [Scope, string]] : [])];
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
