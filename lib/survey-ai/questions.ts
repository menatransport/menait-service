/**
 * AI usage survey (DX) — the one list of questions and choices.
 * The form, the server check, the results page and the Excel export all read from here,
 * so a choice added here shows up everywhere. Keys are what the database stores.
 */

export interface Choice {
    key: string;
    label: string;
}

/** The key of the "other — type it in" choice of a multi-select question */
export const OTHER = 'other';
/** Longest text kept from an "other" box */
export const OTHER_MAX_LENGTH = 200;

export const TOOLS: Choice[] = [
    { key: 'claude', label: 'Claude' },
    { key: 'chatgpt', label: 'ChatGPT' },
    { key: 'gemini', label: 'Gemini' },
    { key: 'copilot', label: 'Copilot' },
    { key: OTHER, label: 'อื่น ๆ' },
];

export const PURPOSES: Choice[] = [
    { key: 'writing', label: 'ร่างอีเมล / ข้อความ' },
    { key: 'summary', label: 'สรุปเอกสาร / ประชุม' },
    { key: 'data', label: 'Excel / วิเคราะห์ข้อมูล' },
    { key: 'translate', label: 'แปลภาษา' },
    { key: 'slides', label: 'ทำสไลด์ / รูปภาพ' },
    { key: 'code', label: 'เขียนโค้ด / ระบบ' },
    { key: 'search', label: 'ค้นหาข้อมูล' },
    { key: OTHER, label: 'อื่น ๆ' },
];

export const FREQUENCIES: Choice[] = [
    { key: 'daily', label: 'ทุกวัน' },
    { key: 'weekly', label: 'สัปดาห์ละ 2-3 ครั้ง' },
    { key: 'rarely', label: 'นาน ๆ ที' },
];

/** Asked only of people who answered "ไม่ใช้" */
export const WANTS: Choice[] = [
    { key: 'yes', label: 'อยากใช้' },
    { key: 'unsure', label: 'ยังไม่แน่ใจ' },
    { key: 'no', label: 'ไม่อยากใช้' },
];

/** What the person spends a month on every AI tool together (replaced the old free / paid question) */
export const MONTHLY_COSTS: Choice[] = [
    { key: 'free', label: 'ไม่เสียเงิน (ใช้แบบฟรี)' },
    { key: 'lt500', label: 'ไม่เกิน 500 บาท' },
    { key: '500_1000', label: '501–1,000 บาท' },
    { key: '1000_3000', label: '1,001–3,000 บาท' },
    { key: 'gt3000', label: 'มากกว่า 3,000 บาท' },
    { key: 'unknown', label: 'ไม่ทราบยอด (บริษัทจ่ายให้)' },
];

/**
 * Q6 — a knowledge check asked without hinting at the answer: "which data can be used with AI?"
 * Two are safe (should be ticked), four are sensitive (should be left). Each right call is one point.
 */
export interface KnowledgeChoice extends Choice {
    sensitive: boolean;
}

export const SENSITIVE_CHOICES: KnowledgeChoice[] = [
    { key: 'cost', label: 'ราคา ต้นทุน หรือกำไรของงาน', sensitive: true },
    { key: 'public_news', label: 'ข่าวหรือประกาศที่บริษัทเผยแพร่แล้ว', sensitive: false },
    { key: 'employee', label: 'เงินเดือนหรือเลขบัตรประชาชนพนักงาน', sensitive: true },
    { key: 'contract', label: 'เอกสารสัญญากับคู่ค้า', sensitive: true },
    { key: 'formula', label: 'สูตร Excel ที่ไม่มีข้อมูลจริง', sensitive: false },
    { key: 'password', label: 'รหัสผ่านหรือลิงก์เข้าระบบบริษัท', sensitive: true },
];

/**
 * Q7 — asked only of people who use AI: "which of these have you actually used with AI?"
 * Same six items as Q6, plus "none of these" so someone who has used none can still answer.
 */
export const USED_NONE = 'none';
export const USED_DATA_CHOICES: KnowledgeChoice[] = [
    ...SENSITIVE_CHOICES,
    { key: USED_NONE, label: 'ไม่เคยใช้ข้อมูลเหล่านี้', sensitive: false },
];

/** Q7: did the person say they put at least one sensitive item into AI */
export const usedSensitive = (used: string[]) =>
    SENSITIVE_CHOICES.some(c => c.sensitive && used.includes(c.key));

/** Score bands for Q6 (out of 6) */
export const KNOWLEDGE_LEVELS: Choice[] = [
    { key: 'good', label: 'รู้ว่าข้อมูลแบบไหน sensitive (6/6)' },
    { key: 'mid', label: 'รู้บ้าง ไม่รู้บ้าง (4–5/6)' },
    { key: 'risk', label: 'ไม่รู้ เสี่ยงสูง (0–3/6)' },
];

/** Right calls out of 6: ticked a safe item, or left a sensitive one */
export const knowledgeScore = (picks: string[]) =>
    SENSITIVE_CHOICES.filter(c => picks.includes(c.key) !== c.sensitive).length;

/** null = question not answered (e.g. answered before the question existed) */
export const knowledgeLevel = (picks: string[] | null | undefined): string | null => {
    if (!picks || !picks.length) return null;
    const score = knowledgeScore(picks);
    return score === SENSITIVE_CHOICES.length ? 'good' : score >= 4 ? 'mid' : 'risk';
};

export const QUESTION_TITLES = {
    uses_ai: 'ใช้ AI ในการทำงานไหม',
    tools: 'ใช้ตัวไหน',
    purposes: 'ใช้ทำอะไร',
    frequency: 'ใช้บ่อยแค่ไหน',
    wants_ai: 'อยากใช้ AI ช่วยงานไหม',
    monthly_cost: 'เสียค่าใช้จ่ายเดือนละเท่าไหร่',
    sensitive_picks: 'ข้อมูลที่ใช้กับ AI ได้ มีอะไรบ้าง',
    used_data: 'ที่ผ่านมาคุณใช้ข้อมูลใดกับ AI บ้าง',
    knowledge_level: 'ระดับความรู้เรื่องข้อมูล sensitive',
} as const;

/** One person's answer, as stored (survey_ai_usage) and as sent by the form */
export interface SurveyAnswer {
    uses_ai: boolean;
    /** only when uses_ai is false */
    wants_ai: string | null;
    tools: string[];
    tools_other: string | null;
    purposes: string[];
    purposes_other: string | null;
    frequency: string | null;
    monthly_cost: string | null;
    /** Q6 knowledge check — asked of everyone */
    sensitive_picks: string[];
    /** Q7 what they actually used — only when uses_ai is true */
    used_data: string[];
}

export const EMPTY_ANSWER: SurveyAnswer = {
    uses_ai: false,
    wants_ai: null,
    tools: [],
    tools_other: null,
    purposes: [],
    purposes_other: null,
    frequency: null,
    monthly_cost: null,
    sensitive_picks: [],
    used_data: [],
};

export const labelOf = (choices: Choice[], key: string | null | undefined) =>
    choices.find(c => c.key === key)?.label ?? '';

/** "ChatGPT, Gemini, อื่น ๆ: Perplexity" — for the per-person table and the Excel export */
export const labelsOf = (choices: Choice[], keys: string[], other: string | null) =>
    choices
        .filter(c => keys.includes(c.key))
        .map(c => (c.key === OTHER && other ? `${c.label}: ${other}` : c.label))
        .join(', ');
