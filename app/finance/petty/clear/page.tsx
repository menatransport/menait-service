'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MascotLoader } from '@/components/loading';
import { PaginationControls } from '@/components/pagination-controls';
import { useSessionContext } from '@/app/context/SessionContext';
import type { PettyClaim, PettyExpenseType } from '@/app/finance/types-petty';
import { matchesRoundSearch, matchesSearch, pageCount, paginate } from '@/lib/finance/petty-list';
import { filterByType, filterRoundsByType, roundTypeHint } from '@/lib/finance/petty-type-filter';
import { showAlert, showSuccess } from '../../api';
import { getExpenseTypes, listAllClaims, listRounds } from '../../petty-api';
import { PettySheet } from '../../components/petty/PettySheet';
import { actionDoneText, runPettyAction } from '../../components/petty/petty-actions';
import { HeadClaimCard } from '../../components/petty/approvals/HeadClaimCard';
import { listClaimFiles, type ClaimFile } from '../../components/petty/approvals/files-api';
import { PettyPage, Section } from '../../components/petty/ui';
import { TypeFilter, usePettyTypeFilter } from '../../components/petty/TypeFilter';
import { useRoundTypeTally } from '../../components/petty/useRoundTypeTally';
import { RoundCard } from '../../components/petty/approvals/RoundCard';
import { decideRound, listClearHistory } from '../../components/petty/approvals/clear-actions';
import {
  clearedByMe, headDoneClaims, locateRound, parseHeadView, splitByPrimary, splitTeamClaims, tabLabel, type ClearRound, type HeadView, type SubTab,
} from '../../components/petty/approvals/model';
import { EmptyState, HeaderTabs, HintLine, NoticeBar, SearchBar, SubTabs } from '../../components/petty/approvals/ui';

const TITLE = 'หัวหน้าอนุมัติเงินสดย่อย';
const CAPTION = 'อนุมัติใบเบิกของลูกทีมก่อนเจ้าของเงินสดโอน อนุมัติเคลียร์รอบที่เจ้าของเงินสดในสายงานส่งมา และดูใบที่ลูกทีมกำลังขอ';
const PAGE_SIZE = 20;
const NO_ROUNDS: ClearRound[] = [];
const NO_CLAIMS: PettyClaim[] = [];

function Loading() {
  return (
    <PettyPage title={TITLE} caption={CAPTION}>
      <Section label="รายการรออนุมัติ"><div className="py-8"><MascotLoader text="กำลังโหลดรายการ" size={80} /></div></Section>
    </PettyPage>
  );
}

/**
 * หน้าของหัวหน้า มีงานสองอย่าง:
 * 1. ใบเบิกรอหัวหน้าอนุมัติ (flow v3 30/10/2026) — หัวหน้าของผู้ขอเบิก อนุมัติแล้วใบไปที่เจ้าของเงินสดโอน
 * 2. รอบรออนุมัติเคลียร์ — ผู้จัดการตามสายงานของเจ้าของเงินสด การ์ดหนึ่งใบ = หนึ่งรอบ
 * BE คัดให้เฉพาะของที่คนนี้กดได้ · is_primary แยก รอฉันอนุมัติ / อนุมัติแทนได้ (แบบ Advance)
 * 3. ใบของลูกทีม — ทุกสถานะ ดูอย่างเดียว ไม่เปลี่ยน flow (ผู้ใช้สั่ง 26/11/2026)
 */
function PettyClear() {
  const { user, loading } = useSessionContext();
  const params = useSearchParams();
  const doc = params.get('doc');
  const me = user?.employee_id;
  const [view, setView] = useState<HeadView>(() => parseHeadView(params.get('tab')));
  const [subTab, setSubTab] = useState<SubTab>('mine');
  const [rounds, setRounds] = useState<ClearRound[] | null>(null);
  const [history, setHistory] = useState<ClearRound[] | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [busy, setBusy] = useState<number | string | null>(null);
  const [claims, setClaims] = useState<PettyClaim[] | null>(null);
  const [claimSub, setClaimSub] = useState<SubTab>('mine');
  const [headDone, setHeadDone] = useState<PettyClaim[] | null>(null);
  const [historyKind, setHistoryKind] = useState<'claims' | 'rounds'>('claims');
  const [teamClaims, setTeamClaims] = useState<PettyClaim[] | null>(null);
  const [teamSub, setTeamSub] = useState<'open' | 'closed'>('open');
  const [teamPage, setTeamPage] = useState(1);
  const [files, setFiles] = useState<Record<string, ClaimFile[]>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  // ช่องค้นหาช่องเดียวใช้ทุกแถบ — เลขที่เบิก / ชื่อผู้เบิก / ยอดเงิน (ผู้ใช้ขอ 8/12/2026)
  const [query, setQuery] = useState('');
  const handledDoc = useRef<string | null>(null);
  const [types, setTypes] = useState<PettyExpenseType[]>([]);
  const typeFilter = usePettyTypeFilter(types);
  const typeCode = typeFilter.code;
  useEffect(() => { getExpenseTypes().then(setTypes).catch(() => setTypes([])); }, []);

  // รายการรอบไม่มีใบติดมา — กรองประเภทเมื่อไรค่อยขอรายละเอียดรอบมานับ (คิวหัวหน้าไม่ยาว)
  const pendingTally = useRoundTypeTally(NO_CLAIMS, rounds ?? NO_ROUNDS, typeCode !== '', 200);
  const historyTally = useRoundTypeTally(NO_CLAIMS, history ?? NO_ROUNDS, typeCode !== '' && view === 'history', 200);
  const roundsT = useMemo(() => filterRoundsByType(rounds ?? NO_ROUNDS, typeCode, pendingTally.tally).filter(r => matchesRoundSearch(r, query)),
    [rounds, typeCode, pendingTally.tally, query]);
  const historyT = useMemo(() => filterRoundsByType(history ?? NO_ROUNDS, typeCode, historyTally.tally).filter(r => matchesRoundSearch(r, query)),
    [history, typeCode, historyTally.tally, query]);
  const typeNameOf = (code: string) => types.find(t => t.code === code)?.name_th ?? code;
  useEffect(() => { setHistoryPage(1); }, [typeCode, query]);

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([listRounds('clear') as Promise<ClearRound[]>, listAllClaims({ view: 'head' })]);
      setRounds(r); setClaims(c.items);
    } catch (err) {
      setRounds(r => r ?? []); setClaims(c => c ?? []);
      showAlert({ icon: 'error', title: 'โหลดคิวไม่สำเร็จ', text: (err as Error).message });
    }
  }, []);
  const loadHeadDone = useCallback(async () => {
    try { setHeadDone(headDoneClaims((await listAllClaims({ view: 'head_history' })).items, me)); } catch { setHeadDone([]); }
  }, [me]);

  // ไฟล์แนบของใบที่รอหัวหน้า — โชว์บนการ์ดให้ดูก่อนกด (สิทธิ์ดูไฟล์ BFF เช็กว่าเป็นหัวหน้าของผู้ขอเบิก)
  const claimKey = (claims ?? []).map(c => c.form_id).join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      const ids = claimKey ? claimKey.split(',') : [];
      const rows = await Promise.all(ids.map(async id => [id, await listClaimFiles(id).catch(() => [])] as const));
      if (alive) setFiles(Object.fromEntries(rows));
    })();
    return () => { alive = false; };
  }, [claimKey]);
  const loadHistory = useCallback(async () => {
    // กรองคนกดอีกชั้นเสมอ — ถ้า BFF ยังไม่รู้จัก view นี้ จะได้แถบว่าง ไม่ใช่รอบของคนอื่น
    try { setHistory(clearedByMe(await listClearHistory() as ClearRound[], me)); } catch { setHistory([]); }
  }, [me]);
  const loadTeam = useCallback(async () => {
    try { setTeamClaims((await listAllClaims({ view: 'team' })).items); } catch { setTeamClaims([]); }
  }, []);
  useEffect(() => { if (me) void load(); }, [me, load]);
  useEffect(() => { if (me && view === 'team' && teamClaims === null) void loadTeam(); }, [me, view, teamClaims, loadTeam]);
  useEffect(() => { setTeamPage(1); }, [teamSub, typeCode, query]);
  useEffect(() => { if (me && view === 'history') { void loadHistory(); void loadHeadDone(); } }, [me, view, loadHistory, loadHeadDone]);

  // ลิงก์ ?doc=<เลขที่ใบ | id หรือเลขรอบ>: เปิดแถบที่ของอยู่แล้วเลื่อนไปหา (อีเมลหาหัวหน้าลิงก์มาที่ใบ)
  useEffect(() => {
    if (!doc || rounds === null || claims === null || handledDoc.current === doc) return;
    handledDoc.current = doc;
    const claimHit = claims.find(c => c.form_id === doc);
    if (claimHit) {
      setView('claims');
      setClaimSub(claimHit.is_primary === false ? 'delegable' : 'mine');
      setTimeout(() => document.getElementById(`head-${doc}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
      return;
    }
    const hit = locateRound(doc, rounds);
    if (!hit) { setNotice(`รอบ ${doc} ไม่อยู่ในคิวอนุมัติเคลียร์ของคุณแล้ว อาจมีคนอนุมัติหรือไม่อนุมัติไปก่อน`); return; }
    setView('pending');
    setSubTab(hit.sub);
    setTimeout(() => document.getElementById(`rnd-${hit.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
  }, [doc, rounds, claims]);

  async function decide(round: ClearRound, action: 'clear-approve' | 'clear-reject') {
    setBusy(round.id);
    try {
      const out = await decideRound(round, action);
      if (out !== 'cancelled') { await load(); setHistory(null); } // พลาดก็โหลดใหม่ รอบอาจถูกคนอื่นกดไปแล้ว
    } finally { setBusy(null); }
  }

  async function actOnClaim(claim: PettyClaim, action: 'head-approve' | 'return') {
    setBusy(`${action}-${claim.form_id}`);
    try {
      const ok = await runPettyAction(claim, action);
      if (ok) { await showSuccess(actionDoneText(action), undefined); setHeadDone(null); }
      await load(); // พลาดก็โหลดใหม่ ใบอาจถูกหัวหน้าคนอื่นกดไปแล้ว
    } finally { setBusy(null); }
  }

  if (loading || rounds === null || claims === null) return <Loading />;

  const q = query.trim();
  const found = (rows: PettyClaim[]) => (q ? rows.filter(c => matchesSearch(c, q, typeNameOf(c.expense_type))) : rows);
  const claimsT = found(filterByType(claims, typeCode));
  const claimSplit = splitByPrimary(claimsT);
  const shownClaimsRaw = claimSub === 'mine' ? claimSplit.mine : claimSplit.delegable;
  const shownClaims = doc ? [...shownClaimsRaw].sort((a, b) => Number(b.form_id === doc) - Number(a.form_id === doc)) : shownClaimsRaw;
  const headDoneT = found(filterByType(headDone ?? [], typeCode));
  const specOf = (code: string) => types.find(t => t.code === code)?.spec;
  const teamSplit = splitTeamClaims(found(filterByType(teamClaims ?? [], typeCode)));
  const teamShown = teamSub === 'open' ? teamSplit.open : teamSplit.closed;

  const { mine, delegable } = splitByPrimary(roundsT);
  const typeName = typeFilter.name;
  const pendingBusy = pendingTally.loading;
  const historyBusy = historyTally.loading;
  const typeSelect = <TypeFilter types={types} value={typeCode} onChange={typeFilter.setCode} compact />;
  const shownRaw = subTab === 'mine' ? mine : delegable;
  const isDoc = (r: ClearRound) => !!doc && (r.batch_no === doc || String(r.id) === doc);
  const shown = doc ? [...shownRaw].sort((a, b) => Number(isDoc(b)) - Number(isDoc(a))) : shownRaw;
  const notFound = `ไม่เจอรายการ${typeCode ? typeName : ''}ที่ตรงกับ "${q}" ในแถบนี้ — ลองแถบอื่น หรือล้างคำค้น`;
  const foundHere = view === 'claims' ? shownClaims.length : view === 'pending' ? shown.length
    : view === 'team' ? teamShown.length : historyKind === 'claims' ? headDoneT.length : historyT.length;

  return (
    <PettyPage title={TITLE} caption={CAPTION}
      aside={
        <HeaderTabs value={view} onChange={v => { setView(v); setHistoryPage(1); }} tabs={[
          ['claims', tabLabel('รออนุมัติใบเบิก', claimsT.length)],
          ['pending', tabLabel('รออนุมัติเคลียร์', roundsT.length)],
          ['history', 'อนุมัติ/ไม่อนุมัติแล้ว'],
          ['team', 'ใบของลูกทีม'],
        ]} />
      }>
      <SearchBar value={query} onChange={setQuery} found={foundHere} />
      <NoticeBar text={notice} onClose={() => setNotice('')} />

      {view === 'claims' && (
        <Section label="ใบเบิกรอหัวหน้าอนุมัติ" actions={typeSelect}>
          <SubTabs value={claimSub} onChange={setClaimSub} tabs={[
            ['mine', `รอฉันอนุมัติ (${claimSplit.mine.length})`],
            ['delegable', `อนุมัติแทนได้ (${claimSplit.delegable.length})`],
          ]} />
          <HintLine>อนุมัติแล้วใบไปที่เจ้าของเงินสด เพื่ออนุมัติจ่ายและโอนเงิน ถ้ามีอะไรไม่ถูก กดตีกลับพร้อมบอกเหตุผล</HintLine>
          {shownClaims.length === 0 ? (
            <EmptyState text={q ? notFound : typeCode
              ? `ไม่มีใบ${typeName}${claimSub === 'mine' ? 'รอคุณอนุมัติ' : 'ที่อนุมัติแทนได้'}`
              : (claimSub === 'mine' ? 'ไม่มีใบเบิกรอคุณอนุมัติ' : 'ไม่มีใบเบิกที่อนุมัติแทนได้')} />
          ) : (
            <div className="space-y-4">
              {shownClaims.map(c => (
                <HeadClaimCard key={c.id} claim={c} mode="pending" typeName={typeNameOf(c.expense_type)} spec={specOf(c.expense_type)}
                  files={files[c.form_id]} highlight={!!doc && c.form_id === doc}
                  processing={busy === `head-approve-${c.form_id}` || busy === `return-${c.form_id}`}
                  onView={() => setOpenId(c.form_id)}
                  onReturn={() => void actOnClaim(c, 'return')} onApprove={() => void actOnClaim(c, 'head-approve')} />
              ))}
            </div>
          )}
        </Section>
      )}

      {view === 'pending' && (
        <Section label="รอบรออนุมัติเคลียร์" actions={typeSelect}>
          <SubTabs value={subTab} onChange={setSubTab} tabs={[
            ['mine', `รอฉันอนุมัติ (${mine.length})`],
            ['delegable', `อนุมัติแทนได้ (${delegable.length})`],
          ]} />
          {typeCode && (
            <HintLine>เห็นเฉพาะรอบที่มีใบ{typeName}อยู่ด้วย กดอนุมัติหรือไม่อนุมัติ มีผลกับทุกใบในรอบ</HintLine>
          )}
          {pendingBusy ? (
            <div className="py-8"><MascotLoader text="กำลังดูว่ารอบไหนมีใบประเภทนี้" size={80} /></div>
          ) : shown.length === 0 ? (
            <EmptyState text={q ? notFound : typeCode
              ? `ไม่มีรอบที่มีใบ${typeName}${subTab === 'mine' ? 'รอคุณอนุมัติเคลียร์' : 'ที่อนุมัติแทนได้'}`
              : (subTab === 'mine' ? 'ไม่มีรอบที่รอคุณอนุมัติเคลียร์' : 'ไม่มีรอบที่อนุมัติแทนได้')} />
          ) : (
            <div className="space-y-4">
              {shown.map(r => (
                <RoundCard key={r.id} round={r} mode="head-pending" highlight={isDoc(r)} processing={busy === r.id}
                  typeHint={roundTypeHint(r, typeCode, pendingTally.tally, typeNameOf)}
                  onApprove={() => void decide(r, 'clear-approve')} onReject={() => void decide(r, 'clear-reject')} />
              ))}
            </div>
          )}
        </Section>
      )}

      {view === 'history' && historyKind === 'claims' && (
        <Section label="ที่อนุมัติ/ไม่อนุมัติแล้ว" actions={typeSelect}>
          <SubTabs value={historyKind} onChange={k => { setHistoryKind(k); setHistoryPage(1); }} tabs={[
            ['claims', `ใบเบิกที่อนุมัติแล้ว${headDone ? ` (${headDoneT.length})` : ''}`],
            ['rounds', 'รอบเคลียร์'],
          ]} />
          {headDone === null ? (
            <div className="py-8"><MascotLoader text="กำลังโหลดรายการ" size={80} /></div>
          ) : headDoneT.length === 0 ? (
            <EmptyState text={q ? notFound : typeCode ? `ยังไม่มีใบ${typeName}ที่คุณอนุมัติ` : 'ยังไม่มีใบเบิกที่คุณอนุมัติ'} />
          ) : (
            <div className="space-y-4">
              {paginate(headDoneT, historyPage, PAGE_SIZE).map(c => (
                <HeadClaimCard key={c.id} claim={c} mode="done" typeName={typeNameOf(c.expense_type)} onView={() => setOpenId(c.form_id)} />
              ))}
              <div className="flex justify-end pt-2">
                <PaginationControls currentPage={historyPage} totalPages={pageCount(headDoneT.length, PAGE_SIZE)} onPageChange={setHistoryPage} />
              </div>
            </div>
          )}
        </Section>
      )}

      {view === 'history' && historyKind === 'rounds' && (
        <Section label="ที่อนุมัติ/ไม่อนุมัติแล้ว" actions={typeSelect}>
          <SubTabs value={historyKind} onChange={k => { setHistoryKind(k); setHistoryPage(1); }} tabs={[
            ['claims', `ใบเบิกที่อนุมัติแล้ว${headDone ? ` (${headDoneT.length})` : ''}`],
            ['rounds', `รอบเคลียร์${history ? ` (${historyT.length})` : ''}`],
          ]} />
          {typeCode && <HintLine>เห็นเฉพาะรอบที่มีใบ{typeName}อยู่ · รอบที่ไม่อนุมัติจะไม่ขึ้น เพราะใบหลุดรอบไปแล้ว</HintLine>}
          {history === null || historyBusy ? (
            <div className="py-8"><MascotLoader text="กำลังโหลดรายการ" size={80} /></div>
          ) : historyT.length === 0 ? (
            <EmptyState text={q ? notFound : typeCode ? `ยังไม่มีรอบที่มีใบ${typeName}` : 'ยังไม่มีรอบที่คุณอนุมัติหรือไม่อนุมัติ'} />
          ) : (
            <div className="space-y-4">
              {paginate(historyT, historyPage, PAGE_SIZE).map(r => (
                <RoundCard key={r.id} round={r} mode="head-history" typeHint={roundTypeHint(r, typeCode, historyTally.tally, typeNameOf)} />
              ))}
              <div className="flex justify-end pt-2">
                <PaginationControls currentPage={historyPage} totalPages={pageCount(historyT.length, PAGE_SIZE)} onPageChange={setHistoryPage} />
              </div>
            </div>
          )}
        </Section>
      )}

      {view === 'team' && (
        <Section label="ใบที่ลูกทีมกำลังขอ" actions={typeSelect}>
          <SubTabs value={teamSub} onChange={setTeamSub} tabs={[
            ['open', `กำลังดำเนินการ${teamClaims ? ` (${teamSplit.open.length})` : ''}`],
            ['closed', `ปิดแล้ว${teamClaims ? ` (${teamSplit.closed.length})` : ''}`],
          ]} />
          <HintLine>ใบที่ลูกทีมเปิด ทุกขั้น ดูได้อย่างเดียว ใบที่ต้องให้คุณกดอนุมัติอยู่แถบ รออนุมัติใบเบิก</HintLine>
          {teamClaims === null ? (
            <div className="py-8"><MascotLoader text="กำลังโหลดใบของลูกทีม" size={80} /></div>
          ) : teamShown.length === 0 ? (
            <EmptyState text={q ? notFound : teamSub === 'open'
              ? (typeCode ? `ลูกทีมไม่มีใบ${typeName}ที่กำลังดำเนินการ` : 'ลูกทีมไม่มีใบที่กำลังดำเนินการ')
              : (typeCode ? `ยังไม่มีใบ${typeName}ของลูกทีมที่ปิดแล้ว` : 'ยังไม่มีใบของลูกทีมที่ปิดแล้ว')} />
          ) : (
            <div className="space-y-4">
              {paginate(teamShown, teamPage, PAGE_SIZE).map(c => (
                <HeadClaimCard key={c.id} claim={c} mode="team" typeName={typeNameOf(c.expense_type)} onView={() => setOpenId(c.form_id)} />
              ))}
              <div className="flex justify-end pt-2">
                <PaginationControls currentPage={teamPage} totalPages={pageCount(teamShown.length, PAGE_SIZE)} onPageChange={setTeamPage} />
              </div>
            </div>
          )}
        </Section>
      )}

      <PettySheet formId={openId} isOpen={openId !== null} onClose={() => setOpenId(null)} onChanged={() => void load()} />
    </PettyPage>
  );
}

export default function PettyClearPage() {
  return (
    <Suspense fallback={<Loading />}>
      <PettyClear />
    </Suspense>
  );
}
