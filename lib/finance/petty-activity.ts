// กระดิ่งความเคลื่อนไหวเงินสดย่อย: แบ่ง action เป็นแท็บตามสถานะที่ใบไปถึง (ผู้ใช้สั่ง 22/12/2026)

export type ActivityTab = 'all' | 'clear' | 'review' | 'fix' | 'pay' | 'cancel';

export const ACTIVITY_TABS: { key: ActivityTab; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'clear', label: 'ส่งเคลียร์' },
  { key: 'review', label: 'บัญชีตรวจ' },
  { key: 'fix', label: 'ตีกลับ/แก้ไข' },
  { key: 'pay', label: 'ตั้งเบิก/จ่าย' },
  { key: 'cancel', label: 'ยกเลิก' },
];

const TAB_OF: Record<string, Exclude<ActivityTab, 'all'>> = {
  SUBMIT_ROUND: 'clear', CLEAR_APPROVE: 'clear', HEAD_APPROVE: 'clear', APPROVE: 'clear', HEAD_SKIP_TOA: 'clear',
  ACC_PASS: 'review', SET_WHT: 'review', SET_DEBT_DOC: 'review',
  SEND_BACK: 'fix', CLEAR_REJECT: 'fix', RETURN: 'fix', HEAD_RETURN: 'fix', UPDATE: 'fix', SET_DD: 'fix',
  RESUBMIT: 'fix', RESUBMIT_ACC: 'fix', RESUBMIT_REAPPROVE: 'fix', BACK_TO_ROUND: 'fix',
  CLEAR_RETURN: 'fix', RESUBMIT_HOLDER: 'fix',
  VOUCHER: 'pay', PAY_CLOSE: 'pay', EDIT_DOC_NUMBERS: 'pay',
  CANCEL: 'cancel', CANCEL_ROUND: 'cancel',
};

/** action ที่ไม่รู้จัก → อยู่แท็บ "ทั้งหมด" อย่างเดียว */
export const activityTab = (action: string): ActivityTab | null => TAB_OF[action] ?? null;

export const inActivityTab = (action: string, tab: ActivityTab) => tab === 'all' || activityTab(action) === tab;

/** "เมื่อสักครู่" · "5 นาทีที่แล้ว" · "3 ชม.ที่แล้ว" · "เมื่อวาน" · "4 วันที่แล้ว" */
export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return '-';
  const min = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชม.ที่แล้ว`;
  const day = Math.floor(hr / 24);
  return day === 1 ? 'เมื่อวาน' : `${day} วันที่แล้ว`;
}
