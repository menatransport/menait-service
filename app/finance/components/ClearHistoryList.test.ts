import { describe, expect, test } from 'bun:test';
import { matchesClearHistory } from './ClearHistoryList';
import type { ClearHistoryItem } from '../types';

const item = {
  form_id: 'ADV-2611-029', action: 'APPROVED', step: 1, clause: '6.5', remark: null, acted_at: null,
  amount_actual: '9500.00', amount_paid: 12000, settle_amount: 2500, status: 'AWAITING_REVIEW',
  requester_employee_id: '690123', requester_name: 'สมชาย ใจดี', requester_department: 'แผนกบัญชี',
} as ClearHistoryItem;

describe('matchesClearHistory', () => {
  test('empty query matches', () => expect(matchesClearHistory(item, '  ')).toBe(true));
  test('form id, case-insensitive', () => expect(matchesClearHistory(item, 'adv-2611-029')).toBe(true));
  test('name, employee id, department', () => {
    expect(matchesClearHistory(item, 'สมชาย')).toBe(true);
    expect(matchesClearHistory(item, '690123')).toBe(true);
    expect(matchesClearHistory(item, 'บัญชี')).toBe(true);
  });
  test('no match', () => expect(matchesClearHistory(item, 'ADV-9999')).toBe(false));
});
