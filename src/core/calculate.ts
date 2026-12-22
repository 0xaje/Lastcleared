// The calculation (spec section 8). Pure code, no Forge imports.
// Every screen, trigger, validator, Rovo action and MCP tool calls assessChange.
// It never decides a change is compliant: it does arithmetic and says whether a person must look.

import { cmp, eq, formatSigned, neg, parseDecimal, sign, sub, type Dec } from './decimal';
import { countedChanges, effectiveDecision, findCharacteristic, type CountedEntry } from './ledger';
import { evaluateQuestions, QUESTION_SET_VERSION, type QuestionResult } from './questions';
import type {
  Baseline,
  Change,
  Characteristic,
  Decision,
  ReopenCause,
  ReopenEvent,
  Sensitivity,
} from './types';

export type ChangeState =
  | 'draft'
  | 'ready_for_decision'
  | 'held'
  | 'cannot_assess'
  | 'documented_to_file'
  | 'new_510k_likely'
  | 'more_evidence'
  | 'out_of_date'
  | 'withdrawn';

export const RELEASABLE_STATES: ChangeState[] = ['documented_to_file'];

export type ReasonCode =
  | 'NO_BASELINE'
  | 'NO_CHARACTERISTIC'
  | 'PREVIOUS_BASELINE_VERSION'
  | 'BASELINE_REVISION_CHANGED'
  | 'UNIT_MISMATCH'
  | 'INVALID_NUMBER'
  | 'STALE_STARTING_VALUE'
  | 'NO_LIMIT_SET'
  | 'LIMIT_MISSING_REASON'
  | 'OVER_LIMIT'
  | 'AT_LIMIT'
  | 'WITHIN_LIMIT'
  | 'SENSITIVE_TYPE'
  | 'NOT_A_NUMBER_KIND'
  | 'NO_VALUE_CHANGE'
  | 'QUESTIONS_INCOMPLETE'
  | 'QUESTIONS_POINT_NEW_510K'
  | 'QUESTIONS_NEED_REVIEW'
  | 'QUESTIONS_POINT_DOCUMENTING'
  | 'REOPENS_PENDING'
  | 'DRAFT'
  | 'WITHDRAWN'
  | 'DECIDED_DOCUMENT_TO_FILE'
  | 'DECIDED_NEW_510K_LIKELY'
  | 'DECIDED_MORE_EVIDENCE'
  | 'EDITED_AFTER_DECISION'
  | 'DECISION_REOPENED'
  | 'SHIPPED_WITHOUT_DECISION';

export interface ReopenTarget {
  decisionId: string;
  decisionChangeId: string;
  cause: ReopenCause;
}

export interface LimitsUsed {
  direction: 'increase' | 'decrease' | 'none';
  maxIncrease?: string;
  maxDecrease?: string;
  limitReason?: string;
  limitOwnerAccountId?: string;
  overLimit: boolean;
}

export interface Assessment {
  changeId: string;
  state: ChangeState;
  reasonCodes: ReasonCode[];
  kind: Characteristic['kind'] | null;
  unit?: string;
  clearedValue: string | null;
  currentValue: string | null; // value before this change, from the ledger
  startingValue: string;
  newValue: string;
  thisChange: string | null; // signed, numbers only
  total: string | null; // signed total since clearance, numbers only
  limitsUsed: LimitsUsed | null;
  /** Counted changes before this one, plus this one if it counts. */
  changesIncluded: string[];
  /** Every earlier decision this change affects. */
  decisionsToReopen: ReopenTarget[];
  /** The ones a reviewer has not yet dealt with for this revision of the change. */
  pendingReopens: ReopenTarget[];
  questionResult: QuestionResult | null;
  counted: boolean;
  standingDecisionId?: string;
  baselineVersion: number | null;
  baselineRevision: number | null;
  ledgerVersion: number;
}

export interface AssessInput {
  baseline: Baseline | null | undefined;
  change: Change;
  changes: Change[];
  decisions: Decision[];
  reopenEvents: ReopenEvent[];
  ledgerVersion: number;
  /** Extra sensitivity types the admin marked as sensitive. Non-standard types are always sensitive. */
  sensitiveTypes?: Sensitivity[];
  /** False for a what-if check, which has no answers. Defaults to true. */
  requireQuestions?: boolean;
}

const STATE_ORDER: ChangeState[] = ['cannot_assess', 'held', 'ready_for_decision'];

function worst(a: ChangeState, b: ChangeState): ChangeState {
  return STATE_ORDER.indexOf(a) <= STATE_ORDER.indexOf(b) ? a : b;
}

export function isSensitive(c: Characteristic, extra: Sensitivity[] = []): boolean {
  return c.sensitivity !== 'standard' || extra.includes(c.sensitivity);
}

function normalizeText(kind: Characteristic['kind'], v: string): string {
  const t = (v ?? '').trim();
  if (kind === 'boolean') {
    const l = t.toLowerCase();
    if (['true', 'yes', 'y', '1'].includes(l)) return 'true';
    if (['false', 'no', 'n', '0'].includes(l)) return 'false';
  }
  return t;
}

/** A reopen request is dealt with when a reviewer answered it for this same revision of the causing change. */
function isReopenDealtWith(target: ReopenTarget, change: Change, events: ReopenEvent[]): boolean {
  return events.some(
    (e) =>
      e.decisionChangeId === target.decisionChangeId &&
      e.causedByChangeId === change.id &&
      e.causedByChangeRevision === change.revision &&
      e.result !== undefined,
  );
}

export function assessChange(input: AssessInput): Assessment {
  const { baseline, change, changes, decisions, reopenEvents, ledgerVersion } = input;
  const requireQuestions = input.requireQuestions !== false;
  const reasons = new Set<ReasonCode>();

  const result: Assessment = {
    changeId: change.id,
    state: 'ready_for_decision',
    reasonCodes: [],
    kind: null,
    clearedValue: null,
    currentValue: null,
    startingValue: change.startingValue,
    newValue: change.newValue,
    thisChange: null,
    total: null,
    limitsUsed: null,
    changesIncluded: [],
    decisionsToReopen: [],
    pendingReopens: [],
    questionResult: null,
    counted: false,
    baselineVersion: baseline?.version ?? null,
    baselineRevision: baseline?.revision ?? null,
    ledgerVersion,
  };

  const finish = (state: ChangeState): Assessment => {
    result.state = state;
    result.reasonCodes = [...reasons];
    return result;
  };

  if (change.lifecycle === 'withdrawn') {
    reasons.add('WITHDRAWN');
    return finish('withdrawn');
  }

  if (!baseline) {
    reasons.add('NO_BASELINE');
    return finish('cannot_assess');
  }

  const characteristic = findCharacteristic(baseline, change.characteristicId);
  if (!characteristic) {
    reasons.add('NO_CHARACTERISTIC');
    return finish('cannot_assess');
  }
  result.kind = characteristic.kind;
  result.unit = characteristic.unit;
  result.clearedValue = characteristic.clearedValue;

  const standing = effectiveDecision(change.id, decisions);
  result.standingDecisionId = standing?.id;

  // A change recorded against an earlier clearance is history. Counting restarted with the new baseline.
  if (change.baselineId !== baseline.id || change.baselineVersion !== baseline.version) {
    reasons.add('PREVIOUS_BASELINE_VERSION');
    if (standing) return finish(decisionState(standing.outcome, reasons));
    return finish('cannot_assess');
  }

  // Position in the ledger.
  const counted = countedChanges(baseline, characteristic.id, changes, decisions);
  const ownIndex = counted.findIndex((e) => e.change.id === change.id);
  const prior: CountedEntry[] = ownIndex >= 0 ? counted.slice(0, ownIndex) : counted;
  result.counted = ownIndex >= 0;
  result.changesIncluded = [...prior.map((e) => e.change.id), ...(result.counted ? [change.id] : [])];
  const currentValue = prior.length ? prior[prior.length - 1].change.newValue : characteristic.clearedValue;
  result.currentValue = currentValue;

  let computed: ChangeState = 'ready_for_decision';
  let valueChanged = true;

  if (change.unit && characteristic.unit && change.unit.trim() !== characteristic.unit.trim()) {
    // Different units: never guess a conversion.
    reasons.add('UNIT_MISMATCH');
    computed = 'cannot_assess';
  } else if (characteristic.kind !== 'number') {
    const start = normalizeText(characteristic.kind, change.startingValue);
    const now = normalizeText(characteristic.kind, currentValue);
    const next = normalizeText(characteristic.kind, change.newValue);
    if (start !== now) {
      reasons.add('STALE_STARTING_VALUE');
      computed = 'cannot_assess';
    } else if (next === now) {
      valueChanged = false;
      reasons.add('NO_VALUE_CHANGE');
    } else {
      // Text and yes/no values cannot be added up, so any change goes to a person.
      reasons.add('NOT_A_NUMBER_KIND');
      computed = 'held';
    }
  } else {
    const cleared = parseDecimal(characteristic.clearedValue);
    const current = parseDecimal(currentValue);
    const start = parseDecimal(change.startingValue);
    const next = parseDecimal(change.newValue);
    if (!cleared || !current || !start || !next) {
      reasons.add('INVALID_NUMBER');
      computed = 'cannot_assess';
    } else if (!eq(start, current)) {
      reasons.add('STALE_STARTING_VALUE');
      computed = 'cannot_assess';
    } else {
      const thisChange = sub(next, current);
      const total = sub(next, cleared);
      result.thisChange = formatSigned(thisChange);
      result.total = formatSigned(total);
      valueChanged = sign(thisChange) !== 0;
      if (!valueChanged) reasons.add('NO_VALUE_CHANGE');

      const limitState = checkLimit(characteristic, total, reasons);
      result.limitsUsed = limitState.limits;
      computed = worst(computed, limitState.state);

      if (limitState.limits.overLimit) {
        // Every counted decision since clearance on this characteristic is reopened.
        for (const entry of prior) {
          const target = entry.standingDecision ?? entry.countingDecision;
          if (target) {
            result.decisionsToReopen.push({
              decisionId: target.id,
              decisionChangeId: entry.change.id,
              cause: 'limit_crossed',
            });
          }
        }
      }
    }
  }

  // Sensitive types always go to a person, whatever the number.
  if (isSensitive(characteristic, input.sensitiveTypes)) {
    reasons.add('SENSITIVE_TYPE');
    computed = worst(computed, 'held');
  }

  // Decisions whose reasoning relied on this characteristic.
  if (valueChanged && computed !== 'cannot_assess') {
    const seen = new Set(result.decisionsToReopen.map((t) => t.decisionChangeId));
    for (const other of changes) {
      if (other.id === change.id || seen.has(other.id)) continue;
      if (other.lifecycle !== 'submitted') continue;
      if (other.baselineId !== baseline.id || other.baselineVersion !== baseline.version) continue;
      const d = effectiveDecision(other.id, decisions);
      if (!d || !d.reliesOnCharacteristicIds.includes(characteristic.id)) continue;
      // Only decisions made before this change matter.
      if (standing && d.decidedAt > standing.decidedAt) continue;
      result.decisionsToReopen.push({ decisionId: d.id, decisionChangeId: other.id, cause: 'reasoning_affected' });
      seen.add(other.id);
    }
  }

  result.pendingReopens = result.decisionsToReopen.filter((t) => !isReopenDealtWith(t, change, reopenEvents));
  if (result.pendingReopens.length > 0 && !standing) {
    // The new change stays held until all reopened decisions are dealt with.
    reasons.add('REOPENS_PENDING');
    computed = worst(computed, 'held');
  }

  // The question check is separate from the total. Either one can hold a change.
  if (requireQuestions) {
    const qr = evaluateQuestions(change.answers, change.questionSetVersion || QUESTION_SET_VERSION);
    result.questionResult = qr;
    if (qr.status === 'incomplete') {
      reasons.add('QUESTIONS_INCOMPLETE');
      if (change.lifecycle !== 'draft') computed = worst(computed, 'cannot_assess');
    } else if (qr.status === 'points_toward_new_510k') {
      reasons.add('QUESTIONS_POINT_NEW_510K');
      computed = worst(computed, 'held');
    } else if (qr.status === 'needs_review') {
      reasons.add('QUESTIONS_NEED_REVIEW');
      computed = worst(computed, 'held');
    } else if (qr.status === 'points_toward_documenting') {
      reasons.add('QUESTIONS_POINT_DOCUMENTING');
    }
  }

  if (change.shippedAt && !standing) {
    reasons.add('SHIPPED_WITHOUT_DECISION');
    computed = worst(computed, 'held');
  }

  // A recorded decision sets the state, unless something changed after it.
  if (standing) {
    if (standing.changeRevision < change.revision) {
      reasons.add('EDITED_AFTER_DECISION');
      return finish('out_of_date');
    }
    if ((characteristic.revision ?? 1) > change.baselineRevision) {
      reasons.add('BASELINE_REVISION_CHANGED');
      return finish('out_of_date');
    }
    if (computed === 'cannot_assess') return finish('cannot_assess');
    const ownDecisionIds = new Set(decisions.filter((d) => d.changeId === change.id).map((d) => d.id));
    const reopened = reopenEvents.some((e) => ownDecisionIds.has(e.decisionId) && e.result === undefined);
    if (reopened) {
      reasons.add('DECISION_REOPENED');
      return finish('held');
    }
    return finish(decisionState(standing.outcome, reasons));
  }

  if (change.lifecycle === 'draft') {
    reasons.add('DRAFT');
    return finish('draft');
  }

  return finish(computed);
}

function decisionState(outcome: Decision['outcome'], reasons: Set<ReasonCode>): ChangeState {
  switch (outcome) {
    case 'document_to_file':
      reasons.add('DECIDED_DOCUMENT_TO_FILE');
      return 'documented_to_file';
    case 'new_510k_likely':
      reasons.add('DECIDED_NEW_510K_LIKELY');
      return 'new_510k_likely';
    case 'more_evidence':
      reasons.add('DECIDED_MORE_EVIDENCE');
      return 'more_evidence';
  }
}

function checkLimit(
  c: Characteristic,
  total: Dec,
  reasons: Set<ReasonCode>,
): { state: ChangeState; limits: LimitsUsed } {
  const limits: LimitsUsed = {
    direction: sign(total) > 0 ? 'increase' : sign(total) < 0 ? 'decrease' : 'none',
    maxIncrease: c.maxIncrease,
    maxDecrease: c.maxDecrease,
    limitReason: c.limitReason,
    limitOwnerAccountId: c.limitOwnerAccountId,
    overLimit: false,
  };
  if (limits.direction === 'none') {
    // Zero displacement has no direction and needs no limit comparison.
    return { state: 'ready_for_decision', limits };
  }
  const rawLimit = limits.direction === 'increase' ? c.maxIncrease : c.maxDecrease;
  if (rawLimit === undefined || rawLimit === null || String(rawLimit).trim() === '') {
    reasons.add('NO_LIMIT_SET');
    return { state: 'held', limits };
  }
  const limit = parseDecimal(rawLimit);
  if (!limit || sign(limit) < 0) {
    reasons.add('INVALID_NUMBER');
    return { state: 'cannot_assess', limits };
  }
  let state: ChangeState = 'ready_for_decision';
  // Every limit needs a written reason. Without one the limit cannot be trusted.
  if (!c.limitReason || !c.limitReason.trim()) {
    reasons.add('LIMIT_MISSING_REASON');
    state = 'held';
  }
  const size = limits.direction === 'increase' ? total : neg(total);
  const comparison = cmp(size, limit);
  if (comparison > 0) {
    limits.overLimit = true;
    reasons.add('OVER_LIMIT');
    return { state: 'held', limits };
  }
  reasons.add(comparison === 0 ? 'AT_LIMIT' : 'WITHIN_LIMIT');
  return { state, limits };
}

/** Optimistic concurrency: a save must be based on the ledger version it read. */
export function checkLedgerVersion(expected: number, actual: number): { ok: true } | { ok: false; reason: 'LEDGER_CHANGED' } {
  return expected === actual ? { ok: true } : { ok: false, reason: 'LEDGER_CHANGED' };
}
