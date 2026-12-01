import { round2 } from '@/lib/finance/status';

/**
 * หัก ณ ที่จ่าย (ผู้ใช้สั่ง 7/11/2026 ข้อ 12–13): ผู้เบิกใส่ยอดหักเองเป็นหลัก มีปุ่มช่วย 1% / 3% · ยอดโอนจริง = ยอดใบ − ยอดหัก
 * เจ้าเดียวกันจ่ายรวมเกิน 1,000 บาท/เดือน → แค่บอกให้รู้ ไม่บังคับหัก (ผู้ใช้สั่ง 1/12/2026 "ทำเป็น optional เสมอ")
 * (BE WHT_MONTH_THRESHOLD ตัวเลขเดียวกัน)
 */
export const WHT_RATES = [{ rate: 0.01, label: '1% ค่าขนส่ง' }, { rate: 0.03, label: '3% ค่าบริการ' }] as const;
export const WHT_MONTH_THRESHOLD = 1000;

export const whtFromRate = (amount: number, rate: number) => round2((Number(amount) || 0) * rate);

export const netAmount = (amount: number, wht: number | null | undefined) => round2((Number(amount) || 0) - (Number(wht) || 0));

/** ยอดหักต้องเป็นตัวเลข ≥ 0 และไม่เกินยอดใบ · '' = 0 */
export function whtProblem(raw: string | number | null | undefined, amount: number): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return 'ยอดหัก ณ ที่จ่ายต้องเป็นตัวเลข 0 ขึ้นไป';
  if (n > amount) return 'ยอดหัก ณ ที่จ่ายเกินยอดใบ';
  return null;
}

/** ยอดหัก = ยอดก่อนหัก × อัตรา · ไม่มียอดหรือไม่เลือกอัตรา = 0 */
export function whtAmountOf(base: string | number | null | undefined, rate: number | null | undefined): number {
  const n = Number(String(base ?? '').trim());
  if (!rate || !Number.isFinite(n) || n <= 0) return 0;
  return whtFromRate(n, rate);
}

/**
 * ตรวจช่อง "ยอดค่าใช้จ่ายก่อนหัก ณ ที่จ่าย": ต้องเป็นตัวเลข ≥ 0 ไม่เกินยอดใบ · ว่าง/0 = ไม่หัก ไม่มีปัญหา
 * ใส่ยอดแล้วยังไม่เลือกอัตรา → ให้เลือก (rate === undefined = ไม่เช็กอัตรา เช่นใบเก่าที่เก็บแต่ยอดหัก)
 */
export function whtBaseProblem(base: string | number | null | undefined, total: number, rate?: number | null): string | null {
  const text = String(base ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return 'ยอดก่อนหักต้องเป็นตัวเลข 0 ขึ้นไป';
  if (n > total) return 'ยอดก่อนหักเกินยอดใบ';
  if (n > 0 && rate !== undefined && !rate) return 'เลือก 1% หรือ 3%';
  return null;
}

export type WhtRestore = { base: string; rate: number | null; legacyAmount: number };

/**
 * เปิดใบเดิมมาแก้: ใบใหม่เก็บ detail.wht_base/wht_rate ไว้ → คืนตามนั้น
 * ใบเก่า (มีแต่ wht_amount): base = ยอดใบ แล้วหาอัตราที่คำนวณได้ยอดเท่าเดิม · ไม่ตรงอัตราไหน → ไม่เลือกอัตรา
 * และเก็บยอดเดิมไว้ใน legacyAmount ให้หน้าจอโชว์ "หัก ณ ที่จ่ายเดิม" ไม่ให้ยอดหายตอนส่งซ้ำ
 */
export function restoreWht(claim: { amount?: number | null; wht_amount?: number | null; detail?: Record<string, unknown> | null }): WhtRestore {
  const none: WhtRestore = { base: '', rate: null, legacyAmount: 0 };
  const stored = Number(claim.wht_amount ?? 0);
  if (!(stored > 0)) return none;
  const d = claim.detail ?? {};
  const base = Number(d.wht_base);
  const rate = Number(d.wht_rate);
  if (Number.isFinite(base) && base > 0 && WHT_RATES.some(r => r.rate === rate)) return { base: base.toFixed(2), rate, legacyAmount: 0 };
  const total = Number(claim.amount ?? 0);
  const hit = WHT_RATES.find(r => whtFromRate(total, r.rate) === round2(stored));
  if (hit) return { base: total.toFixed(2), rate: hit.rate, legacyAmount: 0 };
  return { base: total > 0 ? total.toFixed(2) : '', rate: null, legacyAmount: round2(stored) };
}

export type PayeeMonth = { payee_name: string; month: string; total: number; count: number; threshold: number };

/** ข้อความบอกเจ้าที่จ่ายบ่อย: รวมใบนี้แล้วเกินเกณฑ์ · ข้อมูลเฉย ๆ ไม่บล็อกและไม่นับว่ากรอกไม่ครบ */
export function payeeWarning(info: PayeeMonth | null | undefined, thisAmount: number, wht: number): string | null {
  if (!info) return null;
  const total = round2(info.total + thisAmount);
  if (total <= info.threshold) return null;
  const base = `เจ้านี้เดือนนี้จ่ายไปแล้ว ${money(info.total)} บาท (${info.count} ใบ) รวมใบนี้ ${money(total)} เกิน ${money(info.threshold)}`;
  return wht > 0 ? `${base} · ใส่หัก ณ ที่จ่ายไว้แล้ว` : `${base} จะหัก ณ ที่จ่ายหรือไม่ก็ได้`;
}

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
