type Detail = { label?: string; key?: string; line_no?: number; message?: string; form_id?: string | null };

/** ร่าง body ของ error response จากสิ่งที่ BE ตอบมา
 *  BE ของด่านเอกสารตอบ detail เป็น object ({error, missing, duplicates}) — ถ้ายุบเป็นสตริง
 *  หน้าจอจะบอกไม่ได้ว่าขาดอะไร ซึ่งเป็นทั้งหมดที่ด่านนี้มีไว้ทำ */
export function errorBodyFrom(data: unknown, fallback: string): { error: string } & Record<string, unknown> {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string') return { error: detail };
  // 422 ของ FastAPI: detail เป็น array ของช่องที่ผิด → บอกเป็นภาษาคนว่าช่องไหน แถวไหน ผิดยังไง (ผู้ใช้สั่ง 1/12/2026)
  if (Array.isArray(detail)) {
    const lines = [...new Set(detail.map(validationLine).filter((x): x is string => !!x))];
    if (lines.length) {
      const more = lines.length > 3 ? ` และอีก ${lines.length - 3} จุด` : '';
      return { error: `${fallback}: ${lines.slice(0, 3).join(' · ')}${more}` };
    }
  }
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const obj = detail as Record<string, unknown>;
    const error = typeof obj.error === 'string' ? obj.error : fallback;
    return { ...obj, error };
  }
  return { error: fallback };
}

export class ApiError extends Error {
  status: number;
  missing?: Detail[];
  duplicates?: Detail[];
  body: Record<string, unknown> | null;

  constructor(status: number, message: string, body: Record<string, unknown> | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.missing = Array.isArray(body?.missing) ? body!.missing as Detail[] : undefined;
    this.duplicates = Array.isArray(body?.duplicates) ? body!.duplicates as Detail[] : undefined;
  }
}

export function apiErrorFrom(status: number, body: unknown): ApiError {
  const obj = (body && typeof body === 'object') ? body as Record<string, unknown> : null;
  const message = typeof obj?.error === 'string' ? obj.error : `เกิดข้อผิดพลาด (${status})`;
  return new ApiError(status, message, obj);
}

/** ชื่อช่องที่คนเห็นบนหน้าจอ (ใบเบิกเงินสดย่อย / Advance) — ไม่มีในนี้ใช้ชื่อช่องเดิม */
const FIELD_LABELS: Record<string, string> = {
  fund_id: 'วงเงินสดย่อย', expense_type: 'ประเภทค่าใช้จ่าย', expense_date: 'วันที่ขอเบิก',
  payee_name: 'ชื่อผู้รับเงิน', driver_name: 'ชื่อคนขับ', driver_employee_id: 'รหัสคนขับ', receipt_no: 'เลขที่ใบเสร็จ',
  dd_no: 'เลข DD', cost_center: 'ศูนย์และแผนก', expense_code: 'รหัสใบสำคัญจ่าย', wht_amount: 'ยอดหัก ณ ที่จ่าย',
  event_date: 'วันที่', truck_code: 'รหัสรถ', truck_plate: 'ทะเบียนรถ', truck_type: 'ประเภทรถ', ref_no: 'เลขที่อ้างอิง',
  qty: 'จำนวน', rate: 'ราคา', amount: 'จำนวนเงิน', remark: 'หมายเหตุ', driver_role: 'ประเภทคนขับ',
  tire_position: 'ตำแหน่งยาง', fleet: 'ฟลีท', driver_code: 'รหัสคนขับ', period_from: 'วันที่เริ่ม', period_to: 'วันที่สิ้นสุด',
  debt_doc_no: 'เลขที่ใบรับสภาพหนี้', transfer_date: 'วันที่โอน',
};

type PydanticError = { loc?: unknown[]; type?: string; msg?: string; ctx?: Record<string, unknown> };

/** แปลง error หนึ่งตัวของ pydantic เป็นประโยคเดียว เช่น "แถวที่ 1 ทะเบียนรถ ยาวเกิน 20 ตัวอักษร" */
export function validationLine(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as PydanticError;
  const loc = (Array.isArray(e.loc) ? e.loc : []).filter(p => p !== 'body');
  const rowIdx = loc.findIndex(p => typeof p === 'number');
  const row = rowIdx >= 0 ? `แถวที่ ${(loc[rowIdx] as number) + 1} ` : '';
  const key = [...loc].reverse().find(p => typeof p === 'string') as string | undefined;
  const label = key ? (FIELD_LABELS[key] ?? key) : 'ข้อมูล';
  const ctx = e.ctx ?? {};
  const msg = String(e.msg ?? '');
  // BE เขียนข้อความไทยของ validator ไว้ครบแล้ว (มีชื่อช่องในตัว) — เติมแค่เลขแถว
  if (e.type === 'value_error') return `${row}${msg.replace(/^Value error,\s*/, '') || `${label} ไม่ถูกต้อง`}`;
  const what = (() => {
    switch (e.type) {
      case 'missing': return 'ยังไม่กรอก';
      case 'string_too_long': return `ยาวเกิน ${ctx.max_length} ตัวอักษร`;
      case 'string_too_short': return 'ยังไม่กรอก';
      case 'greater_than_equal': return `ต้องไม่น้อยกว่า ${ctx.ge}`;
      case 'greater_than': return `ต้องมากกว่า ${ctx.gt}`;
      case 'less_than_equal': return `ต้องไม่เกิน ${ctx.le}`;
      case 'string_pattern_mismatch': return 'รูปแบบไม่ถูกต้อง';
      default:
        if (e.type?.startsWith('decimal') || e.type?.startsWith('int') || e.type?.startsWith('float')) return 'ต้องเป็นตัวเลข';
        if (e.type?.startsWith('date')) return 'วันที่ไม่ถูกต้อง';
        return 'ไม่ถูกต้อง';
    }
  })();
  return `${row}${label} ${what}`;
}
