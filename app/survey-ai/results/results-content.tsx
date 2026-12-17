'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { Copy, Download, Link2, Loader2, RefreshCw } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ContentLoading } from '@/components/ui/loading';
import { useSessionContext } from '@/app/context/SessionContext';
import {
    FREQUENCIES, KNOWLEDGE_LEVELS, MONTHLY_COSTS, PURPOSES, QUESTION_TITLES, SENSITIVE_CHOICES, TOOLS, USED_DATA_CHOICES, WANTS,
    knowledgeLevel, knowledgeScore, labelOf, labelsOf, usedSensitive,
} from '@/lib/survey-ai/questions';
import type { AnswerRow, ChoiceCount, SurveySummary } from '@/lib/survey-ai/summary';

type ResultAnswer = AnswerRow & { in_target: boolean };

interface Results {
    open: boolean;
    config: { is_open: boolean; closes_at: string | null; updated_by: string | null; updated_at: string | null } | null;
    summary: SurveySummary;
    answers: ResultAnswer[];
}

type Tab = 'summary' | 'pending' | 'answers';

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** yyyy-MM-ddTHH:mm in the browser's own time zone, for <input type="datetime-local"> */
const toLocalInput = (iso: string | null | undefined) => {
    if (!iso) return '';
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
    return (
        <div className="rounded-xl bg-gray-50 p-4">
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-gray-900">{value}</p>
            {sub && <p className="mt-1 text-sm text-gray-500">{sub}</p>}
        </div>
    );
}

/** One bar per choice, every number shown. `base` is the group the percent is of. */
function BarList({ title, rows, base, note, single }: {
    title: string; rows: ChoiceCount[]; base: number; note: string; single?: boolean;
}) {
    const max = Math.max(1, ...rows.map(r => r.count));
    // pick-one questions: % of the people who answered this question (anyone who answered before it existed is left blank)
    const pctBase = single ? rows.reduce((n, r) => n + r.count, 0) : base;
    return (
        <section className="rounded-xl border border-gray-200 p-4">
            <h3 className="font-semibold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500">{note}</p>
            <ul className="mt-3 space-y-2">
                {rows.map(r => (
                    <li key={r.key} className="grid grid-cols-[minmax(0,12rem)_1fr_5.5rem] items-center gap-3 text-sm">
                        <span className="truncate text-gray-700" title={r.label}>{r.label}</span>
                        <span className="h-3 rounded-full bg-gray-100" aria-hidden>
                            <span className="block h-3 rounded-full bg-brand-600" style={{ width: `${(r.count / max) * 100}%` }} />
                        </span>
                        <span className="text-right tabular-nums text-gray-900">
                            {r.count} คน <span className="text-gray-500">({pct(r.count, pctBase)}%)</span>
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function ResultsContent() {
    const { user } = useSessionContext();
    const router = useRouter();
    const [data, setData] = useState<Results | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [tab, setTab] = useState<Tab>('summary');
    const [dept, setDept] = useState('');
    const [closesAt, setClosesAt] = useState('');
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');

    const isAdmin = user?.role === 'a';

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch('/api/survey-ai/results');
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || 'โหลดผลสำรวจไม่สำเร็จ');
            setData(body);
            setClosesAt(toLocalInput(body.config?.closes_at));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'โหลดผลสำรวจไม่สำเร็จ');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!user) return;
        if (!isAdmin) { router.replace('/home'); return; }
        load();
    }, [user, isAdmin, router, load]);

    const flash = (text: string) => { setNotice(text); setTimeout(() => setNotice(''), 3000); };

    const saveConfig = async (isOpen: boolean) => {
        setSaving(true);
        try {
            const res = await fetch('/api/survey-ai/config', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_open: isOpen, closes_at: closesAt ? new Date(closesAt).toISOString() : null }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || 'บันทึกไม่สำเร็จ');
            setData(d => (d ? { ...d, open: body.open, config: body.config } : d));
            flash('บันทึกการตั้งค่าแล้ว');
        } catch (err) {
            flash(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
        } finally {
            setSaving(false);
        }
    };

    const copy = async (text: string, okText: string) => {
        try { await navigator.clipboard.writeText(text); flash(okText); } catch { flash('คัดลอกไม่ได้ ลองเลือกข้อความแล้วคัดลอกเอง'); }
    };

    const departments = useMemo(() => {
        if (!data) return [];
        const names = new Set([...data.answers.map(a => a.department), ...data.summary.pending.map(p => p.department)]);
        return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));
    }, [data]);

    const exportExcel = () => {
        if (!data) return;
        const answerRows = data.answers.map(a => ({
            'รหัสพนักงาน': a.employee_id,
            'ชื่อ-นามสกุล': a.fullname,
            'แผนก': a.department,
            'กลุ่ม': a.in_target ? 'ในเป้า' : 'นอกเป้า',
            [QUESTION_TITLES.uses_ai]: a.uses_ai ? 'ใช้' : 'ไม่ใช้',
            [QUESTION_TITLES.wants_ai]: labelOf(WANTS, a.wants_ai),
            [QUESTION_TITLES.tools]: labelsOf(TOOLS, a.tools, a.tools_other),
            [QUESTION_TITLES.purposes]: labelsOf(PURPOSES, a.purposes, a.purposes_other),
            [QUESTION_TITLES.frequency]: labelOf(FREQUENCIES, a.frequency),
            [QUESTION_TITLES.monthly_cost]: labelOf(MONTHLY_COSTS, a.monthly_cost),
            [QUESTION_TITLES.sensitive_picks]: labelsOf(SENSITIVE_CHOICES, a.sensitive_picks, null),
            'คะแนนข้อ 6 (เต็ม 6)': a.sensitive_picks.length ? knowledgeScore(a.sensitive_picks) : '',
            [QUESTION_TITLES.knowledge_level]: labelOf(KNOWLEDGE_LEVELS, knowledgeLevel(a.sensitive_picks)),
            [QUESTION_TITLES.used_data]: labelsOf(USED_DATA_CHOICES, a.used_data, null),
            'เคยใช้ข้อมูล sensitive กับ AI': a.used_data.length ? (usedSensitive(a.used_data) ? 'เคย' : 'ไม่เคย') : '',
            'ตอบล่าสุด': a.updated_at ? new Date(a.updated_at).toLocaleString('th-TH') : '',
        }));
        const pendingRows = data.summary.pending.map(p => ({
            'รหัสพนักงาน': p.employee_id, 'ชื่อ-นามสกุล': p.fullname, 'แผนก': p.department, 'ตำแหน่ง': p.position, 'อีเมล': p.email ?? '',
        }));
        const deptRows = data.summary.departments.map(d => ({
            'แผนก': d.department, 'จำนวนคน': d.total, 'ตอบแล้ว': d.answered, 'ยังไม่ตอบ': d.pending,
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(answerRows), 'คำตอบรายคน');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pendingRows), 'ยังไม่ตอบ');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(deptRows), 'รายแผนก');
        XLSX.writeFile(wb, `ผลสำรวจการใช้AI-${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    const shell = (children: React.ReactNode) => (
        <main className="flex-1 min-h-0 v2-canvas rounded-t-[1.5rem] sm:rounded-t-[2rem] lg:rounded-t-[3rem] shadow-2xl overflow-y-auto">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
                <Card className="border-0 shadow-xl rounded-2xl sm:rounded-3xl overflow-hidden">
                    <CardContent className="p-4 sm:p-6 lg:p-8">{children}</CardContent>
                </Card>
            </div>
        </main>
    );

    if (!user || !isAdmin || (loading && !data)) return shell(<ContentLoading />);
    if (error && !data) {
        return shell(
            <div className="py-10 text-center">
                <p role="alert" className="text-red-600">{error}</p>
                <Button variant="outline" className="mt-4" onClick={load}>ลองใหม่</Button>
            </div>,
        );
    }
    if (!data) return shell(<ContentLoading />);

    const s = data.summary;
    // answer key on the chart: ✓ = fine to use with AI (should be ticked), ✗ = sensitive (should be left)
    const knowledgeRows = s.sensitive_picks.map(r => ({
        ...r, label: `${SENSITIVE_CHOICES.find(c => c.key === r.key)?.sensitive ? '✗' : '✓'} ${r.label}`,
    }));
    const usedRows = s.used_data.map(r => ({
        ...r, label: `${USED_DATA_CHOICES.find(c => c.key === r.key)?.sensitive ? '✗ ' : ''}${r.label}`,
    }));
    const link = typeof window !== 'undefined' ? `${window.location.origin}/survey-ai` : '/survey-ai';
    const pending = s.pending.filter(p => !dept || p.department === dept);
    const answers = data.answers.filter(a => !dept || a.department === dept);
    const tabs: { key: Tab; label: string }[] = [
        { key: 'summary', label: 'สรุป' },
        { key: 'pending', label: `ยังไม่ตอบ (${s.pending.length})` },
        { key: 'answers', label: `คำตอบรายคน (${s.answers_total})` },
    ];

    return shell(
        <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-3 py-1 text-sm font-medium ${data.open ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'}`}>
                    {data.open ? 'เปิดรับคำตอบอยู่' : 'ปิดรับแล้ว'}
                </span>
                {notice && <span role="status" className="text-sm text-gray-600">{notice}</span>}
                <div className="ml-auto flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => copy(link, 'คัดลอกลิงก์แบบสำรวจแล้ว')}><Link2 className="mr-2 h-4 w-4" />คัดลอกลิงก์</Button>
                    <Button variant="outline" onClick={load} disabled={loading}>
                        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}โหลดใหม่
                    </Button>
                    <Button onClick={exportExcel} className="bg-brand-600 text-white hover:bg-brand-700"><Download className="mr-2 h-4 w-4" />ส่งออก Excel</Button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="ตอบแล้ว (ในเป้า)" value={`${s.target_answered} / ${s.target_total}`} sub={`${pct(s.target_answered, s.target_total)}% ของเป้า`} />
                <Stat label="ใช้ AI" value={`${s.uses_ai}`} sub={`${pct(s.uses_ai, s.answers_total)}% ของคนที่ตอบ`} />
                <Stat label="ไม่ใช้" value={`${s.not_uses_ai}`} sub={`${pct(s.not_uses_ai, s.answers_total)}% ของคนที่ตอบ`} />
                <Stat label="คำตอบทั้งหมด" value={`${s.answers_total}`} sub={s.outside_target ? `รวมคนนอกเป้า ${s.outside_target} คน` : 'ไม่มีคนนอกเป้า'} />
            </div>

            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 p-4">
                <label className="text-sm text-gray-700">
                    <span className="mb-1 block">ปิดรับอัตโนมัติเมื่อ (เว้นว่าง = ไม่กำหนด)</span>
                    <input
                        type="datetime-local"
                        value={closesAt}
                        onChange={e => setClosesAt(e.target.value)}
                        className="h-10 rounded-lg border border-gray-300 px-3 text-sm"
                    />
                </label>
                <Button variant="outline" disabled={saving} onClick={() => saveConfig(data.config?.is_open ?? true)}>บันทึกวันปิดรับ</Button>
                <Button variant="outline" disabled={saving} onClick={() => saveConfig(!(data.config?.is_open ?? true))}>
                    {(data.config?.is_open ?? true) ? 'ปิดรับตอนนี้' : 'เปิดรับอีกครั้ง'}
                </Button>
            </div>

            <div role="tablist" className="flex gap-1 border-b border-gray-200">
                {tabs.map(t => (
                    <button
                        key={t.key}
                        role="tab"
                        aria-selected={tab === t.key}
                        onClick={() => setTab(t.key)}
                        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {tab !== 'summary' && (
                <label className="flex items-center gap-2 text-sm text-gray-700">
                    แผนก
                    <select value={dept} onChange={e => setDept(e.target.value)} className="h-10 rounded-lg border border-gray-300 px-3 text-sm">
                        <option value="">ทุกแผนก</option>
                        {departments.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                </label>
            )}

            {tab === 'summary' && (
                <div className="space-y-4">
                    {s.answers_total === 0 && <p className="text-sm text-gray-500">ยังไม่มีใครตอบ ส่งลิงก์แบบสำรวจให้พนักงานก่อนครับ</p>}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <BarList title={QUESTION_TITLES.tools} rows={s.tools} base={s.uses_ai} note="นับคน หนึ่งคนเลือกได้หลายตัว · % ของคนที่ใช้ AI" />
                        <BarList title={QUESTION_TITLES.purposes} rows={s.purposes} base={s.uses_ai} note="นับคน หนึ่งคนเลือกได้หลายเรื่อง · % ของคนที่ใช้ AI" />
                        <BarList title={QUESTION_TITLES.frequency} rows={s.frequency} single base={s.uses_ai} note="% ของคนที่ใช้ AI" />
                        <BarList title={QUESTION_TITLES.monthly_cost} rows={s.monthly_cost} single base={s.uses_ai} note="รวม AI ทุกตัวที่ใช้ · % ของคนที่ตอบข้อนี้" />
                        <BarList title={QUESTION_TITLES.knowledge_level} rows={s.knowledge_levels} single base={s.answers_total} note="ถามทุกคน · ตอบถูกได้ข้อละ 1 คะแนน เต็ม 6 · % ของคนที่ตอบข้อนี้" />
                        <BarList title={QUESTION_TITLES.sensitive_picks} rows={knowledgeRows} base={s.knowledge_levels.reduce((n, c) => n + c.count, 0)} note="นับคนที่ติ๊ก · ✓ = ใช้กับ AI ได้ · ✗ = ข้อมูล sensitive ไม่ควรติ๊ก · % ของคนที่ตอบข้อนี้" />
                        <section className="rounded-xl border border-gray-200 p-4">
                            <h3 className="font-semibold text-gray-900">คนที่เคยใช้ข้อมูล sensitive กับ AI</h3>
                            <p className="text-xs text-gray-500">จากข้อ &quot;{QUESTION_TITLES.used_data}&quot; · ติ๊กข้อ ✗ อย่างน้อย 1 ข้อ</p>
                            <p className="mt-3 text-3xl font-bold tabular-nums text-gray-900">
                                {s.used_sensitive} <span className="text-base font-normal text-gray-500">จาก {s.used_data_answered} คนที่ตอบข้อนี้ ({pct(s.used_sensitive, s.used_data_answered)}%)</span>
                            </p>
                        </section>
                        <BarList title={QUESTION_TITLES.used_data} rows={usedRows} base={s.used_data_answered} note="ถามเฉพาะคนที่ใช้ AI · ✗ = ข้อมูล sensitive · % ของคนที่ตอบข้อนี้" />
                        <BarList title={`คนที่ไม่ใช้: ${QUESTION_TITLES.wants_ai}`} rows={s.wants_ai} single base={s.not_uses_ai} note="% ของคนที่ตอบว่าไม่ใช้" />
                    </div>
                    <section className="rounded-xl border border-gray-200 p-4">
                        <h3 className="font-semibold text-gray-900">รายแผนก (เฉพาะคนในเป้า)</h3>
                        <div className="mt-3 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 text-left text-gray-500">
                                        <th className="py-2 pr-3 font-medium">แผนก</th>
                                        <th className="py-2 px-3 text-right font-medium">จำนวนคน</th>
                                        <th className="py-2 px-3 text-right font-medium">ตอบแล้ว</th>
                                        <th className="py-2 pl-3 text-right font-medium">ยังไม่ตอบ</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {s.departments.map(d => (
                                        <tr key={d.department} className="border-b border-gray-100">
                                            <td className="py-2 pr-3 text-gray-800">{d.department}</td>
                                            <td className="py-2 px-3 text-right tabular-nums">{d.total}</td>
                                            <td className="py-2 px-3 text-right tabular-nums">{d.answered}</td>
                                            <td className={`py-2 pl-3 text-right tabular-nums ${d.pending ? 'font-semibold text-red-600' : 'text-gray-400'}`}>{d.pending}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            )}

            {tab === 'pending' && (
                <div className="space-y-3">
                    <Button
                        variant="outline"
                        disabled={!pending.some(p => p.email)}
                        onClick={() => copy(pending.map(p => p.email).filter(Boolean).join(', '), `คัดลอกอีเมล ${pending.filter(p => p.email).length} คนแล้ว`)}
                    >
                        <Copy className="mr-2 h-4 w-4" />คัดลอกอีเมลทั้งหมด ({pending.filter(p => p.email).length})
                    </Button>
                    {pending.length === 0 ? (
                        <p className="text-sm text-gray-500">ตอบครบแล้ว ไม่มีใครค้าง</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 text-left text-gray-500">
                                        <th className="py-2 pr-3 font-medium">ชื่อ-นามสกุล</th>
                                        <th className="py-2 px-3 font-medium">แผนก</th>
                                        <th className="py-2 pl-3 font-medium">อีเมล</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pending.map(p => (
                                        <tr key={p.employee_id} className="border-b border-gray-100">
                                            <td className="py-2 pr-3 font-medium text-gray-900">{p.fullname}</td>
                                            <td className="py-2 px-3 text-gray-700">{p.department}</td>
                                            <td className="py-2 pl-3 text-gray-700">{p.email || '-'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {tab === 'answers' && (
                answers.length === 0 ? (
                    <p className="text-sm text-gray-500">ยังไม่มีคำตอบ</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[84rem] text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 text-left text-gray-500">
                                    <th className="py-2 pr-3 font-medium">ชื่อ-นามสกุล</th>
                                    <th className="py-2 px-3 font-medium">แผนก</th>
                                    <th className="py-2 px-3 font-medium">ใช้ AI</th>
                                    <th className="py-2 px-3 font-medium">อยากใช้ไหม</th>
                                    <th className="py-2 px-3 font-medium">ตัวที่ใช้</th>
                                    <th className="py-2 px-3 font-medium">ใช้ทำอะไร</th>
                                    <th className="py-2 px-3 font-medium">ความถี่</th>
                                    <th className="py-2 px-3 font-medium">ค่าใช้จ่าย/เดือน</th>
                                    <th className="py-2 px-3 font-medium">ความรู้ข้อมูล sensitive</th>
                                    <th className="py-2 pl-3 font-medium">ข้อมูลที่เคยใช้กับ AI</th>
                                </tr>
                            </thead>
                            <tbody>
                                {answers.map(a => (
                                    <tr key={a.employee_id} className="border-b border-gray-100 align-top">
                                        <td className="py-2 pr-3 font-medium text-gray-900">
                                            {a.fullname}
                                            {!a.in_target && <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-xs font-normal text-gray-600">นอกเป้า</span>}
                                        </td>
                                        <td className="py-2 px-3 text-gray-700">{a.department}</td>
                                        <td className="py-2 px-3">{a.uses_ai ? 'ใช้' : 'ไม่ใช้'}</td>
                                        <td className="py-2 px-3 text-gray-700">{labelOf(WANTS, a.wants_ai)}</td>
                                        <td className="py-2 px-3 text-gray-700">{labelsOf(TOOLS, a.tools, a.tools_other)}</td>
                                        <td className="py-2 px-3 text-gray-700">{labelsOf(PURPOSES, a.purposes, a.purposes_other)}</td>
                                        <td className="py-2 px-3 text-gray-700">{labelOf(FREQUENCIES, a.frequency)}</td>
                                        <td className="py-2 px-3 text-gray-700">{labelOf(MONTHLY_COSTS, a.monthly_cost)}</td>
                                        <td className="py-2 px-3 text-gray-700">
                                            {a.sensitive_picks.length ? `${knowledgeScore(a.sensitive_picks)}/6 · ${labelOf(KNOWLEDGE_LEVELS, knowledgeLevel(a.sensitive_picks)).replace(/ \(.*\)$/, '')}` : ''}
                                        </td>
                                        <td className="py-2 pl-3 text-gray-700">
                                            {labelsOf(USED_DATA_CHOICES, a.used_data, null)}
                                            {usedSensitive(a.used_data) && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">sensitive</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )
            )}
        </div>,
    );
}
