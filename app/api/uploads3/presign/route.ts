import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BUCKET_NAME, s3 } from '@/lib/s3';
import { requireUser } from '@/lib/finance/server';
import { authorizeUpload } from '../authorize';
import { readUploadBody } from '../upload-body';

// POST /api/uploads3/presign — ด่านสิทธิ์เดียวกับ POST เดิม แล้วออกลิงก์ PUT ให้เบราว์เซอร์อัปโหลดตรงเข้า Spaces
// (ไฟล์ไม่วิ่งผ่าน Vercel จึงไม่ติด 4.5 MB) · ต่อด้วย /api/uploads3/confirm เช็คขนาดจริง — แบบเดียวกับ mena-wms
export async function POST(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const body = await readUploadBody(req);
  if (!body) return NextResponse.json({ error: 'ข้อมูลไม่ครบ' }, { status: 400 });
  const grant = await authorizeUpload(guard.user, body);
  if ('error' in grant) return NextResponse.json({ error: grant.error }, { status: grant.status });
  try {
    const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({
      Bucket: BUCKET_NAME, Key: grant.key, ContentType: body.contentType,
    }), { expiresIn: 600 });
    return NextResponse.json({ uploadUrl, key: grant.key });
  } catch (err) {
    console.error('S3 Presign Error:', err);
    return NextResponse.json({ error: 'สร้างลิงก์อัปโหลดไม่สำเร็จ' }, { status: 500 });
  }
}
