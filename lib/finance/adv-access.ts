/**
 * Pure parts of the ADV (finance advance) viewer check — `canViewAdv` in lib/finance/server.ts does the BE calls.
 * Every check fails closed: anything that isn't the exact expected shape grants nothing.
 */

const asRecord = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : null;

const sameId = (a: unknown, employeeId: string): boolean =>
  typeof a === 'string' && a !== '' && typeof employeeId === 'string' && employeeId !== '' && a === employeeId;

/** GET /finance/advances/{id} → requester.employee_id is the session user. */
export function isAdvRequester(detail: unknown, employeeId: string): boolean {
  return sameId(asRecord(asRecord(detail)?.requester)?.employee_id, employeeId);
}

/** GET /finance/advances/{id} → the session user approved a step of the current round (approval.step_approvals). */
export function isAdvStepApprover(detail: unknown, employeeId: string): boolean {
  const steps = asRecord(asRecord(detail)?.approval)?.step_approvals;
  return Array.isArray(steps) && steps.some(s => sameId(asRecord(s)?.employee_id, employeeId));
}

/** True when the advance detail alone lets the user view it (requester or current-round approver). */
export function advDetailGrantsView(detail: unknown, employeeId: string): boolean {
  return isAdvRequester(detail, employeeId) || isAdvStepApprover(detail, employeeId);
}

/** A BE list (pending approvals / approval history) contains an item with this form_id. */
export function listHasForm(list: unknown, formId: string): boolean {
  if (!Array.isArray(list) || typeof formId !== 'string' || formId === '') return false;
  return list.some(item => asRecord(item)?.form_id === formId);
}

/** Upload folders on an ADV: pay/check are Finance's; request (no folder), clear and related are the requester's. */
export type AdvUploadRole = 'finance' | 'owner';
export function advUploadRole(folder: string): AdvUploadRole {
  return folder === 'pay' || folder === 'check' ? 'finance' : 'owner';
}

/**
 * Sub-folders /api/uploads3 accepts ('' = the request's own files, no sub-folder). related = เอกสารที่เกี่ยวข้อง
 * the requester adds with the clearing, optional (ผู้ใช้สั่ง 27/10/2026).
 */
export const ADV_UPLOAD_FOLDERS = ['pay', 'clear', 'related', 'check'] as const;
export function isAdvUploadFolder(folder: string): boolean {
  return folder === '' || (ADV_UPLOAD_FOLDERS as readonly string[]).includes(folder);
}

/**
 * ลบไฟล์แนบของใบ Advance ได้ไหม (แนบผิด เช่น ADV-2611-029, 18/12/2026)
 * · ผู้เบิก: เฉพาะหมวดของตัวเอง และเฉพาะตอนที่ใบยังแก้ได้ — request ตอนรออนุมัติ/บัญชีตีกลับ, clear/related ตอนรอเคลียร์/ส่งกลับแก้ไข
 * · การเงิน/แอดมิน: ทุกหมวด จนกว่าใบจะปิดหรือยกเลิก (ช่วยลบไฟล์ผิดตอนตรวจ)
 */
const OWNER_DELETE_STATUSES: Record<string, readonly string[]> = {
  request: ['PENDING_APPROVAL', 'RETURNED'],
  clear: ['AWAITING_CLEARING', 'SENT_BACK'],
  related: ['AWAITING_CLEARING', 'SENT_BACK'],
};
const STAFF_LOCKED_STATUSES = ['CLOSED', 'CANCELLED', 'REJECTED'];
export function canDeleteAdvFile(a: { folder: string; status: unknown; isOwner: boolean; isStaff: boolean }): boolean {
  if (typeof a.status !== 'string' || a.status === '') return false;
  if (a.isStaff && !STAFF_LOCKED_STATUSES.includes(a.status)) return true;
  return a.isOwner && (OWNER_DELETE_STATUSES[a.folder] ?? []).includes(a.status);
}

/** โฟลเดอร์ของ key ในใบนี้ ('request' = ไฟล์ที่ไม่มีโฟลเดอร์ย่อย) · key นอกใบ/แปลก = null */
export function advFolderOfKey(key: unknown, formId: string, basePath: string): string | null {
  const prefix = `${basePath}/${formId}/`;
  if (typeof key !== 'string' || !key.startsWith(prefix) || key.includes('..')) return null;
  const rel = key.slice(prefix.length);
  if (rel === '' || rel.endsWith('/')) return null;
  const parts = rel.split('/');
  if (parts.length === 1) return 'request';
  return parts.length === 2 && isAdvUploadFolder(parts[0]) ? parts[0] : null;
}
