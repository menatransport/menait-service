import { describe, expect, test } from 'bun:test';
import { advDetailGrantsView, advUploadRole, isAdvRequester, isAdvStepApprover, isAdvUploadFolder, listHasForm, canDeleteAdvFile, advFolderOfKey } from './adv-access';

const detail = {
  form_id: 'ADV-2610-001',
  requester: { employee_id: 'E1', name: 'ผู้เบิก' },
  approval: {
    current_step: 2,
    step_approvals: [{ step: 1, employee_id: 'L4', name: 'หัวหน้า', action_at: '2026-10-01T09:00:00' }],
  },
  approval_logs: [{ level_no: 1, action: 'APPROVED', actor_name: 'หัวหน้า' }],
};

describe('isAdvRequester', () => {
  test('matches the requester only', () => {
    expect(isAdvRequester(detail, 'E1')).toBe(true);
    expect(isAdvRequester(detail, 'L4')).toBe(false);
    expect(isAdvRequester(detail, 'E2')).toBe(false);
  });
  test('fails closed on missing / malformed data', () => {
    expect(isAdvRequester(null, 'E1')).toBe(false);
    expect(isAdvRequester({}, 'E1')).toBe(false);
    expect(isAdvRequester({ requester: null }, 'E1')).toBe(false);
    expect(isAdvRequester({ requester: { employee_id: '' } }, '')).toBe(false);
    expect(isAdvRequester({ requester: { employee_id: 1 } }, '1')).toBe(false);
    expect(isAdvRequester([detail], 'E1')).toBe(false);
  });
});

describe('isAdvStepApprover', () => {
  test('matches a current-round step approver', () => {
    expect(isAdvStepApprover(detail, 'L4')).toBe(true);
    expect(isAdvStepApprover(detail, 'E1')).toBe(false);
  });
  test('fails closed without an approval block', () => {
    expect(isAdvStepApprover({ ...detail, approval: null }, 'L4')).toBe(false);
    expect(isAdvStepApprover({ approval: { step_approvals: 'L4' } }, 'L4')).toBe(false);
    expect(isAdvStepApprover({ approval: { step_approvals: [null, { employee_id: null }] } }, 'L4')).toBe(false);
    expect(isAdvStepApprover({ approval: { step_approvals: [{ employee_id: null }] } }, '')).toBe(false);
  });
  test('approval_logs carry only actor_name, so a name never grants access', () => {
    expect(isAdvStepApprover({ approval_logs: [{ actor_name: 'L4' }] }, 'L4')).toBe(false);
  });
});

describe('advDetailGrantsView', () => {
  test('requester or step approver', () => {
    expect(advDetailGrantsView(detail, 'E1')).toBe(true);
    expect(advDetailGrantsView(detail, 'L4')).toBe(true);
    expect(advDetailGrantsView(detail, 'X9')).toBe(false);
    expect(advDetailGrantsView(undefined, 'E1')).toBe(false);
  });
});

describe('listHasForm', () => {
  const list = [{ form_id: 'ADV-2610-001' }, { form_id: 'ADV-2610-002' }];
  test('finds the exact form id', () => {
    expect(listHasForm(list, 'ADV-2610-002')).toBe(true);
    expect(listHasForm(list, 'ADV-2610-003')).toBe(false);
    expect(listHasForm(list, 'ADV-2610-00')).toBe(false);
  });
  test('fails closed on non-lists', () => {
    expect(listHasForm({ items: list }, 'ADV-2610-001')).toBe(false);
    expect(listHasForm(null, 'ADV-2610-001')).toBe(false);
    expect(listHasForm([null, 'ADV-2610-001'], 'ADV-2610-001')).toBe(false);
    expect(listHasForm(list, '')).toBe(false);
  });
});

describe('advUploadRole', () => {
  test('pay/check are finance, request/clear are the owner', () => {
    expect(advUploadRole('pay')).toBe('finance');
    expect(advUploadRole('check')).toBe('finance');
    expect(advUploadRole('clear')).toBe('owner');
    expect(advUploadRole('')).toBe('owner');
  });
  test('related docs (clearing, optional) belong to the requester like the slip', () => {
    expect(advUploadRole('related')).toBe('owner');
  });
});

describe('isAdvUploadFolder', () => {
  test('request (no folder), pay, clear, related and check are allowed', () => {
    for (const f of ['', 'pay', 'clear', 'related', 'check']) expect(isAdvUploadFolder(f)).toBe(true);
  });
  test('anything else is refused', () => {
    for (const f of ['voucher', 'request', 'x', '../clear', 'clear/x', 'RELATED']) expect(isAdvUploadFolder(f)).toBe(false);
  });
});

describe('canDeleteAdvFile', () => {
  const del = (folder: string, status: string, isOwner: boolean, isStaff = false) => canDeleteAdvFile({ folder, status, isOwner, isStaff });
  test('owner deletes clear/related only while clearing is editable', () => {
    expect(del('clear', 'SENT_BACK', true)).toBe(true);
    expect(del('related', 'AWAITING_CLEARING', true)).toBe(true);
    expect(del('clear', 'AWAITING_REVIEW', true)).toBe(false);
    expect(del('clear', 'CLEARING_APPROVAL', true)).toBe(false);
  });
  test('owner deletes request files while pending or returned, never finance folders', () => {
    expect(del('request', 'PENDING_APPROVAL', true)).toBe(true);
    expect(del('request', 'RETURNED', true)).toBe(true);
    expect(del('request', 'AWAITING_PAYMENT', true)).toBe(false);
    expect(del('pay', 'SENT_BACK', true)).toBe(false);
    expect(del('check', 'AWAITING_REVIEW', true)).toBe(false);
  });
  test('non-owner non-staff never deletes', () => {
    expect(del('clear', 'SENT_BACK', false)).toBe(false);
  });
  test('finance/admin delete any folder until closed/cancelled', () => {
    expect(del('clear', 'AWAITING_REVIEW', false, true)).toBe(true);
    expect(del('related', 'AWAITING_REVIEW', false, true)).toBe(true);
    expect(del('pay', 'AWAITING_CLEARING', false, true)).toBe(true);
    expect(del('clear', 'CLOSED', false, true)).toBe(false);
    expect(del('clear', 'CANCELLED', false, true)).toBe(false);
  });
  test('bad status fails closed', () => {
    expect(canDeleteAdvFile({ folder: 'clear', status: undefined, isOwner: true, isStaff: true })).toBe(false);
  });
});

describe('advFolderOfKey', () => {
  const B = 'uploads';
  test('maps keys inside the form to their folder', () => {
    expect(advFolderOfKey(`${B}/ADV-2611-029/a.pdf`, 'ADV-2611-029', B)).toBe('request');
    expect(advFolderOfKey(`${B}/ADV-2611-029/clear/a.jpg`, 'ADV-2611-029', B)).toBe('clear');
    expect(advFolderOfKey(`${B}/ADV-2611-029/related/a.pdf`, 'ADV-2611-029', B)).toBe('related');
  });
  test('rejects keys outside the form or odd shapes', () => {
    expect(advFolderOfKey(`${B}/ADV-2611-030/a.pdf`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(`${B}/ADV-2611-0290/a.pdf`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(`${B}/ADV-2611-029/../x/a.pdf`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(`${B}/ADV-2611-029/other/a.pdf`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(`${B}/ADV-2611-029/clear/x/a.pdf`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(`${B}/ADV-2611-029/`, 'ADV-2611-029', B)).toBeNull();
    expect(advFolderOfKey(42, 'ADV-2611-029', B)).toBeNull();
  });
});
