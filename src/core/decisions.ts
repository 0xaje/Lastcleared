// Checks a reviewer's decision before it is saved (CLAUDE.md sections 6, 7F). No Forge imports.
// Decisions are added, never overwritten. Only named reviewers decide, on our screens.

import type { Assessment, ChangeState } from './calculate';
import type { Outcome } from './types';

export const OUTCOMES: Outcome[] = ['document_to_file', 'new_510k_likely', 'more_evidence'];
export const MIN_REASON_LENGTH = 10;

export interface DecisionRequest {
  outcome: Outcome;
  reason: string;
  reviewerAccountId: string; // always from Forge context, never from form data
  isNamedReviewer: boolean;
  assessment: Assessment;
  /** Set when replacing an earlier decision. */
  replacesDecisionId?: string;
}

export type DecisionCheck = { ok: true } | { ok: false; error: string };

const DECIDABLE: ChangeState[] = ['ready_for_decision', 'held', 'more_evidence', 'out_of_date'];

export function checkDecision(req: DecisionRequest): DecisionCheck {
  if (!req.reviewerAccountId) return { ok: false, error: 'We could not tell who you are. Reload and try again.' };
  if (!req.isNamedReviewer) {
    return { ok: false, error: 'Only named reviewers can record decisions. Ask a Jira admin to add you in Settings.' };
  }
  if (!OUTCOMES.includes(req.outcome)) return { ok: false, error: 'Choose one of the three outcomes.' };
  if (!req.reason || req.reason.trim().length < MIN_REASON_LENGTH) {
    return { ok: false, error: `Write a reason of at least ${MIN_REASON_LENGTH} characters.` };
  }

  const a = req.assessment;
  const replacing = Boolean(req.replacesDecisionId);
  if (!replacing && !DECIDABLE.includes(a.state)) {
    if (a.state === 'draft') return { ok: false, error: 'This change is still a draft. Submit it first.' };
    if (a.state === 'withdrawn') return { ok: false, error: 'This change was withdrawn.' };
    if (a.state === 'cannot_assess') {
      return { ok: false, error: 'This change cannot be assessed yet. Fix the missing or conflicting information first.' };
    }
    return { ok: false, error: 'This change already has a decision. Use Replace to record a new one.' };
  }

  if (req.outcome === 'document_to_file') {
    if (a.state === 'cannot_assess') {
      return { ok: false, error: 'A change that cannot be assessed cannot be documented to file.' };
    }
    // A held change may be documented to file only after every reopened decision is dealt with.
    if (a.pendingReopens.length > 0) {
      return {
        ok: false,
        error: `Deal with the ${a.pendingReopens.length} reopened decision(s) first, under Reopened.`,
      };
    }
    if (a.questionResult && a.questionResult.status === 'incomplete') {
      return { ok: false, error: 'Finish the question check before documenting to file.' };
    }
  }
  return { ok: true };
}
