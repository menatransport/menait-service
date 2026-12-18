'use client';

import type { PettyRound } from '@/app/finance/types-petty';
import { formatBaht } from '@/lib/finance/status';
import { Panel } from '../../FinanceShell';
import { HolderChip } from './RoundVoucherForm';

/**
 * กล่องจ่ายเงินแบบอ่านอย่างเดียว — บัญชีเห็นรอบที่รอจ่ายแบบเดียวกับการเงิน แต่ไม่มีช่องกรอกและปุ่มบันทึก
 * (Bew 18/12/2026) · เลขบัญชีผู้รับยังเห็นเฉพาะการเงิน แอดมิน และเจ้าของเงินสด (canSeeHolderPayee)
 */
export function RoundPayView({ round }: { round: PettyRound }) {
  return (
    <Panel title="จ่ายเงิน" actions={<span className="text-xs text-ink-500">ดูอย่างเดียว</span>}>
      <div className="mb-4"><HolderChip name={round.holder_name} /></div>
      <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-ink-500">ยอดเงิน (บาท)</p>
          <p className="font-medium tabular-nums">{formatBaht(round.total_amount)}</p>
          <p className="text-xs text-ink-500">ยอดรวมทั้งรอบ {round.claim_count ?? round.claims?.length ?? 0} ใบ</p>
        </div>
        <div>
          <p className="text-ink-500">เลขที่ทำจ่าย</p>
          <p className="font-medium">{round.pay_doc_no || '-'}</p>
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-sky-50 px-3 py-2.5 text-sm text-sky-800">
        รอการเงินโอนเงินและบันทึกการจ่าย เมื่อการเงินบันทึกแล้ว รอบนี้และทุกใบในรอบจะเป็น “ปิดแล้ว”
      </p>
    </Panel>
  );
}
