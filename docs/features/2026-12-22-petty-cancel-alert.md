# ยกเลิกใบที่บัญชีตรวจไม่ผ่าน + แจ้งบัญชี (Cancel Alert)  ·  สถานะ: กำลังทำ  ·  22 ธ.ค. 2569

## Intent
- ปัญหา: ใบที่บัญชีส่งกลับ (SENT_BACK) ยกเลิกได้แล้ว (branch `feat/petty-cancel-sent-back`) แต่
  1. ไม่มีใครแจ้งบัญชี — ใบหายจากรอบเฉย ๆ ยอดรอบลดลง บัญชีไม่รู้ว่าทำไม
  2. ยกเลิกได้แค่ผู้เปิดใบ + ผู้ดูแลองค์กร — คนแผนกเดียวกันแก้ใบแทนได้ แต่ยกเลิกแทนไม่ได้
- ผลที่ต้องการ
  - คนแผนกเดียวกับผู้เปิดใบ ยกเลิกใบที่อยู่กับแผนก (RETURNED / SENT_BACK) แทนได้ · log เก็บคนกดจริง
  - ทุกใบที่ยกเลิกหลังเข้าถึงบัญชีแล้ว (มีรอบ) → บัญชีเห็นป้ายแดงบนหน้า "งานเงินสดย่อย" จนกว่าจะเปิดอ่าน (ไม่มีรับทราบ)
  - คนกดยกเลิกได้ข้อความแจ้งบัญชีสำเร็จรูป แบบ RC Alert ของ hr-service (ตัวอย่างแชท LINE + คัดลอก + ส่งทาง LINE)
- ไม่รวม: อีเมล / LINE Notify อัตโนมัติ (ส่งผ่านปุ่ม share เท่านั้น) · ใบ AWAITING_REVIEW / ใบจ่ายแล้วที่กลับไปอนุมัติยอดใหม่ (ยังยกเลิกไม่ได้เหมือนเดิม) · Advance

## Spec

### ใครยกเลิกได้
| สถานะ | ผู้เปิดใบ | คนแผนกเดียวกัน (ใหม่) | ผู้ดูแลองค์กร |
|---|---|---|---|
| PENDING_* (ยังไม่อนุมัติจ่าย) | ✗ ให้ผู้อนุมัติตีกลับก่อน | ✗ | ✓ |
| RETURNED (ตีกลับ ยังไม่จ่าย) | ✓ | ✓ | ✓ |
| SENT_BACK (บัญชีตรวจไม่ผ่าน) | ✓ | ✓ | ✓ |
- "แผนกเดียวกัน" = `department_id` เดียวกับผู้เปิดใบ ใช้ `_is_dept_viewer` ตัวเดียวกับสิทธิ์แก้ใบ (DEPT_FIXABLE) → กติกาแก้กับยกเลิกตรงกัน
- log `CANCEL` เก็บ `action_by` = คนกดจริง (ใบยังเป็นของผู้เปิด) · ป้ายประวัติเปลี่ยน "ผู้เปิดใบยกเลิก" → "ยกเลิกใบ"

### แจ้งบัญชี (Cancel Alert)
```
คนกดยกเลิก (SENT_BACK)                      บัญชี /finance/petty/accounting
┌ ยกเลิกใบแล้ว ───────────────┐            แถบเครื่องมือ: [🔔 แจ้งยกเลิก ②]  ← ป้ายแดง = ยังไม่ได้เปิดอ่าน
│ ┌ ตัวอย่างข้อความ (บับเบิล) ┐ │            ┌ ใบที่ถูกยกเลิก ───────────────────────┐
│ │ แจ้งยกเลิกใบเงินสดย่อย    │ │            │ LB-B02-2612-028 · 200.00 · รอบ B11      │
│ │ LB-B02-2612-028 200 บาท  │ │            │ เหตุผล … · โดย นนทกร 22/12 10:15        │
│ │ รอบ LB-B02-2612-B11      │ │            │                                       │
│ │ เหตุผล: …  โดย: …        │ │            │ [ปิด]                                   │
│ └──────────────────────────┘ │            └──────────────────────────────────────┘
│ [คัดลอก] [ส่งทาง LINE]  [ปิด] │
└──────────────────────────────┘
```
- เข้าคิวแจ้งเมื่อ: ใบถูกยกเลิก **และเคยถึงบัญชี** (มี `submitted_to_acc_at` หรือเคยอยู่ในรอบ) — ใบ RETURNED ที่ยังไม่ถึงบัญชีไม่ต้องแจ้ง
- แจ้งอย่างเดียว ไม่มีรับทราบ: เปิดกล่อง = อ่านแล้ว (จำในเครื่องแต่ละคน, localStorage) · ปุ่มคัดลอก/ส่ง LINE อยู่ในกล่องหลังยกเลิก = `line.me/R/share?text=` แบบ RC Alert
- ดีไซน์ formal ตามหน้า petty เดิม (ขาว เส้นบาง ปุ่มเขียว LINE `#06c755` เฉพาะปุ่มส่ง)

### API (ncacdb)
| method path | body / query | response | สิทธิ์ |
|---|---|---|---|
| `POST /finance/petty/claims/{form_id}/cancel` (เดิม) | `{employee_id, reason}` | claim + `alert_text` (มีเมื่อเข้าคิวแจ้ง) | ผู้เปิด / แผนกเดียวกัน (RETURNED, SENT_BACK) / ผู้ดูแลองค์กร |
| `GET /finance/petty/cancel-alerts` ใหม่ | `?employee_id=` | `{items:[{form_id, amount, batch_no, reason, cancelled_by, cancelled_by_name, cancelled_at, link}]}` 30 วันล่าสุด | ฝ่ายบัญชี/การเงิน (`canReview` ที่ BFF + BE ตรวจซ้ำ) |
| `GET /finance/petty/claims/{form_id}` (เดิม) | | เพิ่ม `can_cancel` (รวมกรณีผู้เปิด/แผนก/ผู้ดูแล) | เดิม |
- menaIT BFF: `app/api/finance/petty/cancel-alerts/route.ts` → `proxy(beUrl(...))` ใส่ `employee_id` จาก session

### ข้อมูล (additive)
- `fin_petty_claims` เพิ่ม `cancel_alert_at timestamptz NULL` (เข้าคิวแจ้ง)
- index บางส่วน `ix_fin_petty_claims_cancel_alert ON (cancel_alert_at) WHERE cancel_alert_at IS NOT NULL`
- migration `scripts/migrations/2026-12-22_petty_cancel_alert.sql` — **รันก่อน deploy BE**

### ⚠️ ต้องให้ Bew ตัดสิน
1. **ขอบเขต "ฝ่ายหรือแผนก"** — Alisia แนะนำ **แผนกเดียวกัน** (`department_id`) ให้ตรงกับสิทธิ์แก้ใบที่มีอยู่ · ถ้าใช้ทั้งฝ่าย (`division_id`) คนที่ยกเลิกได้จะกว้างขึ้นมาก และไม่ตรงกับสิทธิ์แก้
2. ~~รับทราบเก็บที่ BE~~ → ยกเลิกแล้ว: แจ้งอย่างเดียว ไม่มีรับทราบ (ดู Log)
3. **ใบ RETURNED ที่ยกเลิก (ยังไม่ถึงบัญชี) ต้องแจ้งไหม** — แนะนำ **ไม่แจ้ง** (บัญชียังไม่เคยเห็นใบ ไม่มีผลกับรอบ)

## Plan
| # | repo · ไฟล์ | ทำอะไร |
|---|---|---|
| 1 | ncacdb `scripts/migrations/2026-12-22_petty_cancel_alert.sql` + `models/finance_petty_model.py` | 3 คอลัมน์ + partial index |
| 2 | ncacdb `services/finance/petty_logic.py` | `DEPT_CANCELLABLE = (RETURNED, SENT_BACK)` · `cancel_alert_text(rows)` ข้อความ LINE (pure, เทสต์ได้) |
| 3 | ncacdb `services/finance/petty_repo.py` | `cancel_claim` ตั้ง `cancel_alert_at` เมื่อเคยถึงบัญชี · `list_cancel_alerts` |
| 4 | ncacdb `routes/finance/petty_routes.py` | cancel: ผู้เปิด **หรือ** `_is_dept_viewer` ใน DEPT_CANCELLABLE · response `alert_text` · `can_cancel` ใน detail · 2 endpoint ใหม่ (ตรวจฝ่ายบัญชีซ้ำ) |
| 5 | ncacdb `tests/finance/test_petty_routes.py`, `test_petty_logic.py` | แผนกยกเลิกได้ / แผนกอื่นไม่ได้ / log คนกดจริง / เข้าคิวเฉพาะใบที่ถึงบัญชี / หลุดหลัง 30 วัน / ไม่ใช่บัญชีเรียก 403 / ข้อความ LINE |
| 6 | menaIT `app/api/finance/petty/cancel-alerts/**` | BFF 2 route (`requireUser` + `canReview`) |
| 7 | menaIT `lib/finance/petty-access.ts`, `petty-worklist.ts` | `PETTY_DEPT_CANCELLABLE` · ป้าย log "ยกเลิกใบ" |
| 8 | menaIT `components/petty/CancelAlertDialog.tsx` (ใหม่) | ตัวอย่างบับเบิล + คัดลอก + ส่งทาง LINE · ใช้ทั้งหลังยกเลิกและในหน้าบัญชี |
| 9 | menaIT `petty-actions.ts`, `worklist/ClaimDetail.tsx`, `petty/page.tsx` | ปุ่มยกเลิกตาม `can_cancel` (แผนกเห็นด้วย) · หลังยกเลิกมี `alert_text` → เปิด dialog |
| 10 | menaIT `app/finance/petty/accounting/page.tsx` + `CancelAlertBell.tsx` (ใหม่) | กระดิ่ง + ป้ายแดง + รายการ (เปิด = อ่านแล้ว) |
| 11 | menaIT tests `petty-access.test.ts`, `petty-actions.test.ts` | สิทธิ์ปุ่ม + dialog หลังยกเลิก |

- **ลำดับ deploy:** รัน migration บน prod → push ncacdb main (Render) → push menaIT main (Vercel) · ของ branch `feat/petty-cancel-sent-back` ที่ทำไว้รวมไปในรอบเดียวกัน
- **Verify**
  - ncacdb: `python -m pytest -q tests/finance -k "petty or cancel"` ผ่าน (ยกเว้น `test_new_round_columns_are_in_the_v2_migration` ที่ fail อยู่แล้วบน main)
  - menaIT: `tsc --noEmit` + `bun test lib/finance app/finance/components/petty` ผ่าน
  - เบราว์เซอร์ (qa-tester, local + BE local sqlite/stub — ห้ามกดยกเลิกบน prod): คนแผนกเดียวกันเห็นปุ่มและยกเลิกใบ SENT_BACK → dialog ข้อความ LINE ขึ้น → หน้าบัญชีป้ายแดง +1 → เปิดกล่อง → ป้ายหาย
- **ความเสี่ยง**
  - คนแผนกยกเลิกใบที่จ่ายไปแล้ว (SENT_BACK) → ยอดคืนกองทั้งที่เงินออกไปแล้ว: Bew ยอมรับแล้ว (ถือว่ายังไม่ทำจ่าย) · มี log + แจ้งบัญชีทุกใบเป็นตัวคุม
  - migration ลืมรันก่อน BE → SELECT claim พังทั้งโมดูล: release-check ต้องเช็ก
- **Rollback:** revert commit ทั้งสอง repo (คอลัมน์ใหม่ทิ้งไว้ได้ ไม่กระทบโค้ดเดิม) · ใบที่ยกเลิกไปแล้วไม่ย้อนอัตโนมัติ

## Log
- 22 ธ.ค. 2569 ร่างแรก — ต่อยอดจาก branch `feat/petty-cancel-sent-back` (ยกเลิก SENT_BACK ได้แล้ว ยังไม่ push)
- 22 ธ.ค. 2569 Bew อนุมัติตามที่แนะนำ: แผนกเดียวกัน (`department_id`) · เก็บการรับทราบใน BE · ใบ RETURNED ที่ยังไม่ถึงบัญชีไม่แจ้ง
- 22 ธ.ค. 2569 ผลตรวจ: ncacdb `pytest tests/finance` 1749 ผ่าน (3 ที่ไม่ผ่านก็ไม่ผ่านบน origin/main เช่นกัน) · menaIT tsc ผ่าน, eslint ผ่าน, `bun test lib/finance app/finance/components/petty` 1246 ผ่าน 0 ไม่ผ่าน · ยังไม่ได้ทดสอบ e2e ในเบราว์เซอร์ (ต้องรัน migration ก่อน)
- 22 ธ.ค. 2569 เปลี่ยนแผน: Bew สั่งให้แจ้งอย่างเดียว ไม่ต้องมีรับทราบ — ตัด `cancel_ack_by/at`, `POST cancel-alerts/ack` · `GET cancel-alerts` คืนใบ 30 วันล่าสุด · ป้ายแดงนับใบที่ยังไม่ได้เปิดอ่าน (เครื่องจำเองใน localStorage) · ncacdb pytest 1750 ผ่าน
- 22 ธ.ค. 2569 แก้ตาม /code-review: รอบที่ไม่เหลือใบ = สถานะใหม่ `CANCELLED` (ไม่ใช่หัวหน้าไม่อนุมัติ, migration ขยาย check constraint) · ล็อกแถวรอบตอนตรวจผ่าน/ยกเลิก · สิทธิ์แผนกตอนยกเลิกใช้ข้อมูลสด (fresh) · ฝ่ายบัญชีเปิดใบที่ยกเลิกหลังถึงบัญชีได้ · กระดิ่งใช้ `cancel_alert_at` เป็นเวลา · ผล: pytest 1750 ผ่าน, bun test 1247 ผ่าน, tsc ผ่าน
- 22 ธ.ค. 2569 deploy แล้ว (migration prod → ncacdb 1af36de → menaIT 6bc7741) · เปลี่ยนแผน: Bew สั่งให้กระดิ่งแสดงทุก action ของทุกคน (รวมบัญชี) ตั้งแต่ใบเข้ารอบเคลียร์ → `GET /finance/petty/activity` แทน `cancel-alerts` รวมแถวที่ทำพร้อมกันทั้งรอบ · บัญชีเปิดใบที่มี batch_id ได้ · ป้ายแดงจำ key ที่เห็นแล้ว · pytest 1750, bun test 1248 ผ่าน
