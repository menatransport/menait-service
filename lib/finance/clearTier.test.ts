import { describe, expect, test } from 'bun:test';
import { clearTierNote } from './clearTier';

describe('clearTierNote', () => {
  test('ใช้เกินจนข้ามชั้น บอกข้อเดิมกับข้อใหม่', () => {
    expect(clearTierNote({ clause: '6.5', request_clause: '6.6' })).toBe('ใช้เกินยอดขอ ขั้นอนุมัติขยับจากข้อ 6.6 เป็นข้อ 6.5');
  });
  test('ชั้นเท่าเดิม ไม่ต้องบอก', () => {
    expect(clearTierNote({ clause: '6.6', request_clause: '6.6' })).toBeNull();
  });
  test('หลังบ้านเก่ายังไม่ส่ง request_clause', () => {
    expect(clearTierNote({ clause: '6.6' })).toBeNull();
    expect(clearTierNote(null)).toBeNull();
  });
});
