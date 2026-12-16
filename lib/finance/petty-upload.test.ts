import { describe, expect, test } from 'bun:test';
import { canApprove } from './petty-access';
import {
  canAddTransferSlip, canUploadPettyFile, folderIsFull, isPettyFolder, isPettyUploadHelper, PETTY_FOLDERS, PETTY_MAX_BYTES, PETTY_UPLOAD_HELPERS,
  pettyFileProblem, pettyKeyBelongsTo, roundListProblem, roundUploadProblem,
} from './petty-upload';

const claim = { created_by: '55555', fund_id: 1, status: 'PENDING_APPROVAL' as const };
const fund = { id: 1, holder_employee_id: '12345' };

describe('isPettyFolder', () => {
  test('known attachment keys pass', () => {
    for (const key of PETTY_FOLDERS) expect(isPettyFolder(key)).toBe(true);
  });
  test('the ADV folders are not petty folders', () => {
    expect(isPettyFolder('pay')).toBe(false);
    expect(isPettyFolder('check')).toBe(false);
  });
  test('a path traversal attempt is not a folder', () => expect(isPettyFolder('../pay')).toBe(false));
  test('the approved request form of a taxi claim has a home', () =>
    expect(isPettyFolder('request_form')).toBe(true));
  test('an unknown folder is still rejected', () => expect(isPettyFolder('whatever')).toBe(false));
  test('empty is not a folder', () => expect(isPettyFolder('')).toBe(false));
});

describe('canUploadPettyFile', () => {
  test('the clerk who opened the claim may', () =>
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim, fund })).toBe(true));
  test('the fund holder may — ผู้อนุมัติแนบสลิปโอนเอง', () =>
    expect(canUploadPettyFile({ user: { employee_id: '12345' }, claim, fund })).toBe(true));
  test('a stranger may not, even when logged in', () =>
    expect(canUploadPettyFile({ user: { employee_id: '77777' }, claim, fund })).toBe(false));
  test('finance may not upload into other people’s claims', () =>
    expect(canUploadPettyFile({ user: { employee_id: '80001', is_finance: true }, claim, fund })).toBe(false));
  test('admin may', () =>
    expect(canUploadPettyFile({ user: { employee_id: '1', role: 'a' }, claim, fund })).toBe(true));
  test('a claim that could not be loaded fails closed', () =>
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim: null, fund: null })).toBe(false));
  test('a closed claim takes no more files', () =>
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim: { ...claim, status: 'CLOSED' }, fund }))
      .toBe(false));
  test('no session means no', () =>
    expect(canUploadPettyFile({ user: { employee_id: null }, claim, fund })).toBe(false));
});

describe('ผู้ช่วยแนบไฟล์ของกองบัญชี สระบุรี (02-A04 พี่ปู 600181)', () => {
  // รหัสผู้ช่วยตัวจริงยังไม่ได้ — เทสต์ใช้รหัสสมมติ 999001 ส่งแผนที่เข้าไปเอง
  const helpers = { '02-A04': ['999001'] };
  const saraburi = { id: 9, holder_employee_id: '600181', branch_code: '02', division_code: 'A04' };
  const other = { id: 10, holder_employee_id: '610055', branch_code: '03', division_code: 'A04' };
  const at = (status: string, fund_id = 9) => ({ created_by: '55555', fund_id, status }) as never;
  const helper = { employee_id: '999001' };

  test('the real list ships with the Saraburi fund and nobody in it yet', () =>
    expect(PETTY_UPLOAD_HELPERS['02-A04']).toEqual([]));
  test('with the default list a would-be helper gets nothing', () =>
    expect(canUploadPettyFile({ user: helper, claim: at('APPROVED'), fund: saraburi })).toBe(false));
  test('a listed helper may attach on that fund, wherever the holder may', () => {
    for (const s of ['PENDING_HEAD', 'PENDING_APPROVAL', 'APPROVED', 'CLEAR_PENDING', 'AWAITING_REVIEW', 'SENT_BACK', 'TRANSFERRED'])
      expect(canUploadPettyFile({ user: helper, claim: at(s), fund: saraburi, helpers })).toBe(true);
  });
  test('…and not where the holder may not (accounting passed it)', () => {
    expect(canUploadPettyFile({ user: helper, claim: at('REVIEWED'), fund: saraburi, helpers })).toBe(false);
    expect(canUploadPettyFile({ user: helper, claim: at('CLOSED'), fund: saraburi, helpers })).toBe(false);
  });
  test('not on another fund, even another accounting fund', () =>
    expect(canUploadPettyFile({ user: helper, claim: at('APPROVED', 10), fund: other, helpers })).toBe(false));
  test('the fund must be the claim’s own fund', () =>
    expect(canUploadPettyFile({ user: helper, claim: at('APPROVED', 10), fund: saraburi, helpers })).toBe(false));
  test('a fund without branch/division (old loader shape) gives no helper right', () =>
    expect(canUploadPettyFile({ user: helper, claim: at('APPROVED'), fund: { id: 9, holder_employee_id: '600181' }, helpers }))
      .toBe(false));
  test('someone not on the list is still a stranger', () =>
    expect(canUploadPettyFile({ user: { employee_id: '999002' }, claim: at('APPROVED'), fund: saraburi, helpers })).toBe(false));
  test('the holder and the clerk keep their rights', () => {
    expect(canUploadPettyFile({ user: { employee_id: '600181' }, claim: at('APPROVED'), fund: saraburi, helpers })).toBe(true);
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim: at('APPROVED'), fund: saraburi, helpers })).toBe(true);
  });
  test('attaching is all — the helper still cannot approve or pay', () =>
    expect(canApprove(helper, saraburi)).toBe(false));
  test('isPettyUploadHelper fails closed on missing pieces', () => {
    expect(isPettyUploadHelper('999001', at('APPROVED'), saraburi, helpers)).toBe(true);
    expect(isPettyUploadHelper(null, at('APPROVED'), saraburi, helpers)).toBe(false);
    expect(isPettyUploadHelper('999001', null, saraburi, helpers)).toBe(false);
    expect(isPettyUploadHelper('999001', at('APPROVED'), null, helpers)).toBe(false);
  });
});

describe('หมวดใบรับรองแทนใบเสร็จ (ค่าใช้จ่ายทั่วไป บิลสำเนา)', () => {
  // เจอตอนทดสอบ 30/10: อัปโหลดหมวดนี้ได้ 400 ใบบิลสำเนาเลยอนุมัติไม่ได้ตลอด
  test('อัปโหลดหมวด receipt_substitute ได้', () => expect(isPettyFolder('receipt_substitute')).toBe(true));
});

describe('หมวด map (REQUIREMENT §3.2/§3.5 รูป Map)', () => {
  test('อัปโหลดหมวด map ได้', () => expect(isPettyFolder('map')).toBe(true));
});

describe('pettyFileProblem — ชนิดและขนาดไฟล์ที่รับเข้าใบเงินสดย่อย', () => {
  test('a photo or a pdf is fine', () => {
    expect(pettyFileProblem('slip.jpg', 200_000)).toBeNull();
    expect(pettyFileProblem('ใบชั่ง.PDF', 1_000_000)).toBeNull();
    expect(pettyFileProblem('x.png', 1)).toBeNull();
    expect(pettyFileProblem('x.heic', 1)).toBeNull();
  });
  test('an executable is refused with a readable reason', () =>
    expect(pettyFileProblem('k6.exe', 2)).toBe('รับเฉพาะรูปภาพ (jpg, png, heic, webp) หรือ PDF'));
  test('a file with no extension is refused', () => expect(pettyFileProblem('README', 2)).not.toBeNull());
  test('over 10 MB is refused and the limit is in the message', () =>
    expect(pettyFileProblem('big.jpg', PETTY_MAX_BYTES + 1)).toBe('ไฟล์ใหญ่เกิน 10 MB'));
  test('exactly the limit passes', () => expect(pettyFileProblem('big.jpg', PETTY_MAX_BYTES)).toBeNull());
});

describe('folderIsFull — max ของหมวดใน spec', () => {
  const spec = { attachments: [{ key: 'transfer', max: 3 }, { key: 'other' }] };
  test('below max is not full', () => expect(folderIsFull(spec, 'transfer', 2)).toBe(false));
  test('at max is full', () => expect(folderIsFull(spec, 'transfer', 3)).toBe(true));
  test('a folder with no max never fills', () => expect(folderIsFull(spec, 'other', 99)).toBe(false));
  test('a folder the spec does not list never fills (spec may be stale)', () =>
    expect(folderIsFull(spec, 'weigh_slip', 99)).toBe(false));
  test('no spec at all never fills', () => expect(folderIsFull(null, 'transfer', 99)).toBe(false));
});

describe('pettyKeyBelongsTo — กุญแจ S3 ที่ลบได้ต้องอยู่ใต้ใบนั้น', () => {
  test('a key under the form is accepted', () =>
    expect(pettyKeyBelongsTo('menait-service/LB-B02-2610-023/transfer/a.jpg', 'LB-B02-2610-023')).toBe(true));
  test('another form’s key is not', () =>
    expect(pettyKeyBelongsTo('menait-service/LB-B02-2610-024/transfer/a.jpg', 'LB-B02-2610-023')).toBe(false));
  test('a prefix trick is not', () =>
    expect(pettyKeyBelongsTo('menait-service/LB-B02-2610-0230/x.jpg', 'LB-B02-2610-023')).toBe(false));
  test('the folder itself is not a file', () =>
    expect(pettyKeyBelongsTo('menait-service/LB-B02-2610-023/transfer/', 'LB-B02-2610-023')).toBe(false));
  test('dot segments are not', () =>
    expect(pettyKeyBelongsTo('menait-service/LB-B02-2610-023/../other/x.jpg', 'LB-B02-2610-023')).toBe(false));
});

describe('flow v2 — แนบไฟล์ได้ถึงตอนบัญชีตรวจผ่าน', () => {
  const holderFund = { id: 1, holder_employee_id: '12345' };
  const at = (status: string) => ({ created_by: '55555', fund_id: 1, status }) as never;
  test('while the head reviews the round', () =>
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim: at('CLEAR_PENDING'), fund: holderFund })).toBe(true));
  test('not after accounting passed it', () =>
    expect(canUploadPettyFile({ user: { employee_id: '55555' }, claim: at('REVIEWED'), fund: holderFund })).toBe(false));
});

describe('สลิปโอนของรอบ (/api/uploads3 with a round number)', () => {
  const tre = { employee_id: '610197', is_treasury: true };
  const acc = { employee_id: '660548', is_accounting: true };
  const round = { id: 7, batch_no: 'LB-B02-2610-B7', status: 'VOUCHERED', holder_employee_id: '12345', clear_approved_by: '600100' };
  const ok = { user: tre, round, formId: 'LB-B02-2610-B7', folder: 'pay', roundId: '7' };

  test('treasury may upload into the pay folder of a round at pay', () => expect(roundUploadProblem(ok)).toBeNull());
  test('only the pay folder', () => {
    expect(roundUploadProblem({ ...ok, folder: '' })?.status).toBe(400);
    expect(roundUploadProblem({ ...ok, folder: 'receipt' })?.status).toBe(400);
    expect(roundUploadProblem({ ...ok, folder: '../x' })?.status).toBe(400);
  });
  test('round_id must be a plain number', () => {
    expect(roundUploadProblem({ ...ok, roundId: null })?.status).toBe(400);
    expect(roundUploadProblem({ ...ok, roundId: '7/../../x' })?.status).toBe(400);
    expect(roundUploadProblem({ ...ok, roundId: '' })?.status).toBe(400);
  });
  test('the round must exist and carry the same number (no writing under another round)', () => {
    expect(roundUploadProblem({ ...ok, round: null })?.status).toBe(404);
    expect(roundUploadProblem({ ...ok, formId: 'LB-B02-2610-B8' })?.status).toBe(400);
  });
  test('accounting or anyone else: 403', () => {
    expect(roundUploadProblem({ ...ok, user: acc })?.status).toBe(403);
    expect(roundUploadProblem({ ...ok, user: { employee_id: '12345' } })?.status).toBe(403);
  });
  test('a round not yet at pay: 409', () => {
    expect(roundUploadProblem({ ...ok, round: { ...round, status: 'REVIEWED' } })?.status).toBe(409);
  });

  test('listing: anyone who may see the round', () => {
    const list = { user: acc, round, formId: 'LB-B02-2610-B7', roundId: '7' };
    expect(roundListProblem(list)).toBeNull();
    expect(roundListProblem({ ...list, user: { employee_id: '12345' } })).toBeNull(); // holder
    expect(roundListProblem({ ...list, user: { employee_id: '99999' } })?.status).toBe(403);
    expect(roundListProblem({ ...list, roundId: null })?.status).toBe(400);
    expect(roundListProblem({ ...list, round: null })?.status).toBe(404);
    expect(roundListProblem({ ...list, formId: 'LB-B02-2610-B1' })?.status).toBe(400);
  });
});

describe('canAddTransferSlip — หลักฐานโอนเงิน ใครเห็นใบก็แนบได้ (16/12/2026)', () => {
  const at = (status: string) => ({ status } as never);
  test('viewer adds a transfer slip while the claim waits for the head', () =>
    expect(canAddTransferSlip('transfer', at('PENDING_HEAD'), true)).toBe(true));
  test('only the transfer folder opens', () =>
    expect(canAddTransferSlip('receipt', at('PENDING_HEAD'), true)).toBe(false));
  test('someone who cannot see the claim cannot add', () =>
    expect(canAddTransferSlip('transfer', at('PENDING_APPROVAL'), false)).toBe(false));
  test('closes once accounting has reviewed, and for cancelled claims', () => {
    for (const s of ['REVIEWED', 'CLOSED', 'CANCELLED']) expect(canAddTransferSlip('transfer', at(s), true)).toBe(false);
  });
});
