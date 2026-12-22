import { describe, expect, test } from 'bun:test';
import type { PettyClaim } from '@/app/finance/types-petty';
import { approveDialogHtml, approveFormHtml, runPettyAction, slipPickedText, type PettyActionDeps } from './petty-actions';

const claim = (over: Partial<PettyClaim> = {}): PettyClaim => ({
  id: 1, form_id: 'LB-B02-2610-001', fund_id: 1, expense_type: 'TIRE', expense_date: '2026-10-20',
  period_from: null, period_to: null, driver_employee_id: null, driver_name: null, payee_name: 'ร้านยาง',
  detail: { payee_type: 'บุคคล/ร้านเงินสด' }, amount: 1200, dd_no: null, receipt_no: null, status: 'PENDING_APPROVAL',
  created_by: '680043', approved_by: null, approved_at: null, transfer_date: null, review_remark: null, return_reason: null,
  reviewed_by: null, reviewed_at: null, submitted_to_acc_at: null, dup_override_reason: null, batch_id: null,
  items: [{ event_date: '2026-10-20', qty: 1, rate: 1200, amount: 1200, driver_role: 'พจส.' }], ...over,
});

describe('approveDialogHtml — กล่องยืนยันอนุมัติจ่ายแบบ Advance + ตัวเลขของเงินสดย่อย', () => {
  test('starts with the form line like Advance ("ฟอร์ม …")', () => {
    const html = approveDialogHtml(claim(), { available: 25660 });
    expect(html.indexOf('ฟอร์ม LB-B02-2610-001')).toBeGreaterThan(-1);
    expect(html.indexOf('ฟอร์ม LB-B02-2610-001')).toBeLessThan(html.indexOf('ยอดคงเหลือของคุณ'));
  });
  test('a claim already paid shows only the difference and is not deducted twice', () => {
    const c = claim({ amount: 1800, approved_at: '2026-12-01T03:00:00Z' });
    const more = approveDialogHtml(c, { available: 5000 }, null, 1640);
    expect(more).toContain('จ่ายเพิ่มเฉพาะส่วนต่าง 160.00 บาท');
    expect(more).not.toContain('ยอดที่ต้องโอนจริง');
    expect(more).not.toContain('3,200.00');
    expect(approveDialogHtml(c, null, null, 2000)).toContain('รับเงินคืน 200.00 บาท');
    expect(approveDialogHtml(c, null, null, 'unknown')).toContain('ห้ามโอนเต็มยอดซ้ำ');
  });
  test('keeps balance, after-approval balance and the real transfer amount', () => {
    const html = approveDialogHtml(claim(), { available: 25660 });
    expect(html).toContain('ยอดคงเหลือของคุณ');
    expect(html).toContain('25,660.00');
    expect(html).toContain('หลังอนุมัติใบนี้');
    expect(html).toContain('24,460.00');
    expect(html).toContain('ยอดที่ต้องโอนจริง');
  });
  test('says when the balance could not be loaded', () => {
    expect(approveDialogHtml(claim(), null)).toContain('โหลดยอดคงเหลือไม่ได้');
  });
  test('shows the debt-acknowledgment number when a row is พจร.', () => {
    const c = claim({ items: [{ event_date: '2026-10-20', qty: 1, rate: 1200, amount: 1200, driver_role: 'พจร.' }] });
    expect(approveDialogHtml(c, { available: 5000 }, 'DA-001')).toContain('ใบรับสภาพหนี้เลขที่ DA-001');
    expect(approveDialogHtml(claim(), { available: 5000 })).not.toContain('ใบรับสภาพหนี้');
  });
  test('พจร. without a number: says it goes in after paying, not "เลขที่ -"', () => {
    const c = claim({ items: [{ event_date: '2026-10-20', qty: 1, rate: 1200, amount: 1200, driver_role: 'พจร.' }] });
    const html = approveDialogHtml(c, { available: 5000 });
    expect(html).toContain('ใส่เลขรับสภาพหนี้หลังโอนเงินได้');
    expect(html).not.toContain('เลขที่ -');
  });
  test('uses the number already on the claim when none is passed', () => {
    const c = claim({ debt_doc_no: 'DA-009', items: [{ event_date: '2026-10-20', qty: 1, rate: 1200, amount: 1200, driver_role: 'พจร.' }] });
    expect(approveDialogHtml(c, null)).toContain('ใบรับสภาพหนี้เลขที่ DA-009');
  });
  test('escapes the form id', () => {
    expect(approveDialogHtml(claim({ form_id: '<b>x</b>' }), null)).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

type Opts = Record<string, unknown>;
/** ตัวปลอมของ SweetAlert/API — จดทุกกล่องที่เปิดและทุกคำสั่งที่ยิง */
function fakeDeps(answers: { isConfirmed?: boolean; value?: string }[]) {
  const dialogs: Opts[] = [];
  const posts: { formId: string; action: string; body: Record<string, unknown> }[] = [];
  const deps: PettyActionDeps = {
    confirm: async (o: Opts) => { dialogs.push(o); return answers.shift() ?? { isConfirmed: false }; },
    alert: async (o: Opts) => { dialogs.push({ alert: true, ...o }); },
    post: async (formId, action, body = {}) => { posts.push({ formId, action, body }); return {} as PettyClaim; },
    countAttachments: async () => ({ transfer: 1 }),
    getBalance: async () => ({ fund_id: 1, holder_employee_id: '1', advance_outstanding: 0, petty_committed: 0, available: 5000, fund_limit: null }),
  };
  return { deps, dialogs, posts };
}
const PJR_ITEMS = [{ event_date: '2026-10-20', qty: 1, rate: 1200, amount: 1200, driver_role: 'พจร.' }];

describe('runPettyAction approve — ไม่ถามเลขรับสภาพหนี้แล้ว (ใส่หลังโอนเงิน)', () => {
  test('พจร. claim without a number: only the pay-date confirm opens, and approve goes through', async () => {
    const { deps, dialogs, posts } = fakeDeps([{ isConfirmed: true, value: '2026-10-29' }]);
    expect(await runPettyAction(claim({ items: PJR_ITEMS }), 'approve', {}, deps)).toBe(true);
    expect(dialogs).toHaveLength(1);
    // วันที่จ่ายกับสลิปโอนอยู่ในกล่องเดียวกับปุ่มยืนยัน (ขั้นเดียว)
    expect(String(dialogs[0].html)).toContain('วันที่จ่ายเงิน');
    expect(String(dialogs[0].html)).toContain('สลิปโอนเงิน');
    expect(typeof dialogs[0].preConfirm).toBe('function');
    expect(JSON.stringify(dialogs)).not.toContain('กรอกเลขที่ใบรับสภาพหนี้');
    expect(posts).toHaveLength(1);
    expect(posts[0].action).toBe('approve');
    expect(posts[0].body.transfer_date).toBe('2026-10-29');
    expect('debt_doc_no' in posts[0].body).toBe(false);
  });
  test('cancel on the pay-date confirm = nothing sent', async () => {
    const { deps, posts } = fakeDeps([{ isConfirmed: false }]);
    expect(await runPettyAction(claim({ items: PJR_ITEMS }), 'approve', {}, deps)).toBe(false);
    expect(posts).toHaveLength(0);
  });
  test('สลิปที่เลือกในกล่องถูกอัปโหลดก่อน แล้วค่อยยิง approve ด้วยจำนวนไฟล์ที่นับใหม่', async () => {
    const file = new File(['x'], 'slip.png', { type: 'image/png' });
    const { deps, posts } = fakeDeps([{ isConfirmed: true, value: { transfer_date: '2026-11-05', files: [file] } as never }]);
    const uploads: { formId: string; folder: string; n: number }[] = [];
    let counted = 0;
    deps.countAttachments = async () => { counted += 1; return { transfer: counted > 1 ? 1 : 0 }; };
    deps.upload = async (formId, folder, files) => { uploads.push({ formId, folder, n: files.length }); return []; };
    expect(await runPettyAction(claim({ form_id: 'LB-B02-2611-221' }), 'approve', {}, deps)).toBe(true);
    expect(uploads).toEqual([{ formId: 'LB-B02-2611-221', folder: 'transfer', n: 1 }]);
    expect(posts[0].body.transfer_date).toBe('2026-11-05');
    expect(posts[0].body.attachments).toEqual({ transfer: 1 });
  });
  test('อัปโหลดสลิปไม่สำเร็จ = แจ้งและไม่อนุมัติ', async () => {
    const file = new File(['x'], 'slip.png', { type: 'image/png' });
    const { deps, posts, dialogs } = fakeDeps([{ isConfirmed: true, value: { transfer_date: '2026-11-05', files: [file] } as never }]);
    deps.upload = async () => ['slip.png'];
    expect(await runPettyAction(claim(), 'approve', {}, deps)).toBe(false);
    expect(posts).toHaveLength(0);
    expect(JSON.stringify(dialogs)).toContain('แนบสลิปไม่สำเร็จ');
  });
});

describe('approveFormHtml — ฟอร์มวันที่จ่าย + สลิปในกล่องเดียว', () => {
  test('ยังไม่มีสลิป: ช่องสลิปบังคับ · มีแล้ว: บอกจำนวนและไม่บังคับ', () => {
    const ids = { date: 'd1', file: 'f1' };
    const none = approveFormHtml(ids, 0);
    expect(none).toContain('id="f1"');
    expect(none).toContain('โอนเงินแล้วแนบสลิปตรงนี้');
    expect(none).toContain('color:#be123c">*');
    const some = approveFormHtml(ids, 2);
    expect(some).toContain('แนบไว้แล้ว 2 ไฟล์');
    expect(some).not.toContain('color:#be123c">*');
  });
  test('จ่ายเงินสด: ไม่มีดอกจัน บอกว่าไม่ต้องแนบสลิป', () => {
    const html = approveFormHtml({ date: 'd1', file: 'f1' }, 0, true);
    expect(html).not.toContain('color:#be123c">*');
    expect(html).toContain('หลักฐานการจ่าย (ไม่บังคับ)');
    expect(html).toContain('ใบนี้จ่ายเงินสด ไม่ต้องแนบสลิป');
  });
  test('ปุ่มแนบเป็นกล่องใหญ่ที่ผูกกับ input ตัวจริง ไม่ใช่ปุ่มเลือกไฟล์ของเบราว์เซอร์', () => {
    const html = approveFormHtml({ date: 'd1', file: 'f1' }, 0);
    expect(html).toContain('<label for="f1" id="f1-box"');
    expect(html).toContain('กดเพื่อแนบสลิปโอนเงิน');
    expect(html).toMatch(/id="f1" type="file"[^>]*opacity:0/);
  });
  test('slipPickedText บอกจำนวนและชื่อไฟล์ที่เลือก', () => {
    expect(slipPickedText(['a.jpg', 'b.pdf'])).toEqual({ title: 'เลือกแล้ว 2 ไฟล์ · กดเพื่อเปลี่ยน', names: 'a.jpg, b.pdf' });
    expect(slipPickedText([]).title).toBe('กดเพื่อแนบสลิปโอนเงิน');
  });
});

describe('runPettyAction debt-doc — เจ้าของเงินสดใส่/แก้เลขรับสภาพหนี้หลังโอน', () => {
  const approved = (over: Partial<PettyClaim> = {}) => claim({ status: 'APPROVED', items: PJR_ITEMS, ...over });
  test('empty: "ใส่เลขรับสภาพหนี้" dialog, max 50, posts the trimmed number to debt-doc', async () => {
    const { deps, dialogs, posts } = fakeDeps([{ isConfirmed: true, value: '  DA-2610-001 ' }]);
    expect(await runPettyAction(approved(), 'debt-doc', {}, deps)).toBe(true);
    expect(dialogs[0].title).toBe('ใส่เลขรับสภาพหนี้');
    expect(dialogs[0].input).toBe('text');
    expect(dialogs[0].inputAttributes).toEqual({ maxlength: '50' });
    expect(dialogs[0].inputValue).toBe('');
    const validate = dialogs[0].inputValidator as (v: string) => string | null;
    expect(validate('')).toBe('กรุณากรอกเลขรับสภาพหนี้');
    expect(validate('DA-1')).toBeNull();
    expect(posts).toEqual([{ formId: 'LB-B02-2610-001', action: 'debt-doc', body: { debt_doc_no: 'DA-2610-001' } }]);
  });
  test('already set: "แก้เลขรับสภาพหนี้" with the old number filled in', async () => {
    const { deps, dialogs } = fakeDeps([{ isConfirmed: true, value: 'DA-2610-002' }]);
    await runPettyAction(approved({ debt_doc_no: 'DA-2610-001' }), 'debt-doc', {}, deps);
    expect(dialogs[0].title).toBe('แก้เลขรับสภาพหนี้');
    expect(dialogs[0].inputValue).toBe('DA-2610-001');
  });
  test('cancel = nothing sent', async () => {
    const { deps, posts } = fakeDeps([{ isConfirmed: false }]);
    expect(await runPettyAction(approved(), 'debt-doc', {}, deps)).toBe(false);
    expect(posts).toHaveLength(0);
  });
});

describe('runPettyAction head-approve — หัวหน้าอนุมัติใบก่อนโอน (flow v3 30/10/2026)', () => {
  const waiting = (over: Partial<PettyClaim> = {}) => claim({ status: 'PENDING_HEAD', created_by_name: 'กฤตบุญ ลายเงิน', ...over });
  test('one confirm with who/amount, then posts head-approve with no extra fields', async () => {
    const { deps, dialogs, posts } = fakeDeps([{ isConfirmed: true }]);
    expect(await runPettyAction(waiting(), 'head-approve', {}, deps)).toBe(true);
    expect(dialogs).toHaveLength(1);
    expect(String(dialogs[0].title)).toContain('อนุมัติ');
    expect(String(dialogs[0].html)).toContain('กฤตบุญ ลายเงิน');
    expect(String(dialogs[0].html)).toContain('1,200.00');
    expect(String(dialogs[0].html)).toContain('เจ้าของเงินสด');
    expect(posts).toEqual([{ formId: 'LB-B02-2610-001', action: 'head-approve', body: {} }]);
  });
  test('cancel = nothing sent', async () => {
    const { deps, posts } = fakeDeps([{ isConfirmed: false }]);
    expect(await runPettyAction(waiting(), 'head-approve', {}, deps)).toBe(false);
    expect(posts).toHaveLength(0);
  });
});

describe('runPettyAction cancel — แจ้งบัญชีเมื่อใบถึงบัญชีแล้ว (22/12/2026)', () => {
  test('posts the reason and hands the BE reply (alert_text) to onDone', async () => {
    const { deps, posts } = fakeDeps([{ isConfirmed: true, value: 'เปิดใบซ้ำ' }]);
    deps.post = async (formId, action, body = {}) => {
      posts.push({ formId, action, body });
      return { alert_text: 'แจ้งยกเลิกใบเงินสดย่อย' } as PettyClaim;
    };
    let got: string | null | undefined;
    const ok = await runPettyAction(claim({ status: 'SENT_BACK' }), 'cancel', { onDone: c => { got = c.alert_text; } }, deps);
    expect(ok).toBe(true);
    expect(posts).toEqual([{ formId: 'LB-B02-2610-001', action: 'cancel', body: { reason: 'เปิดใบซ้ำ' } }]);
    expect(got).toBe('แจ้งยกเลิกใบเงินสดย่อย');
  });
  test('no reason confirmed = nothing sent, onDone not called', async () => {
    const { deps, posts } = fakeDeps([{ isConfirmed: false }]);
    let called = false;
    expect(await runPettyAction(claim({ status: 'SENT_BACK' }), 'cancel', { onDone: () => { called = true; } }, deps)).toBe(false);
    expect(posts).toHaveLength(0);
    expect(called).toBe(false);
  });
});

describe('ใบที่จ่ายเงินแล้ว: ตีกลับผู้ขอเบิก / ยกเลิก (22/12/2026)', () => {
  const paidAt = '2026-12-20T03:00:00Z';
  test('return from รอส่งเคลียร์ says the money is already paid; a waiting claim does not', async () => {
    const { deps, dialogs, posts } = fakeDeps([{ isConfirmed: true, value: 'บิลไม่ครบ' }, { isConfirmed: false }]);
    expect(await runPettyAction(claim({ status: 'APPROVED', approved_at: paidAt }), 'return', {}, deps)).toBe(true);
    expect(posts).toEqual([{ formId: 'LB-B02-2610-001', action: 'return', body: { reason: 'บิลไม่ครบ' } }]);
    await runPettyAction(claim(), 'return', {}, deps);
    expect(dialogs.map(d => String(d.text).includes('จ่ายเงินไปแล้ว'))).toEqual([true, false]);
  });
  test('cancel warns that the money must be handed back only when it was paid', async () => {
    const { deps, dialogs } = fakeDeps([{ isConfirmed: false }, { isConfirmed: false }]);
    await runPettyAction(claim({ status: 'RETURNED', approved_at: paidAt }), 'cancel', {}, deps);
    await runPettyAction(claim({ status: 'RETURNED' }), 'cancel', {}, deps);
    expect(dialogs.map(d => String(d.text).includes('ต้องคืนเงินให้เจ้าของเงินสด'))).toEqual([true, false]);
  });
});
