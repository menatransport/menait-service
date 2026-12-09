import { NextRequest, NextResponse } from 'next/server';
import { DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { BUCKET_NAME, s3 } from '@/lib/s3';
import { requireUser } from '@/lib/finance/server';
import { authorizeUpload } from '../authorize';
import { readUploadBody } from '../upload-body';

// POST /api/uploads3/confirm — หลัง PUT ตรงเข้า Spaces: เช็คว่าไฟล์ขึ้นจริงและไม่เกินเพดาน (ลิงก์ presign คุมขนาดไม่ได้) เกิน = ลบทิ้ง
export async function POST(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const body = await readUploadBody(req);
  if (!body) return NextResponse.json({ error: 'ข้อมูลไม่ครบ' }, { status: 400 });
  const grant = await authorizeUpload(guard.user, { ...body, size: 0 }, { skipCount: true });
  if ('error' in grant) return NextResponse.json({ error: grant.error }, { status: grant.status });

  let size: number;
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: grant.key }));
    size = Number(head.ContentLength ?? 0);
  } catch {
    return NextResponse.json({ error: 'ไม่พบไฟล์ที่อัปโหลด' }, { status: 404 });
  }
  if (size > grant.maxBytes) {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET_NAME, Key: grant.key })).catch(() => {});
    return NextResponse.json({ error: `ไฟล์ใหญ่เกิน ${grant.maxBytes / 1024 / 1024} MB` }, { status: 400 });
  }
  return NextResponse.json({ success: true, path: grant.key });
}
