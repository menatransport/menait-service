export function parseIdList(raw: string | undefined | null): string[] {
  return (raw ?? '').split(',').map(s => s.trim()).filter(Boolean);
}

export function isFinanceUser(
  user: { department_id?: number | null; employee_id?: string | null },
  deptIds: string[],
  employeeIds: string[],
): boolean {
  const dept = user.department_id;
  if (dept !== null && dept !== undefined && deptIds.includes(String(dept))) return true;
  return !!user.employee_id && employeeIds.includes(user.employee_id);
}

/** คนนอกแผนกการเงินที่ต้องเข้าหน้าการเงินได้เสมอ
 * 660057 คุณป้อง ผู้บริหาร อนุมัติขั้น 2 ใบยอดสูง · 670108 narongkorn.a superadmin ทำได้ทุกปุ่ม (หลังบ้านกำหนดสิทธิ์) */
const ALWAYS_FINANCE_IDS = ['660057', '670108'];

/** แผนกที่เข้าหน้าการเงินได้เสมอ ไม่ขึ้นกับ env · 4 = แผนกการเงิน (ผู้ใช้สั่ง 21/10/2026)
 * 36 = แผนกการเงินรับ · 37 = แผนกการเงินจ่าย (master แยกแผนก 17/11/2026 · BE ดูสายจากแผนกนี้) */
const FINANCE_SUB_DEPT_IDS = ['36', '37'];
const ALWAYS_FINANCE_DEPT_IDS = ['4', ...FINANCE_SUB_DEPT_IDS];

/** env ที่ระบุแผนก 4 = หมายถึงการเงินทั้งฝ่าย → รวมแผนกการเงินรับ/จ่ายด้วย */
function withFinanceSubDepts(ids: string[]): string[] {
  return ids.includes('4') ? [...new Set([...ids, ...FINANCE_SUB_DEPT_IDS])] : ids;
}

export function financeConfig(env: Record<string, string | undefined> = process.env) {
  return {
    deptIds: [...new Set([...ALWAYS_FINANCE_DEPT_IDS, ...parseIdList(env.FINANCE_DEPARTMENT_IDS ?? '4,6')])],
    employeeIds: [...new Set([...ALWAYS_FINANCE_IDS, ...parseIdList(env.FINANCE_EMPLOYEE_IDS)])],
  };
}

/** การเงินที่ทำงานบัญชีของเงินสดย่อยได้ด้วย (ตรวจเอกสาร ขั้น 6 + ตั้งเบิก) นอกจากทำจ่าย — ไม่ขึ้นกับ env
 * 610197 แพรวนภา เพ็งคง (โบว์) · 690254 มุทิตา บุญครอบ (นุ๊ก) — ผู้ใช้สั่ง 29/11/2026 จาก UAT "ได้ทุกขั้น"
 * 680179 นวรัตน์ สีหวิเศษจินดา หัวหน้าการเงินจ่าย — ทุกขั้นเหมือนเดิม (ผู้ใช้สั่ง 21/12/2026) */
const ALWAYS_ACCOUNTING_IDS = ['610197', '690254', '680179'];

/** แผนกที่ทำจ่ายเงินสดย่อยได้เสมอ (ใส่เลข PV + แนบ payin) ไม่ขึ้นกับ env · 37 = แผนกการเงินจ่าย (ผู้ใช้สั่ง 21/12/2026)
 *  ตรงกับ BE ที่ให้สิทธิ์ pay แผนก 37 อยู่แล้ว · คนที่ไม่อยู่ใน ALWAYS_ACCOUNTING_IDS ได้เฉพาะทำจ่าย */
const ALWAYS_TREASURY_DEPT_IDS = ['37'];

export type AccountingConfig = {
  accDepts: string[]; accEmployees: string[];
  treDepts: string[]; treEmployees: string[];
};

/**
 * บัญชีกับการเงินเป็นคนละฝ่าย: ขั้น 6 (ตรวจเอกสาร) เป็นงานบัญชี ขั้น 7 (ปิดรอบคืนยอด) เป็นงานการเงิน
 * ไม่มีค่า default — ไม่ตั้ง env = ไม่มีใครเป็น ดีกว่าเปิดสิทธิ์ให้คนทั้งแผนกโดยไม่ตั้งใจ
 * (ของเดิม `financeConfig` ยังมี default 4,6 ไว้ให้ Advance ทำงานเหมือนเดิม)
 */
export function accountingConfig(env: Record<string, string | undefined> = process.env): AccountingConfig {
  return {
    accDepts: parseIdList(env.ACCOUNTING_DEPARTMENT_IDS),
    accEmployees: [...new Set([...ALWAYS_ACCOUNTING_IDS, ...parseIdList(env.ACCOUNTING_EMPLOYEE_IDS)])],
    treDepts: [...new Set([...ALWAYS_TREASURY_DEPT_IDS, ...withFinanceSubDepts(parseIdList(env.TREASURY_DEPARTMENT_IDS))])],
    treEmployees: parseIdList(env.TREASURY_EMPLOYEE_IDS),
  };
}

export function isAccountingUser(
  user: { department_id?: number | null; employee_id?: string | null },
  cfg: AccountingConfig,
): boolean {
  return isFinanceUser(user, cfg.accDepts, cfg.accEmployees);
}

export function isTreasuryUser(
  user: { department_id?: number | null; employee_id?: string | null },
  cfg: AccountingConfig,
): boolean {
  return isFinanceUser(user, cfg.treDepts, cfg.treEmployees);
}
