// Reopened decisions (spec section 10). No Forge imports.
// Reopening never deletes or edits an old decision; it only adds events.

import type { Assessment } from './calculate';
import type { Baseline, Change, Decision, ReopenEvent, ReopenResult } from './types';
import { MIN_REASON_LENGTH } from './decisions';
import { effectiveDecision } from './ledger';

// The event ID survives a proposal edit. Bind responses to what the reviewer saw.
export function reviewVersion(e: ReopenEvent): string {
  return JSON.stringify([e.id, e.openedAt, e.decisionId, e.causedByChangeId,
    e.causedByChangeRevision, e.causedByBaselineRevision, e.cause, e.totalAtOpen]);
}

export interface NewReopen {
  decisionId: string;
  decisionChangeId: string;
  causedByChangeId: string;
  causedByChangeRevision: number;
  cause: ReopenEvent['cause'];
  totalAtOpen: string | null;
}

/**
 * New reopen events to add after assessing a submitted change.
 * The same change revision never reopens the same decision twice; an edit (new revision) can.
 */
export function planReopens(assessment: Assessment, change: Change, existing: ReopenEvent[]): NewReopen[] {
  if (change.lifecycle !== 'submitted') return [];
  if (assessment.standingDecisionId) return []; // a decided change does not reopen others again
  const out: NewReopen[] = [];
  for (const target of assessment.decisionsToReopen) {
    const already = existing.some(
      (e) =>
        e.decisionChangeId === target.decisionChangeId &&
        e.causedByChangeId === change.id &&
        // Answered for this revision, or still open from any revision (it is carried forward).
        (e.causedByChangeRevision === change.revision || e.result === undefined),
    );
    if (already) continue;
    out.push({
      decisionId: target.decisionId,
      decisionChangeId: target.decisionChangeId,
      causedByChangeId: change.id,
      causedByChangeRevision: change.revision,
      cause: target.cause,
      totalAtOpen: assessment.total,
    });
  }
  return out;
}

/**
 * Open reopen requests from an earlier revision of the causing change that still apply after an edit.
 * They are carried forward to the new revision, so the reviewer answers one request, not two.
 */
export function reopensToCarry(openEvents: ReopenEvent[], change: Change, assessment: Assessment): ReopenEvent[] {
  if (change.lifecycle !== 'submitted') return [];
  return openEvents
    .filter(
      (e) =>
        e.result === undefined &&
        e.causedByChangeId === change.id &&
        e.causedByChangeRevision !== change.revision &&
        assessment.decisionsToReopen.some((t) => t.decisionChangeId === e.decisionChangeId),
    )
    .map((e) => {
      const target = assessment.decisionsToReopen.find((t) => t.decisionChangeId === e.decisionChangeId)!;
      return { ...e, causedByChangeRevision: change.revision, cause: target.cause, totalAtOpen: assessment.total };
    });
}

export interface CloseReopen {
  eventId: string;
  reason: string;
}

/**
 * Open reopen requests that no longer apply, because the causing change was withdrawn
 * or edited so that it no longer causes the problem.
 */
export function reopensToClose(
  openEvents: ReopenEvent[],
  causingChange: Change | undefined,
  currentAssessment: Assessment | undefined,
): CloseReopen[] {
  const out: CloseReopen[] = [];
  for (const e of openEvents) {
    if (e.result !== undefined || !e.causedByChangeId) continue;
    if (!causingChange || causingChange.id !== e.causedByChangeId) continue;
    if (causingChange.lifecycle === 'withdrawn') {
      out.push({ eventId: e.id, reason: 'The change that caused this was withdrawn.' });
      continue;
    }
    if (e.causedByChangeRevision !== causingChange.revision) {
      const stillApplies = currentAssessment?.decisionsToReopen.some(
        (t) => t.decisionChangeId === e.decisionChangeId,
      );
      if (!stillApplies) {
        out.push({
          eventId: e.id,
          reason: 'The change that caused this was edited and no longer affects this decision.',
        });
      }
    }
  }
  return out;
}

/** Decisions to reopen because the baseline was edited: a cleared value, limit or sensitivity they used changed. */
export function baselineChangeReopens(
  before: Baseline,
  after: Baseline,
  changes: Change[],
  decisions: Decision[],
  existing: ReopenEvent[],
): Array<Omit<NewReopen, 'causedByChangeId' | 'causedByChangeRevision'> & { causedByBaselineRevision: number }> {
  const edited = new Set<string>();
  for (const c of after.characteristics) {
    const old = before.characteristics.find((o) => o.id === c.id);
    if (!old) continue;
    if (
      old.clearedValue !== c.clearedValue ||
      old.maxIncrease !== c.maxIncrease ||
      old.maxDecrease !== c.maxDecrease ||
      old.sensitivity !== c.sensitivity ||
      old.unit !== c.unit ||
      old.kind !== c.kind
    ) {
      edited.add(c.id);
    }
  }
  const out: Array<Omit<NewReopen, 'causedByChangeId' | 'causedByChangeRevision'> & { causedByBaselineRevision: number }> = [];
  for (const change of changes) {
    if (change.baselineId !== after.id || change.baselineVersion !== after.version) continue;
    if (change.lifecycle !== 'submitted') continue;
    const d = effectiveDecision(change.id, decisions);
    if (!d) continue;
    const uses = edited.has(change.characteristicId) || d.reliesOnCharacteristicIds.some((id) => edited.has(id));
    if (!uses) continue;
    const already = existing.some(
      (e) => e.decisionChangeId === change.id && e.cause === 'baseline_changed' && e.causedByBaselineRevision === after.revision,
    );
    if (already) continue;
    out.push({
      decisionId: d.id,
      decisionChangeId: change.id,
      cause: 'baseline_changed',
      totalAtOpen: d.totalAtDecision,
      causedByBaselineRevision: after.revision,
    });
  }
  return out;
}

export interface ResolveInput {
  event: ReopenEvent;
  result: Exclude<ReopenResult, 'closed_no_longer_applies'>;
  reason: string;
  reviewerAccountId: string;
  now: string;
}

export type ResolveCheck = { ok: true } | { ok: false; error: string };

/** Checks a reviewer's Reaffirm or Replace before it is saved. */
export function checkResolve(input: ResolveInput): ResolveCheck {
  if (input.event.result !== undefined) return { ok: false, error: 'This review was already dealt with.' };
  if (!input.reviewerAccountId) return { ok: false, error: 'A named reviewer is required.' };
  if (!input.reason || input.reason.trim().length < MIN_REASON_LENGTH) {
    return { ok: false, error: `Write a reason of at least ${MIN_REASON_LENGTH} characters.` };
  }
  if (input.result !== 'reaffirmed' && input.result !== 'replaced') {
    return { ok: false, error: 'Choose Reaffirm or Replace.' };
  }
  return { ok: true };
}
