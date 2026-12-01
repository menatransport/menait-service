import type { AdvanceItem } from '@/app/finance/types';
import { bankLabel, formatAccountNo } from './bank';
import { formatDate } from './status';

export const EXPORT_COLUMNS = [
  'ลำดับ', 'เลขที่คำขอเบิกเงิน', 'ผู้เบิก', 'แผนก', 'ศูนย์', 'สถานะ', 'ศูนย์ค่าใช้จ่าย', 'เลขที่ตั้งเบิก', 'วันที่ตั้งเบิก', 'เลขที่ทำจ่าย',
  'วันที่ใช้เงิน', 'วัตถุประสงค์', 'ยอดเงิน', 'วันที่โอนเงิน', 'กำหนดการเคลียร์', 'วันที่ส่งเอกสารเคลียร์', 'ยอดใช้จริง',
  'เลขที่เอกสารเคลียร์เงิน', 'ยอดเงินโอนคืนบริษัท', 'วันที่โอนเงินคืนบริษัท', 'หมายเหตุ',
  'ธนาคาร', 'เลขที่บัญชี', 'ชื่อบัญชี',
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

type Row = Record<ExportColumn, string | number | null>;

const d = (value: string | null | undefined) => (value ? formatDate(value) : '');

export function toSheetRows(items: AdvanceItem[]): Row[] {
  return items.map((it, idx) => ({
    'ลำดับ': idx + 1,
    'เลขที่คำขอเบิกเงิน': it.form_id,
    'ผู้เบิก': it.requester.name ?? it.requester.employee_id,
    'แผนก': it.requester.department ?? '',
    'ศูนย์': it.requester.site_code ?? it.requester.site ?? '',
    'สถานะ': it.status_label + (it.overdue ? ' (เกินกำหนด)' : ''),
    'ศูนย์ค่าใช้จ่าย': it.request.cost_center ?? '',
    'เลขที่ตั้งเบิก': it.fin?.voucher_no ?? '',
    'วันที่ตั้งเบิก': d(it.fin?.voucher_date),
    'เลขที่ทำจ่าย': it.fin?.payment_doc_no ?? '',
    'วันที่ใช้เงิน': d(it.request.use_date),
    'วัตถุประสงค์': it.fin?.purpose ?? it.request.purpose ?? '',
    'ยอดเงิน': it.fin?.amount_paid ?? it.request.amount ?? null,
    'วันที่โอนเงิน': d(it.fin?.transfer_date),
    'กำหนดการเคลียร์': d(it.fin?.clear_due_date),
    'วันที่ส่งเอกสารเคลียร์': d(it.fin?.clear_date),
    'ยอดใช้จริง': it.fin?.amount_actual ?? null,
    'เลขที่เอกสารเคลียร์เงิน': it.fin?.clear_doc_no ?? '',
    'ยอดเงินโอนคืนบริษัท': it.fin?.settle_amount ?? null,
    'วันที่โอนเงินคืนบริษัท': d(it.fin?.settle_date),
    'หมายเหตุ': it.fin?.remark ?? '',
    'ธนาคาร': it.request.bank ? bankLabel(it.request.bank) : '',
    'เลขที่บัญชี': it.request.account_no ? formatAccountNo(it.request.account_no) : '',
    'ชื่อบัญชี': it.request.account_name ?? '',
  }));
}

export async function exportAdvancesXlsx(items: AdvanceItem[], fileName: string): Promise<void> {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.json_to_sheet(toSheetRows(items), { header: [...EXPORT_COLUMNS] });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Advance');
  XLSX.writeFile(book, fileName);
}

/**
 * Excel ของผู้เบิก / ผู้อนุมัติ (ผู้ใช้สั่ง 01/12/2026): เห็นยอดขอเบิก ยอดใช้จริง และต้องเบิกเพิ่มหรือคืนบริษัทเท่าไหร่
 * แยกเบิกเพิ่มกับคืนบริษัทเป็นคนละคอลัมน์ตัวเลขบวก จะได้รวมยอดใน Excel ได้เลย ไม่ต้องมานั่งดูเครื่องหมายลบ
 */
export const PERSONAL_EXPORT_COLUMNS = [
  'ลำดับ', 'เลขที่คำขอเบิกเงิน', 'ผู้เบิก', 'แผนก', 'สถานะ', 'วันที่ขอเบิก', 'วันที่ใช้เงิน', 'วัตถุประสงค์', 'ศูนย์ค่าใช้จ่าย',
  'ยอดขอเบิก', 'ยอดที่ได้รับ', 'วันที่โอนเงิน', 'กำหนดการเคลียร์', 'วันที่ส่งเอกสารเคลียร์', 'ยอดใช้จริง',
  'ต้องเบิกเพิ่ม', 'ต้องคืนบริษัท', 'วันที่โอนเงินคืนบริษัท',
] as const;

export type PersonalExportColumn = (typeof PERSONAL_EXPORT_COLUMNS)[number];

/** settle_amount = จ่าย − ใช้จริง: บวก = ผู้เบิกคืนบริษัท · ลบ = บริษัทจ่ายเพิ่ม (ยังไม่เคลียร์ = null ทั้งคู่) */
export function splitSettle(settle: number | null | undefined): { extra: number | null; refund: number | null } {
  if (settle === null || settle === undefined) return { extra: null, refund: null };
  return { extra: settle < 0 ? -settle : 0, refund: settle > 0 ? settle : 0 };
}

export function toPersonalRows(items: AdvanceItem[], withRequester: boolean): Record<string, string | number | null>[] {
  return items.map((it, idx) => {
    const { extra, refund } = splitSettle(it.fin?.settle_amount);
    const row: Record<PersonalExportColumn, string | number | null> = {
      'ลำดับ': idx + 1,
      'เลขที่คำขอเบิกเงิน': it.form_id,
      'ผู้เบิก': it.requester.name ?? it.requester.employee_id,
      'แผนก': it.requester.department ?? '',
      'สถานะ': it.status_label + (it.overdue ? ' (เกินกำหนด)' : ''),
      'วันที่ขอเบิก': d(it.created_at),
      'วันที่ใช้เงิน': d(it.request.use_date),
      'วัตถุประสงค์': it.fin?.purpose ?? it.request.purpose ?? '',
      'ศูนย์ค่าใช้จ่าย': it.request.cost_center ?? '',
      'ยอดขอเบิก': it.request.amount ?? null,
      'ยอดที่ได้รับ': it.fin?.amount_paid ?? null,
      'วันที่โอนเงิน': d(it.fin?.transfer_date),
      'กำหนดการเคลียร์': d(it.fin?.clear_due_date),
      'วันที่ส่งเอกสารเคลียร์': d(it.fin?.clear_date),
      'ยอดใช้จริง': it.fin?.amount_actual ?? null,
      'ต้องเบิกเพิ่ม': extra,
      'ต้องคืนบริษัท': refund,
      'วันที่โอนเงินคืนบริษัท': d(it.fin?.settle_date),
    };
    if (!withRequester) {
      const { 'ผู้เบิก': _n, 'แผนก': _d, ...rest } = row;
      return rest;
    }
    return row;
  });
}

export async function exportPersonalXlsx(items: AdvanceItem[], fileName: string, withRequester: boolean): Promise<void> {
  const XLSX = await import('xlsx');
  const header = PERSONAL_EXPORT_COLUMNS.filter(c => withRequester || (c !== 'ผู้เบิก' && c !== 'แผนก'));
  const sheet = XLSX.utils.json_to_sheet(toPersonalRows(items, withRequester), { header: [...header] });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Advance');
  XLSX.writeFile(book, fileName);
}
