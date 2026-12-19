import { NextResponse, type NextRequest } from 'next/server';
import { beUrl, requireUser } from '@/lib/finance/server';

export const dynamic = 'force-dynamic';

/** ใบที่ผู้ใช้คนนี้อนุมัติ/ไม่อนุมัติการเคลียร์ไปแล้ว (ผู้ใช้สั่ง 19/12/2026) — ดูของตัวเองเท่านั้น */
export async function GET(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  try {
    const res = await fetch(beUrl('/finance/clear-approvals/history', { employee_id: guard.user.employee_id }), {
      cache: 'no-store',
    });
    if (!res.ok) return NextResponse.json({ error: `โหลดประวัติอนุมัติเคลียร์ไม่สำเร็จ (${res.status})` }, { status: 502 });
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ error: 'เชื่อมต่อระบบไม่ได้' }, { status: 502 });
  }
}
