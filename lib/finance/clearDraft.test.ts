import { describe, expect, test } from 'bun:test';
import { clearClearDraft, draftKey, loadClearDraft, saveClearDraft, type ClearDraft } from './clearDraft';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m }; };
const draft: ClearDraft = { base: '2026-12-08T10:20:29Z', clearDate: '2026-12-18', settleDate: '', remark: '', savedAt: 'x',
  rows: [{ expense_date: '2026-11-30', vehicle: 'Mixer', has_receipt: true, description: 'ของรางวัล', a: '3020', d: '' }] };

describe('clear draft', () => {
  test('round-trips the vehicle and rows', () => {
    const s = mem();
    saveClearDraft(s, 'ADV-1', draft);
    expect(loadClearDraft(s, 'ADV-1', draft.base)?.rows[0].vehicle).toBe('Mixer');
  });
  test('ignored once the server state changed', () => {
    const s = mem();
    saveClearDraft(s, 'ADV-1', draft);
    expect(loadClearDraft(s, 'ADV-1', '2026-12-19T00:00:00Z')).toBeNull();
  });
  test('cleared, corrupt or missing → null', () => {
    const s = mem();
    saveClearDraft(s, 'ADV-1', draft);
    clearClearDraft(s, 'ADV-1');
    expect(loadClearDraft(s, 'ADV-1', draft.base)).toBeNull();
    s.setItem(draftKey('ADV-2'), '{bad');
    expect(loadClearDraft(s, 'ADV-2', '')).toBeNull();
    expect(loadClearDraft(null, 'ADV-1', '')).toBeNull();
  });
});
