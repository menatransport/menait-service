import { describe, expect, test } from 'bun:test';
import type { PettySpec } from '@/app/finance/types-petty';
import { addsByTruck, dropInapplicable, dropInapplicableHeader, fieldApplies, headerFieldsFor } from './petty-spec';
import {
  blankHeader, blankItem, claimPayload, dupCheckParams, HOLDER_ATTACHMENTS, headerFields, isHolderAttachment, isItemBased, itemFields, itemsFrom,
  missingAtCreate, printUnit, requiredAtCreate, requiredAttachments, singleItemFrom,
} from './petty-spec';

const WEIGH: PettySpec = {
  item_based: true,
  header_fields: [{ key: 'payee_name', label: 'จ่ายให้', type: 'employee', required: true }],
  item_fields: [
    { key: 'event_date', label: 'วันที่ชั่ง', type: 'date', required: true },
    { key: 'ref_no', label: 'เลขที่บัตรชั่ง', type: 'text', required: true },
    { key: 'rate', label: 'ราคา/ครั้ง', type: 'money', required: true },
  ],
  attachments: [
    { key: 'weigh_slip', label: 'ใบชั่งน้ำหนัก (สำเนา)', required: true, max: 10 },
    { key: 'transfer', label: 'หลักฐานโอนเงิน', required: true, max: 3 },
    { key: 'other', label: 'อื่นๆ', required: false, max: 3 },
  ],
  rules: [{ when: 'total >= 500', require_field: 'dd_no', at: 'BEFORE_SUBMIT_TO_ACCOUNTING' }],
};

describe('shape', () => {
  test('weigh is item based', () => expect(isItemBased(WEIGH)).toBe(true));
  test('an empty spec is not', () => expect(isItemBased({})).toBe(false));
  test('header fields read back', () => expect(headerFields(WEIGH).map(f => f.key)).toEqual(['payee_name']));
  test('item fields read back', () => expect(itemFields(WEIGH)).toHaveLength(3));
  test('missing groups give empty arrays, never undefined', () => {
    expect(itemFields({})).toEqual([]);
    expect(headerFields({})).toEqual([]);
  });
});

describe('requiredAttachments', () => {
  test('only the required ones', () =>
    expect(requiredAttachments(WEIGH).map(a => a.key)).toEqual(['weigh_slip', 'transfer']));
  test('none when the spec has no attachments', () => expect(requiredAttachments({})).toEqual([]));
});

describe('holder-owned attachments (flow v2)', () => {
  test('the transfer slip is the fund holder\'s file, attached at approval', () => {
    expect(HOLDER_ATTACHMENTS).toEqual(['transfer']);
    expect(isHolderAttachment('transfer')).toBe(true);
    expect(isHolderAttachment('weigh_slip')).toBe(false);
    expect(isHolderAttachment('')).toBe(false);
  });
  test('at creation the clerk owes every required file except the holder slip', () =>
    expect(requiredAtCreate(WEIGH).map(a => a.key)).toEqual(['weigh_slip']));
  test('no spec / no attachments = nothing owed', () => {
    expect(requiredAtCreate(undefined)).toEqual([]);
    expect(requiredAtCreate({})).toEqual([]);
  });
  test('missingAtCreate: weigh slip attached, no transfer slip = clerk can submit (the bug)', () =>
    expect(missingAtCreate(WEIGH, { weigh_slip: 2 })).toBeNull());
  test('missingAtCreate still names a clerk file that is missing', () => {
    expect(missingAtCreate(WEIGH, {})).toBe('ยังไม่แนบ ใบชั่งน้ำหนัก (สำเนา)');
    expect(missingAtCreate(WEIGH, { transfer: 1 })).toBe('ยังไม่แนบ ใบชั่งน้ำหนัก (สำเนา)');
  });
  test('a transfer slip the clerk already has is fine too', () =>
    expect(missingAtCreate(WEIGH, { weigh_slip: 1, transfer: 1 })).toBeNull());
});

describe('blankItem', () => {
  test('one key per item field plus qty', () => {
    const row = blankItem(WEIGH);
    expect(Object.keys(row).sort()).toEqual(['event_date', 'qty', 'rate', 'ref_no']);
    expect(row.qty).toBe(1);
  });
  test('a truck field splits into code and plate', () => {
    const row = blankItem({ item_based: true, item_fields: [{ key: 'truck', label: 'รถ', type: 'truck' }] });
    expect(Object.keys(row).sort()).toEqual(['qty', 'truck_code', 'truck_plate']);
  });
});

describe('claimPayload', () => {
  const form = { fund_id: 1, expense_type: 'WEIGH', expense_date: '2026-09-25', payee_name: 'อัญชัญ น่วมมี' };
  const items = [{ event_date: '2026-09-17', ref_no: '000055', qty: 1, rate: 100 }];

  test('carries items through', () => expect(claimPayload(form, items).items).toHaveLength(1));
  test('does not send amount — BE computes it', () =>
    expect('amount' in claimPayload({ ...form, amount: 999 }, items)).toBe(false));
  test('does not send created_by — the BFF adds it from the session', () =>
    expect('created_by' in claimPayload({ ...form, created_by: 'x' }, items)).toBe(false));
  test('drops rows with no rate at all', () =>
    expect(claimPayload(form, [...items, { event_date: '', ref_no: '', qty: 1, rate: '' }]).items)
      .toHaveLength(1));
});

describe('singleItemFrom', () => {
  test('toll claim becomes one row', () => {
    const row = singleItemFrom({ event_date: '2026-09-25', truck_code: '161', rate: 120, receipt_no: 'A1' });
    expect(row).toMatchObject({ event_date: '2026-09-25', qty: 1, rate: 120, ref_no: 'A1' });
  });
  test('missing optional fields become null, not the string "undefined"', () => {
    expect(singleItemFrom({ event_date: '2026-09-25', rate: 100 }).truck_code).toBeNull();
  });
});

describe('หัวใบของประเภทที่กรอกยอดเดียว', () => {
  const TOLL = {
    item_based: false,
    header_fields: [
      { key: 'event_date', label: 'วันที่ใช้ทาง', type: 'date', required: true },
      { key: 'truck', label: 'รถ', type: 'truck', required: true },
      { key: 'driver', label: 'พจส.', type: 'employee', required: true },
      { key: 'leg', label: 'เที่ยว', type: 'select', options: ['ขาไป', 'ขากลับ'], required: true },
      { key: 'rate', label: 'จำนวนเงิน', type: 'money', required: true },
    ],
  } as PettySpec;

  test('every header field type is carried through', () =>
    expect(headerFields(TOLL).map(f => f.type))
      .toEqual(['date', 'truck', 'employee', 'select', 'money']));

  test('a select keeps its options', () =>
    expect(headerFields(TOLL).find(f => f.key === 'leg')?.options).toEqual(['ขาไป', 'ขากลับ']));

  test('the single row carries the truck picked in the header', () => {
    const row = singleItemFrom({ event_date: '2026-09-30', truck_code: '1093',
      truck_plate: '71-1758', rate: 243 });
    expect(row.truck_code).toBe('1093');
    expect(row.truck_plate).toBe('71-1758');
  });

  test('a trip code becomes the row reference — คีย์ด่านซ้ำของค่าเดินทาง', () => {
    expect(singleItemFrom({ event_date: '2026-09-01', rate: 215, ref_no: 'jzjw3v' }).ref_no)
      .toBe('jzjw3v');
  });

  test('the reason travels into the row remark so it prints on the voucher', () => {
    expect(singleItemFrom({ event_date: '2026-09-01', rate: 215, remark: 'ไปรับรถ 6638' }).remark)
      .toBe('ไปรับรถ 6638');
  });

  test('quantity defaults to one for a single-amount claim', () =>
    expect(singleItemFrom({ event_date: '2026-09-01', rate: 215 }).qty).toBe(1));
});

describe('ประเภทที่กรอกจำนวนเอง (ยางนับเป็นเส้น)', () => {
  const TIRE = {
    item_based: true,
    item_fields: [
      { key: 'ref_no', label: 'เลขที่บิล', type: 'text', required: true },
      { key: 'qty', label: 'จำนวน (เส้น)', type: 'number', required: true },
      { key: 'rate', label: 'ราคา/เส้น', type: 'money', required: true },
    ],
  } as PettySpec;

  test('a blank row starts at one tyre, not an empty box', () =>
    expect(blankItem(TIRE).qty).toBe(1));
  test('the quantity column is still part of the row', () =>
    expect(Object.keys(blankItem(TIRE)).sort()).toEqual(['qty', 'rate', 'ref_no']));
});

describe('printUnit — หน่วยนับบนใบพิมพ์มาจาก spec.print.unit ไม่ใช่หน่วย SKU ของ ATMS', () => {
  test('WEIGH ที่ไม่ได้ตั้ง ใช้ "คัน"', () =>
    expect(printUnit({ item_based: true, atms: { unit: 'งาน' } })).toBe('คัน'));
  test('TIRE ตั้งไว้เป็น "เส้น"', () =>
    expect(printUnit({ item_based: true, print: { unit: 'เส้น' }, atms: { unit: 'งาน' } })).toBe('เส้น'));
  test('ค่าเดินทางที่ไม่ใช่รายการรถ ใช้ "เที่ยว"', () =>
    expect(printUnit({ item_based: false })).toBe('เที่ยว'));
});

describe('itemsFrom — ค่าเดินทางรวมค่าทางด่วนในใบเดียว (REQUIREMENT §3.5)', () => {
  const base = { event_date: '2026-09-29', rate: 243, ref_no: 'TRIP-1', remark: 'คลองตัน → บางนา' };
  test('ไม่กรอกค่าทางด่วน = รายการเดียว', () => expect(itemsFrom(base)).toHaveLength(1));
  test('กรอกค่าทางด่วน = แถวที่สองชื่อ ค่าทางด่วน ยอดตามที่กรอก', () => {
    const rows = itemsFrom({ ...base, toll_amount: 65 });
    expect(rows).toHaveLength(2);
    expect(rows[1].rate).toBe(65);
    expect(rows[1].remark).toBe('ค่าทางด่วน');
    expect(rows[1].event_date).toBe('2026-09-29');
  });
  test('ค่าทางด่วน 0 หรือว่าง ไม่เพิ่มแถว', () => {
    expect(itemsFrom({ ...base, toll_amount: 0 })).toHaveLength(1);
    expect(itemsFrom({ ...base, toll_amount: '' })).toHaveLength(1);
  });
});

describe('ค่าตั้งต้นของช่อง (default) — พจส./พจร. เริ่มที่ พจส. (29/10/2026)', () => {
  const role = { key: 'driver_role', label: 'พจส./พจร.', type: 'select', options: ['พจส.', 'พจร.'], required: true, default: 'พจส.' };
  test('new rows start with the default', () =>
    expect(blankItem({ item_based: true, item_fields: [role] }).driver_role).toBe('พจส.'));
  test('header starts with defaults too, keeping the date', () => {
    const h = blankHeader({ header_fields: [role, { key: 'payee_name', label: 'จ่ายให้', type: 'text' }] }, '2026-10-29');
    expect(h).toEqual({ expense_date: '2026-10-29', driver_role: 'พจส.' });
  });
});

describe('dupCheckParams (live duplicate hint while typing)', () => {
  const row = { event_date: '2026-10-20', truck_code: '', truck_plate: '', ref_no: '' };
  test('waits for a date', () => {
    expect(dupCheckParams('GENERAL', { ...row, event_date: '', ref_no: '001' }, 'ร้าน ก.')).toBeNull();
    expect(dupCheckParams('WEIGH', { ...row, event_date: '', truck_code: '161' }, 'สถานีชั่ง')).toBeNull();
  });
  test('a truck row checks as before', () => {
    expect(dupCheckParams('WEIGH', { ...row, truck_code: '161', truck_plate: '71-4285', ref_no: 'B-1' }, 'สถานีชั่ง')).toEqual({
      expense_type: 'WEIGH', event_date: '2026-10-20', truck_code: '161', truck_plate: '71-4285', ref_no: 'B-1', payee_name: 'สถานีชั่ง',
    });
  });
  test('a row without a truck checks by bill number and payee (ค่าใช้จ่ายทั่วไป)', () => {
    expect(dupCheckParams('GENERAL', { ...row, ref_no: ' 001 ' }, ' ร้าน ก. ')).toEqual({
      expense_type: 'GENERAL', event_date: '2026-10-20', truck_code: '', truck_plate: '', ref_no: '001', payee_name: 'ร้าน ก.',
    });
  });
  test('nothing to compare yet = no request', () => {
    expect(dupCheckParams('GENERAL', row, 'ร้าน ก.')).toBeNull();
    expect(dupCheckParams('', { ...row, ref_no: '001' }, 'ร้าน ก.')).toBeNull();
  });
});

describe('ใบยอดเดียว: คนขับ/ฟลีทหัวใบลงแถว (16/11/2026)', () => {
  test('singleItemFrom ส่ง fleet driver_code driver_role driver_name', async () => {
    const { singleItemFrom } = await import('./petty-spec');
    const row = singleItemFrom({ event_date: '2026-11-13', truck_code: 'T-0043', truck_plate: 'สบ.72-5616', rate: 185,
      fleet: 'Side curtain', driver_code: '650167', driver_role: 'พจส.', driver: 'กมล อ่อนทวี' });
    expect(row).toMatchObject({ fleet: 'Side curtain', driver_code: '650167', driver_role: 'พจส.', driver_name: 'กมล อ่อนทวี' });
  });
});

describe('addsByTruck — ปุ่มเพิ่มหลายคัน เฉพาะประเภทที่รถบังคับ (25/11/2026)', () => {
  const truck = (required: boolean) => ({ key: 'truck', type: 'truck', label: 'รถ', required });
  test('weigh / tire / repair: truck required → add many trucks', () =>
    expect(addsByTruck({ item_fields: [truck(true)] })).toBe(true));
  test('general: truck optional → plain rows', () =>
    expect(addsByTruck({ item_fields: [{ key: 'event_date', type: 'date', label: 'วันที่' }, truck(false)] })).toBe(false));
  test('no truck field or no spec → plain rows', () => {
    expect(addsByTruck({ item_fields: [{ key: 'rate', type: 'number', label: 'ราคา' }] })).toBe(false);
    expect(addsByTruck(null)).toBe(false);
  });
});

describe('fieldApplies — ประเภทรถ เฉพาะผู้ใช้ที่ไม่ใช่พนักงาน (14/12/2026)', () => {
  const truckClass = { key: 'truck_class', label: 'ประเภทรถ', type: 'select', required: true,
    when: { key: 'driver_role', not_in: ['', 'พนักงาน'] } };
  const spec: PettySpec = { item_based: true, item_fields: [truckClass] };

  test('พจส. ใช้ช่องนี้ · พนักงาน/ยังไม่เลือก ไม่ใช้', () => {
    expect(fieldApplies(truckClass, { driver_role: 'พจส.' })).toBe(true);
    expect(fieldApplies(truckClass, { driver_role: 'พนักงาน' })).toBe(false);
    expect(fieldApplies(truckClass, {})).toBe(false);
  });

  test('ช่องที่ไม่ตั้ง when ใช้เสมอ', () => {
    expect(fieldApplies({ key: 'rate', label: 'เงิน', type: 'money' }, {})).toBe(true);
  });

  test('เปลี่ยนเป็นพนักงานทีหลัง ค่าประเภทรถค้างถูกล้างก่อนส่ง', () => {
    expect(dropInapplicable(spec, { driver_role: 'พนักงาน', truck_class: 'Trailer' })).toEqual({ driver_role: 'พนักงาน' });
    expect(dropInapplicable(spec, { driver_role: 'พจส.', truck_class: 'Trailer' })).toEqual({ driver_role: 'พจส.', truck_class: 'Trailer' });
  });
});

describe('headerFieldsFor (เลขบัตรผู้รับเงิน มีเฉพาะผู้รับเงินบุคคล 14/12/2026)', () => {
  const repair = { header_fields: [
    { key: 'payee_type', label: 'ผู้รับเงิน', type: 'select', required: true },
    { key: 'payee_id_card', label: 'เลขบัตรประชาชนผู้รับเงิน', type: 'id_card', required: true,
      when: { key: 'payee_type', not_in: ['', 'นิติบุคคล'] } },
  ] };
  test('hidden until an individual payee is chosen', () => {
    expect(headerFieldsFor(repair, {}).map(f => f.key)).toEqual(['payee_type']);
    expect(headerFieldsFor(repair, { payee_type: 'นิติบุคคล' }).map(f => f.key)).toEqual(['payee_type']);
    expect(headerFieldsFor(repair, { payee_type: 'บุคคล/ร้านเงินสด' }).map(f => f.key)).toEqual(['payee_type', 'payee_id_card']);
  });
  test('a stale id is dropped once the payee becomes a company', () => {
    expect(dropInapplicableHeader(repair, { payee_type: 'นิติบุคคล', payee_id_card: '1101700203450' }))
      .toEqual({ payee_type: 'นิติบุคคล' });
  });
});
