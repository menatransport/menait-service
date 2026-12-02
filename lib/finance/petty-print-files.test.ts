import { describe, expect, test } from 'bun:test';
import { printFolders, withPdfPages } from './petty-print-files';
import { attachmentPagesHtml } from './printShared';

const spec = { attachments: [{ key: 'receipt', label: 'บิลเงินสด', required: false }, { key: 'transfer', label: 'หลักฐานการโอน', required: true }] } as never;

describe('พิมพ์ไฟล์แนบทุกขั้นตอน (2/12/2026)', () => {
  test('ทุกช่อง: ช่องของประเภท แล้วใบชำระหนี้/QR แล้วช่องอื่นที่มีไฟล์', () => {
    const { folders, labels } = printFolders(spec, [{ folder: 'transfer' }, { folder: 'payee_qr' }, { folder: 'other' }]);
    expect(folders).toEqual(['receipt', 'transfer', 'payee_qr', 'other']);
    expect(labels.payee_qr).toContain('QR');
  });

  test('PDF แปลงเป็นรูปหน้าละรูป · รูปเดิมคงไว้', async () => {
    const files = [
      { fileName: 'bill.pdf', url: 'u1', folder: 'receipt', key: 'k1' },
      { fileName: 'slip.jpg', url: 'u2', folder: 'transfer', key: 'k2' },
    ];
    const out = await withPdfPages(files, async () => new ArrayBuffer(1), async () => ['data:p1', 'data:p2']);
    expect(out.map(f => f.fileName)).toEqual(['bill.pdf · หน้า 1/2', 'bill.pdf · หน้า 2/2', 'slip.jpg']);
    const html = attachmentPagesHtml(out, ['receipt', 'transfer'], { receipt: 'บิลเงินสด' });
    expect(html.match(/<img /g)?.length).toBe(3);
    expect(html).not.toContain('ไฟล์แนบอื่น');
  });

  test('PDF แปลงไม่ได้ ขึ้นเป็นชื่อในรายการเหมือนเดิม', async () => {
    const out = await withPdfPages([{ fileName: 'bad.pdf', url: 'u', folder: 'receipt', key: 'k' }], async () => null);
    expect(attachmentPagesHtml(out, ['receipt'], {})).toContain('ไฟล์แนบอื่น');
  });
});
