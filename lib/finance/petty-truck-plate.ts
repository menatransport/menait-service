/**
 * ทะเบียนหัว-หาง ของรถเทรลเลอร์ — master ATMS เก็บรวมเป็นสตริงเดียว "สบ.73-1758-สบ.72-9199" (หัว-หาง)
 * แต่หน้างานสลับหางกันบ่อย (หาง 73-0280 บางวันลากด้วยหัว 73-1758) และ master เป็นรายเดือน ตามไม่ทัน
 * → ให้ผู้เบิกแก้ทะเบียนหางเองได้ หัว/เบอร์รถยังมาจาก master เหมือนเดิม (ผู้ใช้สั่ง 2/12/2026)
 */

// ทะเบียนไทยหนึ่งป้าย = (หมวด/จังหวัดนำหน้า) + เลข 1-3 หลัก + ขีด + เลข 4 หลัก เช่น สบ.73-1758 · 70-8379
const HEAD_TAIL = /^(.*?\d{1,3}-\d{4})\s*-\s*(.+)$/;

export function splitPlate(plate: string | null | undefined): { head: string; tail: string | null } {
  const text = String(plate ?? '').trim();
  const m = HEAD_TAIL.exec(text);
  return m ? { head: m[1].trim(), tail: m[2].trim() } : { head: text, tail: null };
}

/** หัวเดิม + หางใหม่ · หางว่าง = เหลือแต่หัว */
export function withTail(plate: string | null | undefined, tail: string): string {
  const { head } = splitPlate(plate);
  const t = tail.trim();
  return t ? `${head}-${t}` : head;
}

/** รถคันนี้มีหางให้แก้ไหม: ทะเบียนใน master มีหาง หรือเบอร์รถกลุ่มหัวลาก (T- M- CKD- ใน master ม.ค.-พ.ค. 2569 มีหางทุกคัน)
 *  เช็กเบอร์รถด้วย ช่องหางจึงไม่หายตอนผู้ใช้ลบหางจนว่างระหว่างพิมพ์ */
export function hasTrailer(code: string | null | undefined, plate: string | null | undefined): boolean {
  return splitPlate(plate).tail !== null || /^(T|M|CKD)-?\d/i.test(String(code ?? '').trim());
}
