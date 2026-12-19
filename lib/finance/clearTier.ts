/** อนุมัติเคลียร์: ใช้เกินยอดขอจนข้ามชั้น TOA → ขั้นอนุมัติขยับขึ้น (ผู้ใช้สั่ง 19/12/2026)
 *  คืนข้อความบอกผู้อนุมัติว่าทำไมใบนี้มาถึง · ชั้นเท่าเดิมหรือหลังบ้านยังไม่ส่ง request_clause → null */
export function clearTierNote(info: { clause?: string | null; request_clause?: string | null } | null | undefined): string | null {
  const now = info?.clause, req = info?.request_clause;
  if (!now || !req || now === req) return null;
  return `ใช้เกินยอดขอ ขั้นอนุมัติขยับจากข้อ ${req} เป็นข้อ ${now}`;
}
