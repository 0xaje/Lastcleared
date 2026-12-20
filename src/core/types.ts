// Shared record types (CLAUDE.md section 14). No Forge imports.
// Current state is always worked out from these records; no saved status is a second source of truth.

export type Kind = 'number' | 'text' | 'boolean';
export type Sensitivity = 'standard' | 'alarm' | 'algorithm' | 'input' | 'platform';
export type Outcome = 'document_to_file' | 'new_510k_likely' | 'more_evidence';

export interface Characteristic {
  id: string;
  name: string;
  kind: Kind;
  clearedValue: string; // decimal stored as text for numbers
  unit?: string;
  maxIncrease?: string;
  maxDecrease?: string;
  limitReason?: string; // required when a limit exists
  limitOwnerAccountId?: string;
  limitSetOn?: string;
  sensitivity: Sensitivity;
  /** Baseline revision in which this characteristic was last edited. Defaults to 1. */
  revision?: number;
}

export interface Baseline {
  id: string;
  deviceId: string; // groups versions of the same device
  deviceName: string;
  clearanceNumber?: string;
  clearedVersion: string;
  clearedOn: string; // ISO date
  version: number; // new FDA clearance
  revision: number; // correction to the same clearance
  characteristics: Characteristic[];
  confluencePageId?: string;
  isSample: boolean;
}

export type AnswerValue = 'yes' | 'no' | 'not_sure';

export interface QuestionAnswer {
  questionId: string;
  answer: AnswerValue;
  reason: string;
}

export interface EvidenceLink {
  type: 'jira' | 'confluence' | 'url';
  reference: string;
  label: string;
}

export type Lifecycle = 'draft' | 'submitted' | 'withdrawn';
export type ChangeSource = 'jira' | 'past_change' | 'sample';

export interface Change {
  id: string;
  issueKey?: string; // empty for imported past changes
  baselineId: string;
  baselineVersion: number;
  baselineRevision: number;
  characteristicId: string;
  startingValue: string;
  newValue: string;
  unit?: string;
  answers: QuestionAnswer[];
  questionSetVersion: string;
  evidence: EvidenceLink[];
  revision: number;
  ledgerVersion: number;
  lifecycle: Lifecycle;
  source: ChangeSource;
  /** True when this is a past change entered during setup (counts without a decision). */
  isPastChange?: boolean;
  /** Date a past change took effect; used to order past changes in the ledger. */
  recordedAt?: string;
  /** Set when the change was found to have shipped without a completed decision. */
  shippedAt?: string;
  isSample?: boolean;
  createdBy: string;
  updatedAt: string;
}

export interface Decision {
  id: string;
  changeId: string;
  changeRevision: number;
  outcome: Outcome;
  reason: string;
  reliesOnCharacteristicIds: string[];
  totalAtDecision: string | null;
  reviewerAccountId: string;
  decidedAt: string;
  replacesDecisionId?: string;
  confluencePageId?: string;
  confluencePageVersion?: number;
  isSample?: boolean;
}

export type ReopenCause = 'limit_crossed' | 'reasoning_affected' | 'baseline_changed';
export type ReopenResult = 'reaffirmed' | 'replaced' | 'closed_no_longer_applies';

export interface ReopenEvent {
  id: string;
  decisionId: string;
  /** The change whose decision was reopened. */
  decisionChangeId: string;
  causedByChangeId?: string;
  /** Revision of the causing change, so an edit can reopen again but a repeat cannot. */
  causedByChangeRevision?: number;
  /** For baseline_changed: the baseline revision that caused it. */
  causedByBaselineRevision?: number;
  cause: ReopenCause;
  openedAt: string;
  totalAtOpen?: string | null;
  result?: ReopenResult;
  resultReason?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  isSample?: boolean;
}

export interface ActivityEvent {
  id: string;
  type: string;
  actorAccountId?: string; // empty for system events
  subjectId: string;
  before?: string;
  after?: string;
  at: string;
}
