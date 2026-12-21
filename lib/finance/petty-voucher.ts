import type { PettyClaim, PettyFund, PettySpec, PettySpecField } from '@/app/finance/types-petty';
import { bahtText } from '@/lib/finance/bahtText';
import { groupForPrint } from '@/lib/finance/petty-print';
import { claimItemRows } from '@/lib/finance/petty-item-extra';
import {
  bangkokDate, checkboxes, docHead, field, PETTY_DOC_CSS, sec, signBlock, thaiDate, totalBox,
} from '@/lib/finance/petty-doc';
import { claimCostCenterLine } from '@/lib/finance/petty-cost-centers';
import { claimExpenseCode, expenseCodeLabel } from '@/lib/finance/petty-expense-code';
import { fundPlaceWithHolder } from '@/lib/finance/petty-fund-label';
import { formatThaiId, payeeBankText, PAYEE_ID_CARD_KEY, type PayeeBank } from '@/lib/finance/petty-payee';
import { documentControlFooter, esc, money, printedNow, wrapDocument, wrapSegments, type ESign } from '@/lib/finance/printShared';

/** เลขบัตรประชาชนผู้รับเงิน (ค่าซ่อมฉุกเฉินจ่ายบุคคล 14/12/2026) · ไม่มี = ไม่พิมพ์บรรทัดนี้ */
function payeeIdField(claim: { detail?: unknown }): string {
  const raw = (claim.detail as Record<string, unknown> | null | undefined)?.[PAYEE_ID_CARD_KEY];
  return raw ? field('เลขบัตรประชาชนผู้รับเงิน', formatThaiId(String(raw))) : '';
}

export const COMPANY = 'บริษัท มีนาทรานสปอร์ต จำกัด (มหาชน)';

export type VoucherOpts = {
  claim: PettyClaim;
  fund: PettyFund;
  typeName: string;
  payeePosition?: string | null;
  /** หน่วยนับบนใบ (คัน/เส้น/เที่ยว) จาก spec.print.unit — ไม่ใช่หน่วย SKU */
  unit?: string;
  /** โลโก้บริษัท (origin + /mena.png) แบบเดียวกับใบ Advance */
  logoUrl?: string | null;
};

/** ที่อยู่สาขาที่พิมพ์บนใบรับรองแทนใบเสร็จ (จากต้นฉบับ) — สาขาอื่นเติมเมื่อได้เอกสาร */
const BRANCH_ADDRESS: Record<string, { address: string; taxId: string }> = {
  '03': { address: 'เลขที่ 1 ซอยแฮปปี้เพลส 16 แขวงคลองสามประเวศ เขตลาดกระบัง จังหวัดกรุงเทพมหานคร 10520', taxId: '0107563000207' },
};
const DEPARTMENTS = ['จัดส่ง', 'ยานยนต์', 'จป.', 'HR', 'บัญชี', 'จัดซื้อ', 'เชื้อเพลิง'];

/** "ทะเบียน 72-8179 (6604)" อย่างที่ใบยางจริงเขียน · หลายคันแสดงเบอร์รถเรียงกัน */
/** "ชื่อ · ธนาคาร เลขบัญชี" บนใบสำคัญจ่าย — ใบเก่าที่ไม่มีบัญชีก็ยังเป็นแค่ชื่อ */
function payeeLine(claim: PettyClaim): string {
  const bank = payeeBankText(claim.detail as PayeeBank | undefined);
  return bank ? `${claim.payee_name ?? ''} · ${bank}` : (claim.payee_name ?? '');
}

function truckRemark(items: PettyClaim['items']): string {
  const trucks = items.filter(i => i.truck_code || i.truck_plate);
  if (trucks.length === 1) {
    const t = trucks[0];
    return t.truck_plate && t.truck_code ? `ทะเบียน ${t.truck_plate} (${t.truck_code})` : (t.truck_plate ?? t.truck_code ?? '');
  }
  return trucks.map(t => t.truck_code ?? t.truck_plate ?? '').join(', ');
}

const approverName = (claim: PettyClaim) => claim.approved_by_name ?? claim.approved_by ?? '';
const headName = (claim: PettyClaim) => claim.head_approved_by_name ?? claim.head_approved_by ?? '';
const clerkName = (claim: PettyClaim) => claim.created_by_name ?? claim.created_by;

function requesterEsign(claim: PettyClaim): ESign | null {
  return claim.created_at ? { name: clerkName(claim), timestamp: claim.created_at, ref: claim.form_id } : null;
}

/** หัวหน้าแผนกอนุมัติใบก่อนโอน (flow v3) — ใบเก่าไม่มีขั้นนี้ ช่องว่าง */
function headEsign(claim: PettyClaim): ESign | null {
  return claim.head_approved_by && claim.head_approved_at
    ? { name: headName(claim), timestamp: claim.head_approved_at, ref: claim.form_id } : null;
}

function approverEsign(claim: PettyClaim): ESign | null {
  return claim.approved_by && claim.approved_at
    ? { name: approverName(claim), timestamp: claim.approved_at, ref: claim.form_id } : null;
}

function footer(claim: PettyClaim, docName: string): string {
  return documentControlFooter({
    ref: claim.form_id,
    name: docName,
    owner: claim.payee_name ?? 'ฝ่ายบัญชีและการเงิน',
    approvedBy: approverName(claim),
    // วันที่รูปแบบเดียวกับทั้งใบ (dd/mm/yyyy) — เดิมเป็น 2026-11-16 (16/11/2026)
    approvedDate: claim.approved_at ? thaiDate(bangkokDate(claim.approved_at)) : '',
    printed: printedNow(),
  });
}

function periodText(claim: PettyClaim): string {
  const from = thaiDate(claim.period_from ?? claim.expense_date);
  const to = thaiDate(claim.period_to ?? claim.expense_date);
  return from === to ? from : `${from} – ${to}`;
}

/** วันที่หัวใบ = วันที่โอนเงินจริง (ผู้ใช้สั่ง 7/11/2026 "PDF ยึดตามวันที่จ่าย") · ยังไม่โอน = วันที่อนุมัติ/วันที่ขอเบิก */
/** หัก ณ ที่จ่ายที่ผู้เบิกระบุ + ยอดจ่ายสุทธิ (ข้อ 12) — ไม่หัก = ไม่พิมพ์ */
function whtLines(claim: PettyClaim, total: number): string {
  const wht = Number(claim.wht_amount ?? 0);
  if (!(wht > 0)) return '';
  return field('หัก ณ ที่จ่าย', `${money(wht)} บาท`) + field('ยอดจ่ายสุทธิ', `${money(total - wht)} บาท`);
}

function voucherDate(claim: PettyClaim): string {
  if (claim.transfer_date) return thaiDate(claim.transfer_date);
  return thaiDate(claim.approved_at ? bangkokDate(claim.approved_at) : claim.expense_date);
}

/** วันที่ขอเบิก (วันเปิดใบ) อยู่ใต้ Ref เพื่ออ้างอิงคู่กับวันที่จ่าย */
function requestedDate(claim: PettyClaim): string {
  return thaiDate(claim.created_at ? bangkokDate(claim.created_at) : claim.expense_date);
}

/** ใบสำคัญจ่ายเงินสดย่อย — ช่องและลำดับตามฟอร์มกระดาษของบริษัท โครงและสไตล์เดียวกับใบ Advance */
/** เนื้อใบหนึ่งใบ (ยังไม่ห่อเป็นเอกสาร) — ห่อเดี่ยวด้วย singleDoc หรือรวมหลายใบด้วย pettyPrintSetHtml */
export type PettyDocPart = { title: string; body: string; footerHtml: string };

function singleDoc(part: PettyDocPart): string {
  return wrapDocument({ title: part.title, body: part.body, extraCss: PETTY_DOC_CSS, fontCss: true, footerHtml: part.footerHtml });
}

/** หลายใบในการพิมพ์ครั้งเดียว ใบละหน้าใหม่ แต่ละใบมี Document Control ของตัวเอง
 *  บัญชีพิมพ์ใบสำคัญจ่าย + ใบสรุปรายการให้ทุกฝ่ายพร้อมกันแบบ Advance (ฝางขอ 2/12/2026) */
export function pettyPrintSetHtml(parts: PettyDocPart[]): string {
  return wrapSegments({
    title: parts[0]?.title ?? '',
    segments: parts.map(p => ({ body: p.body, footerHtml: p.footerHtml, className: 'fill' })),
    footerHtml: parts[0]?.footerHtml ?? '',
    extraCss: PETTY_DOC_CSS + PETTY_SET_CSS, fontCss: true,
  });
}

/* ในชุดพิมพ์ Document Control อยู่ใน tfoot ของแต่ละใบ ไม่ใช่ fixed ท้ายหน้า · ความสูงเท่าใบเดี่ยว ลงนามยังชิดล่าง */
const PETTY_SET_CSS = `
.seg.fill > tbody > tr > td > .doc-part { min-height: 247mm; }
`;

/** ไฟล์แนบทุกขั้นตอนอย่างเดียว (เมนู "ไฟล์แนบทุกขั้นตอน" 2/12/2026) · ไม่มีไฟล์ = หน้าบอกว่ายังไม่มี */
export function pettyAttachmentsHtml(claim: PettyClaim, attachmentsHtml: string): string {
  const body = attachmentsHtml.replace('<section class="att">', '<section class="att" style="break-before:auto">')
    || `<section class="att" style="break-before:auto"><div class="att-title">เอกสารแนบ <small>Attachments</small></div><p>ใบ ${esc(claim.form_id)} ยังไม่มีไฟล์แนบ</p></section>`;
  return singleDoc({ title: `${claim.form_id} — ไฟล์แนบ`, body, footerHtml: footer(claim, 'Attachments (PC)') });
}

export function pettyVoucherHtml(opts: VoucherOpts): string {
  return singleDoc(pettyVoucherPart(opts));
}

export function pettyVoucherPart(opts: VoucherOpts): PettyDocPart {
  const { claim, fund, typeName } = opts;
  const groups = groupForPrint(claim.items, typeName, { unit: opts.unit });
  const total = groups.reduce((s, g) => s + g.total, 0);
  const singleTruck = claim.items.filter(i => i.truck_code || i.truck_plate).length === 1;

  const rows = groups.map((g, i) => {
    const remark = singleTruck ? truckRemark(claim.items) : g.truckCodes.join(', ');
    return `<tr><td class="c">${i + 1}</td><td>${esc(g.label)}</td><td class="c">${g.count} ${esc(g.unit)}</td>` +
      `<td class="a">${money(g.total)}</td><td>${esc(remark)}</td></tr>`;
  });
  // ฟอร์มกระดาษมี 6 บรรทัดเสมอ — เติมแถวว่างให้ช่องเซ็นอยู่ที่เดิม
  for (let i = rows.length; i < 6; i += 1) rows.push(`<tr><td class="c">${i + 1}</td><td>&nbsp;</td><td></td><td class="a"></td><td></td></tr>`);

  const body = `<section class="doc-part">
${docHead({ title: 'ใบสำคัญจ่ายเงินสดย่อย', english: '(Petty Cash Voucher)', logoUrl: opts.logoUrl,
    meta: [['เลขที่', claim.form_id], ['วันที่', voucherDate(claim)], ['วันที่ขอเบิก', requestedDate(claim)],
      ['เลขรอบเคลียร์', claim.batch_no || '-']] })}
<p class="t2" style="margin-top:4px">${esc(COMPANY)}</p>

${sec(1, 'ข้อมูลการจ่าย', 'Payment')}
<div class="grid">${field('จ่ายให้', payeeLine(claim))}${payeeIdField(claim)}${field('วงเงินสดย่อย', fundPlaceWithHolder(fund))}
${field('รหัสค่าใช้จ่ายของผู้เบิก (บัญชี)', claimCostCenterLine(claim, fund))}${field('ประเภทการเบิก', typeName)}
${field('รหัสใบสำคัญจ่าย', expenseCodeLabel(claimExpenseCode(claim)))}${field('เลขที่ใบรับสินค้า (DD)', claim.dd_no)}
${claim.items.some(i => i.truck_code || i.truck_plate) ? field('ฟลีท', claimFleets(claim) || '-') : ''}</div>

${sec(2, 'รายการ', 'Items')}
<table class="items"><thead><tr><th class="c" style="width:9mm">ลำดับ</th><th>รายการ</th>
<th class="c" style="width:22mm">จำนวน (หน่วย)</th><th class="a" style="width:24mm">จำนวนเงิน</th><th style="width:34mm">หมายเหตุ</th></tr></thead>
<tbody>${rows.join('')}</tbody></table>
<div class="sum"><div class="dates">${field('วันที่โอน', thaiDate(claim.transfer_date))}
${field('ช่วงวันที่ค่าใช้จ่าย', periodText(claim))}${field('หมายเหตุ', claim.dup_override_reason ?? '')}
${whtLines(claim, total)}</div>
${totalBox('รวมทั้งสิ้น', money(total), bahtText(total))}</div>

${signBlock(3, 'ลงนามและอนุมัติ', 'Signatures', [
    { title: 'ผู้ขอเบิก', name: clerkName(claim), esign: requesterEsign(claim) },
    // หัวหน้าของผู้ขอเบิกอนุมัติก่อนโอน — ช่องหัวหน้าแผนกของฟอร์มกระดาษ (flow v3 ผู้ใช้สั่ง 30/10/2026)
    { title: 'หัวหน้าแผนก', name: headName(claim), esign: headEsign(claim) },
    // เจ้าของเงินสดอนุมัติและโอนเงินเองในขั้นเดียว — รวมเป็นช่องเดียว (ผู้ใช้สั่ง 29/10/2026)
    { title: 'ผู้อนุมัติและผู้โอนเงิน', name: approverName(claim) || (fund.holder_name ?? fund.holder_employee_id), esign: approverEsign(claim) },
    { title: 'ผู้รับเงิน', name: claim.payee_name,
      received: claim.transfer_date ? { date: claim.transfer_date, ref: claim.form_id } : null },
  ])}
</section>`;

  return {
    title: `${claim.form_id} — ใบสำคัญจ่ายเงินสดย่อย`,
    body, footerHtml: footer(claim, 'Petty Cash Voucher (PC)'),
  };
}

/** ใบรับรองแทนใบเสร็จรับเงิน — ตามต้นฉบับ: หัวบริษัท+สาขา+ที่อยู่+เลขผู้เสียภาษี · ตาราง 4 คอลัมน์ · คำรับรองครอบช่วงวัน */
export function receiptSubstituteHtml(opts: VoucherOpts): string {
  const { claim, fund, typeName } = opts;
  const groups = groupForPrint(claim.items, typeName, { unit: opts.unit });
  const total = groups.reduce((s, g) => s + g.total, 0);
  const from = thaiDate(claim.period_from ?? claim.expense_date);
  const to = thaiDate(claim.period_to ?? claim.expense_date);
  const branchNo = fund.branch_code.padStart(5, '0');
  const addr = BRANCH_ADDRESS[fund.branch_code];
  const singleTruck = claim.items.filter(i => i.truck_code || i.truck_plate).length === 1;

  // รายละเอียดรายจ่ายเขียนจำนวนไว้ในบรรทัด: "ค่าชั่งน้ำหนัก 100 บาท 12 คัน"
  const rows = groups.map(g => {
    const detail = g.label.includes(' = ') ? g.label.replace(/ = (\d+) (\S+).*$/, ' $1 $2') : g.label;
    const remark = singleTruck ? truckRemark(claim.items) : g.truckCodes.join(', ');
    return `<tr><td class="c">${esc(voucherDate(claim))}</td><td>${esc(detail)}</td><td class="a">${money(g.total)}</td><td>${esc(remark)}</td></tr>`;
  });
  for (let i = rows.length; i < 8; i += 1) rows.push('<tr><td>&nbsp;</td><td></td><td class="a"></td><td></td></tr>');

  const body = `<section class="doc-part">
${docHead({ title: 'ใบรับรองแทนใบเสร็จรับเงิน', english: '(Receipt Substitute)', logoUrl: opts.logoUrl,
    meta: [['วันที่', voucherDate(claim)]] })}
<p class="t2" style="margin-top:4px">${esc(COMPANY)} (สาขา${esc(branchNo)})<br>${esc(addr?.address ?? '')}${addr ? ` · เลขประจำตัวผู้เสียภาษี ${esc(addr.taxId)}` : ''}</p>

${sec(1, 'รายละเอียดรายจ่าย', 'Expenses')}
<table class="items"><thead><tr><th class="c" style="width:24mm">วัน เดือน ปี</th><th>รายละเอียดรายจ่าย</th>
<th class="a" style="width:26mm">จำนวนเงิน</th><th style="width:40mm">หมายเหตุ</th></tr></thead>
<tbody>${rows.join('')}</tbody></table>
<div class="sum"><div class="dates">${field('ข้าพเจ้า', claim.payee_name)}${payeeIdField(claim)}${field('ตำแหน่ง', opts.payeePosition)}</div>
${totalBox('รวมทั้งสิ้น', money(total), bahtText(total))}</div>

${sec(2, 'คำรับรอง', 'Declaration')}
<ol class="clauses"><li>ขอรับรองว่า รายจ่ายข้างต้นนี้ไม่อาจเรียกเก็บใบเสร็จรับเงินจากผู้รับได้ และข้าพเจ้าได้จ่ายไปในงานของทางบริษัทฯโดยแท้ ตั้งแต่วันที่ ${esc(from)} ถึงวันที่ ${esc(to)}</li></ol>

${signBlock(3, 'ลงชื่อ', 'Signatures', [
    // ตราเวลาผู้ขอเบิกกับหัวหน้าเหมือนใบสำคัญจ่าย (UAT 26/11/2026 "ขอแล้ว หัวหน้าอนุมัติแล้ว ไม่มีไทม์สแตมป์")
    { title: 'ผู้ขอเบิก', name: clerkName(claim), esign: requesterEsign(claim) },
    { title: 'หัวหน้าแผนก', name: headName(claim), esign: headEsign(claim) },
    { title: 'ผู้อนุมัติ', name: approverName(claim), esign: approverEsign(claim) },
    { title: 'ผู้เบิกจ่าย', name: claim.payee_name },
  ])}
</section>`;

  return wrapDocument({
    title: `${claim.form_id} — ใบรับรองแทนใบเสร็จรับเงิน`,
    body, extraCss: PETTY_DOC_CSS, fontCss: true,
    footerHtml: footer(claim, 'Receipt Substitute (PC)'),
  });
}

/** แบบฟอร์มขอใช้บริการเดินทาง (เอกสารประกอบ 1) — พิมพ์จากข้อมูลที่กรอกในใบค่าเดินทาง
 *  ผู้ขอเบิกพิมพ์เองหลังหัวหน้าอนุมัติ: ตราเวลาผู้ขอเบิก + หัวหน้าขึ้นบนใบ (ผู้ใช้สั่ง 1/12/2026)
 *  ชื่อเดิม "แกร็บแท็กซี่" เปลี่ยนเพราะบริการมี รถตู้ วินมอเตอร์ไซค์ รถเมล์ ค่าเชื้อเพลิง+สึกหรอ ด้วย */
export const TRAVEL_FORM_TITLE = 'แบบฟอร์มขอใช้บริการเดินทาง';

/** หัวหน้าที่อนุมัติใบนี้ · ใบที่ข้ามขั้นหัวหน้า (เจ้าของเงินสดอยู่ในสายและระดับถึง) ใช้เจ้าของเงินสดที่อนุมัติจ่ายแทน */
function travelApprover(claim: PettyClaim): { name: string; esign: ESign | null } {
  if (claim.head_approved_by) return { name: headName(claim), esign: headEsign(claim) };
  return { name: approverName(claim), esign: approverEsign(claim) };
}
export function travelRequestFormHtml(opts: VoucherOpts): string {
  const { claim, typeName } = opts;
  const d = (claim.detail ?? {}) as Record<string, unknown>;
  const str = (k: string) => (d[k] === undefined || d[k] === null ? '' : String(d[k]));
  // หนึ่งแถวต่อเที่ยว (กรอกหลายแถวได้ 8/12/2026) · ใบเก่ายืมเส้นทาง/บริการ/เที่ยวจากหัวใบ
  const rows = claimItemRows(claim);
  const cell = (row: Record<string, unknown>, k: string) => esc(String(row[k] ?? '').trim() || '-');
  const tripRows = rows.map((row, i) => `<tr><td class="c">${i + 1}</td><td class="c">${esc(thaiDate(String(row.event_date ?? '')))}</td>` +
    `<td>${cell(row, 'leg')}</td><td>${cell(row, 'service')}</td><td class="nw">${cell(row, 'ref_no')}</td>` +
    `<td>${cell(row, 'route_from')}</td><td>${cell(row, 'route_to')}</td><td>${cell(row, 'reason')}</td>` +
    `<td class="a">${money(Number(row.amount ?? 0))}</td></tr>`).join('');
  // แผนกผู้ขออยู่ต่อแถว (Bew 8/12/2026) — ติ๊กทุกแผนกที่มีในใบ · ใบเก่ายืมจากหัวใบผ่าน claimItemRows
  const picked = new Set([...rows.map(r => String(r.dept ?? '').trim()), str('dept')].filter(Boolean));
  const depts = DEPARTMENTS.map(x => `<span class="cbi"><span class="cb${picked.has(x) ? ' checked' : ''}"></span>${esc(x)}</span>`).join('');

  const body = `<section class="doc-part">
${docHead({ title: TRAVEL_FORM_TITLE, english: 'เอกสารประกอบ 1', logoUrl: opts.logoUrl,
    meta: [['เลขที่ใบเบิก', claim.form_id], ['วันที่', periodText(claim)]] })}

${sec(1, 'ผู้ขอใช้', 'Requester')}
<div class="grid">${field('ผู้ใช้', claim.payee_name)}${field('ช่วงวันที่', periodText(claim))}
${field('ประเภทการเบิก', typeName)}${field('ค่าโดยสารรวม (บาท)', money(Number(claim.amount)))}</div>
<div class="cbs"><span class="lbl">แผนก</span>${depts}</div>

${sec(2, 'เที่ยวเดินทาง', 'Trips')}
<table class="items dense"><thead><tr><th class="c" style="width:7mm">#</th><th class="c" style="width:20mm">วันที่</th><th style="width:18mm">เที่ยว</th>
<th style="width:20mm">บริการ</th><th style="width:24mm">รหัส</th><th>จาก</th><th>ไป</th><th>เหตุที่ใช้</th><th class="a" style="width:20mm">บาท</th></tr></thead>
<tbody>${tripRows}</tbody></table>

${signBlock(3, 'ลงนาม', 'Signatures', [
    { title: 'ผู้ขอเบิก', name: clerkName(claim), esign: requesterEsign(claim) },
    { title: 'หัวหน้าผู้อนุมัติ', ...travelApprover(claim) },
  ])}
</section>`;

  return wrapDocument({
    title: `${claim.form_id} — ${TRAVEL_FORM_TITLE}`,
    body, extraCss: PETTY_DOC_CSS, fontCss: true,
    footerHtml: footer(claim, 'Travel Request Form (PC)'),
  });
}

/** ฟลีทของใบ ณ วันทำรายการ (ข้อ 10 · ATMS) — ไม่ซ้ำ เรียงตามที่เจอ · ใบไม่มีรถ/ไม่พบ = '' */
export function claimFleets(claim: Pick<PettyClaim, 'items'>): string {
  return [...new Set(claim.items.map(i => String(i.fleet ?? '').trim()).filter(Boolean))].join(', ');
}

// ---------------------------------------------------------------- ใบสรุปรายการประกอบ

type Column = { head: string; cell: (item: PettyClaim['items'][number]) => string; cls?: string };

/** คอลัมน์จาก item_fields ของ spec — `truck` แตกเป็นเบอร์รถ+ทะเบียน · `rate` กลายเป็นจำนวนเงินท้ายตาราง */
function columnsFromSpec(fields: PettySpecField[], unit: string): Column[] {
  const cols: Column[] = [];
  // ยางนับเป็นเส้น: จำนวนและราคาต่อหน่วยอยู่บนใบด้วย · ประเภทที่จำนวนเป็น 1 เสมอ ราคาเท่ายอด ไม่พิมพ์ซ้ำ
  const hasQty = fields.some(f => f.key === 'qty');
  // ฟลีท (Mixer L/S · Trailer · Side curtain) ต่อจากประเภทรถ ถ้าไม่มีช่องประเภทรถ ต่อจากทะเบียน (ข้อ 10 ผู้ใช้สั่ง 16/11/2026)
  const hasTruckType = fields.some(f => f.key === 'truck_type');
  const fleetCol: Column = { head: 'ฟลีท', cell: i => esc(String(i.fleet ?? '').trim() || '-'), cls: 'nw' };
  for (const f of fields) {
    if (f.key === 'truck_type') {
      cols.push({ head: f.label, cell: i => esc(i.truck_type || '-') }, fleetCol);
      continue;
    }
    if (f.key === 'qty') { cols.push({ head: f.label, cell: i => `${Number(i.qty ?? 1)} ${esc(unit)}`, cls: 'c' }); continue; }
    if (f.key === 'rate') { if (hasQty) cols.push({ head: f.label, cell: i => money(Number(i.rate)), cls: 'a' }); continue; }
    if (f.key === 'truck') {
      cols.push({ head: 'เบอร์รถ', cell: i => esc(i.truck_code ?? '-'), cls: 'nw' });
      cols.push({ head: 'ทะเบียน', cell: i => esc(i.truck_plate ?? '-'), cls: 'nw' });
      if (!hasTruckType) cols.push(fleetCol);
      continue;
    }
    if (f.key === 'event_date') { cols.push({ head: f.label, cell: i => esc(thaiDate(i.event_date)), cls: 'c' }); continue; }
    if (f.key === 'driver' || f.key === 'driver_name') { cols.push({ head: f.label, cell: i => esc(i.driver_name || '-'), cls: 'nw' }); continue; }
    const key = f.key as keyof PettyClaim['items'][number];
    // ยอดเงินอื่นในแถว (ค่าทางด่วนของค่าเดินทาง) จัดรูปเงิน ชิดขวา
    if (f.type === 'money') { cols.push({ head: f.label, cell: i => (Number(i[key]) ? money(Number(i[key])) : '-'), cls: 'a' }); continue; }
    // เลขอ้างอิง (บัตรชั่ง/ใบเสร็จ) ไม่ตัดกลางเลข
    cols.push({ head: f.label, cell: i => esc((i[key] as string | null | undefined) || '-'), cls: f.key === 'ref_no' ? 'nw' : undefined });
  }
  return cols;
}

/**
 * ใบสรุปรายการประกอบ — หนึ่งแถวต่อรายการ คอลัมน์ตามประเภท (ค่าชั่ง: วันที่ เบอร์รถ ทะเบียน ประเภทรถ พจส. เลขที่บัตรชั่ง)
 * สรุปย่อยรายวันแล้วรวมทั้งสิ้น · ประเภทที่ไม่ใช่รายการรถพิมพ์เป็นตารางหัวใบ
 */
export function itemSummaryHtml(opts: ItemSummaryOpts): string {
  return singleDoc(itemSummaryPart(opts));
}

type ItemSummaryOpts = VoucherOpts & {
  spec: PettySpec | null | undefined;
  /** หน้าแนบไฟล์ต่อท้าย (printShared.attachmentPagesHtml) — มีแค่ใบนี้ ใบอื่นไม่แนบ (ผู้ใช้สั่ง 29/10/2026) */
  attachmentsHtml?: string;
};

export function itemSummaryPart(opts: ItemSummaryOpts): PettyDocPart {
  const { claim, fund, typeName, spec } = opts;
  const itemBased = spec?.item_based !== false && (spec?.item_fields?.length ?? 0) > 0;
  let content: string;

  if (itemBased) {
    const cols = columnsFromSpec(spec?.item_fields ?? [], opts.unit ?? 'คัน');
    const heads = ['<th class="c" style="width:8mm">#</th>', ...cols.map(c => `<th>${esc(c.head)}</th>`),
      '<th class="a" style="width:26mm">จำนวนเงิน</th>'].join('');
    const byDate = new Map<string, PettyClaim['items']>();
    // แถวแบน: ช่องใน item.extra (ขึ้นด่าน/ลงด่าน ฯลฯ) อ่านได้เหมือนคอลัมน์ · ใบเก่ายืมจากหัวใบ (8/12/2026)
    for (const item of claimItemRows(claim)) {
      const key = item.event_date;
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key)!.push(item);
    }
    const bodyRows: string[] = [];
    let no = 0;
    for (const [date, items] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      for (const item of items) {
        no += 1;
        bodyRows.push(`<tr><td class="c">${no}</td>${cols.map(c => `<td class="${c.cls ?? ''}">${c.cell(item)}</td>`).join('')}` +
          `<td class="a">${money(Number(item.amount))}</td></tr>`);
      }
      const sub = items.reduce((s, i) => s + Number(i.amount), 0);
      bodyRows.push(`<tr><td class="sub" colspan="${cols.length + 1}">รวม ${esc(thaiDate(date))} · ${items.length} รายการ</td>` +
        `<td class="sub a">${money(sub)}</td></tr>`);
    }
    // คอลัมน์เยอะ (ยาง/ซ่อม) ตัวเล็กลงให้ชื่อคนขับไม่หักกลางคำ
    const dense = cols.length > 8 ? ' dense' : '';
    content = `<table class="items${dense}"><thead><tr>${heads}</tr></thead><tbody>${bodyRows.join('')}</tbody></table>` +
      `<div class="sum"><div class="dates">${field('รวมทั้งสิ้น', `${claim.items.length} รายการ`)}${field('ช่วงวันที่', periodText(claim))}</div>` +
      `${totalBox('รวมทั้งสิ้น', money(Number(claim.amount)), bahtText(Number(claim.amount)))}</div>`;
  } else {
    const detail = (claim.detail ?? {}) as Record<string, unknown>;
    const item = claim.items[0];
    const value = (f: PettySpecField): string => {
      if (f.key === 'event_date') return thaiDate(item?.event_date ?? claim.expense_date);
      if (f.key === 'rate') return money(Number(claim.amount));
      if (f.key === 'payee_name') return claim.payee_name ?? '';
      if (f.key === 'ref_no') return item?.ref_no ?? claim.receipt_no ?? '';
      if (f.key === 'truck') return [item?.truck_code, item?.truck_plate].filter(Boolean).join(' / ');
      if (f.key === 'driver' || f.key === 'driver_name') return claim.driver_name ?? '';
      if (f.key === 'remark') return item?.remark ?? String(detail.remark ?? '');
      // ช่องที่เป็นคอลัมน์ของใบเอง (เลขที่ใบเสร็จ เลข DD ฯลฯ) มาก่อนค่าใน detail
      const own = (claim as unknown as Record<string, unknown>)[f.key];
      if (own !== undefined && own !== null && own !== '') return String(own);
      const v = detail[f.key];
      return v === undefined || v === null ? '' : String(v);
    };
    const fields = (spec?.header_fields ?? []).map(f => field(f.label, value(f)) +
      (f.type === 'truck' ? field('ฟลีท', claimFleets(claim) || String(detail.fleet ?? '') || '-') : '')).join('');
    // ประเภทที่มีช่องหมายเหตุในหน้าเปิดใบ (ค่าทางด่วน ค่าเดินทาง 2/12/2026) พิมพ์ตามลำดับใน spec ไม่ต่อท้ายซ้ำ
    const hasRemark = (spec?.header_fields ?? []).some(f => f.key === 'remark');
    content = `<div class="kv">${fields}${hasRemark ? '' : field('หมายเหตุ', item?.remark ?? '')}</div>` +
      `<div class="sum"><div class="dates"></div>${totalBox('รวมทั้งสิ้น', money(Number(claim.amount)), bahtText(Number(claim.amount)))}</div>`;
  }

  const body = `<section class="doc-part">
${docHead({ title: `ใบสรุปรายการ ${typeName}`, english: '(Item Summary)', logoUrl: opts.logoUrl,
    meta: [['เลขที่', claim.form_id], ['วันที่', voucherDate(claim)], ['วันที่ขอเบิก', requestedDate(claim)]] })}

${sec(1, 'ข้อมูลใบเบิก', 'Claim')}
<div class="grid">${field('จ่ายให้', claim.payee_name)}${payeeIdField(claim)}${field('วงเงินสดย่อย', fundPlaceWithHolder(fund))}
${field('รหัสค่าใช้จ่ายของผู้เบิก (บัญชี)', claimCostCenterLine(claim, fund))}${field('ประเภทการเบิก', typeName)}
${field('เลขที่ใบรับสินค้า (DD)', claim.dd_no)}</div>

${sec(2, 'รายการ', 'Items')}
${content}

${signBlock(3, 'ลงนาม', 'Signatures', [
    // ตราผู้เปิดใบเหมือนใบสำคัญจ่าย ไม่ให้สองใบของใบเบิกเดียวกันขัดกัน (16/11/2026)
    { title: 'ผู้เปิดใบ', name: clerkName(claim), esign: requesterEsign(claim) },
    { title: 'ผู้อนุมัติ', name: approverName(claim), esign: approverEsign(claim) },
  ])}
</section>${opts.attachmentsHtml ?? ''}`;

  return {
    title: `${claim.form_id} — ใบสรุปรายการ`,
    body, footerHtml: footer(claim, 'Item Summary (PC)'),
  };
}
