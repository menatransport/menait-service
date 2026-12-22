import type { PettyClaim } from '@/app/finance/types-petty';
import type { PettyItemDraft } from './petty-items';
import { claimItemRows, headerWithoutItemKeys, isLegacyHeaderClaim } from './petty-item-extra';

/**
 * แก้ใบที่ถูกตีกลับ (ผู้ใช้สั่ง 17/11/2026): ผู้เปิดใบแก้รายการ/ยอด/หัวใบได้ แล้วส่งขออนุมัติใหม่
 * BE (PUT /claims/{id}) รับอยู่แล้ว — ประเภทกับวงเงินเปลี่ยนไม่ได้ (BE ไม่รับสองช่องนี้ตอนแก้)
 */
export const EDITABLE_STATUSES: readonly string[] = ['RETURNED', 'SENT_BACK'];

export function canEditReturned(claim: Pick<PettyClaim, 'status' | 'created_by' | 'can_dept_fix'> | null | undefined,
  employeeId: string | null | undefined): boolean {
  // คนแผนกเดียวกับผู้เปิดใบแก้แทนได้ (ผู้ใช้สั่ง 16/12/2026) — can_dept_fix มาจาก BE ที่รู้แผนก
  // ใบที่บัญชีส่งกลับแก้รายการได้ด้วย (ผู้ใช้สั่ง 21/12/2026) — ยอดเปลี่ยนต้องอนุมัติใหม่ ดู sentBackRoute
  return !!claim && !!employeeId && EDITABLE_STATUSES.includes(claim.status)
    && (String(claim.created_by) === String(employeeId) || claim.can_dept_fix === true);
}

/** ใบที่จ่ายเงินแล้วถูกส่งกลับ แก้แล้วไปไหน (ตรงกับ BE update_claim): บัญชีส่งกลับ ยอดเท่าเดิม → ตรงกลับบัญชี
 *  · เจ้าของเงินสดตีกลับหลังหัวหน้าไม่อนุมัติเคลียร์ ยอดเท่าเดิม → เจ้าของเงินสด รอส่งเคลียร์ (22/12/2026)
 *  · ยอดเปลี่ยน → อนุมัติใหม่ตาม TOA เพราะเงินที่โอนไปแล้วไม่ตรงยอดใหม่ แล้วกลับเข้ารอบเดิม · ใบอื่น = null */
export function sentBackRoute(claim: Pick<PettyClaim, 'status' | 'amount' | 'returned_after_pay'> | null | undefined,
  total: number): 'accounting' | 'holder' | 'reapprove' | null {
  const same = claim?.status === 'SENT_BACK' ? 'accounting' : claim?.returned_after_pay === true ? 'holder' : null;
  if (!claim || !same) return null;
  return Math.round(total * 100) === Math.round(Number(claim.amount) * 100) ? same : 'reapprove';
}

/** เจ้าของเงินสดจ่ายเงินไปแล้ว (เคยอนุมัติจ่าย) */
export const wasPaid = (claim: Pick<PettyClaim, 'approved_at'> | null | undefined) => !!claim?.approved_at;

/** จ่ายแล้วยกเลิกไม่ได้ ต้องเคลียร์ตามรอบ — ยกเว้นบัญชีส่งกลับ และใบตีกลับที่ไม่ได้อยู่ในรอบ (ตรงกับ BE paid_blocks_cancel) */
export const paidBlocksCancel = (claim: Pick<PettyClaim, 'approved_at' | 'status' | 'batch_id'>) =>
  wasPaid(claim) && claim.status !== 'SENT_BACK' && !(claim.status === 'RETURNED' && claim.batch_id == null);

/** แถวรายการของใบ → แถวแบนที่ฟอร์มแก้ได้ (ชุดช่องเดียวกับตอนเปิดใบ + ช่องใน extra) — ส่ง BE ผ่าน packItem */
export function itemDraftsFrom(claim: Pick<PettyClaim, 'items' | 'detail' | 'expense_type'>): (PettyItemDraft & Record<string, unknown>)[] {
  return claimItemRows(claim).map(i => {
    const { id: _id, line_no: _line, amount: _amount, ...row } = i;
    return {
      ...row,
      event_date: i.event_date, truck_code: i.truck_code ?? null, truck_plate: i.truck_plate ?? null,
      truck_type: i.truck_type ?? null, ref_no: i.ref_no ?? null, qty: i.qty, rate: i.rate,
      remark: i.remark ?? null, driver_name: i.driver_name ?? null,
      driver_role: i.driver_role ?? null, tire_position: i.tire_position ?? null,
      fleet: i.fleet ?? null, driver_code: i.driver_code ?? null,
    };
  });
}

export type EditPrefill = {
  typeCode: string; fundId: string; costCenter: string;
  header: Record<string, unknown>; rows: (PettyItemDraft & Record<string, unknown>)[];
  ddNo: string; wht: string; expenseCode: string;
};

/** ค่าตั้งต้นของฟอร์มจากใบเดิม · หัวใบ = detail ที่เก็บไว้ตอนเปิดใบ + ช่องที่ BE เก็บแยก */
export function editPrefill(claim: PettyClaim): EditPrefill {
  // ใบค่าทางด่วน/ค่าเดินทางแบบเก่า: เส้นทางย้ายลงแถวแล้ว (itemDraftsFrom) ไม่เก็บซ้ำที่หัวใบ
  const detail = isLegacyHeaderClaim(claim) ? headerWithoutItemKeys(claim.detail ?? {}) : (claim.detail ?? {});
  const header: Record<string, unknown> = { ...detail, expense_date: claim.expense_date };
  if (claim.payee_name && header.payee_name === undefined) header.payee_name = claim.payee_name;
  if (claim.receipt_no && header.receipt_no === undefined) header.receipt_no = claim.receipt_no;
  if (claim.driver_employee_id && header.driver_employee_id === undefined) header.driver_employee_id = claim.driver_employee_id;
  if (claim.driver_name && header.driver === undefined) header.driver = claim.driver_name;
  const wht = Number(claim.wht_amount ?? 0);
  return {
    typeCode: claim.expense_type,
    fundId: String(claim.fund_id),
    costCenter: claim.cost_center ?? '',
    header,
    rows: itemDraftsFrom(claim),
    ddNo: claim.dd_no ?? '',
    wht: wht > 0 ? wht.toFixed(2) : '',
    expenseCode: claim.expense_code ?? '',
  };
}

/** ไฟล์ที่แนบไว้แล้ว นับตามหมวด — ใช้รวมกับไฟล์ใหม่ตอนเช็กเอกสารครบ */
export function fileCounts(files: readonly { folder?: string | null }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const f of files) {
    const k = f.folder ?? 'request';
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

/** เตือนซ้ำตอนแก้: แถวของใบนี้เองไม่นับว่าซ้ำ */
export function withoutOwnClaim<T extends { form_id?: string | null }>(hints: T[], formId: string | null | undefined): T[] {
  return formId ? hints.filter(h => h.form_id !== formId) : hints;
}
