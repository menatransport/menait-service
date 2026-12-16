import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import type { UserInfo } from '@/app/context/SessionContext';
import { BASE_PATH, BUCKET_NAME, FORM_ID_PATTERN, isSafeUploadName, s3 } from '@/lib/s3';
import { beJsonOrNull, beUrl, isAdvOwner, isClaimHeadOf, isRoundHeadOf, loadPettyClaimFor } from '@/lib/finance/server';
import { isAdvTarget } from '@/lib/finance/formsubmit-guard';
import { advUploadRole, isAdvUploadFolder } from '@/lib/finance/adv-access';
import { canSeeClaim, isPettyFormId, isPettyRoundNo } from '@/lib/finance/petty-access';
import {
  canAddTransferSlip, canUploadPettyFile, folderIsFull, isPettyFolder, PETTY_MAX_BYTES, pettyFileProblem, roundUploadProblem,
} from '@/lib/finance/petty-upload';

const ROUND_ID = /^\d{1,9}$/;

/** เพดานไฟล์ที่ไม่ใช่เงินสดย่อย (Advance / ใบงาน IT) — อัปโหลดตรงเข้า S3 แล้ว ไม่ติด 4.5 MB ของ Vercel อีก (9/12/2026) */
export const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;

type RoundRow = { batch_no: string; status: string; holder_employee_id: string | null; clear_approved_by: string | null; can_clear?: boolean };

/** รอบส่งเคลียร์จาก BE ด้วย id (เลขล้วนเท่านั้น ไม่ให้ค่าจากผู้ใช้พาไป path อื่น) · หาไม่เจอ/BE ล่ม = null */
export async function loadRound(roundId: string | null, employeeId?: string): Promise<RoundRow | null> {
  if (!roundId || !ROUND_ID.test(roundId)) return null;
  const round = await beJsonOrNull(beUrl(`/finance/petty/batches/${roundId}`, { employee_id: employeeId })) as RoundRow | null;
  return round && typeof round.batch_no === 'string' ? round : null;
}

type LoadedPetty = Awaited<ReturnType<typeof loadPettyClaimFor>>;

/** เห็นใบเงินสดย่อย (และไฟล์แนบ) ได้ไหม — กติกาเดียวกับ GET /api/uploads3 */
export async function canViewPettyFiles(user: UserInfo, formId: string, loaded: LoadedPetty): Promise<boolean> {
  if (!loaded.claim) return false;
  return canSeeClaim(user, loaded.claim as { created_by: string; fund_id: number; status: never }, loaded.fund ? [loaded.fund] : [])
    || canUploadPettyFile({ user, claim: loaded.claim, fund: loaded.fund }) // ผู้ช่วยแนบไฟล์ของกอง เห็นไฟล์ที่ตัวเองแนบได้
    || await isRoundHeadOf(user.employee_id, loaded.claim.batch_id)
    || await isClaimHeadOf(user.employee_id, formId); // หัวหน้าของผู้ขอเบิกดูไฟล์แนบก่อนอนุมัติ (flow v3)
}

export type UploadTarget = { formId: string; folder: string; name: string; size: number; roundId: string | null };
export type UploadGrant = { key: string; maxBytes: number };
export type UploadDenied = { error: string; status: number };

/**
 * ด่านเดียวของการแนบไฟล์ ใช้ทั้ง POST แบบเดิม (multipart) และ presign/confirm (อัปโหลดตรงเข้า S3)
 * · skipCount: ขั้น confirm ไฟล์ขึ้นไปแล้ว นับซ้ำจะเจอว่าหมวดเต็มเพราะไฟล์ของตัวเอง
 */
export async function authorizeUpload(user: UserInfo, t: UploadTarget, opts: { skipCount?: boolean } = {}): Promise<UploadGrant | UploadDenied> {
  const { formId, folder, name, size, roundId } = t;
  // ใบเงินสดย่อยมีหมวดไฟล์ของตัวเองตาม spec ของประเภทการเบิก (lib/finance/petty-upload.ts)
  // รอบส่งเคลียร์ (เลขรอบ เช่น LB-B02-2610-B7) มีแค่โฟลเดอร์ pay = สลิปโอนที่การเงินจ่ายทั้งรอบ
  const roundTarget = isPettyRoundNo(formId);
  const pettyTarget = !roundTarget && isPettyFormId(formId);
  const folderOk = roundTarget ? folder === 'pay'
    : pettyTarget ? folder === '' || isPettyFolder(folder) : isAdvUploadFolder(folder);
  if (!folderOk) return { error: 'โฟลเดอร์ไม่ถูกต้อง', status: 400 };
  if (!isSafeUploadName(name)) return { error: 'ชื่อไฟล์ไม่ถูกต้อง', status: 400 };
  if (!formId) return { error: 'ไม่มีหมายเลขเอกสาร', status: 400 };
  if (!roundTarget && !FORM_ID_PATTERN.test(formId)) return { error: 'หมายเลขเอกสารไม่ถูกต้อง', status: 400 };

  // สลิปโอนของรอบ: การเงิน/แอดมินเท่านั้น และรอบต้องถึงขั้นจ่ายเงิน · round_id ต้องพาไปเจอรอบเลขเดียวกัน
  if (roundTarget) {
    const problem = roundUploadProblem({ user, round: await loadRound(roundId), formId, folder, roundId });
    if (problem) return problem;
    const fileProblem = pettyFileProblem(name, size);
    if (fileProblem) return { error: fileProblem, status: 400 };
  }

  // petty: แนบได้เฉพาะเจ้าหน้าที่ผู้เปิดใบ ผู้ถือกองทุนของใบนั้น ผู้ช่วยแนบไฟล์ของกอง และแอดมิน — ไม่ใช่ทุกคนที่ล็อกอิน
  if (pettyTarget) {
    const loaded = await loadPettyClaimFor(formId, user.employee_id);
    const allowed = canUploadPettyFile({ user, claim: loaded.claim, fund: loaded.fund })
      // หลักฐานโอนเงิน: ใครเห็นใบก็แนบได้ (16/12/2026)
      || canAddTransferSlip(folder, loaded.claim, await canViewPettyFiles(user, formId, loaded));
    if (!allowed) {
      return { error: 'ไม่มีสิทธิ์แนบไฟล์ในรายการนี้', status: 403 };
    }
    // หลักฐานมีแค่รูปกับ PDF และไม่เกิน 10 MB — บอกเหตุผลเป็นภาษาคน
    const problem = pettyFileProblem(name, size);
    if (problem) return { error: problem, status: 400 };
    // หมวดที่ spec ตั้ง max ไว้ รับเพิ่มไม่ได้เมื่อเต็ม (หน้าจอซ่อนปุ่มอยู่แล้ว แต่ยิงตรงก็ต้องเจอกำแพงเดียวกัน)
    if (folder && !opts.skipCount) {
      const existing = await s3.send(new ListObjectsV2Command({
        Bucket: BUCKET_NAME, Prefix: `${BASE_PATH}/${formId}/${folder}/`,
      }));
      if (folderIsFull(loaded.spec, folder, existing.KeyCount ?? existing.Contents?.length ?? 0)) {
        return { error: 'หมวดนี้แนบครบจำนวนสูงสุดแล้ว ลบไฟล์เดิมก่อนถ้าจะแนบใหม่', status: 409 };
      }
    }
  }

  // ADV: pay/check are Finance's evidence; request (no folder), clear and related belong to the requester
  if (isAdvTarget({ formId })) {
    const allowed = advUploadRole(folder) === 'finance'
      ? user.is_finance === true
      : await isAdvOwner(user, formId);
    if (!allowed) return { error: 'ไม่มีสิทธิ์แนบไฟล์ในรายการนี้', status: 403 };
  }

  const maxBytes = roundTarget || pettyTarget ? PETTY_MAX_BYTES : UPLOAD_MAX_BYTES;
  if (size > maxBytes) return { error: `ไฟล์ใหญ่เกิน ${maxBytes / 1024 / 1024} MB`, status: 400 };

  return { key: uploadKey(formId, folder, name), maxBytes };
}

export function uploadKey(formId: string, folder: string, name: string): string {
  return folder ? `${BASE_PATH}/${formId}/${folder}/${name}` : `${BASE_PATH}/${formId}/${name}`;
}
