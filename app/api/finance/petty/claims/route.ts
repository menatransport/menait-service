import { NextResponse, type NextRequest } from 'next/server';
import { canSeeAllClaims, canSeeOrgClaims } from '@/lib/finance/petty-access';
import { beUrl, proxy, requireUser } from '@/lib/finance/server';

export async function GET(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const sp = req.nextUrl.searchParams;
  const view = sp.get('view') ?? 'mine';
  const seesAll = canSeeAllClaims(guard.user);
  // ค่าเริ่มต้นแคบสุดเสมอ: ไม่ระบุ view = เห็นแต่ใบที่ตัวเองเปิด
  // head = ใบรอหัวหน้าที่ฉันอนุมัติได้ (BE คัดตามสายงาน) · head_history = ใบที่ฉันอนุมัติขั้นหัวหน้าไปแล้ว
  // team = ใบของลูกทีมทุกสถานะ ดูอย่างเดียว (BE คัดตามสายงาน ผู้ใช้สั่ง 26/11/2026)
  // dept = ใบของคนแผนกเดียวกัน ไม่รวมของตัวเอง ดูอย่างเดียว (BE คัดแผนก ผู้ใช้สั่ง 2/12/2026)
  // org = ทุกใบทั้งองค์กร เฉพาะผู้ดูแลทั้งองค์กร (ผู้ใช้สั่ง 9/12/2026) · BE ตรวจรหัสซ้ำ คนอื่นตกไปเห็นแต่ใบตัวเอง
  const scope =
    view === 'approvals' ? { holder: guard.user.employee_id }
    : view === 'head' ? { head_approver: guard.user.employee_id }
    : view === 'head_history' ? { head_approved_by: guard.user.employee_id }
    : view === 'team' ? { team_head: guard.user.employee_id }
    // ส่ง employee_id คู่ไว้กันรั่ว: BE ที่ยังไม่รู้จัก dept_of จะเมิน param แล้วคืนทุกใบ — มี employee_id = ได้แค่ใบตัวเอง
    : view === 'dept' ? { dept_of: guard.user.employee_id, employee_id: guard.user.employee_id }
    : view === 'org' && canSeeOrgClaims(guard.user) ? { org_of: guard.user.employee_id }
    : view === 'all' && seesAll ? {}
    : { employee_id: guard.user.employee_id };
  return proxy(beUrl('/finance/petty/claims', {
    ...scope,
    status: sp.get('status'),
    month: sp.get('month'),
    limit: sp.get('limit') ?? '50',
    offset: sp.get('offset') ?? '0',
  }));
}

export async function POST(req: NextRequest) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
  // created_by มาจาก session เท่านั้น
  return proxy(beUrl('/finance/petty/claims'), {
    method: 'POST',
    body: JSON.stringify({ ...body, created_by: guard.user.employee_id }),
  });
}
