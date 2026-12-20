// The required cases from CLAUDE.md section 8 (cleared 10, max increase 5, max decrease 5).
import { describe, expect, it } from 'vitest';
import { assess, baseline, change, char, documented } from './helpers';
import { add, format, parseDecimal } from '../src/core/decimal';
import { checkLedgerVersion } from '../src/core/calculate';
import { buildLedger } from '../src/core/ledger';
import { planReopens, reopensToClose } from '../src/core/reopen';
import type { ReopenEvent } from '../src/core/types';

/** A and B documented: 10 -> 12 -> 14. */
function storyAB() {
  const a = change({ id: 'A', startingValue: '10', newValue: '12' });
  const b = change({ id: 'B', startingValue: '12', newValue: '14' });
  const decisions = [documented(a, '2026-03-01T00:00:00Z'), documented(b, '2026-04-01T00:00:00Z')];
  return { a, b, decisions };
}

describe('required calculation cases', () => {
  it('10 to 12: +2, total +2, ready for decision', () => {
    const r = assess(change({ startingValue: '10', newValue: '12' }));
    expect(r.thisChange).toBe('+2');
    expect(r.total).toBe('+2');
    expect(r.state).toBe('ready_for_decision');
  });

  it('12 to 14: +2, total +4, ready for decision', () => {
    const a = change({ id: 'A', newValue: '12' });
    const b = change({ id: 'B', startingValue: '12', newValue: '14' });
    const r = assess(b, { changes: [a, b], decisions: [documented(a, '2026-03-01T00:00:00Z')] });
    expect(r.thisChange).toBe('+2');
    expect(r.total).toBe('+4');
    expect(r.state).toBe('ready_for_decision');
  });

  it('14 to 16: +2, total +6, held, first two decisions reopened', () => {
    const { a, b, decisions } = storyAB();
    const c = change({ id: 'C', startingValue: '14', newValue: '16' });
    const r = assess(c, { changes: [a, b, c], decisions });
    expect(r.thisChange).toBe('+2');
    expect(r.total).toBe('+6');
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('OVER_LIMIT');
    expect(r.decisionsToReopen.map((t) => t.decisionChangeId)).toEqual(['A', 'B']);
    expect(r.decisionsToReopen.every((t) => t.cause === 'limit_crossed')).toBe(true);
    expect(r.changesIncluded).toEqual(['A', 'B']);
  });

  it('14 to 15: total +5 (exactly at the limit), ready for decision', () => {
    const { a, b, decisions } = storyAB();
    const r = assess(change({ startingValue: '14', newValue: '15' }), { changes: [a, b], decisions });
    expect(r.total).toBe('+5');
    expect(r.state).toBe('ready_for_decision');
    expect(r.reasonCodes).toContain('AT_LIMIT');
    expect(r.decisionsToReopen).toEqual([]);
  });

  it('14 to 10: total 0, ready for decision', () => {
    const { a, b, decisions } = storyAB();
    const r = assess(change({ startingValue: '14', newValue: '10' }), { changes: [a, b], decisions });
    expect(r.thisChange).toBe('-4');
    expect(r.total).toBe('0');
    expect(r.state).toBe('ready_for_decision');
  });

  it('14 to 7: this -7, total -3, ready for decision', () => {
    const { a, b, decisions } = storyAB();
    const r = assess(change({ startingValue: '14', newValue: '7' }), { changes: [a, b], decisions });
    expect(r.thisChange).toBe('-7');
    expect(r.total).toBe('-3');
    expect(r.state).toBe('ready_for_decision');
  });

  it('10 to 4: total -6, held', () => {
    const r = assess(change({ startingValue: '10', newValue: '4' }));
    expect(r.total).toBe('-6');
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('OVER_LIMIT');
  });

  it('max decrease 1, 10 to 8: total -2, held', () => {
    const r = assess(change({ startingValue: '10', newValue: '8' }), { baseline: baseline([char({ maxDecrease: '1' })]) });
    expect(r.total).toBe('-2');
    expect(r.state).toBe('held');
  });

  it('cleared 0.1, limit 0.3, new 0.4: total 0.3, ready for decision', () => {
    const r = assess(change({ startingValue: '0.1', newValue: '0.4' }), {
      baseline: baseline([char({ clearedValue: '0.1', maxIncrease: '0.3' })]),
    });
    expect(r.total).toBe('+0.3');
    expect(r.state).toBe('ready_for_decision');
    expect(format(add(parseDecimal('0.1')!, parseDecimal('0.2')!))).toBe('0.3');
  });

  it('alarm change of +1: held for a person', () => {
    const r = assess(change({ startingValue: '10', newValue: '11' }), {
      baseline: baseline([char({ sensitivity: 'alarm' })]),
    });
    expect(r.total).toBe('+1');
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('SENSITIVE_TYPE');
  });

  it('text value changes: held for a person', () => {
    const r = assess(change({ startingValue: 'Filter A', newValue: 'Filter B', unit: undefined }), {
      baseline: baseline([char({ kind: 'text', clearedValue: 'Filter A', unit: undefined })]),
    });
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('NOT_A_NUMBER_KIND');
    expect(r.total).toBeNull();
  });

  it('no baseline: cannot assess', () => {
    const r = assess(change(), { baseline: null });
    expect(r.state).toBe('cannot_assess');
    expect(r.reasonCodes).toContain('NO_BASELINE');
  });

  it('no limit for that direction: held', () => {
    const r = assess(change({ newValue: '11' }), { baseline: baseline([char({ maxIncrease: undefined })]) });
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('NO_LIMIT_SET');
  });

  it('units do not match: cannot assess', () => {
    const r = assess(change({ unit: 'ms' }));
    expect(r.state).toBe('cannot_assess');
    expect(r.reasonCodes).toContain('UNIT_MISMATCH');
  });

  it('starting value out of date: cannot assess', () => {
    const { a, b, decisions } = storyAB();
    const r = assess(change({ startingValue: '12', newValue: '13' }), { changes: [a, b], decisions });
    expect(r.state).toBe('cannot_assess');
    expect(r.reasonCodes).toContain('STALE_STARTING_VALUE');
  });

  it('edited after decision: out of date', () => {
    const a = change({ id: 'A', newValue: '12' });
    const decisions = [documented(a, '2026-03-01T00:00:00Z')];
    const edited = { ...a, newValue: '13', revision: 2 };
    const r = assess(edited, { changes: [edited], decisions });
    expect(r.state).toBe('out_of_date');
    expect(r.reasonCodes).toContain('EDITED_AFTER_DECISION');
  });

  it('held change withdrawn: total returns to its earlier value, and its reopen requests close', () => {
    const { a, b, decisions } = storyAB();
    const c = change({ id: 'C', startingValue: '14', newValue: '16' });
    const held = assess(c, { changes: [a, b, c], decisions });
    const planned = planReopens(held, c, []);
    expect(planned).toHaveLength(2);
    const events: ReopenEvent[] = planned.map((p, i) => ({ id: `e${i}`, openedAt: '2026-05-01', ...p }));

    const withdrawn = { ...c, lifecycle: 'withdrawn' as const, revision: 2 };
    const ledger = buildLedger(baseline(), char(), [a, b, withdrawn], decisions);
    expect(ledger.total).toBe('+4');
    expect(assess(withdrawn, { changes: [a, b, withdrawn], decisions }).state).toBe('withdrawn');
    const toClose = reopensToClose(events, withdrawn, undefined);
    expect(toClose.map((x) => x.eventId)).toEqual(['e0', 'e1']);
  });

  it('earlier decision replaced: its change still counts', () => {
    const { a, b, decisions } = storyAB();
    const replacement = documented(a, '2026-06-01T00:00:00Z', {
      id: 'd-A-2',
      outcome: 'new_510k_likely',
      replacesDecisionId: 'd-A',
    });
    const all = [...decisions, replacement];
    const ledger = buildLedger(baseline(), char(), [a, b], all);
    expect(ledger.rows.map((r) => r.changeId)).toEqual(['A', 'B']);
    expect(ledger.total).toBe('+4');
    expect(ledger.rows.map((r) => !!r.decisionReplaced)).toEqual([true, false]);
    expect(assess(a, { changes: [a, b], decisions: all }).state).toBe('new_510k_likely');
  });

  it('two changes saved at once: second one must refresh', () => {
    // Both read ledger version 3. The first save bumps it to 4.
    expect(checkLedgerVersion(3, 3)).toEqual({ ok: true });
    expect(checkLedgerVersion(3, 4)).toEqual({ ok: false, reason: 'LEDGER_CHANGED' });
    // And once the first one is documented, the second one's starting value is stale.
    const first = change({ id: 'X', startingValue: '10', newValue: '12' });
    const second = change({ id: 'Y', startingValue: '10', newValue: '11' });
    const r = assess(second, { changes: [first, second], decisions: [documented(first, '2026-03-01T00:00:00Z')] });
    expect(r.state).toBe('cannot_assess');
    expect(r.reasonCodes).toContain('STALE_STARTING_VALUE');
  });

  it('new baseline version: count restarts, old history kept', () => {
    const { a, b, decisions } = storyAB();
    const v1 = baseline();
    const v2 = baseline([char({ clearedValue: '14' })], { id: 'b2', version: 2, clearedVersion: '2.0' });
    const fresh = change({ baselineId: 'b2', baselineVersion: 2, startingValue: '14', newValue: '15' });
    const r = assess(fresh, { baseline: v2, changes: [a, b, fresh], decisions });
    expect(r.total).toBe('+1');
    expect(r.changesIncluded).toEqual([]);
    expect(r.state).toBe('ready_for_decision');
    const oldLedger = buildLedger(v1, char(), [a, b, fresh], decisions);
    expect(oldLedger.rows.map((x) => x.changeId)).toEqual(['A', 'B']);
    expect(oldLedger.total).toBe('+4');
  });
});

describe('more calculation rules', () => {
  it('draft changes do not count and show as draft', () => {
    const d = change({ id: 'D', lifecycle: 'draft', newValue: '12' });
    expect(assess(d).state).toBe('draft');
    expect(buildLedger(baseline(), char(), [d], []).total).toBe('0');
  });

  it('past changes count without a decision', () => {
    const p = change({ id: 'P', isPastChange: true, source: 'past_change', newValue: '13', recordedAt: '2026-01-15' });
    const next = change({ startingValue: '13', newValue: '14' });
    const r = assess(next, { changes: [p, next] });
    expect(r.total).toBe('+4');
    expect(r.changesIncluded).toEqual(['P']);
  });

  it('a change that shipped without a decision counts and is held as a problem', () => {
    const s = change({ id: 'S', newValue: '12', shippedAt: '2026-02-10T00:00:00Z' });
    const r = assess(s, { changes: [s] });
    expect(r.counted).toBe(true);
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('SHIPPED_WITHOUT_DECISION');
    expect(buildLedger(baseline(), char(), [s], []).rows[0].problem).toBe('shipped_without_decision');
  });

  it('a limit without a written reason holds the change', () => {
    const r = assess(change({ newValue: '11' }), { baseline: baseline([char({ limitReason: '' })]) });
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('LIMIT_MISSING_REASON');
  });

  it('a submitted change with an unfinished question check cannot be assessed', () => {
    const r = assess(change({ newValue: '11', answers: [] }));
    expect(r.state).toBe('cannot_assess');
    expect(r.reasonCodes).toContain('QUESTIONS_INCOMPLETE');
  });

  it('a what-if check needs no answers', () => {
    const r = assess(change({ newValue: '11', answers: [] }), { requireQuestions: false });
    expect(r.state).toBe('ready_for_decision');
  });

  it('invalid numbers cannot be assessed', () => {
    expect(assess(change({ newValue: '12s' })).state).toBe('cannot_assess');
    expect(assess(change({ newValue: '1e3' })).state).toBe('cannot_assess');
  });

  it('reversals bring the total back down and stay in the history', () => {
    const a = change({ id: 'A', newValue: '14' });
    const r = change({ id: 'R', startingValue: '14', newValue: '10' });
    const ledger = buildLedger(baseline(), char(), [a, r], [
      documented(a, '2026-03-01T00:00:00Z'),
      documented(r, '2026-04-01T00:00:00Z'),
    ]);
    expect(ledger.rows.map((x) => x.runningTotal)).toEqual(['+4', '0']);
    expect(ledger.rows[1].includedChangeIds).toEqual(['A', 'R']);
  });

  it('ledger order is fixed: by decision time, then by ID', () => {
    const x = change({ id: 'x2', newValue: '11' });
    const y = change({ id: 'x1', startingValue: '10', newValue: '12' });
    const at = '2026-03-01T00:00:00Z';
    const ledger = buildLedger(baseline(), char(), [x, y], [documented(x, at), documented(y, at)]);
    expect(ledger.rows.map((r) => r.changeId)).toEqual(['x1', 'x2']);
  });

  it('a baseline correction after a decision makes it out of date', () => {
    const a = change({ id: 'A', newValue: '12' });
    const corrected = baseline([char({ revision: 2, maxIncrease: '1' })], { revision: 2 });
    const r = assess(a, { baseline: corrected, changes: [a], decisions: [documented(a, '2026-03-01T00:00:00Z')] });
    expect(r.state).toBe('out_of_date');
    expect(r.reasonCodes).toContain('BASELINE_REVISION_CHANGED');
  });
});
