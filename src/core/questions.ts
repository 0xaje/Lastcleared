// FDA question check (CLAUDE.md section 9).
// Based on FDA's 2017 guidance "Deciding When to Submit a 510(k) for a Software Change to an
// Existing Device" (https://www.fda.gov/media/99785/download), in our own plain wording.
// Results are only ever "points toward", never a final answer. No Forge imports.

import type { QuestionAnswer } from './types';

export const QUESTION_SET_VERSION = 'fda-2017-software-v1';
export const QUESTION_SOURCE_URL = 'https://www.fda.gov/media/99785/download';

export type QuestionKind = 'flow' | 'other_factor';

export interface Question {
  id: string;
  step: string;
  kind: QuestionKind;
  text: string;
  help?: string;
  /** What a "yes" points toward, for flow questions. */
  yesPointsTo?: 'documenting' | 'new_510k';
}

export const FLOW_QUESTIONS: Question[] = [
  {
    id: 'q1_cybersecurity_only',
    step: '1',
    kind: 'flow',
    text: 'Is this change only to strengthen cybersecurity, with no other effect on the device?',
    yesPointsTo: 'documenting',
  },
  {
    id: 'q2_restore_cleared',
    step: '2',
    kind: 'flow',
    text: 'Does this change only return the software to what was last cleared?',
    yesPointsTo: 'documenting',
  },
  {
    id: 'q3a_new_risk',
    step: '3a',
    kind: 'flow',
    text: 'Could it add or change a risk of significant harm that was not well controlled in the cleared device?',
    yesPointsTo: 'new_510k',
  },
  {
    id: 'q3b_new_control',
    step: '3b',
    kind: 'flow',
    text: 'Does it need a new or changed safety control for a situation that could cause significant harm?',
    yesPointsTo: 'new_510k',
  },
  {
    id: 'q4_clinical_effect',
    step: '4',
    kind: 'flow',
    text: 'Could it significantly affect how the device works for its intended medical use?',
    help: 'Testing can support a "no" answer, but it cannot cancel out a significant effect.',
    yesPointsTo: 'new_510k',
  },
];

export const OTHER_FACTOR_QUESTIONS: Question[] = [
  { id: 'of_operating_system', step: 'Other', kind: 'other_factor', text: 'Does it change the operating system?' },
  { id: 'of_hardware_platform', step: 'Other', kind: 'other_factor', text: 'Does it change the hardware platform?' },
  { id: 'of_compiler', step: 'Other', kind: 'other_factor', text: 'Does it change the compiler or build toolchain?' },
  { id: 'of_libraries', step: 'Other', kind: 'other_factor', text: 'Does it add, remove or update a software library?' },
  { id: 'of_drivers', step: 'Other', kind: 'other_factor', text: 'Does it change device drivers?' },
  { id: 'of_architecture', step: 'Other', kind: 'other_factor', text: 'Does it change the software architecture?' },
  { id: 'of_core_algorithm', step: 'Other', kind: 'other_factor', text: 'Does it change a core algorithm?' },
  { id: 'of_large_rewrite', step: 'Other', kind: 'other_factor', text: 'Is it a large rewrite of existing code?' },
];

export const ALL_QUESTIONS: Question[] = [...FLOW_QUESTIONS, ...OTHER_FACTOR_QUESTIONS];

export const QUESTION_NOTICES = [
  'Device-specific FDA guidance may take priority over this general check.',
  'Labeling changes and other non-software changes follow different FDA guidance.',
  'These results only point toward an outcome. A qualified person makes the decision.',
];

export type QuestionStatus =
  | 'incomplete'
  | 'points_toward_documenting'
  | 'points_toward_new_510k'
  | 'needs_review'
  | 'no_concerns_found';

export type QuestionReason =
  | 'QUESTION_SET_CHANGED'
  | 'MISSING_ANSWER'
  | 'MISSING_REASON'
  | 'NOT_SURE'
  | 'POINTS_NEW_510K'
  | 'OTHER_FACTOR_YES'
  | 'POINTS_DOCUMENTING';

export interface QuestionResult {
  status: QuestionStatus;
  questionSetVersion: string;
  /** Questions asked, in order, given the answers so far. */
  path: string[];
  /** Questions on the path still needing an answer or a reason. */
  missing: string[];
  /** Question ids whose answer holds the change. */
  holdingQuestions: string[];
  reasons: QuestionReason[];
  /** True when the result holds the change for a person. */
  holds: boolean;
}

function findAnswer(answers: QuestionAnswer[], id: string): QuestionAnswer | undefined {
  return answers.find((a) => a.questionId === id);
}

function hasReason(a: QuestionAnswer): boolean {
  return typeof a.reason === 'string' && a.reason.trim().length > 0;
}

/**
 * Works out which questions apply and what the answers point toward.
 * "Not sure" always holds. Any answer pointing toward a new 510(k) holds.
 */
export function evaluateQuestions(
  answers: QuestionAnswer[],
  questionSetVersion: string = QUESTION_SET_VERSION,
): QuestionResult {
  const reasons = new Set<QuestionReason>();
  const path: string[] = [];
  const missing: string[] = [];
  const holdingQuestions: string[] = [];

  if (questionSetVersion !== QUESTION_SET_VERSION) {
    return {
      status: 'incomplete',
      questionSetVersion,
      path,
      missing: ALL_QUESTIONS.map((q) => q.id),
      holdingQuestions,
      reasons: ['QUESTION_SET_CHANGED'],
      holds: true,
    };
  }

  let pointsDocumenting = false;
  let pointsNew510k = false;
  let reachedOtherFactors = true;

  for (const q of FLOW_QUESTIONS) {
    path.push(q.id);
    const a = findAnswer(answers, q.id);
    if (!a) {
      missing.push(q.id);
      reasons.add('MISSING_ANSWER');
      reachedOtherFactors = false;
      break;
    }
    if (!hasReason(a)) {
      missing.push(q.id);
      reasons.add('MISSING_REASON');
    }
    if (a.answer === 'not_sure') {
      // Not sure is always allowed, holds the change, and we keep asking the next questions
      // so the reviewer gets the full picture.
      reasons.add('NOT_SURE');
      holdingQuestions.push(q.id);
      continue;
    }
    if (a.answer === 'yes') {
      if (q.yesPointsTo === 'documenting') {
        pointsDocumenting = true;
        reasons.add('POINTS_DOCUMENTING');
        reachedOtherFactors = false;
        break;
      }
      pointsNew510k = true;
      reasons.add('POINTS_NEW_510K');
      holdingQuestions.push(q.id);
      reachedOtherFactors = false;
      break;
    }
  }

  if (reachedOtherFactors) {
    for (const q of OTHER_FACTOR_QUESTIONS) {
      path.push(q.id);
      const a = findAnswer(answers, q.id);
      if (!a) {
        missing.push(q.id);
        reasons.add('MISSING_ANSWER');
        continue;
      }
      if (!hasReason(a)) {
        missing.push(q.id);
        reasons.add('MISSING_REASON');
      }
      if (a.answer === 'not_sure') {
        reasons.add('NOT_SURE');
        holdingQuestions.push(q.id);
      } else if (a.answer === 'yes') {
        reasons.add('OTHER_FACTOR_YES');
        holdingQuestions.push(q.id);
      }
    }
  }

  // "Not sure" on an earlier step is overridden by nothing: it still holds.
  let status: QuestionStatus;
  if (missing.length > 0) status = 'incomplete';
  else if (pointsNew510k) status = 'points_toward_new_510k';
  else if (reasons.has('NOT_SURE') || reasons.has('OTHER_FACTOR_YES')) status = 'needs_review';
  else if (pointsDocumenting) status = 'points_toward_documenting';
  else status = 'no_concerns_found';

  const holds = status !== 'points_toward_documenting' && status !== 'no_concerns_found';

  return {
    status,
    questionSetVersion,
    path,
    missing,
    holdingQuestions,
    reasons: [...reasons],
    holds,
  };
}

export function describeQuestionStatus(status: QuestionStatus): string {
  switch (status) {
    case 'incomplete':
      return 'The question check is not finished yet.';
    case 'points_toward_documenting':
      return 'The answers point toward documenting this change to file. A person still decides.';
    case 'points_toward_new_510k':
      return 'At least one answer points toward a new 510(k). A person must review this change.';
    case 'needs_review':
      return 'Some answers need a person to look closer (a "not sure" or another factor).';
    case 'no_concerns_found':
      return 'No answer points toward a new 510(k). A person still decides.';
  }
}
