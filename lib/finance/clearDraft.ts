/**
 * Unsent clearing draft kept in this browser (localStorage), so items saved in the popup survive a refresh
 * before the requester presses ส่งเคลียร์เงิน (ADV-2611-076, 2026-12-18). Server data is never touched.
 * A draft is tied to the server state it started from (`base` = clear_submitted_at): once the clearing is
 * submitted or sent back again, an older draft is ignored.
 */

export interface ClearDraftRow {
  expense_date: string;
  vehicle: string;
  has_receipt: boolean;
  description: string;
  a: string;
  d: string;
}

export interface ClearDraft {
  base: string;
  clearDate: string;
  settleDate: string;
  remark: string;
  rows: ClearDraftRow[];
  savedAt: string;
}

interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const draftKey = (formId: string) => `menait:adv-clear-draft:${formId}`;

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function parseRow(v: unknown): ClearDraftRow | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return {
    expense_date: str(r.expense_date), vehicle: str(r.vehicle), has_receipt: r.has_receipt !== false,
    description: str(r.description), a: str(r.a), d: str(r.d),
  };
}

/** The draft for this form, or null when none, unreadable, or started from another server state. */
export function loadClearDraft(store: KV | null | undefined, formId: string, base: string): ClearDraft | null {
  if (!store) return null;
  try {
    const raw = store.getItem(draftKey(formId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (str(v.base) !== base || !Array.isArray(v.rows)) return null;
    return {
      base, clearDate: str(v.clearDate), settleDate: str(v.settleDate), remark: str(v.remark),
      rows: v.rows.map(parseRow).filter((r): r is ClearDraftRow => r !== null), savedAt: str(v.savedAt),
    };
  } catch {
    return null;
  }
}

export function saveClearDraft(store: KV | null | undefined, formId: string, draft: ClearDraft): void {
  try { store?.setItem(draftKey(formId), JSON.stringify(draft)); } catch { /* quota / private mode: draft is best-effort */ }
}

export function clearClearDraft(store: KV | null | undefined, formId: string): void {
  try { store?.removeItem(draftKey(formId)); } catch { /* ignore */ }
}

export const browserStore = (): KV | null => {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
};
