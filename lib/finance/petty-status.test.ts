import { describe, expect, test } from 'bun:test';
import {
  PETTY_ALLOWED, PETTY_ROUND_LABELS, PETTY_ROUND_STYLES, PETTY_STATUS_LABELS, PETTY_STATUS_STYLES, canGo,
} from './petty-status';

describe('labels — flow v2 (29/10/2026)', () => {
  test('twelve live statuses (CANCELLED 4/12 · DIV_MGR/PATH_EXEC 14/12/2026) plus the old TRANSFERRED for history', () =>
    expect(Object.keys(PETTY_STATUS_LABELS)).toHaveLength(13));
  test('ขั้นผู้บริหารค่าเดินทางยอดสูง (14/12/2026) — ป้ายตรง BE', () => {
    expect(PETTY_STATUS_LABELS.PENDING_DIV_MGR).toBe('รอผู้จัดการฝ่ายอนุมัติ');
    expect(PETTY_STATUS_LABELS.PENDING_PATH_EXEC).toBe('รอผู้บริหารสายงานอนุมัติ');
  });
  test('flow v3 (30/10/2026): หัวหน้าอนุมัติก่อนโอน', () =>
    expect(PETTY_STATUS_LABELS.PENDING_HEAD).toBe('รอหัวหน้าอนุมัติ'));
  test('wording matches the backend', () => {
    expect(PETTY_STATUS_LABELS.PENDING_APPROVAL).toBe('รอเจ้าของเงินสดอนุมัติ');
    expect(PETTY_STATUS_LABELS.APPROVED).toBe('อนุมัติจ่ายแล้ว รอส่งเคลียร์');
    expect(PETTY_STATUS_LABELS.CLEAR_PENDING).toBe('รอหัวหน้าอนุมัติเคลียร์');
    expect(PETTY_STATUS_LABELS.SENT_BACK).toBe('ส่งกลับแก้ไข');
    expect(PETTY_STATUS_LABELS.REVIEWED).toBe('บัญชีตรวจผ่าน รอตั้งเบิก');
    expect(PETTY_STATUS_LABELS.CLOSED).toBe('ปิดแล้ว');
  });
  test('every status has a style', () => {
    expect(Object.keys(PETTY_STATUS_STYLES).sort()).toEqual(Object.keys(PETTY_STATUS_LABELS).sort());
  });
  test('every round status has a label and a style', () => {
    expect(Object.keys(PETTY_ROUND_LABELS).sort()).toEqual(
      ['AWAITING_REVIEW', 'CANCELLED', 'CLEAR_PENDING', 'CLEAR_REJECTED', 'CLOSED', 'REVIEWED', 'VOUCHERED']);
    expect(Object.keys(PETTY_ROUND_STYLES).sort()).toEqual(Object.keys(PETTY_ROUND_LABELS).sort());
    expect(PETTY_ROUND_LABELS.VOUCHERED).toBe('ตั้งเบิกแล้ว รอทำจ่าย');
  });
});

describe('transitions mirror the backend', () => {
  test('approve', () => expect(canGo('PENDING_APPROVAL', 'APPROVED')).toBe(true));
  test('resubmit after return goes back to the head', () => {
    expect(canGo('RETURNED', 'PENDING_HEAD')).toBe(true);
    expect(canGo('RETURNED', 'PENDING_APPROVAL')).toBe(false);
  });
  test('head approves into the cash owner queue or returns', () => {
    expect(canGo('PENDING_HEAD', 'PENDING_APPROVAL')).toBe(true);
    expect(canGo('PENDING_HEAD', 'RETURNED')).toBe(true);
  });
  test('money cannot skip the head', () => expect(canGo('PENDING_HEAD', 'APPROVED')).toBe(false));
  test('approved goes into a round', () => expect(canGo('APPROVED', 'CLEAR_PENDING')).toBe(true));
  test('cannot skip the head', () => expect(canGo('APPROVED', 'AWAITING_REVIEW')).toBe(false));
  test('sent back goes straight back to accounting', () => expect(canGo('SENT_BACK', 'AWAITING_REVIEW')).toBe(true));
  test('closed is terminal', () => expect(PETTY_ALLOWED.CLOSED).toEqual([]));
  test('old TRANSFERRED no longer moves', () => expect(PETTY_ALLOWED.TRANSFERRED).toEqual([]));
});

describe('ยกเลิกใบ (4/12/2026)', () => {
  test('ยกเลิกได้จากใบที่ถูกตีกลับเท่านั้น และจบใบ', () => {
    expect(canGo('RETURNED', 'CANCELLED')).toBe(true);
    expect(canGo('PENDING_HEAD', 'CANCELLED')).toBe(false);
    expect(canGo('APPROVED', 'CANCELLED')).toBe(false); // จ่ายแล้วต้องตีกลับผู้ขอเบิกก่อน (22/12/2026)
    expect(canGo('APPROVED', 'RETURNED')).toBe(true);
    expect(canGo('PENDING_APPROVAL', 'CANCELLED')).toBe(false);
    expect(PETTY_ALLOWED.CANCELLED).toEqual([]);
  });
});
