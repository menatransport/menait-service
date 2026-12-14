import { describe, expect, test } from 'bun:test';
import { formatThaiId, payeeAccountCopyText, payeeAccountHint, payeeBankProblem, payeeBankRequired, payeeBankText, thaiIdError } from './petty-payee';

const weigh = { header_fields: [{ key: 'payee_name', label: 'จ่ายให้', type: 'employee', required: true }] };
const tire = { header_fields: [
  { key: 'payee_name', label: 'จ่ายให้', type: 'text', required: true },
  { key: 'payment_method', label: 'วิธีจ่าย', type: 'select', options: ['เงินสด', 'โอนเงิน'] },
] };

describe('payeeBankText', () => {
  test('ธนาคาร + เลขบัญชีแบบมีขีด', () =>
    expect(payeeBankText({ payee_bank: 'KBANK', payee_account_no: '1234567890' })).toBe('ธนาคารกสิกรไทย 123-4-56789-0'));
  test('ไม่มีอะไรเลย = ว่าง (ใบเก่าก่อนมีช่องนี้)', () => {
    expect(payeeBankText({})).toBe('');
    expect(payeeBankText(null)).toBe('');
  });
  test('มีแค่เลขบัญชี ก็ยังโชว์', () => expect(payeeBankText({ payee_account_no: '123456789012' })).toBe('123456789012'));
});

describe('payeeBankRequired', () => {
  test('ประเภทที่ไม่มีช่องวิธีจ่าย (ค่าชั่ง/ทางด่วน/เดินทาง) บังคับเสมอ', () =>
    expect(payeeBankRequired(weigh, {})).toBe(true));
  test('ยาง/ซ่อม จ่ายเงินสด ไม่ต้องมีบัญชี', () =>
    expect(payeeBankRequired(tire, { payment_method: 'เงินสด' })).toBe(false));
  test('ยาง/ซ่อม โอนเงิน ต้องมีบัญชี', () =>
    expect(payeeBankRequired(tire, { payment_method: 'โอนเงิน' })).toBe(true));
});

describe('payeeBankProblem', () => {
  test('ครบและถูกต้อง = ผ่าน', () =>
    expect(payeeBankProblem(weigh, { payee_bank: 'SCB', payee_account_no: '123-4-56789-0' })).toBeNull());
  test('ว่างทั้งคู่ตอนบังคับ', () =>
    expect(payeeBankProblem(weigh, {})).toBe('ยังไม่กรอกธนาคารและเลขบัญชีของผู้รับเงิน'));
  test('ว่างทั้งคู่ตอนจ่ายเงินสด = ผ่าน', () =>
    expect(payeeBankProblem(tire, { payment_method: 'เงินสด' })).toBeNull());
  test('กรอกเลขแต่ไม่เลือกธนาคาร', () =>
    expect(payeeBankProblem(tire, { payment_method: 'เงินสด', payee_account_no: '1234567890' })).toBe('ยังไม่เลือกธนาคารของผู้รับเงิน'));
  test('เลือกธนาคารแต่ไม่กรอกเลข', () =>
    expect(payeeBankProblem(weigh, { payee_bank: 'KTB' })).toBe('ยังไม่กรอกเลขบัญชีของผู้รับเงิน'));
  test('เลขหลักไม่ตรงธนาคาร', () =>
    expect(payeeBankProblem(weigh, { payee_bank: 'KBANK', payee_account_no: '12345' })).toMatch(/10 หลัก/));
});

describe('พร้อมเพย์', () => {
  test('เบอร์มือถือ 10 หลัก ผ่าน และพิมพ์แบบมีขีด', () => {
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay', payee_account_no: '081-234-5678' })).toBeNull();
    expect(payeeBankText({ payee_account_type: 'promptpay', payee_account_no: '0812345678' })).toBe('พร้อมเพย์ 081-234-5678');
  });
  test('เลขบัตรประชาชน 13 หลัก ผ่าน', () => {
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay', payee_account_no: '1234567890123' })).toBeNull();
    expect(payeeBankText({ payee_account_type: 'promptpay', payee_account_no: '1234567890123' })).toBe('พร้อมเพย์ 1-2345-67890-12-3');
  });
  test('หลักไม่ครบ / ไม่ใช่ตัวเลข = ไม่ผ่าน', () => {
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay', payee_account_no: '123456789' })).toBe('พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก');
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay', payee_account_no: '08123456ab' })).toMatch(/พร้อมเพย์/);
  });
  test('เลือกพร้อมเพย์แต่ยังไม่กรอก', () =>
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay' })).toBe('ยังไม่กรอกเบอร์พร้อมเพย์ของผู้รับเงิน'));
  test('พร้อมเพย์ไม่สนธนาคารที่เคยเลือกค้างไว้', () =>
    expect(payeeBankProblem(weigh, { payee_account_type: 'promptpay', payee_bank: 'KBANK', payee_account_no: '0812345678' })).toBeNull());
  test('จ่ายเงินสด ไม่ต้องกรอกพร้อมเพย์', () =>
    expect(payeeBankProblem(tire, { payment_method: 'เงินสด', payee_account_type: 'promptpay' })).toBeNull());
});

describe('บัญชีธนาคาร เลขต้องครบหลัก', () => {
  test('กสิกร 9 หลัก ไม่ผ่าน บอกว่าต้อง 10 หลัก', () =>
    expect(payeeBankProblem(weigh, { payee_account_type: 'bank', payee_bank: 'KBANK', payee_account_no: '123456789' })).toBe('เลขที่บัญชีไม่ถูกต้อง: ธนาคารกสิกรไทย ต้องเป็นตัวเลข 10 หลัก'));
  test('ออมสิน 12 หลัก ผ่าน', () =>
    expect(payeeBankProblem(weigh, { payee_bank: 'GSB', payee_account_no: '123456789012' })).toBeNull());
});

describe('payeeAccountHint — คำเตือนใต้ช่องขณะพิมพ์', () => {
  test('ยังไม่พิมพ์อะไร = ไม่เตือน', () => expect(payeeAccountHint({ payee_bank: 'KBANK' })).toBeNull());
  test('พิมพ์ไม่ครบ = เตือน', () => expect(payeeAccountHint({ payee_bank: 'KBANK', payee_account_no: '12345' })).toMatch(/10 หลัก/));
  test('ยังไม่เลือกธนาคาร แต่พิมพ์เลขแล้ว = บอกให้เลือกธนาคาร', () =>
    expect(payeeAccountHint({ payee_account_no: '1234567890' })).toBe('เลือกธนาคารก่อน จะได้ตรวจจำนวนหลักให้ถูก'));
  test('พร้อมเพย์พิมพ์ครบ = ไม่เตือน', () => expect(payeeAccountHint({ payee_account_type: 'promptpay', payee_account_no: '0812345678' })).toBeNull());
});

describe('ใบชำระหนี้ แทนเลขบัญชี (25/11/2026)', () => {
  const weigh = { header_fields: [{ key: 'payee_name', type: 'text', label: 'จ่ายให้' }] };
  test('needs a bill/QR file instead of an account number', () => {
    expect(payeeBankProblem(weigh, { payee_account_type: 'bill' })).toBe('ยังไม่แนบใบชำระหนี้หรือ QR Code');
    expect(payeeBankProblem(weigh, { payee_account_type: 'bill' }, 1)).toBeNull();
  });
  test('shows a fixed text, never an account number', () =>
    expect(payeeBankText({ payee_account_type: 'bill', payee_bank: 'KBANK', payee_account_no: '1234567890' })).toBe('ใบชำระหนี้ / QR Code (ดูไฟล์แนบ)'));
  test('no account hint while on the bill tab', () =>
    expect(payeeAccountHint({ payee_account_type: 'bill', payee_account_no: '12' })).toBeNull());
  test('cash payment (tire/repair) does not need the file', () =>
    expect(payeeBankProblem({ header_fields: [{ key: 'payment_method', type: 'select', label: 'วิธีจ่าย' }] }, { payee_account_type: 'bill', payment_method: 'เงินสด' })).toBeNull());
});

describe('payeeAccountCopyText — เลขบัญชีตัวเลขล้วนให้ปุ่มคัดลอก (3/12/2026)', () => {
  test('บัญชีธนาคาร ตัดขีดออก', () =>
    expect(payeeAccountCopyText({ payee_bank: 'KBANK', payee_account_no: '002-1-33251-8' } as never)).toBe('0021332518'));
  test('ใบชำระหนี้ ไม่มีเลขให้คัดลอก', () =>
    expect(payeeAccountCopyText({ payee_account_type: 'bill' } as never)).toBe(''));
  test('ไม่มีเลข = ว่าง', () => expect(payeeAccountCopyText(null)).toBe(''));
});

describe('thaiIdError (เลขบัตรผู้รับเงิน ค่าซ่อมฉุกเฉิน 14/12/2026)', () => {
  test('empty is left to the required check', () => expect(thaiIdError('')).toBeNull());
  test('a valid id passes with or without dashes', () => {
    expect(thaiIdError('1101700203450')).toBeNull();
    expect(thaiIdError('1-1017-00203-45-0')).toBeNull();
  });
  test('wrong length or wrong check digit is refused', () => {
    expect(thaiIdError('110170020345')).toMatch(/13 หลัก/);
    expect(thaiIdError('1101700203451')).toMatch(/ไม่ถูกต้อง/);
  });
  test('formats 13 digits for screens and prints', () => expect(formatThaiId('1101700203450')).toBe('1-1017-00203-45-0'));
});
