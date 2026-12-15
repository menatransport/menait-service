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
/** Q6: "never put company data in" — cannot be combined with any other choice */
export const DATA_NONE = 'none';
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

/** Asked of everyone: do they know what happens to what they type into an AI */
export const AWARENESS: Choice[] = [
    { key: 'know', label: 'รู้อยู่แล้ว' },
    { key: 'heard', label: 'เคยได้ยิน แต่ไม่แน่ใจ' },
    { key: 'new', label: 'เพิ่งรู้ตอนนี้' },
];

export const DATA_TYPES: Choice[] = [
    { key: DATA_NONE, label: 'ไม่เคยใส่ข้อมูลบริษัท' },
    { key: 'customer', label: 'ข้อมูลลูกค้า' },
    { key: 'pricing', label: 'ราคา / ต้นทุน' },
    { key: 'employee', label: 'ข้อมูลพนักงาน' },
    { key: 'contract', label: 'เอกสารสัญญา' },
    { key: OTHER, label: 'อื่น ๆ' },
];

export const QUESTION_TITLES = {
    uses_ai: 'ใช้ AI ในการทำงานไหม',
    tools: 'ใช้ตัวไหน',
    purposes: 'ใช้ทำอะไร',
    frequency: 'ใช้บ่อยแค่ไหน',
    wants_ai: 'อยากใช้ AI ช่วยงานไหม',
    monthly_cost: 'เสียค่าใช้จ่ายเดือนละเท่าไหร่',
    data_types: 'เคยใส่ข้อมูลแบบไหนบ้าง',
    awareness: 'รู้ไหมว่าข้อมูลที่ใส่ใน AI อาจถูกเก็บไว้และนำไปฝึก AI ต่อ',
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
    data_types: string[];
    data_other: string | null;
    /** asked of everyone */
    awareness: string | null;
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
    data_types: [],
    data_other: null,
    awareness: null,
};

export const labelOf = (choices: Choice[], key: string | null | undefined) =>
    choices.find(c => c.key === key)?.label ?? '';

/** "ChatGPT, Gemini, อื่น ๆ: Perplexity" — for the per-person table and the Excel export */
export const labelsOf = (choices: Choice[], keys: string[], other: string | null) =>
    choices
        .filter(c => keys.includes(c.key))
        .map(c => (c.key === OTHER && other ? `${c.label}: ${other}` : c.label))
        .join(', ');
