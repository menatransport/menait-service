'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { PettyClaim } from '@/app/finance/types-petty';
import { canEditReturned, editPrefill, fileCounts, sentBackRoute, withoutOwnClaim } from '@/lib/finance/petty-edit';
import { MascotLoader } from '@/components/loading';
import { useSessionContext } from '@/app/context/SessionContext';
import type { PettyExpenseType, PettyFund } from '@/app/finance/types-petty';
import { claimTotal, periodOf, type PettyItemDraft } from '@/lib/finance/petty-items';
import { PETTY_CLAIM_CAP, claimCapProblem, routeHint, singleDriverRoleProblem } from '@/lib/finance/petty-rules';
import { expenseCodeLabel } from '@/lib/finance/petty-expense-code';
import {
  addsByTruck, blankHeader, claimPayload, dropInapplicable, dropInapplicableHeader, dupCheckParams, fieldApplies, headerFieldsFor, isHolderAttachment, isItemBased, itemsFrom, missingAtCreate,
} from '@/lib/finance/petty-spec';
import { payeeAccountType, payeeBankProblem, payeeBankText, thaiIdError } from '@/lib/finance/petty-payee';
import { fundLabelWithHolder } from '@/lib/finance/petty-fund-label';
import { fundsForExpenseType } from '@/lib/finance/petty-account-code';
import { bangkokToday } from '@/lib/finance/petty-doc';
import {
  COST_CENTER_GROUPS, centerOfSite, costCenterGroupsForSite, costCenterLabel, defaultCostCenterForUser, fundForCostCenter, fundsInCenter,
  lockedFundFor,
} from '@/lib/finance/petty-cost-centers';
import { requiredDocs } from '@/lib/finance/petty-preset';
import { usesDd } from '../../components/petty/approvals/model';
import { formatDate } from '@/lib/finance/status';
import { showAlert, showSuccess } from '../../api';
import { checkDuplicate, createClaim, getClaim, getExpenseTypes, updateClaim, getFunds, payeeMonth, previewRoute, uploadPettyFiles, type RoutePreview } from '../../petty-api';
import { WHT_RATES, netAmount, payeeWarning, restoreWht, whtAmountOf, whtBaseProblem, type PayeeMonth } from '@/lib/finance/petty-wht';
import { AddManyTrucksDialog } from '../../components/petty/AddManyTrucksDialog';
import { AddManyRowsDialog } from '../../components/petty/AddManyRowsDialog';
import { PAYEE_QR_FOLDER, PAYEE_QR_LABEL, PAYEE_QR_MAX } from '@/lib/finance/petty-payee-qr';
import { ExpenseTypeCombobox } from '../../components/petty/ExpenseTypeCombobox';
import { PettySelect } from '../../components/petty/PettySelect';
import { DateField } from '../../components/DateField';
import { HeaderField } from '../../components/petty/HeaderField';
import { ItemGrid, type DupHint } from '../../components/petty/ItemGrid';
import { PettyFileDrop } from '../../components/petty/PettyFileDrop';
import { PettyTypeGuide } from '../../components/petty/PettyTypeGuide';
import { PettyTypeNote } from '../../components/petty/PettyTypeNote';
import { pettyConfirm, pettyReview, pettySwalTheme } from '../../components/petty/petty-confirm';
import { Button, EmptyState, FIELD, LABEL, PettyPage, Req, Section, StepSection, StickyBar, baht2 } from '../../components/petty/ui';

type Row = PettyItemDraft & Record<string, unknown>;

const TITLE = 'เปิดใบเบิกเงินสดย่อย';
/** เลือกวงเงินเองได้ ไม่ล็อกตามแผนก — ตรงกับ permission_logic.SUPERADMIN_EMPLOYEE_IDS หลังบ้าน */
const PETTY_FUND_PICK_IDS = ['670108', '680043'];

export default function NewPettyClaimPage() {
  return (
    <Suspense fallback={<PettyPage title={TITLE}><div className="py-10"><MascotLoader text="กำลังเตรียมแบบฟอร์ม" size={80} /></div></PettyPage>}>
      <PettyClaimForm />
    </Suspense>
  );
}

function PettyClaimForm() {
  const { user, loading } = useSessionContext();
  const router = useRouter();
  // ?edit=<เลขใบ> = แก้ใบที่ถูกตีกลับ แล้วส่งขออนุมัติใหม่ (ผู้ใช้สั่ง 17/11/2026) · ประเภทและวงเงินคงเดิม
  const editId = useSearchParams().get('edit');
  const [editClaim, setEditClaim] = useState<PettyClaim | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [existingFiles, setExistingFiles] = useState<Record<string, number>>({});
  const prefilled = useRef(false);
  const editing = !!editId;

  const [types, setTypes] = useState<PettyExpenseType[] | null>(null);
  const [funds, setFunds] = useState<PettyFund[] | null>(null);
  const [typeCode, setTypeCode] = useState('');
  // การ์ดวิธีกรอก: เลือกประเภทแล้วต้องกดรับทราบก่อนกรอกต่อ ทุกครั้งที่เลือก (ผู้ใช้สั่ง 25/11/2026) — เก็บว่ารับทราบประเภทไหนไปแล้ว
  const [ackedType, setAckedType] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [fundId, setFundId] = useState('');
  // วงเงินเห็นเฉพาะสาขาของศูนย์และแผนกที่เลือก และเลือกวงเงินของแผนกนั้นให้ — "ดูทุกวงเงิน" ถ้าต้องใช้วงอื่น (ผู้ใช้สั่ง 29/10/2026)
  const [fundPicked, setFundPicked] = useState(false);
  const [showAllFunds, setShowAllFunds] = useState(false);
  // ศูนย์และแผนกของผู้เบิก — เลือกตามศูนย์+แผนกของผู้เบิกให้ก่อน ผู้เปิดใบเปลี่ยนเองได้ (ผู้ใช้สั่ง 29/10/2026)
  const [costCenter, setCostCenter] = useState('');
  const [costCenterPicked, setCostCenterPicked] = useState(false);
  // dropdown เห็นเฉพาะศูนย์ของผู้เบิก (เช่น Bangkok HQ → สกท) — กด "ดูทุกศูนย์" ถ้าต้องเบิกให้ศูนย์อื่น
  const [showAllCenters, setShowAllCenters] = useState(false);
  const myCenter = centerOfSite(user?.site);
  const ccGroups = useMemo(
    () => (showAllCenters ? COST_CENTER_GROUPS : costCenterGroupsForSite(user?.site)),
    [showAllCenters, user?.site],
  );
  const [header, setHeader] = useState<Record<string, unknown>>(() => ({ expense_date: bangkokToday() }));
  const [rows, setRows] = useState<Row[]>([]);
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [ddNo, setDdNo] = useState('');
  const [addMany, setAddMany] = useState(false);
  const [dups, setDups] = useState<DupHint[]>([]);
  const [saving, setSaving] = useState(false);
  const [route, setRoute] = useState<RoutePreview | null>(null);
  // หัก ณ ที่จ่าย (ข้อ 12): ผู้เบิกใส่ยอดเอง ปุ่ม 1%/3% ช่วยคำนวณ · เจ้าที่จ่ายบ่อย (ข้อ 13) เตือนจากยอดเดือนนี้
  // ช่องนี้คือ "ยอดก่อนหัก" (ว่าง = ไม่หัก) · ยอดหัก = ยอดก่อนหัก × อัตรา · legacyWht = ยอดหักของใบเก่าที่ไม่ตรงอัตราไหน (โชว์ไว้ ไม่ให้หาย)
  const [whtBase, setWhtBase] = useState('');
  const [whtRate, setWhtRate] = useState<number | null>(null);
  const [legacyWht, setLegacyWht] = useState(0);
  const [payeeInfo, setPayeeInfo] = useState<PayeeMonth | null>(null);

  const type = useMemo(() => types?.find(t => t.code === typeCode) ?? null, [types, typeCode]);
  const spec = type?.spec ?? {};
  const itemBased = isItemBased(spec);
  const period = periodOf(rows);
  const attachedCounts: Record<string, number> = { ...existingFiles };
  for (const [key, list] of Object.entries(files)) attachedCounts[key] = (attachedCounts[key] ?? 0) + list.length;
  const total = itemBased ? claimTotal(rows) : claimTotal(itemsFrom(header));
  const whtError = whtBaseProblem(whtBase, total, legacyWht > 0 ? undefined : whtRate);
  const whtAmount = whtError ? 0 : legacyWht > 0 && !whtRate ? legacyWht : whtAmountOf(whtBase, whtRate);
  const payeeName = String(header.payee_name ?? '').trim();
  useEffect(() => {
    const month = String(header.expense_date ?? '').slice(0, 7);
    if (!payeeName || payeeName.length < 2 || !month) { setPayeeInfo(null); return; }
    const timer = setTimeout(() => {
      // แก้ใบเดิม: ไม่นับยอดเก่าของใบนี้ซ้ำ
      payeeMonth(payeeName, month, editClaim?.id).then(setPayeeInfo).catch(() => setPayeeInfo(null));
    }, 500);
    return () => clearTimeout(timer);
  }, [payeeName, header.expense_date, editClaim?.id]);
  const payeeNote = payeeWarning(payeeInfo, total, whtAmount);

  // ใบนี้จะไปหาใคร (TOA): เจ้าของเงินสดอนุมัติเองได้ → ไม่มีขั้นหัวหน้า · ถามใหม่เมื่อวงเงินหรือยอดเปลี่ยน (7/11/2026)
  useEffect(() => {
    if (!fundId || total <= 0) { setRoute(null); return; }
    const timer = setTimeout(() => {
      previewRoute(fundId, total.toFixed(2), type?.code).then(setRoute).catch(() => setRoute(null));
    }, 400);
    return () => clearTimeout(timer);
  }, [fundId, total, type?.code]);

  useEffect(() => {
    (async () => {
      try {
        const [t, f] = await Promise.all([getExpenseTypes(), getFunds()]);
        setTypes(t); setFunds(f);
        if (t.length === 1) setTypeCode(t[0].code);
      } catch (err) {
        setTypes([]); setFunds([]);
        showAlert({ icon: 'error', title: 'โหลดข้อมูลตั้งต้นไม่สำเร็จ', text: (err as Error).message });
      }
    })();
  }, []);

  // โหลดใบที่จะแก้ + ไฟล์ที่แนบไว้แล้ว — แก้ได้เฉพาะผู้เปิดใบ และเฉพาะใบที่ถูกตีกลับ
  useEffect(() => {
    if (!editId || loading) return;
    let alive = true;
    (async () => {
      try {
        const c = await getClaim(editId);
        if (!alive) return;
        if (!canEditReturned(c, user?.employee_id)) {
          setEditError(c.status !== 'RETURNED' && c.status !== 'SENT_BACK' ? `ใบ ${c.form_id} ไม่ได้อยู่ในสถานะตีกลับ แก้ไม่ได้แล้ว` : 'แก้ได้เฉพาะใบที่คุณเปิดเอง หรือใบตีกลับของคนแผนกเดียวกัน');
          return;
        }
        try {
          const res = await fetch(`/api/uploads3?form_id=${encodeURIComponent(editId)}`, { cache: 'no-store' });
          if (res.ok && alive) setExistingFiles(fileCounts(((await res.json()) as { files?: { folder?: string | null }[] }).files ?? []));
        } catch { /* นับไฟล์เดิมไม่ได้ BE ยังเช็กเอกสารครบตอนอนุมัติ */ }
        const p = editPrefill(c);
        setCostCenter(p.costCenter); setCostCenterPicked(true);
        setFundId(p.fundId);
        setDdNo(p.ddNo);
        const w = restoreWht(c);
        setWhtBase(w.base); setWhtRate(w.rate); setLegacyWht(w.legacyAmount);
        setEditClaim(c);
        setTypeCode(p.typeCode);
      } catch (err) {
        if (alive) setEditError((err as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [editId, loading, user?.employee_id]);

  // เปลี่ยนประเภท = เริ่มกรอกใหม่ เพราะช่องและหมวดไฟล์มาจาก spec ของประเภทนั้น — วันที่ขอเบิกกลับเป็นวันนี้เสมอ
  // ช่องที่ spec ตั้งค่าตั้งต้นไว้ (เช่น พจส./พจร. = พจส.) เติมให้ตั้งแต่แรก
  useEffect(() => {
    if (editClaim && typeCode === editClaim.expense_type) {
      if (prefilled.current || !types) return;
      const p = editPrefill(editClaim);
      setHeader(p.header); setRows(p.rows); setFiles({}); setDups([]);
      prefilled.current = true;
      return;
    }
    setHeader(blankHeader(types?.find(t => t.code === typeCode)?.spec, bangkokToday()));
    setRows([]); setFiles({}); setDups([]);
  }, [typeCode, types, editClaim]);

  // ค่าตั้งต้นจากแผนกของผู้เบิก (map ที่ผู้ใช้อนุมัติ) — อยู่ในศูนย์ของผู้เบิกเสมอ จึงอยู่ในตัวเลือกที่เห็น
  useEffect(() => {
    if (costCenterPicked) return;
    setCostCenter(defaultCostCenterForUser(user));
  }, [user, costCenterPicked]);
  // รหัสค่าใช้จ่ายของผู้เบิกจับจากแผนกของผู้เปิดใบ เปลี่ยนเองไม่ได้ (บัญชีขอ 2/12/2026 · LB-A04-2612-008 คน OD เลือกเป็น 3A04)
  // แผนกที่ map ไม่ได้ยังเลือกเองได้ · superadmin เลือกได้เสมอ (เปิดแทนคนอื่น)
  const canPickFund = !!user?.is_petty_super || PETTY_FUND_PICK_IDS.includes(String(user?.employee_id ?? ''));
  const ownCostCenter = defaultCostCenterForUser(user);
  // รหัสใบสำคัญจ่าย = รหัสแผนกของ user ผู้ขอเบิกเสมอ (ผู้ใช้สั่ง 4/12/2026) แม้เบิกให้ศูนย์อื่น — เลิกเสนอจาก พจส./พจร.+ฟลีท
  // ส่งค่าไปตรง ๆ ไม่ส่งว่าง เพราะ BE เติมจากคนขับ/รถให้เมื่อว่าง (petty_routes expense_code_for) · แก้ใบเดิมใช้ศูนย์ของใบ
  const expenseCode = (!editing && ownCostCenter) || costCenter;
  // เบิกให้ศูนย์/แผนกอื่นได้ แต่ต้องกดยืนยันก่อนปลดล็อก และกล่องส่งใบเตือนอีกรอบ (Bew 2/12/2026)
  const [otherCenter, setOtherCenter] = useState(false);
  const costCenterLocked = !editing && !!ownCostCenter && !canPickFund && !otherCenter;
  const isOtherCenter = !editing && !!ownCostCenter && !!costCenter && costCenter !== ownCostCenter;
  useEffect(() => {
    if (costCenterLocked && costCenter !== ownCostCenter) setCostCenter(ownCostCenter);
  }, [costCenterLocked, ownCostCenter, costCenter]);

  async function unlockOtherCenter() {
    const res = await pettyConfirm({
      icon: 'warning',
      title: 'เบิกให้ศูนย์หรือแผนกอื่น?',
      html: `ตอนนี้ใช้ <b>${costCenterLabel(ownCostCenter)}</b> ตามแผนกของคุณ<br>`
        + 'ถ้าเปลี่ยน รหัสค่าใช้จ่ายและวงเงินสดย่อยจะเปลี่ยนตามศูนย์ที่เลือก<br>'
        + '<span style="font-size:.875em;color:#6b7f9e">ใช้เฉพาะค่าใช้จ่ายที่เป็นของศูนย์หรือแผนกนั้นจริง ฝ่ายบัญชีตรวจทุกใบ</span>',
      confirmButtonText: 'เลือกศูนย์อื่น',
      cancelButtonText: 'ใช้แผนกของฉัน',
    });
    if (!res.isConfirmed) return;
    setOtherCenter(true);
    setShowAllCenters(true);
  }

  function backToOwnCenter() {
    setOtherCenter(false);
    setCostCenter(ownCostCenter);
  }

  // วงเงินสดย่อยเปิดให้เลือกได้เลย ตั้งต้นที่วงที่ระบบล็อกตามแผนก+สาขา ไม่ต้องกดปลดล็อก/ยืนยัน (Bew 14/12/2026)
  function backToLockedFund() {
    setFundPicked(false);
    setShowAllFunds(false);
  }

  // เลือกศูนย์แล้วไม่มีวงเงินที่เบิกประเภทนี้ได้ — แจ้งทันที ไม่ต้องรอไปเห็นช่องวงเงินว่าง
  function pickCostCenter(code: string) {
    setCostCenter(code);
    setCostCenterPicked(true);
    if (!code || !typeCode || !funds) return;
    const hasFund = fundsForExpenseType(typeCode, fundsInCenter(funds, code, user?.site)).length > 0;
    if (!hasFund) {
      showAlert({ ...pettySwalTheme(), icon: 'warning', title: 'ศูนย์นี้ยังไม่มีวงเงินที่เบิกประเภทนี้ได้',
        text: `${costCenterLabel(code)} ไม่มีวงเงินสดย่อยสำหรับ ${type?.name_th ?? 'ประเภทนี้'} — เลือกศูนย์อื่น หรือติดต่อฝ่ายบัญชี` });
    }
  }

  // วงเงินที่เลือกได้: สาขาของศูนย์และแผนก (หรือทั้งหมดถ้ากดดูทุกวงเงิน) และแผนกที่บัญชีให้เบิกประเภทนี้
  const shownFunds = useMemo(() => {
    const base = !funds ? [] : showAllFunds ? funds : fundsInCenter(funds, costCenter, user?.site);
    return fundsForExpenseType(typeCode, base);
  }, [funds, showAllFunds, costCenter, user?.site, typeCode]);
  const fundsFiltered = !showAllFunds && !!funds && fundsInCenter(funds, costCenter, user?.site).length < funds.length;

  // วงเงินล็อกตามแผนก+สาขาของศูนย์และแผนกที่เลือก ไม่มีใช้วงเงินฝ่ายบัญชีสาขาเดียวกัน (ผู้ใช้สั่ง 7/11/2026)
  // superadmin ของเครื่องทดสอบ และ superadmin ตัวจริง (670108) เลือกวงเงินเองได้ (ผู้ใช้สั่ง 16/11/2026 "ยกเว้นฉันที่เป็น superadmin")
  // ฝ่ายที่แยกวงตามแผนกผู้เบิก (ศลบ ยานยนต์ 30/12/2026) ใช้แผนก HR ของคนที่เข้าระบบ — BE ล็อกด้วยแผนกเดียวกันนี้
  const claimerDepartment = user?.department_id ?? null;
  const locked = useMemo(() => lockedFundFor(funds ?? [], costCenter, typeCode, claimerDepartment),
    [funds, costCenter, typeCode, claimerDepartment]);
  const isOtherFund = !editing && !canPickFund && !!fundId && fundId !== String(locked.fund?.id ?? '');
  useEffect(() => {
    if (editing) return;  // แก้ใบ: วงเงินคงเดิมของใบ (BE ไม่รับเปลี่ยนวงเงินตอนแก้)
    setFundId(id => {
      if (fundPicked && shownFunds.some(f => String(f.id) === id)) return id;
      if (!canPickFund && locked.fund && shownFunds.some(f => f.id === locked.fund!.id)) return String(locked.fund.id);
      return fundForCostCenter(shownFunds, costCenter, claimerDepartment) || (shownFunds.length === 1 ? String(shownFunds[0].id) : '');
    });
  }, [shownFunds, costCenter, fundPicked, canPickFund, locked, editing, claimerDepartment]);

  // เตือนซ้ำขณะกรอก — ด่านจริงอยู่ที่ BE ตอนอนุมัติ ตรงนี้ให้เห็นก่อนจะส่ง
  const editClaimId = editClaim?.id;
  useEffect(() => {
    if (!typeCode || rows.length === 0) { setDups([]); return; }
    const timer = setTimeout(async () => {
      const hints: DupHint[] = [];
      for (const [index, row] of rows.entries()) {
        const params = dupCheckParams(typeCode, row, header.payee_name);
        if (!params) continue;
        try {
          const res = await checkDuplicate({ ...params, exclude_claim_id: editClaimId });
          res.hard.forEach(d => hints.push({ line_no: index + 1, level: 'hard',
            message: d.message ?? 'เบิกไปแล้ว', form_id: d.form_id }));
          res.soft.forEach(d => hints.push({ line_no: index + 1, level: 'soft',
            message: d.message ?? 'อาจซ้ำ', form_id: d.form_id }));
        } catch { /* ปล่อยผ่าน — BE เป็นผู้ตัดสินจริงตอนอนุมัติ */ }
      }
      setDups(withoutOwnClaim(hints, editId));
    }, 600);
    return () => clearTimeout(timer);
  }, [rows, typeCode, header.payee_name, editId, editClaimId]);

  const requiredMissing = (() => {
    if (!type || !fundId) return 'เลือกประเภทการเบิกและวงเงินสดย่อยก่อน';
    if (!costCenter) return 'ยังไม่เลือกศูนย์และแผนก';
    for (const f of headerFieldsFor(spec, header)) {
      if (f.auto) continue;
      const filled = f.type === 'truck'
        ? String(header.truck_code ?? '').trim() !== ''
        : String(header[f.key] ?? '').trim() !== '';
      if (f.required && !filled) return `ยังไม่กรอก ${f.label}`;
      if (f.type === 'id_card') {
        const idProblem = thaiIdError(String(header[f.key] ?? ''));
        if (idProblem) return idProblem;
      }
      if (f.key === 'payee_name') {
        const problem = payeeBankProblem(spec, header, attachedCounts[PAYEE_QR_FOLDER] ?? 0);
        if (problem) return problem;
      }
    }
    if (itemBased) {
      if (rows.length === 0) return 'ยังไม่มีรายการ';
      for (const [i, row] of rows.entries()) {
        for (const f of (spec.item_fields ?? [])) {
          if (f.key === 'truck') {
            if (f.required && !String(row.truck_code ?? '').trim()) return `แถวที่ ${i + 1} ยังไม่ระบุรถ`;
            continue;
          }
          if (f.required && fieldApplies(f, row) && String(row[f.key] ?? '').trim() === '') {
            return `แถวที่ ${i + 1} ยังไม่กรอก ${f.label}`;
          }
        }
      }
    } else if (!String(header.rate ?? '').trim()) {
      return 'ยังไม่กรอกจำนวนเงิน';
    }
    const cap = claimCapProblem(total);
    if (cap) return cap;
    if (whtError) return whtError;
    const role = itemBased ? singleDriverRoleProblem(type.code, rows) : null;
    if (role) return role;
    // สลิปโอนเป็นของเจ้าของเงินสด แนบตอนอนุมัติจ่าย — ตอนเปิดใบไม่บังคับ
    const fileProblem = missingAtCreate(spec, attachedCounts);
    if (fileProblem) return fileProblem;
    const hard = dups.filter(d => d.level === 'hard');
    if (hard.length) return `แถวที่ ${hard[0].line_no} เบิกไปแล้ว — แก้หรือลบแถวนั้นก่อน`;
    return null;
  })();

  // บัญชีส่งกลับ (21/12/2026): ยอดเท่าเดิม → ตรงกลับบัญชี · ยอดเปลี่ยน → อนุมัติใหม่ตาม TOA แล้วกลับเข้ารอบเดิม
  // เจ้าของเงินสดตีกลับหลังจ่าย (22/12/2026): ยอดเท่าเดิม → รอส่งเคลียร์ · ยอดเปลี่ยน → อนุมัติใหม่แล้วรอส่งเคลียร์
  const sentBack = sentBackRoute(editClaim, total);
  const sendTo = sentBack === 'accounting' ? 'บัญชีโดยตรง (ยอดเท่าเดิม ไม่ต้องอนุมัติใหม่)'
    : sentBack === 'holder' ? 'เจ้าของเงินสด รอส่งเคลียร์ (ยอดเท่าเดิม ไม่ต้องอนุมัติใหม่)'
    : sentBack === 'reapprove' ? `อนุมัติใหม่ก่อน — ${routeHint(route)} · อนุมัติแล้ว${editClaim?.status === 'SENT_BACK' ? 'กลับเข้ารอบเดิมที่บัญชี' : 'กลับไปรอส่งเคลียร์'}`
    : routeHint(route);

  // ทบทวนก่อนส่ง (ปุ่ม action ทุกปุ่มต้องมีป๊อปอัปยืนยัน — Bew 30/10/2026)
  async function confirmSubmit() {
    if (!type || requiredMissing) return;
    const fund = funds?.find(f => String(f.id) === fundId);
    const payee = String(header.payee_name ?? '').trim();
    const bank = payeeBankText(header);
    const fileCount = Object.values(files).reduce((s, list) => s + list.length, 0);
    const soft = dups.filter(d => d.level === 'soft');
    const ok = await pettyReview({
      title: sentBack === 'accounting' ? `ส่งใบ ${editId} ที่แก้แล้วกลับให้บัญชี` : sentBack === 'holder' ? `ส่งใบ ${editId} ที่แก้แล้วกลับให้เจ้าของเงินสด` : editing ? `ส่งใบ ${editId} ที่แก้แล้วขออนุมัติใหม่` : 'ส่งใบเบิกให้ผู้อนุมัติ',
      rows: [
        ['ประเภท', type.name_th],
        ['ศูนย์และแผนก', costCenterLabel(costCenter)],
        ['รหัสใบสำคัญจ่าย', expenseCode ? expenseCodeLabel(expenseCode) : 'ตามแผนกผู้เบิก'],
        ['วงเงินสดย่อย', fund ? fundLabelWithHolder(fund) : '-'],
        ['วันที่ขอเบิก', formatDate(String(header.expense_date ?? '')) || String(header.expense_date ?? '')],
        ...(payee ? [['จ่ายให้', bank ? `${payee}\n${bank}` : payee] as [string, string]] : []),
        ...(itemBased ? [['รายการ', `${rows.length} รายการ`] as [string, string]] : []),
        ['ยอดรวม', `${baht2(total)} บาท`],
        ...(whtAmount > 0 ? [['หัก ณ ที่จ่าย', `${baht2(whtAmount)} บาท · โอนจริง ${baht2(netAmount(total, whtAmount))} บาท`] as [string, string]] : []),
        ['ไฟล์แนบ', editing ? `ไฟล์เดิม ${Object.values(existingFiles).reduce((a, b) => a + b, 0)} · ใหม่ ${fileCount} ไฟล์` : `${fileCount} ไฟล์`],
        ['เลข DD', ddNo.trim() || 'กรอกทีหลัง'],
        ['ส่งไปที่', sendTo],
      ],
      // หัก ณ ที่จ่ายไม่บังคับเสมอ (1/12/2026) — ไม่เตือนเรื่องเจ้าที่จ่ายเกิน 1,000 ในกล่องยืนยัน
      warning: [
        isOtherFund ? `ใช้วงเงินที่เลือกเอง ไม่ใช่วงที่ระบบล็อก (${locked.fund ? fundLabelWithHolder(locked.fund) : '-'}) — ตรวจกับเจ้าของวงเงินก่อนส่ง` : '',
        isOtherCenter ? `เบิกให้ศูนย์อื่น ไม่ใช่แผนกของคุณ (${costCenterLabel(ownCostCenter)}) — ตรวจว่าถูกศูนย์ก่อนส่ง` : '',
        soft.length ? `มี ${soft.length} แถวที่อาจซ้ำ — ผู้อนุมัติจะเห็นคำเตือนนี้` : '',
        sentBack === 'reapprove' ? `ยอดเปลี่ยนจาก ${baht2(Number(editClaim?.amount ?? 0))} เป็น ${baht2(total)} บาท ไม่ตรงกับเงินที่โอนไปแล้ว — ใบต้องอนุมัติใหม่ ส่วนต่างให้ตกลงกับเจ้าของเงินสด` : '',
      ].filter(Boolean).join(' · ') || null,
      confirmButtonText: sentBack === 'accounting' ? 'ส่งกลับให้บัญชี' : sentBack === 'holder' ? 'ส่งกลับให้เจ้าของเงินสด' : 'ส่งให้ผู้อนุมัติ',
      cancelButtonText: 'กลับไปแก้ไข',
    });
    if (ok) await submit();
  }

  async function submit() {
    if (!type) return;
    setSaving(true);
    try {
      const items = itemBased ? rows.map(r => dropInapplicable(spec, r) as typeof r) : itemsFrom(header);
      const body = claimPayload({
        fund_id: Number(fundId),
        expense_type: type.code,
        expense_date: String(header.expense_date || bangkokToday()),
        payee_name: (header.payee_name as string) ?? null,
        driver_employee_id: (header.driver_employee_id as string) ?? null,
        driver_name: (header.driver as string) ?? null,
        receipt_no: (header.receipt_no as string) ?? null,
        dd_no: (usesDd(spec) && ddNo.trim()) || null,
        cost_center: costCenter,
        fund_override: isOtherFund,
        expense_code: expenseCode || null,
        wht_amount: whtAmount,
        wht_applicable: whtAmount > 0,
        // เก็บค่าที่กรอกไว้ให้เปิดแก้แล้วคืนได้ · ไม่หัก = ไม่ใส่สองช่องนี้
        detail: whtAmount > 0 && whtRate && Number(whtBase) > 0
          ? { ...dropInapplicableHeader(spec, header), wht_base: Number(whtBase), wht_rate: whtRate }
          : Object.fromEntries(Object.entries(dropInapplicableHeader(spec, header)).filter(([k]) => k !== 'wht_base' && k !== 'wht_rate')),
      }, items);

      const claim = editId ? await updateClaim(editId, body) : await createClaim(body);

      const failed: string[] = [];
      for (const [folder, list] of Object.entries(files)) {
        if (list.length) failed.push(...await uploadPettyFiles(claim.form_id, folder, list));
      }
      if (failed.length) {
        showAlert({ icon: 'warning', title: 'เปิดใบแล้ว แต่มีไฟล์ขึ้นไม่ครบ',
          text: `ไฟล์ที่ไม่ขึ้น: ${failed.join(', ')} — เปิดใบแล้วแนบเพิ่มได้` });
      } else {
        showSuccess(editId ? `ส่งใบ ${claim.form_id} ที่แก้แล้ว` : `เปิดใบ ${claim.form_id} แล้ว`,
          claim.status === 'AWAITING_REVIEW' ? 'ยอดเท่าเดิม ใบกลับไปรอบัญชีตรวจ'
            : claim.status === 'APPROVED' ? 'ยอดเท่าเดิม ใบกลับไปให้เจ้าของเงินสดส่งเคลียร์'
            : claim.status === 'PENDING_APPROVAL' ? 'ยอดอยู่ในอำนาจเจ้าของเงินสด ใบไปรอเจ้าของเงินสดอนุมัติจ่ายเลย' : 'ใบไปรอหัวหน้าอนุมัติก่อน');
      }
      router.push(editId ? `/finance/petty/${encodeURIComponent(claim.form_id)}` : '/finance/petty');
    } catch (err) {
      showAlert({ icon: 'error', title: editId ? 'ส่งใบที่แก้ไม่สำเร็จ' : 'เปิดใบไม่สำเร็จ', text: (err as Error).message });
    } finally { setSaving(false); }
  }

  // โหลดอยู่ในโครงหน้าเดียวกับหน้าจริง — หัวเรื่อง/Navbar/ผู้เบิกไม่กระพริบหรือขยับตอนข้อมูลตั้งต้นมาถึง
  const title = editing ? `แก้ไขใบเบิก ${editId}` : TITLE;
  if (editError) {
    return (
      <PettyPage title={title}>
        <EmptyState title="แก้ใบนี้ไม่ได้" text={editError} />
      </PettyPage>
    );
  }
  if (loading || types === null || funds === null || (editing && !prefilled.current)) {
    return (
      <PettyPage title={title}>
        <Section band index={1} label="ข้อมูลการเบิก">
          <div className="py-10"><MascotLoader text="กำลังเตรียมแบบฟอร์ม" size={80} /></div>
        </Section>
      </PettyPage>
    );
  }

  if (funds.length === 0) {
    return (
      <PettyPage title={title}>
        <EmptyState title="ยังไม่มีวงเงินสดย่อยที่เปิดใบได้" text="ให้ผู้ดูแลระบบตั้งวงเงิน (สาขา · แผนก · ผู้อนุมัติ) ที่หน้าตั้งค่าก่อน" />
      </PettyPage>
    );
  }

  const visibleHeader = headerFieldsFor(spec, header).filter(f => !f.auto);
  // DD ตาม spec ของประเภท — ค่าทางด่วน/ค่าเดินทางไม่มี DD (ช่องซ่อน) · บังคับเมื่อมีกติกา dd_no และยอดถึง 500
  const hasDd = usesDd(spec);
  const ddRule = (spec.rules ?? []).some(r => r.require_field === 'dd_no');
  const needsDd = ddRule && total >= 500 && !ddNo.trim();
  const hasFiles = (spec.attachments ?? []).length > 0;
  // หมวดที่บังคับเฉพาะบางกรณี (เช่น สำเนาบัตรเมื่อโอนเข้าบุคคล) — บอกเงื่อนไขบนช่องแนบเลย
  const conditionOf = Object.fromEntries(requiredDocs(spec).filter(d => d.condition).map(d => [d.key, d.condition!]));

  const acked = editing || (!!typeCode && ackedType === typeCode);
  const footer = type && acked ? (
    <StickyBar>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-ink-500">ยอดรวม{whtAmount > 0 && !whtError ? ` · โอนจริง ${baht2(netAmount(total, whtAmount))}` : ''}</p>
          <p className="font-display text-xl font-semibold leading-tight tabular-nums text-ink-900 sm:text-2xl">{baht2(total)}</p>
          <p className="truncate text-xs text-ink-500" aria-live="polite">{requiredMissing ?? 'กรอกครบแล้ว พร้อมส่ง'}</p>
        </div>
        <Button tone="primary" size="lg" disabled={saving || !!requiredMissing} onClick={() => void confirmSubmit()} className="shrink-0">
          {saving ? 'กำลังส่ง…' : sentBack === 'accounting' ? 'ส่งกลับให้บัญชี' : sentBack === 'holder' ? 'ส่งกลับให้เจ้าของเงินสด' : editing ? 'ส่งขออนุมัติอีกครั้ง' : 'ส่งให้ผู้อนุมัติ'}
        </Button>
      </div>
    </StickyBar>
  ) : undefined;

  // ขั้นตอนไล่จากบนลงล่าง (ผู้ใช้สั่ง 16/11/2026) — เลขขั้นนับต่อกันเอง ประเภทที่ไม่มีตารางรายการไม่มีขั้น "รายการ"
  let step = 0;
  const next = () => ++step;
  const isPayeeKey = (k: string) => k.startsWith('payee_') || k === 'payment_method';
  const detailFields = visibleHeader.filter(f => !isPayeeKey(f.key));
  const payeeFields = visibleHeader.filter(f => isPayeeKey(f.key));
  const filled = (f: { key: string; type?: string; required?: boolean }) =>
    !f.required || (f.type === 'truck' ? !!String(header.truck_code ?? '').trim() : String(header[f.key] ?? '').trim() !== '');
  const rowsDone = rows.length > 0 && rows.every(row => (spec.item_fields ?? []).every(f =>
    !f.required || !fieldApplies(f, row) || (f.key === 'truck' ? !!String(row.truck_code ?? '').trim() : String(row[f.key] ?? '').trim() !== '')));
  const payeeDone = !!payeeName && !payeeBankProblem(spec, header, attachedCounts[PAYEE_QR_FOLDER] ?? 0);
  // ค่าชั่งปน พจส./พจร. — เตือนที่ส่วนรายการทันที ไม่ต้องรอกรอกช่องอื่นครบ (16/11/2026)
  const roleMix = itemBased ? singleDriverRoleProblem(type?.code ?? '', rows) : null;

  return (
    <PettyPage title={title} footer={footer}>
      {editClaim?.status === 'SENT_BACK' && (
        <div className="mb-4 rounded-[12px] border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800" role="note">
          <p><span className="font-medium">บัญชีส่งกลับ:</span> {editClaim.review_remark || '-'}</p>
          <p className="mt-1 text-xs">ใบนี้จ่ายเงินไปแล้ว {baht2(Number(editClaim.amount))} บาท · ยอดเท่าเดิมส่งตรงกลับบัญชี · ยอดเปลี่ยนต้องอนุมัติใหม่ก่อน แล้วกลับเข้ารอบเดิม</p>
        </div>
      )}
      {editClaim?.status !== 'SENT_BACK' && editClaim?.return_reason && (
        <div className="mb-4 rounded-[12px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="note">
          <span className="font-medium">เหตุที่ถูกตีกลับ:</span> {editClaim.return_reason}
          {editClaim.returned_after_pay && (
            <p className="mt-1 text-xs">ใบนี้จ่ายเงินไปแล้ว {baht2(Number(editClaim.amount))} บาท · ยอดเท่าเดิมส่งแล้วไปรอส่งเคลียร์เลย · ยอดเปลี่ยนต้องอนุมัติใหม่ก่อน</p>
          )}
        </div>
      )}
      <StepSection index={next()} label="ประเภทการเบิก" done={!!type && acked}
        hint={editing ? 'แก้ใบเดิม ประเภทเปลี่ยนไม่ได้ ถ้าผิดประเภทให้เปิดใบใหม่' : undefined}>
        <label htmlFor="petty-type" className="sr-only">ประเภทการเบิก</label>
        {editing ? (
          <div id="petty-type" className={`${FIELD} flex items-center bg-gray-50 text-ink-900 hover:border-gray-200`} aria-readonly="true">{type?.name_th ?? typeCode}</div>
        ) : (
          <ExpenseTypeCombobox id="petty-type" types={types} value={typeCode} onChange={setTypeCode} />
        )}
        {type && !acked && (
          <div className="mt-4">
            <PettyTypeGuide spec={spec} code={type.code} typeName={type.name_th}
              onAck={() => { setAckedType(type.code); setGuideOpen(false); }} />
          </div>
        )}
        {type && acked && (guideOpen ? (
          <div className="mt-4"><PettyTypeGuide spec={spec} code={type.code} typeName={type.name_th} onClose={() => setGuideOpen(false)} /></div>
        ) : (<>
          <div className="mt-4"><PettyTypeNote spec={spec} typeName={type.name_th} /></div>
          <button type="button" onClick={() => setGuideOpen(true)}
            className="mt-2 text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800">ดูวิธีกรอกอีกครั้ง</button>
        </>))}
        {!type && <p className="mt-2 text-sm text-ink-500">เลือกประเภทก่อน แล้วขั้นถัดไปจะขึ้นตามประเภท</p>}
      </StepSection>

      {type && acked && (<>
        {/* วันที่ ศูนย์ และวงเงินอยู่ส่วนเดียวกัน (ผู้ใช้สั่ง 2/12/2026) — วงเงินขึ้นกับศูนย์ที่เลือก */}
        <StepSection index={next()} label="วันที่ ศูนย์ และวงเงินสดย่อย" done={!!header.expense_date && !!costCenter && !!fundId}
          hint={total > 0 && !!fundId ? sendTo : editing ? 'แก้ใบเดิม ศูนย์และวงเงินคงเดิม' : canPickFund ? 'คุณเป็น superadmin เลือกวงเงินเองได้ ไม่ล็อกตามแผนก' : isOtherFund ? 'เลือกวงเงินเอง ไม่ใช้วงที่ระบบเลือก' : 'ระบบเลือกวงเงินตั้งต้นให้ตามแผนกและสาขา เปลี่ยนได้'}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className={LABEL}>วันที่ขอเบิก<Req /></span>
              <DateField value={String(header.expense_date ?? '')} aria-label="วันที่ขอเบิก"
                onChange={iso => setHeader({ ...header, expense_date: iso })} />
            </label>
          <label className="block">
            <span className={LABEL}>ศูนย์และแผนก<Req /></span>
            <PettySelect value={costCenter} onChange={pickCostCenter} aria-label="ศูนย์และแผนก"
              disabled={editing || costCenterLocked}
              title={editing ? 'แก้ใบเดิม ศูนย์และแผนกคงเดิมตามวงเงินของใบ' : costCenterLocked ? 'ตามแผนกของผู้เปิดใบ' : undefined}
              placeholder="เลือกศูนย์และแผนก"
              options={ccGroups.flatMap(g => g.items.map(c => ({ value: c.code, label: `${c.code} ${c.name}`, group: g.center })))} />
            {costCenterLocked && (
              <span className="mt-1 block text-xs text-ink-500">
                ตามแผนกของคุณ ใช้เป็นรหัสค่าใช้จ่ายของผู้เบิก ·{' '}
                <button type="button" onClick={() => void unlockOtherCenter()} className="font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900">เบิกให้ศูนย์อื่น</button>
              </span>
            )}
            {otherCenter && !editing && (
              <span className={`mt-1 block text-xs ${isOtherCenter ? 'font-medium text-amber-700' : 'text-ink-500'}`}>
                {isOtherCenter ? 'เบิกให้ศูนย์อื่น ไม่ใช่แผนกของคุณ' : 'เลือกศูนย์และแผนกที่จะเบิกให้'} ·{' '}
                <button type="button" onClick={backToOwnCenter} className="font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900">กลับใช้แผนกของฉัน</button>
              </span>
            )}
            {myCenter && !showAllCenters && !editing && !costCenterLocked && (
              <span className="mt-1 block text-xs text-ink-500">
                แสดงเฉพาะ {myCenter} ตามศูนย์ของคุณ ·{' '}
                <button type="button" onClick={() => setShowAllCenters(true)} className="font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900">ดูทุกศูนย์</button>
              </span>
            )}
          </label>
          {editing ? (
            <div className="block">
              <span className={LABEL}>วงเงินสดย่อย</span>
              <div className={`${FIELD} flex items-center bg-gray-50 text-ink-900 hover:border-gray-200`} aria-readonly="true">
                {(() => { const f = funds.find(x => String(x.id) === fundId); return f ? fundLabelWithHolder(f) : `วงเงิน #${fundId}`; })()}
              </div>
              <span className="mt-1 block text-xs text-ink-500">แก้ใบเดิม วงเงินคงเดิม</span>
            </div>
          ) : (
            <label className="block">
              <span className={LABEL}>วงเงินสดย่อย<Req /></span>
              <PettySelect value={fundId} onChange={v => { setFundId(v); setFundPicked(true); }} aria-label="วงเงินสดย่อย"
                placeholder="เลือกวงเงินสดย่อย"
                options={shownFunds.map(f => ({ value: String(f.id), label: fundLabelWithHolder(f) }))} />
              {typeCode && shownFunds.length === 0 && (
                <span className="mt-1 block text-xs text-ink-500">
                  {fundsFiltered ? 'ศูนย์นี้ยังไม่มีวงเงินที่เบิกประเภทนี้ได้' : 'ประเภทนี้ยังไม่มีวงเงินของแผนกที่บัญชีให้เบิกได้'}
                </span>
              )}
              {!canPickFund && isOtherFund && (
                <span className="mt-1 block text-xs font-medium text-amber-700">
                  ใช้วงเงินที่เลือกเอง ไม่ใช่วงที่ระบบเลือกตามแผนก ·{' '}
                  <button type="button" onClick={backToLockedFund} className="font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900">กลับใช้วงเงินที่ระบบเลือก</button>
                </span>
              )}
              {fundsFiltered && (
                <span className="mt-1 block text-xs text-ink-500">
                  แสดงเฉพาะวงเงินของศูนย์ที่เลือก ·{' '}
                  <button type="button" onClick={() => setShowAllFunds(true)} className="font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900">ดูทุกวงเงิน</button>
                </span>
              )}
            </label>
          )}
          </div>
        </StepSection>

        {detailFields.length > 0 && (
          <StepSection index={next()} label={`รายละเอียด${type.name_th}`} done={detailFields.every(filled)}>
            <div className="grid gap-4 sm:grid-cols-3">
              {detailFields.map(f => (
                <HeaderField key={f.key} field={f} value={header[f.key]} form={header}
                  onChange={patch => setHeader(h => ({ ...h, ...patch }))} />
              ))}
            </div>
          </StepSection>
        )}

        {itemBased && (
          <StepSection index={next()} label={spec.item_label ?? 'รายการ'} done={rowsDone && !roleMix}
            hint={roleMix ? <span className="font-medium text-rose-700">{roleMix}</span> : undefined}
            actions={period.from ? <span className="text-xs text-ink-500">ช่วงวันที่ {formatDate(period.from)} – {formatDate(period.to ?? period.from)}</span> : undefined}>
            <ItemGrid spec={spec} rows={rows} onChange={setRows} onAddMany={() => setAddMany(true)}
              dups={dups} />
          </StepSection>
        )}

        {payeeFields.length > 0 && (
          <StepSection index={next()} label="จ่ายให้" done={payeeDone && payeeFields.every(filled)}>
            <div className="grid gap-4 sm:grid-cols-3">
              {payeeFields.map(f => (
                <HeaderField key={f.key} field={f} value={header[f.key]} form={header}
                  onChange={patch => setHeader(h => ({ ...h, ...patch }))} />
              ))}
            </div>
            {/* QR / บาร์โค้ดของผู้รับเงิน ทุกประเภท ไม่บังคับ — เจ้าของเงินสดเห็นรูปในกล่องอนุมัติจ่าย (25/11/2026) */}
            <div className="mt-4 sm:max-w-sm">
              <PettyFileDrop label={PAYEE_QR_LABEL} max={PAYEE_QR_MAX}
                required={payeeAccountType(header) === 'bill'}
                note={payeeAccountType(header) === 'bill' ? 'ต้องแนบ · เจ้าของเงินสดเห็นตอนอนุมัติจ่าย' : 'ไม่บังคับ · เจ้าของเงินสดสแกนโอนได้เลย'}
                files={files[PAYEE_QR_FOLDER] ?? []}
                onChange={list => setFiles({ ...files, [PAYEE_QR_FOLDER]: list.slice(0, PAYEE_QR_MAX) })} />
            </div>
          </StepSection>
        )}

        {hasFiles && (
          <StepSection index={next()} label="หลักฐานประกอบการเบิก" done={!missingAtCreate(spec, attachedCounts)}
            hint={editing && Object.keys(existingFiles).length ? `ไฟล์ที่แนบไว้แล้ว ${Object.values(existingFiles).reduce((a, b) => a + b, 0)} ไฟล์ยังอยู่ในใบ แนบเพิ่มได้ที่นี่` : undefined}>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {(spec.attachments ?? []).map(a => (
              <PettyFileDrop key={a.key} label={a.label} required={a.required && !isHolderAttachment(a.key)} max={a.max}
                note={isHolderAttachment(a.key) ? 'เจ้าของเงินสดแนบตอนอนุมัติจ่าย ถ้ามีสลิปแล้วแนบมาได้เลย' : a.note || conditionOf[a.key]}
                tag={conditionOf[a.key] && !files[a.key]?.length ? 'มีเงื่อนไข' : undefined}
                files={files[a.key] ?? []}
                onChange={list => setFiles({ ...files, [a.key]: a.max ? list.slice(0, a.max) : list })} />
            ))}
          </div>
          </StepSection>
        )}

        <StepSection index={next()} label="รหัสใบสำคัญจ่าย" done={!!(expenseCode || costCenter)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>รหัสใบสำคัญจ่าย</span>
              <PettySelect value={expenseCode} onChange={() => {}} disabled aria-label="รหัสใบสำคัญจ่าย"
                options={[{ value: expenseCode, label: expenseCode ? expenseCodeLabel(expenseCode) : 'ยังไม่มีรหัสแผนก' }]} />
              <span className="mt-1 block text-xs text-ink-500">ตามแผนกของผู้ขอเบิก เปลี่ยนเองไม่ได้</span>
            </label>
          </div>
        </StepSection>

        <StepSection index={next()} label={hasDd ? 'DD และหัก ณ ที่จ่าย' : 'หัก ณ ที่จ่าย'} optional done={!whtError && !needsDd}>
          <div className="grid gap-4 sm:grid-cols-2">
            {hasDd && <label className="block">
              <span className={LABEL}>เลขที่ใบรับสินค้า (DD)</span>
              <input value={ddNo} onChange={e => setDdNo(e.target.value)} placeholder="กรอกทีหลังได้" className={FIELD} />
              <span className="mt-1 block text-xs text-ink-500">{needsDd ? 'ยอดตั้งแต่ 500 ต้องใส่ DD ก่อนส่งบัญชี กรอกตอนนี้หรือทีหลังก็ได้' : ddRule ? 'ยอดต่ำกว่า 500 ไม่ต้องใส่ DD' : 'ไม่บังคับ'}</span>
            </label>}
            <div>
              <label htmlFor="petty-wht" className={LABEL}>ยอดค่าใช้จ่ายก่อนหัก ณ ที่จ่าย (บาท)</label>
              <div className="flex items-center gap-2">
                <input id="petty-wht" value={whtBase} onChange={e => { setWhtBase(e.target.value); setLegacyWht(0); }} inputMode="decimal" placeholder="0.00"
                  aria-invalid={!!whtError} className={`${FIELD} min-w-0 flex-1 text-right tabular-nums`} />
                {WHT_RATES.map(r => {
                  const picked = whtRate === r.rate;
                  return (
                    <button key={r.rate} type="button" aria-pressed={picked} title={r.label} disabled={total <= 0 && !picked}
                      onClick={() => {
                        setLegacyWht(0);
                        if (picked) { setWhtRate(null); return; }
                        setWhtRate(r.rate);
                        if (!whtBase.trim() && total > 0) setWhtBase(total.toFixed(2));
                      }}
                      className={`h-11 shrink-0 rounded-xl border px-3 text-sm transition-all duration-200 disabled:text-ink-300 ${picked ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800' : 'border-gray-200 bg-white text-ink-700 hover:border-brand-600/40'}`}>
                      {r.label.split(' ')[0]}
                    </button>
                  );
                })}
                {(!!whtBase || !!whtRate || legacyWht > 0) && <button type="button" onClick={() => { setWhtBase(''); setWhtRate(null); setLegacyWht(0); }} className="shrink-0 text-xs text-ink-500 underline underline-offset-2">ไม่หัก</button>}
              </div>
              <span className={`mt-1 block text-xs ${whtError ? 'text-rose-600' : 'text-ink-500'}`}>
                {whtError
                  ?? (legacyWht > 0 && !whtRate ? `หัก ณ ที่จ่ายเดิม ${baht2(legacyWht)} บาท · โอนจริง ${baht2(netAmount(total, legacyWht))} บาท (เลือก 1% หรือ 3% ถ้าจะคิดใหม่)`
                    : whtAmount > 0 ? `หัก ณ ที่จ่าย ${baht2(whtAmount)} บาท · โอนจริง ${baht2(netAmount(total, whtAmount))} บาท`
                    : 'ไม่บังคับ · ใส่ยอดก่อนหัก แล้วเลือก 1% ค่าขนส่ง หรือ 3% ค่าบริการ')}
              </span>
              {payeeNote && <span className="mt-1 block text-xs text-ink-500">{payeeNote}</span>}
            </div>
          </div>
        </StepSection>

        <StepSection index={next()} label="ตรวจและส่ง" done={!requiredMissing}>
          <div className="grid gap-4 rounded-[12px] border border-[#dbe4f3] bg-[#f8fafd] p-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-500">ยอดรวม</dt><dd className="font-semibold tabular-nums text-ink-900">{baht2(total)} บาท</dd>
              {whtAmount > 0 && !whtError && (<>
                <dt className="text-ink-500">หัก ณ ที่จ่าย</dt><dd className="tabular-nums">{baht2(whtAmount)} บาท</dd>
                <dt className="text-ink-500">โอนจริง</dt><dd className="font-semibold tabular-nums">{baht2(netAmount(total, whtAmount))} บาท</dd>
              </>)}
              {total > 0 && !!fundId && (<><dt className="text-ink-500">ผู้อนุมัติ</dt><dd>{sendTo}</dd></>)}
              <dt className="text-ink-500">สถานะ</dt>
              <dd className={requiredMissing ? 'text-sun-700' : 'text-brand-800'}>{requiredMissing ?? 'กรอกครบแล้ว พร้อมส่ง'}</dd>
            </dl>
            <p className="text-xs text-ink-500 sm:max-w-[14rem] sm:text-right">ไม่เกิน {PETTY_CLAIM_CAP.toLocaleString('th-TH')} บาทต่อใบ · กดปุ่มส่งที่แถบล่างได้ตลอด</p>
          </div>
        </StepSection>
      </>)}

      {addMany && type && (addsByTruck(spec)
        ? <AddManyTrucksDialog spec={spec} onClose={() => setAddMany(false)} onAdd={extra => setRows([...rows, ...extra])} />
        : <AddManyRowsDialog spec={spec} onClose={() => setAddMany(false)} onAdd={extra => setRows([...rows, ...extra])} />)}
    </PettyPage>
  );
}
