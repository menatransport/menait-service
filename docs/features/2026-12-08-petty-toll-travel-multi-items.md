# ค่าทางด่วน / ค่าเดินทางคนขับ: 1 ใบหลายรายการ  ·  สถานะ: อนุมัติ  ·  8 ธ.ค. 2569

## Intent
- ปัญหา: TOLL (ค่าทางด่วน) และ TRAVEL (ค่าเดินทางคนขับ) ตอนนี้ 1 ใบ = 1 เที่ยว (`item_based: false` ข้อมูลอยู่ใน `claim.detail`) วิ่งหลายด่าน/หลายเที่ยวต้องเปิดหลายใบ
- ผลที่ต้องการ: ผู้เบิกใส่ได้หลายแถวในใบเดียว เหมือน GENERAL (ตารางรายการ + ปุ่มเพิ่มแถว) ยอดรวม = ผลรวมแถว ตัดวงเงินครั้งเดียว
- ไม่รวม: เปลี่ยน flow อนุมัติ/TOA, เพดาน 5,000 ต่อใบ, ประเภทอื่น, แปลงใบเก่าในฐานข้อมูล

## Spec
- หน้า /finance/petty/new (TOLL)
  ```
  ③ รายการค่าทางด่วน                      [+ เพิ่มแถว]
    #1 วันที่ | รถ | ประเภทคนขับ | คนขับ | ขึ้นด่าน → ลงด่าน | เหตุที่ใช้ | เลขที่ใบเสร็จ | จำนวนเงิน
    #2 ...                                   (แถวใหม่ copy รถ/คนขับ/วันที่จากแถวก่อน)
  ④ จ่ายให้ (หัวใบ เหมือนเดิม: ชื่อ + วิธีจ่าย + ผู้รับเงิน + บัญชี)
  ```
  - TRAVEL: หัวใบเหลือ แผนกผู้ขอ + จ่ายให้ · ต่อแถว = วันที่, บริการ, เที่ยว, จาก → ไป, เหตุที่ใช้, Trip Code, เลขที่ใบเสร็จ, รถ, ประเภทคนขับ, จำนวนเงิน
  - ใช้ `ItemGrid` แบบบล็อกต่อแถวที่มีอยู่ (ไม่ใช่ตารางเลื่อนข้าง) — ช่องเพิ่ม: text ธรรมดา
- API: ไม่มี endpoint ใหม่ · `ClaimItemIn` รับ `extra: dict` (ขึ้นด่าน/ลงด่าน/เหตุ/บริการ/เที่ยว) · ด่านซ้ำเช็กทีละแถวอยู่แล้ว (soft = วันที่+รถ, hard = เลขใบเสร็จ+รถ)
- ข้อมูล: `fin_petty_claim_items` เพิ่ม `extra JSONB NULL` (additive) · spec TOLL/TRAVEL → `item_based: true` + `item_fields` (migration รันบน shared DB)
- ใบเก่า: `item_based` false + ข้อมูลใน detail → หน้ารายละเอียด/พิมพ์/Excel อ่านแบบเดิม (มี `detail.route_from`) · แก้ใบตีกลับเก่า = แปลง detail เป็น 1 แถวให้ตอนเปิดฟอร์ม
- ⚠️ ต้องให้ Bew ตัดสิน
  1. **เก็บ ขึ้นด่าน/ลงด่าน/เหตุ ต่อแถวที่ไหน** — แนะนำ `extra JSONB` คอลัมน์เดียว (เพิ่มช่องทีหลังไม่ต้อง migrate) · ทางเลือก: อัดลง `remark` เป็นข้อความ (ไม่แตะ schema แต่กรอง/ออกรายงานไม่ได้)
  2. **ค่าทางด่วนใน TRAVEL (`toll_amount`)** — แนะนำเอาออก ให้เพิ่มเป็นแถวแยก (remark "ค่าทางด่วน") · ทางเลือก: คงช่องต่อแถวแล้วระบบแตกเป็นแถวที่สองให้เหมือนตอนนี้
  3. **ผสม พจส./พจร. หลายคนในใบเดียว** — แนะนำอนุญาต (รหัสใบสำคัญจ่ายล็อกตามแผนกผู้เบิกแล้ว · มีแถว พจร. ยังต้องมีใบรับสภาพหนี้เหมือนเดิม) · ทางเลือก: บังคับคนเดียวแบบค่าชั่ง
  4. **ใบสำคัญจ่าย + แบบฟอร์มขอใช้บริการเดินทาง** — แนะนำพิมพ์เป็นตารางหลายแถว (ฟอร์มเดินทาง: ตารางเที่ยว แทนช่องเดียว)

## Plan
| # | repo · ไฟล์ | ทำอะไร |
|---|---|---|
| 1 | ncacdb `scripts/migrations/2026-12-xx_petty_toll_travel_items.sql` | `ALTER TABLE fin_petty_claim_items ADD COLUMN extra JSONB` + spec TOLL/TRAVEL → item_based + item_fields (dry-run ROLLBACK ก่อน) |
| 2 | ncacdb `models/finance_petty_model.py`, `schemas/finance_petty_schema.py`, `routes/finance/petty_routes.py` | คอลัมน์ `extra` · `ClaimItemIn.extra` · insert/อ่านรายการส่ง `extra` กลับ · test |
| 3 | menaIT `lib/finance/petty-spec.ts`, `petty-items.ts` | ช่อง item ที่ไม่ใช่คอลัมน์ → ลง `extra` ตอนส่ง / คืนตอนแก้ · แปลงใบเก่า detail → 1 แถว (`petty-edit.ts`) · test |
| 4 | menaIT `components/petty/ItemGrid.tsx`, `AddManyRowsDialog` | ช่องขึ้นด่าน → ลงด่าน คู่กัน · แถวใหม่ copy รถ/คนขับ/วันที่ |
| 5 | menaIT `petty/new/page.tsx` | TOLL/TRAVEL ไปทาง itemBased (ใช้ ItemGrid) · เอา HeaderDetailGroups ที่ทำวันนี้ออกจาก 2 ประเภทนี้ |
| 6 | menaIT `petty-header-items.ts`, `ClaimDetail.tsx`, `approvals/model.ts` | ใบใหม่ใช้ตารางรายการปกติ (+คอลัมน์เส้นทาง) · ใบเก่าคง HeaderItemTable |
| 7 | menaIT `petty-voucher.ts`, `petty-round-export.ts` | พิมพ์/Excel หลายแถว อ่าน `item.extra` ก่อน แล้ว fallback `detail` |
| 8 | menaIT `petty-type-guide.ts` | ข้อความวิธีกรอก TOLL/TRAVEL ใหม่ |

- ลำดับ deploy: migration คอลัมน์ `extra` (ไม่กระทบโค้ดเดิม) → push ncacdb (Render) → push menaIT (Vercel) → **ค่อย** รัน migration spec `item_based: true` (ถ้ารันก่อน FE ใหม่ขึ้น ฟอร์มเก่าจะพัง)
- Verify: `bun test` (petty-*) · `PYTHONUTF8=1 pytest tests/finance` · tsc + eslint · เบราว์เซอร์: เปิด TOLL 3 แถว → ส่ง → หัวหน้าอนุมัติ → พิมพ์ใบสำคัญจ่าย + Excel ปิดรอบ · เปิดใบ TOLL/TRAVEL เก่าดู/พิมพ์ได้เหมือนเดิม · แก้ใบตีกลับเก่า → กลายเป็น 1 แถว ส่งได้
- ความเสี่ยง: เงิน + schema + 2 repo → `qa-tester` e2e + `/code-review` + `release-check`
- Rollback: spec migration มี down (กลับ `item_based: false` + header_fields เดิม) · คอลัมน์ `extra` ทิ้งไว้ได้ (nullable) · revert FE commit

## Log
- 8 ธ.ค. 2569 ร่างแรก (ก่อนหน้านี้วันเดียวกันจัดกลุ่มหน้าหัวใบ TOLL/TRAVEL — HeaderDetailGroups, ยังไม่ commit — จะถูกแทนด้วยงานนี้)
- 8 ธ.ค. 2569 Bew อนุมัติ ทั้ง 4 ข้อตามที่แนะนำ (extra JSONB · toll_amount เป็นแถวแยก · ผสมคนขับได้ · พิมพ์ตารางหลายแถว)
- 8 ธ.ค. 2569 สร้างเสร็จ (ยังไม่ push): ncacdb `feat/petty-toll-travel-items` (extra JSONB + migration 08b/08c) · menaIT main (petty-item-extra.ts แปลง extra ↔ แถวแบน, ใบเก่ายืมเส้นทางจากหัวใบ) · ปิด HeaderDetailGroups ไว้ใน git stash
