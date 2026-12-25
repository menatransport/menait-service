import { stepBadge } from './approvalSteps';
import { waitingLabel } from './approvalWaiting';
import { formatBaht, settleLabel } from './status';

export function approvalLink(origin: string, formId: string): string {
  return `${origin.replace(/\/+$/, '')}/finance/approvals?doc=${encodeURIComponent(formId)}`;
}

export function approvalMessage(
  detail: { form_id: string; request: { amount: number | null; purpose: string | null } },
  link: string,
): string {
  const purpose = (detail.request.purpose ?? '').trim() || '-';
  return `ขออนุมัติเบิกเงิน Advance ${detail.form_id}\nจำนวน ${formatBaht(detail.request.amount)} บาท\nเพื่อ ${purpose}\n${link}`;
}

/** ลิงก์ไปแท็บรออนุมัติเคลียร์ เปิดใบให้เลย — ลิงก์เดียวกับในอีเมลรอท่านอนุมัติการเคลียร์ */
export function clearApprovalLink(origin: string, formId: string): string {
  return `${origin.replace(/\/+$/, '')}/finance/approvals?tab=clear&doc=${encodeURIComponent(formId)}`;
}

/** ข้อความตามอนุมัติเคลียร์ วางใน LINE: รอใคร ขั้นไหน · ผู้เบิก · เพื่ออะไร · ยอดเบิก/ใช้จริง · ลิงก์ (ผู้ใช้ขอ 25/12/2026) */
export function clearApprovalMessage(
  detail: {
    form_id: string;
    requester: { name: string | null };
    request: { purpose: string | null };
    fin?: { amount_paid?: number | null; amount_actual?: number | null; settle_amount?: number | null } | null;
    clear_approval?: { step: number; total_steps: number; approvers?: { name: string | null }[] } | null;
  },
  link: string,
): string {
  const ca = detail.clear_approval;
  const badge = stepBadge(ca?.step, ca?.total_steps);
  const settle = detail.fin?.settle_amount;
  return [
    `ติดตามอนุมัติเคลียร์เงิน Advance ${detail.form_id}`,
    `${waitingLabel(ca?.approvers)}${badge ? ` (${badge})` : ''}`,
    `ผู้เบิก ${(detail.requester.name ?? '').trim() || '-'}`,
    `เพื่อ ${(detail.request.purpose ?? '').trim() || '-'}`,
    `ยอดเบิก ${formatBaht(detail.fin?.amount_paid)} บาท`,
    `ใช้จริง ${formatBaht(detail.fin?.amount_actual)} บาท${settle ? ` (${settleLabel(settle)} ${formatBaht(Math.abs(settle))} บาท)` : ''}`,
    link,
  ].join('\n');
}
