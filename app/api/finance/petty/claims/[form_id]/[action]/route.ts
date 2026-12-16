import { NextResponse, type NextRequest } from 'next/server';
import { canReview, isPettyFormId } from '@/lib/finance/petty-access';
import { beUrl, proxy, requireUser } from '@/lib/finance/server';

// flow v2: อนุมัติ = จ่าย · ไม่มี transfer/submit-accounting แล้ว (ส่งเคลียร์เป็นรอบที่ /batches)
// dd / debt-doc = เจ้าของเงินสดใส่เลข DD / เลขรับสภาพหนี้ หลังจ่าย ก่อนรวมรอบ (BE ตรวจว่าเป็นเจ้าของเงินสดจาก employee_id)
//      dd ของใบที่บัญชีส่งกลับ = ผู้เปิดใบหรือคนแผนกเดียวกันแก้ (16/12/2026) — BE ตรวจเอง
// head-approve = หัวหน้าของผู้ขอเบิกอนุมัติก่อนโอน (flow v3) — BE ตรวจสายงานจาก employee_id เอง
// cancel = ผู้เปิดใบยกเลิกใบที่ถูกตีกลับ (4/12/2026) — BE ตรวจว่าเป็นผู้เปิดและสถานะตีกลับจาก employee_id
//          ผู้ดูแลทั้งองค์กรยกเลิกใบที่ยังไม่จ่ายของใครก็ได้ (9/12/2026) — BE ตรวจรหัสเอง
// wht = บัญชีใส่/แก้หัก ณ ที่จ่ายตอนตรวจใบ (14/12/2026) — BE ตรวจฝ่ายบัญชี/การเงินซ้ำ
const ACTIONS = new Set(['approve', 'return', 'review', 'dd', 'debt-doc', 'head-approve', 'cancel', 'wht']);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ form_id: string; action: string }> },
) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const { form_id, action } = await params;
  if (!isPettyFormId(form_id)) {
    return NextResponse.json({ error: 'หมายเลขเอกสารไม่ถูกต้อง' }, { status: 400 });
  }
  if (!ACTIONS.has(action)) return NextResponse.json({ error: 'คำสั่งไม่ถูกต้อง' }, { status: 400 });
  if ((action === 'review' || action === 'wht') && !canReview(guard.user)) {
    return NextResponse.json({ error: 'เฉพาะฝ่ายบัญชีเท่านั้น' }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  // employee_id มาจาก session — BE ใช้ค่านี้ตรวจว่าเป็นผู้ถือกองทุนไหม
  return proxy(beUrl(`/finance/petty/claims/${encodeURIComponent(form_id)}/${action}`), {
    method: 'POST',
    body: JSON.stringify({ ...body, employee_id: guard.user.employee_id }),
  });
}
