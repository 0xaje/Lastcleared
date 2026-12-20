import type { Baseline, Change, Characteristic, Decision, QuestionAnswer, ReopenEvent } from '../src/core/types';
import { ALL_QUESTIONS, QUESTION_SET_VERSION } from '../src/core/questions';
import { assessChange, type AssessInput } from '../src/core/calculate';

export function char(over: Partial<Characteristic> = {}): Characteristic {
  return {
    id: 'avg',
    name: 'Heart-rate averaging time',
    kind: 'number',
    clearedValue: '10',
    unit: 's',
    maxIncrease: '5',
    maxDecrease: '5',
    limitReason: 'Example limit for tests',
    limitOwnerAccountId: 'owner-1',
    limitSetOn: '2026-01-01',
    sensitivity: 'standard',
    revision: 1,
    ...over,
  };
}

export function baseline(chars: Characteristic[] = [char()], over: Partial<Baseline> = {}): Baseline {
  return {
    id: 'b1',
    deviceId: 'dev1',
    deviceName: 'Test device',
    clearedVersion: '1.0',
    clearedOn: '2026-01-01',
    version: 1,
    revision: 1,
    characteristics: chars,
    isSample: false,
    ...over,
  };
}

/** Answers that complete the question check with no concerns. */
export function cleanAnswers(): QuestionAnswer[] {
  return ALL_QUESTIONS.map((q) => ({ questionId: q.id, answer: 'no' as const, reason: 'Checked by engineer' }));
}

let seq = 0;
export function change(over: Partial<Change> = {}): Change {
  seq += 1;
  return {
    id: over.id ?? `c${seq}`,
    issueKey: over.issueKey ?? `DEV-${seq}`,
    baselineId: 'b1',
    baselineVersion: 1,
    baselineRevision: 1,
    characteristicId: 'avg',
    startingValue: '10',
    newValue: '12',
    unit: 's',
    answers: cleanAnswers(),
    questionSetVersion: QUESTION_SET_VERSION,
    evidence: [],
    revision: 1,
    ledgerVersion: 0,
    lifecycle: 'submitted',
    source: 'jira',
    createdBy: 'eng-1',
    updatedAt: '2026-02-01T00:00:00Z',
    ...over,
  };
}

export function documented(c: Change, at: string, over: Partial<Decision> = {}): Decision {
  return {
    id: `d-${c.id}`,
    changeId: c.id,
    changeRevision: c.revision,
    outcome: 'document_to_file',
    reason: 'Within the company limit, tested.',
    reliesOnCharacteristicIds: [],
    totalAtDecision: null,
    reviewerAccountId: 'rev-1',
    decidedAt: at,
    ...over,
  };
}

export function assess(
  target: Change,
  ctx: { baseline?: Baseline | null; changes?: Change[]; decisions?: Decision[]; events?: ReopenEvent[] } & Partial<AssessInput> = {},
) {
  const changes = ctx.changes ?? [];
  return assessChange({
    baseline: ctx.baseline === undefined ? baseline() : ctx.baseline,
    change: target,
    changes: changes.includes(target) ? changes : [...changes, target],
    decisions: ctx.decisions ?? [],
    reopenEvents: ctx.events ?? [],
    ledgerVersion: ctx.ledgerVersion ?? 0,
    sensitiveTypes: ctx.sensitiveTypes,
    requireQuestions: ctx.requireQuestions,
  });
}
