import type { PettySpec } from '@/app/finance/types-petty';
import { PAYEE_QR_FOLDER, PAYEE_QR_LABEL } from '@/lib/finance/petty-payee-qr';
import { isPdfFile, pdfPagesAsImages } from '@/lib/finance/pdf-pages';
import type { PrintFile } from '@/lib/finance/printShared';

/** ช่องที่พิมพ์: ตามลำดับช่องแนบของประเภท แล้วใบชำระหนี้/QR แล้วช่องอื่นที่มีไฟล์ (ไม่ทิ้งไฟล์ไหน) — ทุกขั้นตอน (2/12/2026) */
export function printFolders(spec: PettySpec | null | undefined, files: readonly Pick<PrintFile, 'folder'>[]) {
  const base = (spec?.attachments ?? []).map(a => a.key);
  const folders = [...new Set([...base, PAYEE_QR_FOLDER, ...files.map(f => f.folder)])];
  const labels: Record<string, string> = {
    ...Object.fromEntries((spec?.attachments ?? []).map(a => [a.key, a.label])),
    [PAYEE_QR_FOLDER]: PAYEE_QR_LABEL,
  };
  return { folders, labels };
}

/** PDF แต่ละไฟล์ → รูปหน้าละรูป (ชื่อ "ไฟล์ · หน้า n/N") · แปลงไม่ได้ = คงไฟล์เดิมไว้ (ขึ้นเป็นชื่อ) */
export async function withPdfPages(
  files: readonly (PrintFile & { key?: string })[],
  load: (key: string) => Promise<ArrayBuffer | null>,
  toImages: (bytes: ArrayBuffer) => Promise<string[]> = pdfPagesAsImages,
): Promise<PrintFile[]> {
  const out: PrintFile[] = [];
  for (const f of files) {
    if (!isPdfFile(f.fileName) || !f.key) { out.push(f); continue; }
    const bytes = await load(f.key).catch(() => null);
    const pages = bytes ? await toImages(bytes) : [];
    if (!pages.length) { out.push(f); continue; }
    pages.forEach((url, i) => out.push({ fileName: `${f.fileName} · หน้า ${i + 1}/${pages.length}`, url, folder: f.folder, image: true }));
  }
  return out;
}
