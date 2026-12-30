import { describe, expect, test } from 'bun:test';
import {
  COST_CENTERS, COST_CENTER_GROUPS, centerOfSite, claimCostCenterLine, costCenterGroupsForSite, costCenterLabel,
  defaultCostCenterForUser, fundCostCenterLine, fundForCostCenter, fundsInCenter, isCostCenter, lockedFundFor,
} from './petty-cost-centers';

describe('รายการศูนย์และแผนก (จากผู้ใช้ 29/10/2026)', () => {
  test('ครบ 43 รหัส ไม่ซ้ำ', () => {
    expect(COST_CENTERS).toHaveLength(43);
    expect(new Set(COST_CENTERS.map(c => c.code)).size).toBe(43);
  });
  test('ชื่อตามที่ส่งมา', () => {
    expect(costCenterLabel('1400')).toBe('1400 สกท - ขาย');
    expect(costCenterLabel('2B02')).toBe('2B02 สสบ - ยานยนต์');
    expect(costCenterLabel('3B07')).toBe('3B07 ศลบ. - Business Development');
  });
  test('แบ่งกลุ่มตามศูนย์ สกท / สสบ / ศลบ เรียงตามรายการ', () => {
    expect(COST_CENTER_GROUPS.map(g => g.center)).toEqual(['สกท', 'สสบ', 'ศลบ']);
    expect(COST_CENTER_GROUPS.map(g => g.items.length)).toEqual([11, 15, 17]);
    expect(COST_CENTER_GROUPS[0].items[0].code).toBe('1400');
  });
  test('รหัสที่ไม่รู้จัก/ว่าง', () => {
    expect(isCostCenter('3B02')).toBe(true);
    expect(isCostCenter('9Z99')).toBe(false);
    expect(costCenterLabel('9Z99')).toBe('9Z99');
    expect(costCenterLabel(null)).toBe('');
  });
});

describe('ค่าตั้งต้นจากแผนกของผู้เบิก (ผู้ใช้อนุมัติ map 29/10/2026 · เปลี่ยนเองได้)', () => {
  const u = (site: string, division_code: string | null, department_id: number | null = null) =>
    ({ site, department_id, division: division_code ? { division_code } : null });
  const cases: [string, ReturnType<typeof u>, string][] = [
    ['Process Excellence (OPS) HQ → 1B06', u('Bangkok HQ', 'OPS', 29), '1B06'],
    ['Fuel Control (OPS) ลาดกระบัง → 3B06', u('Lat Krabang', 'OPS', 32), '3B06'],
    ['บัญชี สระบุรี → 2A04', u('Saraburi', 'ACC', 6), '2A04'],
    ['การเงิน HQ → 1A04', u('Bangkok HQ', 'FIN', 4), '1A04'],
    ['IT HQ → 1A05', u('Bangkok HQ', 'IT', 21), '1A05'],
    ['ค่าจ้างและสวัสดิการ HQ → 1A03', u('Bangkok HQ', 'HCB', 7), '1A03'],
    ['สรรหา Mass ลาดกระบัง → 3A03', u('Lat Krabang', 'HRC', 22), '3A03'],
    ['ยานยนต์ ลาดกระบัง → 3B02', u('Lat Krabang', 'VHC', 3), '3B02'],
    ['สโตร์ สระบุรี → 2B03', u('Saraburi', 'SPR', 31), '2B03'],
    ['MENA Academy → 3B04', u('Lat Krabang', 'STY', 16), '3B04'],
    ['Compliance สระบุรี → 2B04', u('Saraburi', 'CPA', 17), '2B04'],
    ['Delivery Service → 3B01', u('Lat Krabang', 'LKB', 15), '3B01'],
    ['ศูนย์ปฏิบัติการสระบุรี (Customer Experience) → 2B01', u('Saraburi', 'SRB', 19), '2B01'],
    ['ทีมรถสระบุรี Vehicle Services and Condition Control → 2B02 ยานยนต์ (2/12/2026)', u('Saraburi', 'SRB', 27), '2B02'],
    ['Chief-Level HQ → 1A01', u('Bangkok HQ', 'EX', 1), '1A01'],
    ['Company Secretary & Compliance → 1A06', u('Bangkok HQ', 'CSC', 10), '1A06'],
    ['Sales & Driver Partner (ไม่มีฝ่าย) ลาดกระบัง → 3500', u('Lat Krabang', null, 9), '3500'],
  ];
  for (const [name, user, code] of cases) test(name, () => expect(defaultCostCenterForUser(user)).toBe(code));

  test('รหัสที่ไม่มีในรายการ (สกท ไม่มี B02) → ว่าง ให้เลือกเอง', () =>
    expect(defaultCostCenterForUser(u('Bangkok HQ', 'VHC', 3))).toBe(''));
  test('ศูนย์ที่ยังไม่มีรหัส (Rayong) → ว่าง', () => expect(defaultCostCenterForUser(u('Rayong', 'SRB', 19))).toBe(''));
  test('แผนกที่ยังไม่ได้ map → ว่าง', () => expect(defaultCostCenterForUser(u('Bangkok HQ', null, 999))).toBe(''));
  test('ยังไม่มีข้อมูลผู้ใช้ → ว่าง', () => expect(defaultCostCenterForUser(null)).toBe(''));
});

describe('บรรทัดรหัสค่าใช้จ่ายของผู้เบิก (format รหัสแผนกเสมอ ผู้ใช้สั่ง 29/10/2026)', () => {
  const fund = { branch_code: '03', division_code: 'B02' };
  test('ใบที่เลือกศูนย์และแผนกแล้ว → รหัสที่เลือก', () =>
    expect(claimCostCenterLine({ cost_center: '3B04' }, fund)).toBe('3B04 ศลบ - ความปลอดภัย'));
  test('ใบเก่าที่ไม่มี → รหัสแผนกจากวงเงิน (สาขา 03 + B02 → 3B02)', () =>
    expect(claimCostCenterLine({ cost_center: null }, fund)).toBe('3B02 ศลบ - ยานยนต์'));
  test('วงเงินที่สาขาไม่มีในรายการ → รหัสฝ่ายแบบเดิม ดีกว่าว่าง', () =>
    expect(claimCostCenterLine({ cost_center: null }, { branch_code: '04', division_code: 'B02' })).toBe('B02 ฝ่ายยานยนต์'));
  test('บรรทัดของวงเงิน (ใบปะหน้ารอบ)', () =>
    expect(fundCostCenterLine({ branch_code: '03', division_code: 'A04' })).toBe('3A04 ศลบ - ฝ่ายบัญชีและการเงิน'));
});

describe('กรองตามศูนย์ของผู้เบิก (ผู้ใช้สั่ง 29/10/2026: Bangkok HQ มาช่วยกรอง)', () => {
  test('ชื่อศูนย์จาก session (site_name_en) → ศูนย์ในรายการ', () => {
    expect(centerOfSite('Bangkok HQ')).toBe('สกท');
    expect(centerOfSite('Saraburi')).toBe('สสบ');
    expect(centerOfSite('Lat Krabang')).toBe('ศลบ');
  });
  test('รหัสศูนย์ภาษาไทยก็ได้ มีจุดหรือไม่มีก็ได้', () => {
    expect(centerOfSite('สกท.')).toBe('สกท');
    expect(centerOfSite(' ศลบ ')).toBe('ศลบ');
  });
  test('ศูนย์ที่ยังไม่มีรหัสในรายการ / ว่าง → ไม่รู้', () => {
    for (const s of ['Rayong', 'Bang Pakong', 'Khon Kaen', '', null, undefined]) expect(centerOfSite(s)).toBeNull();
  });
  test('Bangkok HQ เห็นแค่กลุ่ม สกท 11 รหัส', () => {
    const groups = costCenterGroupsForSite('Bangkok HQ');
    expect(groups.map(g => g.center)).toEqual(['สกท']);
    expect(groups[0].items).toHaveLength(11);
  });
  test('ศูนย์ที่ไม่รู้ เห็นทุกกลุ่ม', () =>
    expect(costCenterGroupsForSite('Rayong').map(g => g.center)).toEqual(['สกท', 'สสบ', 'ศลบ']));
});

describe('วงเงินสดย่อยกรองตามศูนย์ของศูนย์และแผนก (ผู้ใช้: วงเงินโชว์หมด 29/10/2026)', () => {
  const f = (id: number, branch_code: string, division_code: string) => ({ id, branch_code, division_code });
  const funds = [f(1, '03', 'B02'), f(10, '01', 'A04'), f(11, '02', 'A04'), f(12, '03', 'A04'), f(14, '03', 'B04')];
  const ids = (list: { id: number }[]) => list.map(x => x.id);
  test('3B02 → เห็นเฉพาะวงเงินลาดกระบัง (สาขา 03)', () => expect(ids(fundsInCenter(funds, '3B02', null))).toEqual([1, 12, 14]));
  test('1B06 → เห็นเฉพาะวงเงินกรุงเทพ (สาขา 01)', () => expect(ids(fundsInCenter(funds, '1B06', null))).toEqual([10]));
  test('ยังไม่เลือกศูนย์และแผนก → ใช้ศูนย์ของผู้เบิก', () =>
    expect(ids(fundsInCenter(funds, '', 'Saraburi'))).toEqual([11]));
  test('ไม่รู้ทั้งคู่ → เห็นทั้งหมด', () => expect(ids(fundsInCenter(funds, '', 'Rayong'))).toEqual([1, 10, 11, 12, 14]));
  test('เลือกวงเงินให้เมื่อแผนกตรงกัน 3B02 → วงเงิน 1', () => expect(fundForCostCenter(funds, '3B02')).toBe('1'));
  test('3A04 → วงเงินบัญชีลาดกระบัง (12)', () => expect(fundForCostCenter(funds, '3A04')).toBe('12'));
  test('ไม่มีวงเงินของแผนกนั้น (1B06) → ว่าง ให้เลือกเอง', () => expect(fundForCostCenter(funds, '1B06')).toBe(''));
  test('รหัสแบบไม่มีฝ่าย (3500) → ว่าง', () => expect(fundForCostCenter(funds, '3500')).toBe(''));
});


describe('lockedFundFor — ล็อกวงเงินตามแผนก+สาขา สำรองวงเงินบัญชี (ผู้ใช้สั่ง 7/11/2026)', () => {
  const funds = [
    { id: 1, branch_code: '03', division_code: 'B02' },
    { id: 12, branch_code: '03', division_code: 'A04' },
    { id: 14, branch_code: '03', division_code: 'B04' },
    { id: 10, branch_code: '01', division_code: 'A04' },
  ];
  test('แผนกมีวงเงินของตัวเอง → ใช้วงนั้น', () =>
    expect(lockedFundFor(funds, '3B02', 'TOLL')).toEqual({ fund: funds[0], via: 'department' }));
  test('แผนกไม่มีวงเงิน → วงเงินบัญชีสาขาเดียวกัน', () =>
    expect(lockedFundFor(funds, '3B01', 'TOLL')).toEqual({ fund: funds[1], via: 'accounting' }));
  test('สาขาที่ไม่มีวงเงินบัญชีและไม่มีวงแผนก → ไม่มีวงให้เปิด', () =>
    expect(lockedFundFor(funds, '2B02', 'TOLL')).toEqual({ fund: null, via: null }));
  test('ประเภทที่บัญชีจำกัดแผนก (ค่ายาง = B02) แผนกอื่นไม่ได้วงบัญชีมาแทน', () =>
    expect(lockedFundFor(funds, '3B04', 'TIRE')).toEqual({ fund: null, via: null }));
  test('ค่าชั่งจากแผนกความปลอดภัย (B04 เบิกได้) → วงเงินแผนกตัวเอง', () =>
    expect(lockedFundFor(funds, '3B04', 'WEIGH')).toEqual({ fund: funds[2], via: 'department' }));
  test('ยังไม่เลือกศูนย์และแผนก → ว่าง', () => expect(lockedFundFor(funds, '', 'TOLL')).toEqual({ fund: null, via: null }));
});


describe('วงเงินแยกตามแผนกผู้เบิก — ศลบ ยานยนต์ 2 วง (ผู้ใช้สั่ง 30/12/2026)', () => {
  // 25 = แผนกควบคุมสภาพยานยนต์ (สุเมธ) · 26 = แผนกบริการยานยนต์ · 3 = วิศวกรรมและซ่อมบำรุง
  const funds = [
    { id: 30, branch_code: '03', division_code: 'B02', claimer_department_id: 25 },
    { id: 31, branch_code: '03', division_code: 'B02', claimer_department_id: null },
    { id: 12, branch_code: '03', division_code: 'A04' },
    { id: 5, branch_code: '02', division_code: 'B02' },
  ];
  test('คนควบคุมสภาพยานยนต์ → วงสุเมธ', () => {
    expect(lockedFundFor(funds, '3B02', 'TIRE', 25)).toEqual({ fund: funds[0], via: 'department' });
    expect(fundForCostCenter(funds, '3B02', 25)).toBe('30');
  });
  test('แผนกอื่นของยานยนต์ลาดกระบัง → วงที่ไม่ผูกแผนก', () => {
    expect(lockedFundFor(funds, '3B02', 'TIRE', 26).fund?.id).toBe(31);
    expect(lockedFundFor(funds, '3B02', 'TIRE', 3).fund?.id).toBe(31);
    expect(lockedFundFor(funds, '3B02', 'TIRE', null).fund?.id).toBe(31);
    expect(fundForCostCenter(funds, '3B02', 26)).toBe('31');
  });
  test('ลำดับในรายการไม่มีผล', () =>
    expect(lockedFundFor([...funds].reverse(), '3B02', 'TIRE', 25).fund?.id).toBe(30));
  test('วงที่ผูกแผนกอื่น ไม่ใช่ของผู้เบิก → ตกไปวงบัญชี (ถ้าประเภทนั้นบัญชีรับ)', () => {
    const onlyCc = [funds[0], funds[2]];
    expect(lockedFundFor(onlyCc, '3B02', 'TOLL', 26)).toEqual({ fund: funds[2], via: 'accounting' });
    expect(lockedFundFor(onlyCc, '3B02', 'TIRE', 26)).toEqual({ fund: null, via: null });
  });
  test('สาขาอื่นไม่เปลี่ยน', () => expect(lockedFundFor(funds, '2B02', 'TIRE', 25).fund?.id).toBe(5));
});
