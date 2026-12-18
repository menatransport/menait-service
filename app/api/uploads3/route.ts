import { NextRequest, NextResponse } from 'next/server';
import { DeleteObjectCommand, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import { BASE_PATH, BUCKET_NAME, FORM_ID_PATTERN, s3 } from '@/lib/s3';
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { beJsonOrNull, beUrl, denyUnlessAdvViewer, loadPettyClaimFor, requireUser } from '@/lib/finance/server';
import { advFolderOfKey, canDeleteAdvFile, isAdvRequester } from '@/lib/finance/adv-access';
import { isAdvTarget } from '@/lib/finance/formsubmit-guard';
import { isPettyFormId, isPettyRoundNo } from '@/lib/finance/petty-access';
import { canUploadPettyFile, pettyKeyBelongsTo, roundListProblem } from '@/lib/finance/petty-upload';
import { authorizeUpload, canViewPettyFiles, loadRound } from './authorize';

// POST แบบเดิม (ไฟล์วิ่งผ่าน Vercel → รับได้ไม่เกิน ~4.5 MB) · หน้าจอใช้ presign/confirm แทนแล้ว คงไว้ให้ผู้เรียกเก่า
export async function POST(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'ไม่มีไฟล์' }, { status: 400 });
  }
  const roundId = formData.get('round_id');
  const grant = await authorizeUpload(guard.user, {
    formId: (formData.get('form_id') as string | null) ?? '',
    folder: ((formData.get('folder') as string | null) ?? '').trim(),
    name: file.name,
    size: file.size,
    roundId: typeof roundId === 'string' ? roundId : null,
  });
  if ('error' in grant) return NextResponse.json({ error: grant.error }, { status: grant.status });

  try {
    await s3.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: grant.key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
    }));
    return NextResponse.json({
      success: true,
      path: grant.key,
      message: 'อัปโหลดรูปภาพสำเร็จ'
    });
  } catch (err) {
    console.error('S3 Upload Error:', err);
    return NextResponse.json({ error: `Upload failed: ${file.name}` }, { status: 500 });
  }
}

// GET: ดึงรายการไฟล์ของเอกสาร
export async function GET(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const { searchParams } = new URL(req.url);
  const form_id = searchParams.get('form_id');

  if (!form_id) {
    return NextResponse.json({ error: 'ไม่มีหมายเลขเอกสาร' }, { status: 400 });
  }

  const roundTarget = isPettyRoundNo(form_id);
  if (!roundTarget && !FORM_ID_PATTERN.test(form_id)) {
    return NextResponse.json({ error: 'หมายเลขเอกสารไม่ถูกต้อง' }, { status: 400 });
  }

  if (roundTarget) {
    // ไฟล์ของรอบเห็นได้เท่าที่เห็นตัวรอบ (เจ้าของเงินสด หัวหน้า บัญชี การเงิน แอดมิน)
    const roundId = searchParams.get('round_id');
    const round = await loadRound(roundId, guard.user.employee_id);
    const problem = roundListProblem({ user: guard.user, round, formId: form_id, roundId });
    if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });
  } else if (isPettyFormId(form_id)) {
    // ไฟล์แนบของใบเงินสดย่อยเห็นได้เท่าที่เห็นตัวใบ — ไม่ใช่ทุกคนที่ล็อกอิน
    const loaded = await loadPettyClaimFor(form_id, guard.user.employee_id);
    const allowed = await canViewPettyFiles(guard.user, form_id, loaded);
    if (!allowed) return NextResponse.json({ error: 'ไม่มีสิทธิ์ดูรายการนี้' }, { status: 403 });
  } else {
    const denied = await denyUnlessAdvViewer(guard.user, form_id);
    if (denied) return denied;
  }

  const folderPath = `${BASE_PATH}/${form_id}/`;

  // ?key= ส่งตัวไฟล์ผ่านเว็บเราเอง (ไม่ติด CORS ของ S3) — ใช้แปลง PDF แนบเป็นภาพตอนพิมพ์ (2/12/2026)
  const key = searchParams.get('key');
  if (key !== null) {
    if (!key.startsWith(folderPath) || key.includes('..')) {
      return NextResponse.json({ error: 'ไฟล์ไม่ได้อยู่ในเอกสารนี้' }, { status: 400 });
    }
    try {
      const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
      const bytes = await obj.Body?.transformToByteArray();
      if (!bytes) return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 404 });
      return new NextResponse(Buffer.from(bytes), {
        headers: { 'Content-Type': obj.ContentType ?? 'application/octet-stream', 'Cache-Control': 'private, no-store' },
      });
    } catch (err) {
      console.error('S3 Get Error:', err);
      return NextResponse.json({ error: 'ดึงไฟล์ไม่สำเร็จ' }, { status: 404 });
    }
  }

  try {
    const listCommand = new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      Prefix: folderPath,
    });

    const response = await s3.send(listCommand);

    const filesWithUrls = await Promise.all(
      (response.Contents || []).map(async (obj) => {
        if (!obj.Key) return null;

        const getObjectCommand = new GetObjectCommand({
          Bucket: BUCKET_NAME,
          Key: obj.Key,
        });

        const signedUrl = await getSignedUrl(s3, getObjectCommand, { expiresIn: 3600 });

        const relative = obj.Key.slice(folderPath.length);
        return {
          key: obj.Key,
          fileName: obj.Key.split('/').pop(),
          url: signedUrl,
          size: obj.Size,
          lastModified: obj.LastModified,
          folder: relative.includes('/') ? relative.split('/')[0] : 'request',
        };
      })
    );

    const files = filesWithUrls.filter(file => file !== null);

    return NextResponse.json({ files });
  } catch (err) {
    console.error('S3 List Error:', err);
    return NextResponse.json({ error: 'ไม่สามารถดึงรายการไฟล์ได้' }, { status: 500 });
  }
}

// DELETE: ลบไฟล์แนบของใบเงินสดย่อย (แนบผิดใบ/ผิดหมวด) — คนที่แนบได้คือคนที่ลบได้ และเฉพาะขณะใบยังไม่ปิดรอบ
// ใบ Advance ลบได้ตาม canDeleteAdvFile (ผู้เบิกตอนใบยังแก้ได้ · การเงิน/แอดมินจนกว่าจะปิด) — 18/12/2026
export async function DELETE(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const body = await req.json().catch(() => null) as { form_id?: unknown; key?: unknown } | null;
  const form_id = typeof body?.form_id === 'string' ? body.form_id : '';
  const key = typeof body?.key === 'string' ? body.key : '';
  if (isAdvTarget({ formId: form_id }) && FORM_ID_PATTERN.test(form_id)) return deleteAdvFile(guard.user, form_id, key);
  if (!isPettyFormId(form_id)) {
    return NextResponse.json({ error: 'ลบได้เฉพาะไฟล์ของใบเงินสดย่อยหรือใบ Advance' }, { status: 400 });
  }
  if (!pettyKeyBelongsTo(key, form_id, BASE_PATH)) {
    return NextResponse.json({ error: 'ไฟล์ไม่ได้อยู่ในใบนี้' }, { status: 400 });
  }
  const loaded = await loadPettyClaimFor(form_id, guard.user.employee_id);
  if (!canUploadPettyFile({ user: guard.user, claim: loaded.claim, fund: loaded.fund })) {
    return NextResponse.json({ error: 'ไม่มีสิทธิ์ลบไฟล์ในรายการนี้' }, { status: 403 });
  }
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('S3 Delete Error:', err);
    return NextResponse.json({ error: 'ลบไฟล์ไม่สำเร็จ' }, { status: 500 });
  }
}

async function deleteAdvFile(user: { employee_id: string; role?: string; is_finance?: boolean }, formId: string, key: string) {
  const folder = advFolderOfKey(key, formId, BASE_PATH);
  if (!folder) return NextResponse.json({ error: 'ไฟล์ไม่ได้อยู่ในใบนี้' }, { status: 400 });
  const detail = await beJsonOrNull(beUrl(`/finance/advances/${encodeURIComponent(formId)}`)) as { status?: unknown } | null;
  if (!detail) return NextResponse.json({ error: 'ไม่พบใบ Advance' }, { status: 404 });
  const allowed = canDeleteAdvFile({
    folder, status: detail.status,
    isOwner: isAdvRequester(detail, user.employee_id),
    isStaff: user.is_finance === true || user.role === 'a',
  });
  if (!allowed) return NextResponse.json({ error: 'ลบไฟล์นี้ไม่ได้ในสถานะปัจจุบัน หรือไม่มีสิทธิ์' }, { status: 403 });
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    console.info('ADV file deleted', { formId, key, by: user.employee_id, status: detail.status });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('S3 Delete Error:', err);
    return NextResponse.json({ error: 'ลบไฟล์ไม่สำเร็จ' }, { status: 500 });
  }
}
