import { describe, expect, test } from 'bun:test';
import { activityTab, inActivityTab, timeAgo } from './petty-activity';

describe('petty activity tabs', () => {
  test('each action lands in the tab of the status it moves the claim to', () => {
    expect(activityTab('SUBMIT_ROUND')).toBe('clear');
    expect(activityTab('ACC_PASS')).toBe('review');
    expect(activityTab('SEND_BACK')).toBe('fix');
    expect(activityTab('CLEAR_REJECT')).toBe('fix');
    expect(activityTab('PAY_CLOSE')).toBe('pay');
    expect(activityTab('CANCEL')).toBe('cancel');
  });

  test('unknown actions still show under ทั้งหมด', () => {
    expect(activityTab('SOMETHING_NEW')).toBeNull();
    expect(inActivityTab('SOMETHING_NEW', 'all')).toBe(true);
    expect(inActivityTab('SOMETHING_NEW', 'clear')).toBe(false);
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  test('reads like a notification', () => {
    expect(timeAgo('2026-12-22T11:59:40Z', now)).toBe('เมื่อสักครู่');
    expect(timeAgo('2026-12-22T11:55:00Z', now)).toBe('5 นาทีที่แล้ว');
    expect(timeAgo('2026-12-22T09:00:00Z', now)).toBe('3 ชม.ที่แล้ว');
    expect(timeAgo('2026-12-21T10:00:00Z', now)).toBe('เมื่อวาน');
    expect(timeAgo('2026-12-18T12:00:00Z', now)).toBe('4 วันที่แล้ว');
    expect(timeAgo(null, now)).toBe('-');
  });
});
