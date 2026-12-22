import { NextResponse, type NextRequest } from 'next/server';
import { canReview } from '@/lib/finance/petty-access';
import { beUrl, proxy, requireUser } from '@/lib/finance/server';

// ความเคลื่อนไหวของใบที่เข้ารอบเคลียร์แล้ว 30 วันล่าสุด (ผู้ใช้สั่ง 22/12/2026) — กระดิ่งหน้างานเงินสดย่อยของบัญชี · BE ตรวจฝ่ายบัญชี/การเงินซ้ำ
export async function GET(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  if (!canReview(guard.user)) return NextResponse.json({ error: 'เฉพาะฝ่ายบัญชีเท่านั้น' }, { status: 403 });
  return proxy(beUrl('/finance/petty/activity', { employee_id: guard.user.employee_id }));
}
