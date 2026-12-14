import type { PettyClaim, PettyExpenseType, PettyFund } from '@/app/finance/types-petty';
import { costCenterLabel } from '@/lib/finance/petty-cost-centers';
import { fundLabel } from '@/lib/finance/petty-fund-label';
import { expenseDetailText, submittedDay, type RoundWithClaims } from '@/lib/finance/petty-round-export';

/**
 * Excel รอบส่งเคลียร์แบบสมุดเงินสดย่อยของบัญชี (ผู้ใช้ส่งตัวอย่าง 12.xlsx 3/12/2026 "ปรับ excel ให้ใกล้เคียง format นี้")
 * รอบละชีต: หัวบริษัท · เลขที่รอบ · ช่วงวันที่ · ใบละแถว (ก่อนหัก W/H · W/H · รับ/จ่ายสุทธิ/เหลือ เป็นสูตร) · แถวรวม · กล่องสรุปวงเงิน · ช่องลงชื่อ
 * ช่องที่ระบบไม่มีข้อมูล (ยอดยกมา รับเงินสดย่อย Account Code ยอด Advance) เว้นว่างให้บัญชีกรอก สูตรคิดต่อให้เอง
 */

export const LEDGER_HEADERS = [
  'เลขที่', 'แผนกขอเบิก', 'DD', 'วันที่ขอเบิก', 'วันที่ใช้จริง', 'ผู้ขอเบิก', 'รายการ', 'รหัสแผนก', 'แผนก',
  'Account Code', 'Description', 'รับ', 'ยอดค่าใช้จ่ายก่อนหัก W/H', 'ยอด W/H', 'จ่ายสุทธิ', 'เหลือ', 'หมายเหตุ/เลขรับสภาพหนี้',
] as const;

/** ความกว้างตามไฟล์ตัวอย่าง */
export const LEDGER_WIDTHS = [18, 14, 14, 11, 20, 22, 60, 9, 22, 11, 16, 13, 15, 12, 13, 13, 22];

export type LedgerLine = {
  formId: string; deptShort: string; ddNo: string; date: string; useDate: string; useDay: string | null; requester: string; item: string;
  ccCode: string; ccName: string; gross: number; wht: number; amount: number; note: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const ddmmyy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-'); return y && m && d ? `${d}.${m}.${y.slice(2)}` : ''; };
const dmy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-'); return y && m && d ? `${d}/${m}/${y.slice(2)}` : ''; };

/** วันที่ใช้จริง (ผู้ใช้สั่ง 14/12/2026) — ช่วงวันของใบ หลายวันเป็น "01/12/26 - 03/12/26" ใน cell เดียว
 *  ใช้ period_from/to ก่อน ไม่มีก็คิดจากวันที่ของแต่ละแถว ไม่มีทั้งคู่ใช้วันที่ค่าใช้จ่าย */
type UseDateSource = Pick<PettyClaim, 'period_from' | 'period_to' | 'expense_date' | 'items'>;

export function useDateRange(c: UseDateSource): { from: string; to: string } {
  const days = (c.items ?? []).map(i => i.event_date?.slice(0, 10)).filter(Boolean).sort();
  const from = c.period_from ?? days[0] ?? c.expense_date;
  return { from, to: c.period_to ?? days[days.length - 1] ?? from };
}

export function useDateText(c: UseDateSource): string {
  const { from, to } = useDateRange(c);
  return from === to ? dmy(from) : `${dmy(from)} - ${dmy(to)}`;
}

/** "3B01 ศลบ - จัดส่ง" → ชื่อ "ศลบ - จัดส่ง" */
function ccName(code: string | null | undefined): string {
  const label = costCenterLabel(code);
  return code && label.startsWith(code) ? label.slice(code.length).trim() : label;
}

export function ledgerLines(claims: readonly PettyClaim[], types: readonly Pick<PettyExpenseType, 'code' | 'name_th'>[]): LedgerLine[] {
  const typeName = (code: string) => types.find(t => t.code === code)?.name_th ?? code;
  return [...claims]
    .sort((a, b) => a.expense_date.localeCompare(b.expense_date) || a.form_id.localeCompare(b.form_id))
    .map(c => {
      const detail = expenseDetailText(c);
      // ยอด W/H มีคอลัมน์ของตัวเองแล้ว (14/12/2026) หมายเหตุเหลือแค่เลขรับสภาพหนี้
      const gross = r2(Number(c.amount || 0));
      const wht = r2(Number(c.wht_amount ?? 0));
      const note = c.debt_doc_no ? `รับสภาพหนี้ ${c.debt_doc_no}` : '';
      const name = ccName(c.cost_center);
      return {
        formId: c.form_id,
        deptShort: name.replace(/^\S+\s*-\s*/, ''),
        ddNo: c.dd_no ?? '',
        date: c.expense_date,
        useDate: useDateText(c),
        useDay: (r => (r.from === r.to ? r.from : null))(useDateRange(c)),
        requester: c.created_by_name ?? c.created_by,
        item: [typeName(c.expense_type), detail, c.payee_name ? `จ่ายให้ ${c.payee_name}` : ''].filter(Boolean).join(' · '),
        ccCode: c.cost_center ?? '',
        ccName: name,
        gross,
        wht,
        amount: r2(gross - wht),
        note,
      };
    });
}

/** "รอบ 01-03.12.26" จากวันที่ค่าใช้จ่ายของใบในรอบ */
export function ledgerPeriod(claims: readonly Pick<PettyClaim, 'expense_date'>[]): string {
  const days = claims.map(c => c.expense_date).filter(Boolean).sort();
  if (!days.length) return '';
  const [a, b] = [days[0], days[days.length - 1]];
  if (a === b) return `รอบ ${ddmmyy(a)}`;
  return a.slice(0, 7) === b.slice(0, 7) ? `รอบ ${a.slice(8, 10)}-${ddmmyy(b)}` : `รอบ ${ddmmyy(a)}-${ddmmyy(b)}`;
}

/** ชื่อชีต Excel ห้าม : \ / ? * [ ] และยาวไม่เกิน 31 */
export const sheetName = (s: string) => s.replace(/[:\\/?*[\]]/g, '-').slice(0, 31);

type LedgerTypes = readonly Pick<PettyExpenseType, 'code' | 'name_th'>[];
type LedgerFunds = readonly Pick<PettyFund, 'id' | 'fund_limit'>[];

export async function exportLedgerXlsx(rounds: readonly RoundWithClaims[], types: LedgerTypes, funds: LedgerFunds, fileName: string): Promise<void> {
  const buf = await ledgerXlsxBuffer(rounds, types, funds);
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** สร้างไฟล์ (แยกจากการดาวน์โหลด ให้เทสต์/ตัวอย่างเรียกได้) */
export async function ledgerXlsxBuffer(rounds: readonly RoundWithClaims[], types: LedgerTypes, funds: LedgerFunds): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const FONT = { name: 'Angsana New', size: 14 };
  const thin = { style: 'thin' as const };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const MONEY = '_-* #,##0.00_-;-* #,##0.00_-;_-* "-"??_-;_-@_-';
  const used = new Set<string>();

  for (const round of rounds) {
    let name = sheetName(round.batch_no);
    for (let n = 2; used.has(name); n++) name = sheetName(`${round.batch_no} (${n})`);
    used.add(name);
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 5 }] });
    ws.columns = LEDGER_WIDTHS.map(width => ({ width }));
    const lines = ledgerLines(round.claims, types);
    const period = ledgerPeriod(round.claims);
    const place = fundLabel({ branch_code: round.branch_code ?? '', division_code: round.division_code ?? '' }).replace(/^วงเงินสดย่อย - /, '');

    ws.getCell('A1').value = 'บริษัท มีนาทรานสปอร์ต จำกัด (มหาชน)';
    ws.getCell('A2').value = `เงินสดย่อย ${place}${round.holder_name ? ` · ${round.holder_name}` : ''}`;
    ws.getCell('A3').value = 'เลขที่';
    ws.mergeCells('B3:C3');
    ws.getCell('B3').value = round.batch_no;
    ws.getCell('A4').value = `รอบเบิกวันที่ ${period}${submittedDay(round) ? ` · ส่งเคลียร์ ${ddmmyy(submittedDay(round))}` : ''}`;
    ws.getRow(5).values = [...LEDGER_HEADERS];

    // แถว 6 ยอดยกมา · แถว 7 รับเงินสดย่อย — ระบบไม่รู้ยอด เว้นให้บัญชีกรอกในช่อง รับ
    const first = 6;
    ws.getRow(first).values = ['', '', '', '', '', round.holder_name ?? '', 'ยอดยกมา', '', '', '', '', null, null, null, null, { formula: `L${first}` }, ''];
    ws.getRow(first + 1).values = ['', '', '', '', '', round.holder_name ?? '', 'รับเงินสดย่อย', '', '', '', '', null, null, null, null, { formula: `L${first + 1}+P${first}` }, ''];
    lines.forEach((l, i) => {
      const r = first + 2 + i;
      ws.getRow(r).values = [l.formId, l.deptShort, l.ddNo, new Date(`${l.date}T00:00:00`), l.useDay ? new Date(`${l.useDay}T00:00:00`) : l.useDate, l.requester, l.item, l.ccCode, l.ccName,
        '', '', null, l.gross, l.wht, l.amount, { formula: `P${r - 1}+L${r}-O${r}` }, l.note];
    });
    const last = first + 1 + lines.length;
    const total = last + 1;
    ws.getRow(total).values = ['', '', '', '', '', '', 'รวม', '', '', '', '', { formula: `SUM(L${first}:L${last})` }, { formula: `SUM(M${first}:M${last})` }, { formula: `SUM(N${first}:N${last})` }, { formula: `SUM(O${first}:O${last})` }, { formula: `L${total}-O${total}` }, `${lines.length} ใบ`];

    // สไตล์ตาราง
    for (let r = 1; r <= total; r++) ws.getRow(r).eachCell({ includeEmpty: true }, c => { c.font = FONT; });
    ws.getCell('A1').font = { ...FONT, bold: true };
    ws.getCell('A2').font = { ...FONT, bold: true };
    ws.getCell('B3').font = { ...FONT, bold: true };
    ws.getRow(5).height = 42;
    for (let r = 5; r <= total; r++) {
      for (let c = 1; c <= LEDGER_HEADERS.length; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { ...FONT, bold: r === 5 || r === total };
        cell.border = box;
        if (r === 5) {
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF4F1' } };
        } else {
          cell.alignment = { vertical: 'middle', wrapText: c === 5 || c === 7 || c === 17 };
          if (c >= 12 && c <= 16) cell.numFmt = MONEY;
          if (c === 4 || c === 5) cell.numFmt = 'dd/mm/yy';  // วันที่ใช้จริงวันเดียว = ฟอร์แมตเดียวกับวันที่ขอเบิก
        }
      }
    }

    // กล่องสรุปวงเงินท้ายชีต (ตามตัวอย่าง)
    const limit = funds.find(f => f.id === round.fund_id)?.fund_limit ?? null;
    const s = total + 3;
    const summary: [string, unknown][] = [
      ['รายการตั้งเบิกประจำรอบ', 'บาท'],
      ['วงเงินสดย่อย', limit ?? null],
      ['จ่ายจริง', { formula: `O${total}` }],
      ['วงเงินคงเหลือ', { formula: `P${total}` }],
      ['ยอดเงินรอเบิก', { formula: `O${s + 1}-O${s + 3}-O${s + 2}` }],
      ['ยอด Advance', null],
      ['สรุปเงินสดคงเหลือ', { formula: `O${s + 3}-O${s + 5}` }],
    ];
    summary.forEach(([label, value], i) => {
      const row = s + i;
      const k = ws.getCell(row, 14), l = ws.getCell(row, 15);
      k.value = label; l.value = value as never;
      k.font = { ...FONT, bold: i === 0 || i === 6 }; l.font = { ...FONT, bold: i === 6 };
      if (i > 0) { k.border = box; l.border = box; l.numFmt = MONEY; }
    });
    const sign = s + summary.length + 2;
    ws.getCell(sign, 12).value = round.holder_name ?? '';
    ws.getCell(sign + 1, 12).value = 'ผู้จัดทำ';
    ws.getCell(sign + 1, 15).value = 'ผู้ตรวจสอบ';
    for (const [r, c] of [[sign, 12], [sign + 1, 12], [sign + 1, 15]]) {
      ws.getCell(r, c).font = FONT;
      ws.getCell(r, c).alignment = { horizontal: 'center' };
    }
    ws.getCell(sign, 15).border = { bottom: { style: 'dotted' } };
    ws.getCell(sign, 12).border = { bottom: { style: 'dotted' } };
    ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:5' };
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
