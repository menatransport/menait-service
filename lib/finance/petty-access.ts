import type { PettyStatus } from '@/lib/finance/petty-status';

/** สาขาเป็นตัวอักษร (LB/SB) หรือตัวเลขสำหรับสาขาที่ยังไม่ตั้ง · ไม่ใช่ ADV-… */
export const PETTY_FORM_ID = /^[A-Z0-9]{2,4}-[A-Z0-9]{2,8}-\d{4}-\d{3,}$/;

export function isPettyFormId(id: unknown): boolean {
  return typeof id === 'string' && PETTY_FORM_ID.test(id);
}

type U = {
  employee_id?: string | null;
  role?: string | null;
  /** ธงเดิมที่ครอบทั้งบัญชีและการเงิน — ยังรับไว้ระหว่างที่ยังไม่ได้ตั้ง env ใหม่ */
  is_finance?: boolean | null;
  is_accounting?: boolean | null;
  is_treasury?: boolean | null;
  /** ผู้ดูแลทดสอบ (env PETTY_SUPERUSERS เฉพาะเครื่องทดสอบ) ทำได้เหมือนเจ้าของเงินสดทุกวงเงิน */
  is_petty_super?: boolean | null;
};
type FundKey = { branch_code?: string | null; division_code?: string | null };
type F = { id: number; holder_employee_id: string } & FundKey;

/**
 * ผู้ถือร่วม: ทำได้ทุกอย่างที่เจ้าของเงินสดทำในกองนั้น (เห็นใบ/รอบ อนุมัติจ่าย แนบสลิป ส่งเคลียร์ ดูเลขบัญชี)
 * วงเงิน ยอดค้าง ระดับผู้อนุมัติเคลียร์ อีเมล ยังผูกกับ holder_employee_id คนเดียว
 * key = `${branch_code}-${division_code}` · ต้องตรงกับ CO_HOLDERS ใน ncacdb services/finance/petty_logic.py (BE ตัดสินซ้ำอีกชั้น)
 */
export const PETTY_CO_HOLDERS: Readonly<Record<string, readonly string[]>> = {
  '02-A04': ['690662'], // บัญชี สระบุรี — จัดการแทนพี่ปู 600181 (ผู้ใช้สั่ง 14/12/2026)
};

/** เจ้าของเงินสดของกอง หรือผู้ถือร่วมของกองนั้น */
export function isFundHolder(
  employeeId: string | null | undefined,
  fund: ({ holder_employee_id: string | null } & FundKey) | null | undefined,
): boolean {
  if (!employeeId || !fund) return false;
  if (fund.holder_employee_id === employeeId) return true;
  if (!fund.branch_code || !fund.division_code) return false;
  return (PETTY_CO_HOLDERS[`${fund.branch_code}-${fund.division_code}`] ?? []).includes(employeeId);
}

/** ผู้อนุมัติคือผู้ถือกองทุน (หรือผู้ถือร่วม) — การเป็นการเงินไม่ทำให้อนุมัติแทนได้ (spec §4.1) */
export function canApprove(user: U | null | undefined, fund: F | null | undefined): boolean {
  if (!user?.employee_id || !fund) return false;
  return user.is_petty_super === true || isFundHolder(user.employee_id, fund);
}

/** บัญชี/การเงินเห็นใบตั้งแต่หัวหน้าอนุมัติเคลียร์ส่งถึงบัญชีเป็นต้นไป ไม่ใช่ตั้งแต่เปิดใบ */
const FINANCE_VISIBLE: PettyStatus[] = ['AWAITING_REVIEW', 'SENT_BACK', 'REVIEWED', 'CLOSED'];

const isBackOffice = (user: U) =>
  user.is_accounting === true || user.is_treasury === true || user.is_finance === true;

/** ผู้ดูแลทั้งองค์กร (ผู้ใช้สั่ง 9/12/2026): แท็บทั้งองค์กร เห็นใบทุกคน + ยกเลิกใบที่ยังไม่จ่ายเงิน
 *  ต้องตรงกับ ORG_ADMIN_IDS ใน ncacdb services/finance/petty_logic.py (BE ตัดสินซ้ำอีกชั้น) */
export const PETTY_ORG_ADMIN_IDS = ['680043', '680103', '670108'];
/** สถานะที่ผู้ดูแลทั้งองค์กรยกเลิกได้ = ยังไม่อนุมัติจ่าย หรือบัญชีตรวจไม่ผ่าน (22/12/2026) (ตรงกับ ORG_CANCELLABLE ของ BE) */
export const PETTY_ORG_CANCELLABLE: PettyStatus[] = ['PENDING_HEAD', 'PENDING_DIV_MGR', 'PENDING_PATH_EXEC', 'PENDING_APPROVAL', 'RETURNED', 'SENT_BACK'];
/** ผู้เปิดใบยกเลิกเองได้ = ใบที่อยู่กับเขา: ตีกลับ หรือบัญชีส่งกลับ (ตรงกับ OWNER_CANCELLABLE ของ BE) */
export const PETTY_OWNER_CANCELLABLE: PettyStatus[] = ['RETURNED', 'SENT_BACK'];

export function canSeeOrgClaims(user: U | null | undefined): boolean {
  return !!user?.employee_id && PETTY_ORG_ADMIN_IDS.includes(String(user.employee_id));
}

export function canSeeClaim(
  user: U | null | undefined,
  claim: { created_by: string; fund_id: number; status: PettyStatus; batch_id?: number | null; cancel_alert_at?: string | null },
  myFunds: readonly F[],
): boolean {
  if (!user?.employee_id) return false;
  if (user.role === 'a' || canSeeOrgClaims(user)) return true;
  if (claim.created_by === user.employee_id) return true;
  if (myFunds.some(f => f.id === claim.fund_id && isFundHolder(user.employee_id, f))) return true;
  // ใบที่อยู่ในรอบเคลียร์แล้ว หรือยกเลิกหลังถึงบัญชี บัญชีเปิดดูจากกระดิ่งความเคลื่อนไหวได้ (22/12/2026)
  if (isBackOffice(user)) {
    return FINANCE_VISIBLE.includes(claim.status) || claim.batch_id != null
      || (claim.status === 'CANCELLED' && !!claim.cancel_alert_at);
  }
  return false;
}

/** ดึงคิวของทุกกองทุนได้ — บัญชี การเงิน หรือแอดมิน · เจ้าหน้าที่/ผู้อนุมัติไม่ได้ */
export function canSeeAllClaims(user: U | null | undefined): boolean {
  return !!user && (user.role === 'a' || isBackOffice(user));
}

/** ตรวจเอกสาร (ขั้น 6) = บัญชี */
export function canReview(user: U | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'a' || user.is_accounting === true) return true;
  // ระหว่างที่ยังไม่ได้ตั้ง ACCOUNTING_* ธงเดิมยังใช้ได้ แต่ถ้าตั้งแล้วเป็นการเงินล้วน จะทำไม่ได้
  return user.is_treasury === true ? false : user.is_finance === true;
}

/** ตั้งเบิกทั้งรอบ = บัญชี (คนเดียวกับที่ตรวจเอกสาร) */
export function canVoucher(user: U | null | undefined): boolean {
  return canReview(user);
}

/** ใครเปิดดูรอบส่งเคลียร์ได้ — can_clear มาจาก BE (สายงานรู้ที่ BE เท่านั้น) */
export function canSeeRound(
  user: U | null | undefined,
  round: { holder_employee_id: string | null; clear_approved_by: string | null; can_clear?: boolean | null } & FundKey,
): boolean {
  if (!user?.employee_id) return false;
  if (user.role === 'a' || isBackOffice(user)) return true;
  if (isFundHolder(user.employee_id, round)) return true;
  if (round.clear_approved_by === user.employee_id) return true;
  return round.can_clear === true;
}

/** ทำจ่ายรอบเงินสดย่อยได้เหมือนการเงินสายจ่าย แม้อยู่แผนกบัญชี (ผู้ใช้สั่ง 21/12/2026) · เฉพาะเงินสดย่อย ไม่ใช่ Advance
 *  ต้องตรงกับ PAY_EMPLOYEE_IDS ใน ncacdb services/finance/petty_logic.py (BE ตัดสินซ้ำอีกชั้น) */
export const PETTY_PAY_IDS = ['680103'];

const isPettyPayer = (user: U) => !!user.employee_id && PETTY_PAY_IDS.includes(String(user.employee_id));

/** ทำจ่ายทั้งรอบ = การเงิน (เดิมเรียกว่าปิดรอบคืนยอด) */
export function canCloseBatch(user: U | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'a' || user.is_treasury === true || isPettyPayer(user)) return true;
  return user.is_accounting === true ? false : user.is_finance === true;
}

// ---- งานเงินสดย่อย (/finance/petty/accounting) — บัญชีกับการเงินใช้หน้าเดียวกัน ซ่อนปุ่มตามแผนกแบบ Advance · ด่านจริงอยู่ที่ BE/proxy

/** เปิดหน้างานเงินสดย่อยได้: บัญชี การเงิน แอดมิน */
export function canSeePettyWorklist(user: U | null | undefined): boolean {
  return canReview(user) || canCloseBatch(user);
}

/** ปุ่มที่คนนี้เห็นในหน้างาน: บัญชี = ตรวจ + ตั้งเบิก · การเงิน = จ่ายเงิน · แอดมิน = ทุกปุ่ม
 *  fin = สิทธิ์จาก /permissions/me (การเงิน 2 สาย 7/11/2026): ทำจ่ายรอบ = สิทธิ์ pay (สายจ่าย) · ยังโหลดไม่เสร็จ/ล่ม = ไม่ซ่อน BE กันเอง */
export function worklistPerms(user: U | null | undefined, fin?: { permissions: string[]; unavailable?: boolean } | null):
  { review: boolean; voucher: boolean; pay: boolean } {
  const payLine = !fin || fin.unavailable || user?.role === 'a' || user?.is_petty_super === true
    || (!!user && isPettyPayer(user)) || fin.permissions.includes('pay');
  return { review: canReview(user), voucher: canVoucher(user), pay: canCloseBatch(user) && payLine };
}

/** เลขรอบส่งเคลียร์ เช่น LB-B02-2610-B7 / 04-A04-2610-B1 — ใช้เป็นชื่อโฟลเดอร์ S3 ของสลิปโอน จึงคุมเข้ม ไม่มี / หรือ .. */
export const PETTY_ROUND_NO = /^[A-Z0-9]{2,4}-[A-Z0-9]{2,8}-\d{4}-B\d{1,6}$/;

export function isPettyRoundNo(id: unknown): id is string {
  return typeof id === 'string' && PETTY_ROUND_NO.test(id);
}

/** สลิปโอนของรอบ: การเงิน/แอดมิน เมื่อรอบถึงขั้นจ่ายเงินแล้ว (รอจ่าย หรือจ่ายแล้วปิดรอบ แนบเพิ่มทีหลังได้แบบ Advance) */
export function canUploadRoundSlip(user: U | null | undefined, round: { status: string } | null | undefined): boolean {
  return !!round && canCloseBatch(user) && (round.status === 'VOUCHERED' || round.status === 'CLOSED');
}

/** บัญชีรับเงินของเจ้าของเงินสด — เห็นเฉพาะคนที่ต้องโอน (การเงิน แอดมิน) และเจ้าของเอง */
export function canSeeHolderPayee(user: U | null | undefined, round: { holder_employee_id: string | null } & FundKey): boolean {
  if (!user?.employee_id) return false;
  if (canCloseBatch(user)) return true;
  return isFundHolder(user.employee_id, round);
}

type DocField = 'voucher_no' | 'voucher_date' | 'pay_doc_no';

/** แก้เลขที่เอกสารของรอบ: บัญชีแก้ข้อมูลตั้งเบิก (รอจ่าย/ปิดแล้ว) · การเงินแก้เลขที่ทำจ่าย (ปิดแล้ว) */
export function editableRoundDocFields(user: U | null | undefined, round: { status: string }): DocField[] {
  const out: DocField[] = [];
  if (canVoucher(user) && (round.status === 'VOUCHERED' || round.status === 'CLOSED')) out.push('voucher_no', 'voucher_date');
  if (canCloseBatch(user) && round.status === 'CLOSED') out.push('pay_doc_no');
  return out;
}

/** proxy: ส่งต่อคำสั่งแก้เลขที่เอกสารเมื่อทุกช่องที่ส่งมาเป็นของแผนกคนนี้ (สถานะรอบ BE ตัดสิน 409) */
export function roundDocNumbersAllowed(user: U | null | undefined, body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const voucherFields = has('voucher_no') || has('voucher_date');
  const payFields = has('pay_doc_no');
  if (!voucherFields && !payFields) return false;
  if (voucherFields && !canVoucher(user)) return false;
  return !(payFields && !canCloseBatch(user));
}
