import { formatBaht } from './status';

/** ขั้นที่ใบรออยู่ — head = หัวหน้าของผู้ขอเบิก · holder = เจ้าของเงินสดอนุมัติจ่าย */
export type PettyShareStep = 'head' | 'holder';

export function pettyShareStep(status: string | null | undefined): PettyShareStep | null {
  // ขั้นผู้บริหาร (14/12/2026) ใช้หน้าหัวหน้าอนุมัติเดียวกัน
  if (status === 'PENDING_HEAD' || status === 'PENDING_DIV_MGR' || status === 'PENDING_PATH_EXEC') return 'head';
  if (status === 'PENDING_APPROVAL') return 'holder';
  return null;
}

/** ลิงก์ไปหน้าที่คนรับกดได้จริง: หัวหน้า → หัวหน้าอนุมัติเงินสดย่อย · เจ้าของเงินสด → อนุมัติเบิกเงินสดย่อย (ทั้งคู่รับ ?doc=) */
export function pettyApprovalLink(origin: string, formId: string, step: PettyShareStep): string {
  const path = step === 'head' ? '/finance/petty/clear' : '/finance/petty/approvals';
  return `${origin.replace(/\/+$/, '')}${path}?doc=${encodeURIComponent(formId)}`;
}

/** ข้อความวาง LINE แบบ Advance: หัวเรื่อง · ประเภท/จ่ายให้ · ยอด · ลิงก์ */
export function pettyApprovalMessage(
  claim: { form_id: string; amount: number | null; payee_name: string | null },
  typeName: string | null | undefined,
  step: PettyShareStep,
  link: string,
): string {
  const title = step === 'head' ? 'ขออนุมัติเบิกเงินสดย่อย' : 'ขออนุมัติจ่ายเงินสดย่อย';
  return [
    `${title} ${claim.form_id}`,
    `ประเภท ${(typeName ?? '').trim() || '-'}`,
    `จ่ายให้ ${(claim.payee_name ?? '').trim() || '-'}`,
    `จำนวน ${formatBaht(claim.amount)} บาท`,
    link,
  ].join('\n');
}
