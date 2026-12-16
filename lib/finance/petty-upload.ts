import { canCloseBatch, canSeeRound, canUploadRoundSlip, isFundHolder } from './petty-access';
import type { PettyStatus } from '@/lib/finance/petty-status';

/** หมวดไฟล์แนบที่ spec ของประเภทการเบิกใช้ได้ — คุมที่นี่เพราะ /api/uploads3 ไม่รู้จัก spec
 *  เพิ่มหมวดใหม่ใน master ต้องเพิ่มที่นี่ด้วย ไม่งั้นอัปโหลดไม่ได้ (ปลอดภัยกว่าเปิดอิสระ) */
export const PETTY_FOLDERS =
  ['weigh_slip', 'transfer', 'receipt', 'receipt_substitute', 'photo', 'id_card', 'request_form', 'map', 'other',
    'payee_qr', // QR/บาร์โค้ดผู้รับเงิน ทุกประเภท (25/11/2026 · lib/finance/petty-payee-qr.ts)
  ] as const;

export function isPettyFolder(folder: unknown): boolean {
  return typeof folder === 'string' && (PETTY_FOLDERS as readonly string[]).includes(folder);
}

/** สถานะที่ยังรับไฟล์เพิ่มได้ — บัญชีตรวจผ่านแล้ว (REVIEWED/CLOSED) ไม่รับ · ระหว่างรอหัวหน้ายังแนบเพิ่มได้ */
const OPEN_FOR_FILES: PettyStatus[] = [
  'PENDING_HEAD', 'PENDING_DIV_MGR', 'PENDING_PATH_EXEC', 'PENDING_APPROVAL', 'RETURNED', 'APPROVED', 'CLEAR_PENDING', 'AWAITING_REVIEW', 'SENT_BACK', 'TRANSFERRED',
];

/**
 * ผู้ช่วยแนบไฟล์รายกองทุน — แนบ/ลบไฟล์ในใบของกองนั้นได้เท่าที่เจ้าของเงินสดแนบได้ (หมวดเดียวกัน สถานะเดียวกัน)
 * และเปิดดูใบกับไฟล์แนบได้เท่าที่ต้องใช้แนบ · ไม่ได้สิทธิ์อนุมัติ จ่าย เคลียร์ หรือปุ่มอื่นใด (เจ้าของเงินสดยังอนุมัติเอง)
 * key = `${branch_code}-${division_code}` ของ fin_petty_funds (แบบ CLEAR_APPROVER_OVERRIDES ใน BE petty_clear.py)
 * กองที่ไม่อยู่ในรายการ = ไม่มีผู้ช่วย ตามเดิม
 */
export const PETTY_UPLOAD_HELPERS: Readonly<Record<string, readonly string[]>> = {
  // บัญชี สระบุรี (02-A04 ศิวพร ม่วงสวย 600181 พี่ปู) — ผู้ช่วยแนบสลิปโอนให้พี่ปู (ผู้ใช้สั่ง 1/12/2026)
  // ยังไม่ได้รหัสพนักงานผู้ช่วย: ได้แล้วใส่ในวงเล็บนี้ เช่น ['6xxxxx']
  '02-A04': [],
};

type HelperMap = Readonly<Record<string, readonly string[]>>;
type FundRef = { id: number; holder_employee_id: string; branch_code?: string | null; division_code?: string | null };

/** ผู้ใช้คนนี้เป็นผู้ช่วยแนบไฟล์ของกองทุนที่ใบนี้อยู่ไหม — กองต้องเป็นกองของใบจริง และรู้สาขา/แผนก */
export function isPettyUploadHelper(
  employeeId: string | null | undefined,
  claim: { fund_id: number } | null,
  fund: FundRef | null,
  helpers: HelperMap = PETTY_UPLOAD_HELPERS,
): boolean {
  if (!employeeId || !claim || !fund || fund.id !== claim.fund_id) return false;
  if (!fund.branch_code || !fund.division_code) return false;
  return (helpers[`${fund.branch_code}-${fund.division_code}`] ?? []).includes(employeeId);
}

/**
 * ใครแนบไฟล์เข้าใบเงินสดย่อยได้: เจ้าหน้าที่ผู้เปิดใบ, ผู้ถือกองทุนของใบนั้น (ต้องแนบสลิปโอน),
 * ผู้ช่วยแนบไฟล์ของกองนั้น (PETTY_UPLOAD_HELPERS — สิทธิ์เท่าผู้ถือกองทุนเฉพาะเรื่องแนบไฟล์), แอดมิน
 * การเป็นฝ่ายบัญชี/การเงินไม่ให้สิทธิ์แนบ เพราะหลักฐานเป็นของสองคนนั้น
 * โหลดใบไม่ได้ = ปฏิเสธ (fail closed)
 */
export function canUploadPettyFile(opts: {
  user: { employee_id?: string | null; is_finance?: boolean | null; role?: string | null };
  claim: { created_by: string; fund_id: number; status: PettyStatus; can_dept_fix?: boolean } | null;
  fund: FundRef | null;
  helpers?: HelperMap;
}): boolean {
  const { user, claim, fund } = opts;
  if (!user?.employee_id || !claim) return false;
  if (!OPEN_FOR_FILES.includes(claim.status)) return false;
  if (user.role === 'a') return true;
  if (claim.created_by === user.employee_id) return true;
  if (claim.can_dept_fix === true) return true; // ใบตีกลับของคนแผนกเดียวกัน (16/12/2026) · ต้องโหลดใบพร้อม employee_id
  if (!!fund && fund.id === claim.fund_id && isFundHolder(user.employee_id, fund)) return true;
  return isPettyUploadHelper(user.employee_id, claim, fund, opts.helpers);
}

/** หมวดหลักฐานโอนเงิน — ใครเปิดดูใบได้ก็แนบเพิ่มได้ ทุกสถานะจนกว่าบัญชีตรวจผ่าน (ผู้ใช้สั่ง 16/12/2026: ผู้เบิกลืมแนบ)
 *  ลบไฟล์ยังเป็นสิทธิ์เดิม (canUploadPettyFile) ไม่งั้นคนดูใบลบสลิปของเจ้าของเงินสดได้ */
export const OPEN_TRANSFER_FOLDER = 'transfer';

export function canAddTransferSlip(folder: string, claim: { status: PettyStatus } | null, canView: boolean): boolean {
  return folder === OPEN_TRANSFER_FOLDER && canView && !!claim && OPEN_FOR_FILES.includes(claim.status);
}

/** ใบเงินสดย่อยรับแค่รูปกับ PDF — หลักฐานจริงมีแค่นั้น ไฟล์โปรแกรม/ซิปไม่ใช่หลักฐาน */
export const PETTY_EXTENSIONS = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'pdf'] as const;
export const PETTY_MAX_BYTES = 10 * 1024 * 1024;

/** ข้อความบอกว่าทำไมรับไฟล์นี้ไม่ได้ — null = รับได้ */
export function pettyFileProblem(name: string, size: number): string | null {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (!(PETTY_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'รับเฉพาะรูปภาพ (jpg, png, heic, webp) หรือ PDF';
  }
  if (size > PETTY_MAX_BYTES) return 'ไฟล์ใหญ่เกิน 10 MB';
  return null;
}

type SpecLike = { attachments?: { key: string; max?: number }[] | null } | null | undefined;

/** หมวดนี้เต็มตาม max ของ spec แล้วหรือยัง — หมวดที่ spec ไม่กำหนด max (หรือไม่รู้จัก) ไม่มีวันเต็ม */
export function folderIsFull(spec: SpecLike, folder: string, existing: number): boolean {
  const entry = spec?.attachments?.find(a => a.key === folder);
  return entry?.max !== undefined && existing >= entry.max;
}

/** กุญแจ S3 ที่จะลบต้องเป็นไฟล์ใต้ใบนี้เท่านั้น ไม่ใช่ใบอื่น ไม่ใช่โฟลเดอร์ ไม่มี .. */
export function pettyKeyBelongsTo(key: string, formId: string, basePath = 'menait-service'): boolean {
  const prefix = `${basePath}/${formId}/`;
  if (!key.startsWith(prefix) || key.endsWith('/')) return false;
  return !key.split('/').some(seg => seg === '' || seg === '.' || seg === '..');
}

// ---- สลิปโอนของรอบส่งเคลียร์ (การเงินจ่ายทั้งรอบ) — S3 menait-service/<เลขรอบ>/pay/
// เลขรอบมาพร้อม round_id: route ถามรอบจาก BE ด้วย id แล้วต้องได้เลขรอบตรงกัน ไม่งั้นเขียนข้ามรอบได้

type RoundUser = Parameters<typeof canSeeRound>[0];
type RoundLike = {
  batch_no: string; status: string; holder_employee_id: string | null; clear_approved_by: string | null; can_clear?: boolean | null;
};
export type UploadProblem = { status: number; error: string };

const ROUND_ID = /^\d{1,9}$/;

function roundMismatch(round: RoundLike | null, formId: string, roundId: string | null | undefined): UploadProblem | null {
  if (!roundId || !ROUND_ID.test(roundId)) return { status: 400, error: 'เลขรอบไม่ถูกต้อง' };
  if (!round) return { status: 404, error: 'ไม่พบรอบส่งเคลียร์' };
  if (round.batch_no !== formId) return { status: 400, error: 'เลขรอบไม่ตรงกับรอบที่เลือก' };
  return null;
}

/** แนบสลิปโอนเข้ารอบได้ไหม — null = ได้ */
export function roundUploadProblem(opts: {
  user: RoundUser; round: RoundLike | null; formId: string; folder: string; roundId: string | null | undefined;
}): UploadProblem | null {
  if (opts.folder !== 'pay') return { status: 400, error: 'โฟลเดอร์ไม่ถูกต้อง' };
  const bad = roundMismatch(opts.round, opts.formId, opts.roundId);
  if (bad) return bad;
  if (!canCloseBatch(opts.user)) return { status: 403, error: 'แนบสลิปโอนของรอบได้เฉพาะฝ่ายการเงิน' };
  if (!canUploadRoundSlip(opts.user, opts.round)) return { status: 409, error: 'รอบนี้ยังไม่ถึงขั้นจ่ายเงิน' };
  return null;
}

/** ดูไฟล์ของรอบได้ไหม — คนที่เปิดดูรอบได้ (เจ้าของเงินสด หัวหน้า บัญชี การเงิน แอดมิน) */
export function roundListProblem(opts: {
  user: RoundUser; round: RoundLike | null; formId: string; roundId: string | null | undefined;
}): UploadProblem | null {
  const bad = roundMismatch(opts.round, opts.formId, opts.roundId);
  if (bad) return bad;
  return canSeeRound(opts.user, opts.round!) ? null : { status: 403, error: 'ไม่มีสิทธิ์ดูรอบนี้' };
}
