/**
 * ทุกหน้าเงินสดย่อยใช้ธีมเขียว (ผู้ใช้สั่ง 7/11/2026 "เปลี่ยนสีธีมสำหรับวงเงินสดย่อยเป็นสีเขียว ... เพื่อป้องกันความสับสน")
 * 2/12/2026 Advance เปลี่ยนเป็นเขียวอมฟ้า (.theme-advance) — ยังแยกจากเงินสดย่อยด้วยเฉดสี + ป้าย "Petty Cash" ข้างชื่อหน้า — คลาส .theme-petty ใน globals.css สลับตัวแปร --brand-* ที่ยูทิลิตี้ brand-* อ้างถึง
 * คอมโพเนนต์ที่ใช้ร่วมกับ Advance (FinanceCanvas, ปุ่ม, ป้าย) จึงเปลี่ยนสีตามโดยไม่ต้องแก้ทีละไฟล์
 */
export default function PettyLayout({ children }: { children: React.ReactNode }) {
  return <div className="theme-petty contents">{children}</div>;
}
