import { NextResponse, type NextRequest } from 'next/server';
import { canSeeClaim, isPettyFormId } from '@/lib/finance/petty-access';
import { beUrl, loadPettyClaimFor, loadPettyFundsHeldBy, proxy, requireUser } from '@/lib/finance/server';

/** ใบนี้รอใครกด — กล่องส่งลิงก์ขออนุมัติทาง LINE ของผู้เปิดใบ (แบบ Advance) · เห็นได้เท่าที่เห็นใบ */
export async function GET(req: NextRequest, { params }: { params: Promise<{ form_id: string }> }) {
  const guard = await requireUser(req);
  if ('error' in guard) return guard.error;
  const { form_id } = await params;
  if (!isPettyFormId(form_id)) return NextResponse.json({ error: 'หมายเลขเอกสารไม่ถูกต้อง' }, { status: 400 });
  const loaded = await loadPettyClaimFor(form_id);
  if (!loaded.claim) return NextResponse.json({ error: 'ไม่พบใบเบิก' }, { status: 404 });
  const held = await loadPettyFundsHeldBy(guard.user.employee_id);
  if (!canSeeClaim(guard.user, loaded.claim, held)) {
    return NextResponse.json({ error: 'ไม่มีสิทธิ์ดูรายการนี้' }, { status: 403 });
  }
  return proxy(beUrl(`/finance/petty/claims/${encodeURIComponent(form_id)}/approvers`));
}
