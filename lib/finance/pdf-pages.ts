/**
 * แปลงไฟล์ PDF ที่แนบมาเป็นภาพทีละหน้า (data URL) ให้หน้าเอกสารแนบตอนพิมพ์แสดงเป็นรูปได้ (ผู้ใช้สั่ง 2/12/2026 "พิมพ์ไฟล์แนบทุกอัน")
 * โหลด pdf.js เฉพาะตอนพิมพ์ · worker อยู่ที่ /public/pdfjs (เวอร์ชันต้องตรงกับ pdfjs-dist ใน package.json)
 * แปลงไม่ได้ (ไฟล์เสีย/มีรหัสผ่าน) = [] ให้ไฟล์นั้นขึ้นเป็นชื่อในรายการเหมือนเดิม
 */
export const PDF_WORKER_SRC = '/pdfjs/pdf.worker-4.10.38.min.mjs';
/** กันใบที่แนบ PDF หลายสิบหน้าทำหน้าพิมพ์ค้าง */
export const PDF_MAX_PAGES = 20;

export const isPdfFile = (name: string) => /\.pdf$/i.test(name);

export async function pdfPagesAsImages(bytes: ArrayBuffer, maxPages = PDF_MAX_PAGES): Promise<string[]> {
  try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
    const out: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      await page.render({ canvasContext: ctx, viewport }).promise;
      out.push(canvas.toDataURL('image/jpeg', 0.85));
      page.cleanup();
    }
    await doc.destroy();
    return out;
  } catch {
    return [];
  }
}
