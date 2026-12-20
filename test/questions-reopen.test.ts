import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS, evaluateQuestions, OTHER_FACTOR_QUESTIONS } from '../src/core/questions';
import type { AnswerValue, QuestionAnswer, ReopenEvent } from '../src/core/types';
import { assess, baseline, change, char, cleanAnswers, documented } from './helpers';
import { baselineChangeReopens, checkResolve, planReopens, reopensToCarry, reopensToClose } from '../src/core/reopen';
import { checkDecision } from '../src/core/decisions';

function answers(map: Record<string, AnswerValue>, reason = 'Because'): QuestionAnswer[] {
  return Object.entries(map).map(([questionId, answer]) => ({ questionId, answer, reason }));
}
const allOtherNo = Object.fromEntries(OTHER_FACTOR_QUESTIONS.map((q) => [q.id, 'no' as AnswerValue]));

describe('question check paths', () => {
  it('step 1 yes points toward documenting and stops', () => {
    const r = evaluateQuestions(answers({ q1_cybersecurity_only: 'yes' }));
    expect(r.status).toBe('points_toward_documenting');
    expect(r.path).toEqual(['q1_cybersecurity_only']);
    expect(r.holds).toBe(false);
  });

  it('step 2 yes points toward documenting', () => {
    const r = evaluateQuestions(answers({ q1_cybersecurity_only: 'no', q2_restore_cleared: 'yes' }));
    expect(r.status).toBe('points_toward_documenting');
  });

  for (const id of ['q3a_new_risk', 'q3b_new_control', 'q4_clinical_effect']) {
    it(`${id} yes points toward a new 510(k) and holds`, () => {
      const map: Record<string, AnswerValue> = {
        q1_cybersecurity_only: 'no',
        q2_restore_cleared: 'no',
        q3a_new_risk: 'no',
        q3b_new_control: 'no',
        q4_clinical_effect: 'no',
      };
      map[id] = 'yes';
      const r = evaluateQuestions(answers(map));
      expect(r.status).toBe('points_toward_new_510k');
      expect(r.holds).toBe(true);
      expect(r.path[r.path.length - 1]).toBe(id);
    });
  }

  it('all no then other factors all no: no concerns found', () => {
    expect(evaluateQuestions(cleanAnswers()).status).toBe('no_concerns_found');
  });

  it('a yes on another factor needs review and holds', () => {
    const list = cleanAnswers().map((a) => (a.questionId === 'of_libraries' ? { ...a, answer: 'yes' as const } : a));
    const r = evaluateQuestions(list);
    expect(r.status).toBe('needs_review');
    expect(r.holdingQuestions).toEqual(['of_libraries']);
  });

  it('not sure always holds, even if a later answer points toward documenting', () => {
    const r = evaluateQuestions(answers({ q1_cybersecurity_only: 'not_sure', q2_restore_cleared: 'yes' }));
    expect(r.status).toBe('needs_review');
    expect(r.holds).toBe(true);
  });

  it('every answer needs a reason', () => {
    const list = cleanAnswers().map((a, i) => (i === 0 ? { ...a, reason: '  ' } : a));
    const r = evaluateQuestions(list);
    expect(r.status).toBe('incomplete');
    expect(r.reasons).toContain('MISSING_REASON');
  });

  it('a missing answer stops the flow as incomplete', () => {
    const r = evaluateQuestions(answers({ q1_cybersecurity_only: 'no' }));
    expect(r.status).toBe('incomplete');
    expect(r.missing).toEqual(['q2_restore_cleared']);
  });

  it('answers from an older question set must be redone', () => {
    const r = evaluateQuestions(cleanAnswers(), 'old-version');
    expect(r.status).toBe('incomplete');
    expect(r.reasons).toContain('QUESTION_SET_CHANGED');
  });

  it('the question check holds a change even when the total is fine', () => {
    const list = cleanAnswers().map((a) => (a.questionId === 'q4_clinical_effect' ? { ...a, answer: 'yes' as const } : a));
    const r = assess(change({ newValue: '11', answers: list }));
    expect(r.total).toBe('+1');
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('QUESTIONS_POINT_NEW_510K');
  });

  it('covers every question id exactly once', () => {
    expect(new Set(ALL_QUESTIONS.map((q) => q.id)).size).toBe(ALL_QUESTIONS.length);
  });
});

describe('reopened decisions', () => {
  const g = change({ id: 'G', characteristicId: 'alarm', startingValue: '120', newValue: '125', unit: 'bpm' });
  const chars = [char(), char({ id: 'alarm', name: 'High alarm', clearedValue: '120', unit: 'bpm', maxIncrease: '10', maxDecrease: '10', sensitivity: 'standard' })];
  const gDecision = documented(g, '2026-03-01T00:00:00Z', { reliesOnCharacteristicIds: ['avg'] });

  it('reopens a decision whose reasoning relied on the changed characteristic', () => {
    const c = change({ id: 'C', newValue: '11' });
    const r = assess(c, { baseline: baseline(chars), changes: [g, c], decisions: [gDecision] });
    expect(r.decisionsToReopen).toEqual([{ decisionId: 'd-G', decisionChangeId: 'G', cause: 'reasoning_affected' }]);
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('REOPENS_PENDING');
  });

  it('the same change revision does not reopen the same decision twice', () => {
    const c = change({ id: 'C', newValue: '11' });
    const r = assess(c, { baseline: baseline(chars), changes: [g, c], decisions: [gDecision] });
    const first = planReopens(r, c, []);
    expect(first).toHaveLength(1);
    const events: ReopenEvent[] = first.map((p) => ({ id: 'e1', openedAt: 'now', ...p }));
    expect(planReopens(r, c, events)).toHaveLength(0);
    // After an edit (a new revision) a still-open request is carried forward, not duplicated.
    const edited = { ...c, revision: 2, newValue: '12' };
    const r2 = assess(edited, { baseline: baseline(chars), changes: [g, edited], decisions: [gDecision], events });
    expect(planReopens(r2, edited, events)).toHaveLength(0);
    const carried = reopensToCarry(events, edited, r2);
    expect(carried).toHaveLength(1);
    expect(carried[0].causedByChangeRevision).toBe(2);
    // If the earlier request was already answered, the edit reopens the decision again.
    const answered = events.map((e) => ({ ...e, result: 'reaffirmed' as const, resultReason: 'checked', resolvedBy: 'r', resolvedAt: 'now' }));
    expect(planReopens(r2, edited, answered)).toHaveLength(1);
  });

  it('once every reopen is dealt with, the change is no longer held for it', () => {
    const c = change({ id: 'C', newValue: '11' });
    const resolved: ReopenEvent = {
      id: 'e1', decisionId: 'd-G', decisionChangeId: 'G', causedByChangeId: 'C', causedByChangeRevision: 1,
      cause: 'reasoning_affected', openedAt: 'now', result: 'reaffirmed', resultReason: 'Still valid after review', resolvedBy: 'rev-1',
    };
    const r = assess(c, { baseline: baseline(chars), changes: [g, c], decisions: [gDecision], events: [resolved] });
    expect(r.pendingReopens).toEqual([]);
    expect(r.state).toBe('ready_for_decision');
  });

  it('a decision with an open reopen request shows as held', () => {
    const open: ReopenEvent = {
      id: 'e1', decisionId: 'd-G', decisionChangeId: 'G', causedByChangeId: 'C', causedByChangeRevision: 1,
      cause: 'reasoning_affected', openedAt: 'now',
    };
    const r = assess(g, { baseline: baseline(chars), changes: [g], decisions: [gDecision], events: [open] });
    expect(r.state).toBe('held');
    expect(r.reasonCodes).toContain('DECISION_REOPENED');
  });

  it('an edit that no longer causes the problem closes the open request', () => {
    const c = change({ id: 'C', startingValue: '14', newValue: '16' });
    const open: ReopenEvent = {
      id: 'e1', decisionId: 'd-A', decisionChangeId: 'A', causedByChangeId: 'C', causedByChangeRevision: 1,
      cause: 'limit_crossed', openedAt: 'now',
    };
    const a = change({ id: 'A', newValue: '12' });
    const b = change({ id: 'B', startingValue: '12', newValue: '14' });
    const decisions = [documented(a, '2026-03-01T00:00:00Z'), documented(b, '2026-04-01T00:00:00Z')];
    const edited = { ...c, newValue: '15', revision: 2 };
    const r = assess(edited, { changes: [a, b, edited], decisions, events: [open] });
    expect(r.total).toBe('+5');
    expect(reopensToClose([open], edited, r)).toEqual([
      { eventId: 'e1', reason: 'The change that caused this was edited and no longer affects this decision.' },
    ]);
  });

  it('editing the baseline reopens decisions that used the edited characteristic', () => {
    const a = change({ id: 'A', newValue: '12' });
    const before = baseline();
    const after = baseline([char({ maxIncrease: '1', revision: 2 })], { revision: 2 });
    const out = baselineChangeReopens(before, after, [a], [documented(a, '2026-03-01T00:00:00Z')], []);
    expect(out).toHaveLength(1);
    expect(out[0].cause).toBe('baseline_changed');
  });

  it('reaffirm and replace need a reason and a reviewer', () => {
    const event: ReopenEvent = { id: 'e', decisionId: 'd', decisionChangeId: 'A', cause: 'limit_crossed', openedAt: 'now' };
    expect(checkResolve({ event, result: 'reaffirmed', reason: 'short', reviewerAccountId: 'r', now: 'n' }).ok).toBe(false);
    expect(checkResolve({ event, result: 'reaffirmed', reason: 'Reviewed again, still valid', reviewerAccountId: '', now: 'n' }).ok).toBe(false);
    expect(checkResolve({ event, result: 'replaced', reason: 'Reviewed again, replaced', reviewerAccountId: 'r', now: 'n' }).ok).toBe(true);
    expect(checkResolve({ event: { ...event, result: 'reaffirmed' }, result: 'replaced', reason: 'Reviewed again, replaced', reviewerAccountId: 'r', now: 'n' }).ok).toBe(false);
  });
});

describe('recording decisions', () => {
  const a = change({ id: 'A', newValue: '12' });
  const b = change({ id: 'B', startingValue: '12', newValue: '14' });
  const decisions = [documented(a, '2026-03-01T00:00:00Z'), documented(b, '2026-04-01T00:00:00Z')];
  const c = change({ id: 'C', startingValue: '14', newValue: '16' });
  const held = assess(c, { changes: [a, b, c], decisions });

  it('a non-reviewer cannot decide', () => {
    expect(checkDecision({ outcome: 'new_510k_likely', reason: 'A long enough reason', reviewerAccountId: 'x', isNamedReviewer: false, assessment: held }).ok).toBe(false);
  });

  it('a held change cannot be documented while reopened decisions wait', () => {
    const r = checkDecision({ outcome: 'document_to_file', reason: 'A long enough reason', reviewerAccountId: 'x', isNamedReviewer: true, assessment: held });
    expect(r.ok).toBe(false);
  });

  it('a reviewer can say a new 510(k) is likely for a held change', () => {
    const r = checkDecision({ outcome: 'new_510k_likely', reason: 'Total is past our limit', reviewerAccountId: 'x', isNamedReviewer: true, assessment: held });
    expect(r.ok).toBe(true);
  });

  it('a reason is required', () => {
    expect(checkDecision({ outcome: 'more_evidence', reason: ' ', reviewerAccountId: 'x', isNamedReviewer: true, assessment: held }).ok).toBe(false);
  });
});
