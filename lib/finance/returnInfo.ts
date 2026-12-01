import type { FinLog } from '@/app/finance/types';

/** fin log ที่ส่งใบกลับไปให้ผู้เบิกแก้: บัญชีตีกลับ / ผู้เบิกดึงกลับเอง / ผู้อนุมัติตีกลับ (01/12/2026) */
export const BACK_TO_REQUESTER_ACTIONS = ['RETURN', 'WITHDRAW', 'APPROVER_RETURN'] as const;

type ReturnLog = Pick<FinLog, 'action' | 'remark' | 'created_at'> & { action_by_name?: string | null };

function latestReturn(finLogs: ReturnLog[] | null | undefined): ReturnLog | null {
  const returns = (finLogs ?? []).filter(l => (BACK_TO_REQUESTER_ACTIONS as readonly string[]).includes(l.action));
  if (returns.length === 0) return null;
  // equal/missing timestamps keep list order (stable sort), so the last one wins
  const sorted = [...returns].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  return sorted[sorted.length - 1];
}

/** Reason of the latest send-back fin log (the banner shown at RETURNED). Empty string when none. */
export function latestReturnRemark(finLogs: ReturnLog[] | null | undefined): string {
  return latestReturn(finLogs)?.remark?.trim() ?? '';
}

/** หัวข้อแถบสีเหลืองตอนใบค้างที่ผู้เบิก บอกว่าใครส่งกลับมา */
export function returnBannerTitle(finLogs: ReturnLog[] | null | undefined): string {
  const last = latestReturn(finLogs);
  if (last?.action === 'WITHDRAW') return 'ดึงกลับมาแก้ไข';
  if (last?.action === 'APPROVER_RETURN') return `ผู้อนุมัติตีกลับให้แก้ไข${last.action_by_name ? ` (${last.action_by_name})` : ''}`;
  return 'บัญชีตีกลับให้แก้ไข';
}
