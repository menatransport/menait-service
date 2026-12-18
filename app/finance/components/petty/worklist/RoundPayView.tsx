'use client';

import { Input } from '@/components/ui/input';
import type { PettyRound } from '@/app/finance/types-petty';
import { formatBaht, formatDate } from '@/lib/finance/status';
import { Panel } from '../../FinanceShell';
import { HolderChip } from './RoundVoucherForm';

const READ_ONLY = 'bg-gray-50 text-ink-700';

/**
 * กล่องจ่ายเงินแบบอ่านอย่างเดียว: ช่องเดียวกับ RoundPayForm ของการเงิน แต่กรอกไม่ได้และไม่มีปุ่มบันทึก
 * บัญชีเห็นรอบที่รอจ่าย (Bew 18/12/2026) · เลขบัญชีผู้รับยังเห็นเฉพาะการเงิน แอดมิน และเจ้าของเงินสด (canSeeHolderPayee)
 */
export function RoundPayView({ round }: { round: PettyRound }) {
  return (
    <Panel title="จ่ายเงิน" actions={<span className="text-xs text-ink-500">ดูอย่างเดียว</span>}>
      <div className="mb-4"><HolderChip name={round.holder_name} /></div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
          <p className="mb-1 font-semibold text-brand-800">โอนเข้าบัญชี</p>
          <p className="text-ink-500">เลขบัญชีผู้รับแสดงเฉพาะการเงิน</p>
        </div>
        <label className="space-y-1 text-sm">เลขที่ทำจ่าย
          <Input value={round.pay_doc_no || '-'} readOnly tabIndex={-1} aria-readonly className={READ_ONLY} />
        </label>
        <label className="space-y-1 text-sm">ยอดเงิน (บาท)
          <Input value={formatBaht(round.total_amount)} readOnly tabIndex={-1} aria-readonly className={`${READ_ONLY} tabular-nums`} />
          <span className="block text-xs text-ink-500">ยอดรวมทั้งรอบ {round.claim_count ?? round.claims?.length ?? 0} ใบ</span>
        </label>
        <label className="space-y-1 text-sm">วันที่โอนเงิน
          <Input value={round.pay_date ? formatDate(round.pay_date) : '-'} readOnly tabIndex={-1} aria-readonly className={READ_ONLY} />
        </label>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm">แนบหลักฐานการจ่าย (สลิปโอน)</p>
          <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-center text-sm text-ink-500">
            การเงินเป็นผู้แนบ ดูไฟล์ได้ในส่วนเอกสารของรอบ
          </p>
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-sky-50 px-3 py-2.5 text-sm text-sky-800">
        รอการเงินโอนเงินและบันทึกการจ่าย เมื่อการเงินบันทึกแล้ว รอบนี้และทุกใบในรอบจะเป็น “ปิดแล้ว”
      </p>
    </Panel>
  );
}
