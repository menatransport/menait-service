'use client';

import { useEffect, useRef, useState } from 'react';
import { Building2, Check, History, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SubmitSuccess } from '@/components/ui/submit-success';
import { ContentLoading } from '@/components/ui/loading';
import { useSessionContext } from '@/app/context/SessionContext';
import {
    AWARENESS, DATA_NONE, DATA_TYPES, EMPTY_ANSWER, FREQUENCIES, MONTHLY_COSTS, OTHER, OTHER_MAX_LENGTH, PURPOSES, QUESTION_TITLES, TOOLS, WANTS,
    type Choice, type SurveyAnswer,
} from '@/lib/survey-ai/questions';
import { validateAnswer, type AnswerField } from '@/lib/survey-ai/validate';

type SavedAnswer = SurveyAnswer & { updated_at?: string | null };

const chipClass = (on: boolean, disabled: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors
     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2
     ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 bg-white text-gray-700'}
     ${disabled ? 'cursor-not-allowed opacity-70' : on ? 'hover:bg-brand-700' : 'hover:border-brand-400 hover:bg-brand-50'}`;

function Question({ no, title, hint, error, children }: {
    no: number; title: string; hint?: string; error?: string; children: React.ReactNode;
}) {
    return (
        <fieldset className="space-y-3">
            <legend className="flex items-start gap-2 text-base font-semibold text-gray-900">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm text-white">{no}</span>
                <span className="pt-0.5">
                    {title}
                    {hint && <span className="ml-2 text-sm font-normal text-gray-500">{hint}</span>}
                </span>
            </legend>
            {children}
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </fieldset>
    );
}

function Chips({ choices, selected, multi, disabled, onToggle }: {
    choices: Choice[]; selected: string[]; multi: boolean; disabled: boolean; onToggle: (key: string) => void;
}) {
    return (
        <div className="flex flex-wrap gap-2" role={multi ? 'group' : 'radiogroup'}>
            {choices.map(c => {
                const on = selected.includes(c.key);
                return (
                    <button
                        key={c.key}
                        type="button"
                        role={multi ? 'checkbox' : 'radio'}
                        aria-checked={on}
                        disabled={disabled}
                        onClick={() => onToggle(c.key)}
                        className={chipClass(on, disabled)}
                    >
                        {on && <Check className="h-4 w-4" aria-hidden />}
                        {c.label}
                    </button>
                );
            })}
        </div>
    );
}

export function SurveyAiForm() {
    const { user } = useSessionContext();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [open, setOpen] = useState(true);
    const [closesAt, setClosesAt] = useState<string | null>(null);
    const [saved, setSaved] = useState<SavedAnswer | null>(null);
    const [answered, setAnswered] = useState(false); // question 1 has been picked
    const [form, setForm] = useState<SurveyAnswer>({ ...EMPTY_ANSWER });
    const [error, setError] = useState<{ field: AnswerField; message: string } | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);
    const topRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        fetch('/api/survey-ai/mine')
            .then(async res => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data?.error || 'โหลดข้อมูลไม่สำเร็จ');
                return data;
            })
            .then(data => {
                if (cancelled) return;
                setOpen(Boolean(data.open));
                setClosesAt(data.closes_at ?? null);
                if (data.answer) {
                    setSaved(data.answer);
                    setForm({ ...EMPTY_ANSWER, ...data.answer });
                    setAnswered(true);
                }
            })
            .catch(err => { if (!cancelled) setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [user]);

    const locked = !open || submitting;
    const set = (patch: Partial<SurveyAnswer>) => { setForm(f => ({ ...f, ...patch })); setError(null); };

    // updates read the latest state, so two quick taps never lose one
    const toggleMany = (field: 'tools' | 'purposes', key: string) => {
        setForm(f => ({ ...f, [field]: f[field].includes(key) ? f[field].filter(k => k !== key) : [...f[field], key] }));
        setError(null);
    };

    // "never put company data in" and the other choices switch each other off
    const toggleData = (key: string) => {
        setForm(f => {
            const list = f.data_types;
            if (list.includes(key)) return { ...f, data_types: list.filter(k => k !== key) };
            if (key === DATA_NONE) return { ...f, data_types: [DATA_NONE], data_other: null };
            return { ...f, data_types: [...list.filter(k => k !== DATA_NONE), key] };
        });
        setError(null);
    };

    const errorFor = (...fields: AnswerField[]) => (error && fields.includes(error.field) ? error.message : undefined);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!answered) return setError({ field: 'uses_ai', message: 'กรุณาตอบข้อ 1 ก่อนส่ง' });
        const checked = validateAnswer(form);
        if (!checked.ok) return setError({ field: checked.field, message: checked.error });

        setSubmitting(true);
        try {
            const res = await fetch('/api/survey-ai/mine', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(checked.value),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (res.status === 403) setOpen(false);
                return setError({ field: data?.field ?? 'uses_ai', message: data?.error || 'บันทึกไม่สำเร็จ กรุณาลองใหม่' });
            }
            setSaved(data.answer);
            setForm({ ...EMPTY_ANSWER, ...data.answer });
            setDone(true);
        } catch {
            setError({ field: 'uses_ai', message: 'ส่งไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองอีกครั้ง' });
        } finally {
            setSubmitting(false);
        }
    };

    if (done) {
        return (
            <SubmitSuccess
                title="บันทึกคำตอบแล้ว"
                description="ขอบคุณที่ตอบครับ ถ้าอยากแก้ กลับมาที่ลิงก์เดิมได้จนกว่าจะปิดรับ"
                buttonText="ดูหรือแก้คำตอบ"
                onButtonClick={() => { setDone(false); topRef.current?.scrollIntoView(); }}
            />
        );
    }

    const fullName = user ? `${user.firstname ?? ''} ${user.lastname ?? ''}`.trim() : '';
    const closeText = closesAt ? new Date(closesAt).toLocaleDateString('th-TH', { dateStyle: 'long' }) : '';
    const generalError = errorFor('uses_ai');

    return (
        <main className="flex-1 min-h-0 v2-canvas rounded-t-[1.5rem] sm:rounded-t-[2rem] lg:rounded-t-[3rem] shadow-2xl overflow-y-auto">
            <div ref={topRef} className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
                <Card className="border-0 shadow-xl rounded-2xl sm:rounded-3xl overflow-hidden">
                    <CardContent className="p-4 sm:p-6 lg:p-8">
                        {loading || !user ? (
                            <ContentLoading />
                        ) : loadError ? (
                            <p role="alert" className="py-10 text-center text-red-600">{loadError}</p>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-8" noValidate>
                                <div className="space-y-3">
                                    <div className="grid grid-cols-1 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
                                        <p className="flex items-center gap-2 text-sm text-gray-800">
                                            <User className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                                            <span className="font-medium">{fullName || '-'}</span>
                                        </p>
                                        <p className="flex items-center gap-2 text-sm text-gray-800">
                                            <Building2 className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                                            <span className="font-medium">{user.department || '-'}</span>
                                        </p>
                                    </div>
                                    <p className="flex items-start gap-2 text-sm text-gray-600">
                                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                                        <span>
                                            คำตอบของคุณมีแค่ทีม DX/IT ที่เห็น เอาไปใช้วางนโยบายการใช้ AI ของบริษัท
                                            {open && closeText && ` เปิดรับถึง ${closeText}`}
                                        </span>
                                    </p>
                                </div>

                                {!open && (
                                    <div role="status" className="flex items-start gap-3 rounded-xl border border-gray-300 bg-gray-50 px-4 py-3">
                                        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                                        <p className="text-sm text-gray-700">
                                            แบบสำรวจปิดรับคำตอบแล้ว {saved ? 'ด้านล่างคือคำตอบที่คุณส่งไว้' : 'รอบนี้คุณยังไม่ได้ตอบ'}
                                        </p>
                                    </div>
                                )}

                                {open && saved && (
                                    <div role="status" className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
                                        <History className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden />
                                        <p className="text-sm text-gray-700">
                                            คุณตอบไว้แล้ว
                                            {saved.updated_at && ` เมื่อ ${new Date(saved.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`}
                                            {' '}แก้แล้วกดบันทึกได้เลย คำตอบใหม่จะทับของเดิม
                                        </p>
                                    </div>
                                )}

                                <Question no={1} title={QUESTION_TITLES.uses_ai} error={!answered ? generalError : undefined}>
                                    <div className="grid grid-cols-2 gap-3" role="radiogroup">
                                        {[{ value: true, label: 'ใช้' }, { value: false, label: 'ไม่ใช้' }].map(o => {
                                            const on = answered && form.uses_ai === o.value;
                                            return (
                                                <button
                                                    key={o.label}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={on}
                                                    disabled={locked}
                                                    onClick={() => { setAnswered(true); set({ uses_ai: o.value }); }}
                                                    className={`${chipClass(on, locked)} h-14 justify-center text-base`}
                                                >
                                                    {on && <Check className="h-5 w-5" aria-hidden />}
                                                    {o.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </Question>

                                {answered && form.uses_ai && (
                                    <>
                                        <Question no={2} title={QUESTION_TITLES.tools} hint="เลือกได้หลายตัว" error={errorFor('tools', 'tools_other')}>
                                            <Chips choices={TOOLS} selected={form.tools} multi disabled={locked} onToggle={k => toggleMany('tools', k)} />
                                            {form.tools.includes(OTHER) && (
                                                <Input
                                                    aria-label="ชื่อ AI ตัวอื่นที่ใช้"
                                                    placeholder="พิมพ์ชื่อ AI ที่ใช้ เช่น Perplexity"
                                                    maxLength={OTHER_MAX_LENGTH}
                                                    disabled={locked}
                                                    value={form.tools_other ?? ''}
                                                    onChange={e => set({ tools_other: e.target.value })}
                                                />
                                            )}
                                        </Question>

                                        <Question no={3} title={QUESTION_TITLES.purposes} hint="เลือกได้หลายเรื่อง" error={errorFor('purposes', 'purposes_other')}>
                                            <Chips choices={PURPOSES} selected={form.purposes} multi disabled={locked} onToggle={k => toggleMany('purposes', k)} />
                                            {form.purposes.includes(OTHER) && (
                                                <Input
                                                    aria-label="งานอื่นที่ใช้ AI"
                                                    placeholder="พิมพ์ว่าใช้ทำอะไร"
                                                    maxLength={OTHER_MAX_LENGTH}
                                                    disabled={locked}
                                                    value={form.purposes_other ?? ''}
                                                    onChange={e => set({ purposes_other: e.target.value })}
                                                />
                                            )}
                                        </Question>

                                        <Question no={4} title={QUESTION_TITLES.frequency} error={errorFor('frequency')}>
                                            <Chips choices={FREQUENCIES} selected={form.frequency ? [form.frequency] : []} multi={false} disabled={locked} onToggle={k => set({ frequency: k })} />
                                        </Question>

                                        <Question no={5} title={QUESTION_TITLES.monthly_cost} hint="รวม AI ทุกตัวที่ใช้" error={errorFor('monthly_cost')}>
                                            <Chips choices={MONTHLY_COSTS} selected={form.monthly_cost ? [form.monthly_cost] : []} multi={false} disabled={locked} onToggle={k => set({ monthly_cost: k })} />
                                        </Question>

                                        <Question no={6} title={QUESTION_TITLES.data_types} hint="เลือกได้หลายข้อ" error={errorFor('data_types', 'data_other')}>
                                            <Chips choices={DATA_TYPES} selected={form.data_types} multi disabled={locked} onToggle={toggleData} />
                                            {form.data_types.includes(OTHER) && (
                                                <Input
                                                    aria-label="ข้อมูลแบบอื่นที่เคยใส่"
                                                    placeholder="พิมพ์ว่าเป็นข้อมูลแบบไหน"
                                                    maxLength={OTHER_MAX_LENGTH}
                                                    disabled={locked}
                                                    value={form.data_other ?? ''}
                                                    onChange={e => set({ data_other: e.target.value })}
                                                />
                                            )}
                                        </Question>
                                    </>
                                )}

                                {answered && !form.uses_ai && (
                                    <Question no={2} title={QUESTION_TITLES.wants_ai} error={errorFor('wants_ai')}>
                                        <Chips choices={WANTS} selected={form.wants_ai ? [form.wants_ai] : []} multi={false} disabled={locked} onToggle={k => set({ wants_ai: k })} />
                                    </Question>
                                )}

                                {answered && (
                                    <Question no={form.uses_ai ? 7 : 3} title={QUESTION_TITLES.awareness} hint="โดยเฉพาะบัญชีส่วนตัวหรือแบบฟรี" error={errorFor('awareness')}>
                                        <Chips choices={AWARENESS} selected={form.awareness ? [form.awareness] : []} multi={false} disabled={locked} onToggle={k => set({ awareness: k })} />
                                    </Question>
                                )}

                                {open && (
                                    <div className="sticky bottom-0 -mx-4 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
                                        {answered && generalError && <p role="alert" className="mb-2 text-sm text-red-600">{generalError}</p>}
                                        <Button
                                            type="submit"
                                            disabled={submitting}
                                            className="h-12 w-full rounded-xl bg-brand-600 text-base font-semibold text-white hover:bg-brand-700 sm:w-auto sm:px-10"
                                        >
                                            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                            {saved ? 'บันทึกคำตอบใหม่' : 'ส่งคำตอบ'}
                                        </Button>
                                    </div>
                                )}
                            </form>
                        )}
                    </CardContent>
                </Card>
            </div>
        </main>
    );
}
