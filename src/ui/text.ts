// Plain-English words for states and reasons. Shared by every screen, the Rovo actions and comments.
// No Forge imports.
import type { ChangeState, ReasonCode } from '../core/calculate';

export function limitSummary(codes: readonly ReasonCode[], total: string | null): string {
  if (codes.includes('OVER_LIMIT')) return '⚠ Over the limit.';
  if (codes.includes('NO_LIMIT_SET')) return 'No limit set for this direction.';
  if (codes.includes('LIMIT_MISSING_REASON')) return 'The limit needs a written reason.';
  if (codes.includes('AT_LIMIT')) return 'Exactly at the limit.';
  if (codes.includes('WITHIN_LIMIT')) return 'Within the limit.';
  if (total === '0') return codes.includes('NO_VALUE_CHANGE') ? 'No change.' : 'Back at the cleared value.';
  return 'Limit comparison unavailable.';
}

export type LozengeAppearance = 'default' | 'success' | 'removed' | 'inprogress' | 'new' | 'moved';

export const STATE_LABEL: Record<ChangeState, string> = {
  draft: 'Draft',
  ready_for_decision: 'Ready for decision',
  held: 'Held',
  cannot_assess: 'Cannot assess',
  documented_to_file: 'Documented to file',
  new_510k_likely: 'New 510(k) likely',
  more_evidence: 'More evidence needed',
  out_of_date: 'Out of date',
  withdrawn: 'Withdrawn',
};

export const STATE_APPEARANCE: Record<ChangeState, LozengeAppearance> = {
  draft: 'default',
  ready_for_decision: 'inprogress',
  held: 'moved',
  cannot_assess: 'removed',
  documented_to_file: 'success',
  new_510k_likely: 'removed',
  more_evidence: 'moved',
  out_of_date: 'moved',
  withdrawn: 'default',
};

export const RELEASE_WORD: Record<ChangeState, string> = {
  draft: 'Not releasable',
  ready_for_decision: 'Not releasable',
  held: 'Not releasable',
  cannot_assess: 'Not releasable',
  documented_to_file: 'Releasable',
  new_510k_likely: 'Not releasable',
  more_evidence: 'Not releasable',
  out_of_date: 'Not releasable',
  withdrawn: 'Not applicable',
};

export const REASON_TEXT: Record<ReasonCode, string> = {
  NO_BASELINE: 'There is no cleared baseline for this device.',
  NO_CHARACTERISTIC: 'The characteristic this change refers to is not in the current baseline.',
  PREVIOUS_BASELINE_VERSION: 'This change belongs to an earlier clearance. Counting restarted with the new baseline.',
  BASELINE_REVISION_CHANGED: 'The cleared baseline was corrected after this decision.',
  UNIT_MISMATCH: 'The unit does not match the baseline. LastCleared does not guess conversions.',
  INVALID_NUMBER: 'A value is not a plain number.',
  STALE_STARTING_VALUE: 'The starting value is out of date: another change was counted since. Refresh and record it again.',
  NO_LIMIT_SET: 'No company limit is set for this direction of change.',
  LIMIT_MISSING_REASON: 'The limit has no written reason, so it cannot be relied on.',
  OVER_LIMIT: 'The total since clearance is past the company limit.',
  AT_LIMIT: 'The total is exactly at the company limit, which counts as within it.',
  WITHIN_LIMIT: 'The total since clearance is within the company limit.',
  SENSITIVE_TYPE: 'This is a sensitive type of change, so a person must review it whatever the number.',
  NOT_A_NUMBER_KIND: 'Text and yes/no values cannot be added up, so a person must review any change.',
  NO_VALUE_CHANGE: 'The value does not change.',
  QUESTIONS_INCOMPLETE: 'The FDA question check is not finished, or an answer has no reason.',
  QUESTIONS_POINT_NEW_510K: 'An answer in the question check points toward a new 510(k).',
  QUESTIONS_NEED_REVIEW: 'The question check needs review: an answer is "Not sure" or another factor applies.',
  QUESTIONS_POINT_DOCUMENTING: 'The question check points toward documenting the change to file.',
  REOPENS_PENDING: 'Earlier decisions were reopened by this change and must be dealt with first.',
  DRAFT: 'This change is still a draft.',
  WITHDRAWN: 'This change was withdrawn.',
  DECIDED_DOCUMENT_TO_FILE: 'A reviewer documented this change to file.',
  DECIDED_NEW_510K_LIKELY: 'A reviewer decided a new 510(k) is likely needed.',
  DECIDED_MORE_EVIDENCE: 'A reviewer asked for more evidence.',
  EDITED_AFTER_DECISION: 'The change was edited after the decision, so the decision is out of date.',
  DECISION_REOPENED: 'A newer change reopened this decision. A reviewer must reaffirm or replace it.',
  SHIPPED_WITHOUT_DECISION: 'This change shipped without a completed decision. It counts in the total and is shown as a problem.',
};

const ORDER: ReasonCode[] = [
  'NO_BASELINE', 'NO_CHARACTERISTIC', 'UNIT_MISMATCH', 'INVALID_NUMBER', 'STALE_STARTING_VALUE',
  'OVER_LIMIT', 'NO_LIMIT_SET', 'LIMIT_MISSING_REASON', 'SHIPPED_WITHOUT_DECISION', 'DECISION_REOPENED',
  'EDITED_AFTER_DECISION', 'BASELINE_REVISION_CHANGED', 'REOPENS_PENDING', 'SENSITIVE_TYPE', 'NOT_A_NUMBER_KIND',
  'QUESTIONS_POINT_NEW_510K', 'QUESTIONS_NEED_REVIEW', 'QUESTIONS_INCOMPLETE',
  'DECIDED_NEW_510K_LIKELY', 'DECIDED_MORE_EVIDENCE', 'DECIDED_DOCUMENT_TO_FILE', 'PREVIOUS_BASELINE_VERSION',
  'AT_LIMIT', 'WITHIN_LIMIT', 'QUESTIONS_POINT_DOCUMENTING', 'NO_VALUE_CHANGE', 'DRAFT', 'WITHDRAWN',
];

/** The single most important reason, for the one-sentence summary. */
export function mainReason(codes: ReasonCode[]): string {
  const first = ORDER.find((c) => codes.includes(c));
  return first ? REASON_TEXT[first] : '';
}

export function sortedReasons(codes: ReasonCode[]): string[] {
  return ORDER.filter((c) => codes.includes(c)).map((c) => REASON_TEXT[c]);
}

export function nextStep(state: ChangeState, codes: ReasonCode[]): string {
  if (codes.includes('STALE_STARTING_VALUE')) return 'Refresh the page and record the change again from the current value.';
  if (codes.includes('NO_BASELINE') || codes.includes('NO_CHARACTERISTIC')) return 'Ask a reviewer to add the device and characteristic on the LastCleared Devices tab.';
  if (codes.includes('UNIT_MISMATCH')) return 'Record the new value in the same unit as the baseline.';
  if (codes.includes('NO_LIMIT_SET') || codes.includes('LIMIT_MISSING_REASON')) return 'A reviewer should set the limit and its written reason on the Devices tab, or decide this change directly.';
  switch (state) {
    case 'draft': return 'Finish the question check and submit the change for assessment.';
    case 'cannot_assess': return 'Fix the missing or conflicting information shown below, then save again.';
    case 'ready_for_decision': return 'A named reviewer records a decision with a reason.';
    case 'held':
      if (codes.includes('REOPENS_PENDING') || codes.includes('DECISION_REOPENED')) return 'A reviewer reaffirms or replaces each reopened decision, then decides on this change.';
      return 'A named reviewer looks at why it is held and records a decision with a reason.';
    case 'out_of_date': return 'A reviewer records a new decision for the current version of the change.';
    case 'more_evidence': return 'Add the requested evidence, then ask the reviewer to decide again.';
    case 'new_510k_likely': return 'Plan a new 510(k) submission with your regulatory lead. This change cannot be released yet.';
    case 'documented_to_file': return 'Nothing to do. This change can be released.';
    case 'withdrawn': return 'Nothing to do. This change no longer counts.';
  }
}

export const REOPEN_CAUSE_TEXT = {
  limit_crossed: 'Total crossed a limit',
  reasoning_affected: 'Its reasoning was affected',
  baseline_changed: 'Baseline changed',
} as const;

export const OUTCOME_TEXT = {
  document_to_file: 'Document to file',
  new_510k_likely: 'New 510(k) likely',
  more_evidence: 'More evidence needed',
} as const;

export function withUnit(value: string | null | undefined, unit?: string): string {
  if (value === null || value === undefined || value === '') return '—';
  return unit ? `${value} ${unit}` : value;
}

export const SAMPLE_BADGE = 'Fictional sample data';
export const NO_PATIENT_DATA = 'Do not enter patient information. LastCleared stores device characteristics and decisions only.';
