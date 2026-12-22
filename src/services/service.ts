// LastCleared backend logic. Every screen, trigger, validator and Rovo action goes through here,
// and every number comes from src/core. Permissions are checked on every call.
import { assessChange, checkLedgerVersion, type Assessment } from '../core/calculate';
import { checkDecision, MIN_REASON_LENGTH, OUTCOMES } from '../core/decisions';
import { isDecimal } from '../core/decimal';
import { buildLedger, effectiveDecision, findCharacteristic, decisionsForChange, pastChangeTooEarly, pastChangeTooEarlyMessage, type Ledger } from '../core/ledger';
import {
  ALL_QUESTIONS,
  FLOW_QUESTIONS,
  OTHER_FACTOR_QUESTIONS,
  QUESTION_NOTICES,
  QUESTION_SET_VERSION,
  QUESTION_SOURCE_URL,
} from '../core/questions';
import { baselineChangeReopens, checkResolve, planReopens, reviewVersion, reopensToCarry, reopensToClose } from '../core/reopen';
import type {
  ActivityEvent,
  AnswerValue,
  Baseline,
  Change,
  Characteristic,
  Decision,
  EvidenceLink,
  Outcome,
  QuestionAnswer,
  ReopenEvent,
  Sensitivity,
} from '../core/types';
import type { JiraPort } from '../platform/ports';
import { transactChunked, type TxOp } from '../storage/kv';
import { reviewImpact } from '../core/impact';
import { K, Repo, type NotDeviceChange, type Settings, type Snapshot } from '../storage/repo';

export class UserError extends Error {
  constructor(message: string, readonly code: 'forbidden' | 'invalid' | 'conflict' | 'not_found' = 'invalid') {
    super(message);
  }
}

export interface Actor {
  accountId: string;
}

export interface Deps {
  repo: Repo;
  jira: JiraPort;
  actor: Actor;
  now?: () => string;
  newId?: () => string;
}

const SENSITIVITIES: Sensitivity[] = ['standard', 'alarm', 'algorithm', 'input', 'platform'];
const MAX_TEXT = 2000;

function randomId(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanText(value: unknown, field: string, { required = false, max = MAX_TEXT } = {}): string {
  if (value === undefined || value === null) {
    if (required) throw new UserError(`${field} is required.`);
    return '';
  }
  if (typeof value !== 'string') throw new UserError(`${field} must be text.`);
  const t = value.trim();
  if (required && !t) throw new UserError(`${field} is required.`);
  if (t.length > max) throw new UserError(`${field} is too long (at most ${max} characters).`);
  return t;
}

/** The newest version and revision of each device's baseline. */
export function currentBaselines(baselines: Baseline[]): Baseline[] {
  const byDevice = new Map<string, Baseline>();
  for (const b of baselines) {
    const cur = byDevice.get(b.deviceId);
    if (!cur || b.version > cur.version || (b.version === cur.version && b.revision > cur.revision)) {
      byDevice.set(b.deviceId, b);
    }
  }
  return [...byDevice.values()].sort((a, b) => a.deviceName.localeCompare(b.deviceName));
}

export function currentBaselineFor(s: Snapshot, change: Change): Baseline | undefined {
  const own = s.baselines.find((b) => b.id === change.baselineId);
  if (!own) return undefined;
  return currentBaselines(s.baselines.filter((b) => b.deviceId === own.deviceId))[0];
}

export function assessIn(s: Snapshot, change: Change, ledgerVersion = 0, requireQuestions = true): Assessment {
  return assessChange({
    baseline: currentBaselineFor(s, change) ?? null,
    change,
    changes: s.changes,
    decisions: s.decisions,
    reopenEvents: s.reopens,
    ledgerVersion,
    sensitiveTypes: s.settings.extraSensitiveTypes,
    requireQuestions,
  });
}

export const QUESTION_SET = {
  version: QUESTION_SET_VERSION,
  sourceUrl: QUESTION_SOURCE_URL,
  flow: FLOW_QUESTIONS,
  other: OTHER_FACTOR_QUESTIONS,
  notices: QUESTION_NOTICES,
};

export class LastClearedService {
  readonly repo: Repo;
  readonly jira: JiraPort;
  readonly actor: Actor;
  readonly now: () => string;
  readonly newId: () => string;
  private adminCache?: boolean;

  constructor(deps: Deps) {
    if (!deps.actor?.accountId) throw new UserError('We could not tell who you are. Reload the page.', 'forbidden');
    this.repo = deps.repo;
    this.jira = deps.jira;
    this.actor = deps.actor;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.newId = deps.newId ?? randomId;
  }

  // ---------- roles ----------

  async isAdmin(): Promise<boolean> {
    if (this.adminCache === undefined) this.adminCache = await this.jira.isJiraAdmin();
    return this.adminCache;
  }

  /** Named reviewers decide. Until an admin names reviewers, Jira admins act as reviewers. */
  async isReviewer(settings?: Settings): Promise<boolean> {
    const s = settings ?? (await this.repo.settings());
    if (s.reviewerAccountIds.length > 0) return s.reviewerAccountIds.includes(this.actor.accountId);
    return this.isAdmin();
  }

  async roles() {
    const settings = await this.repo.settings();
    return {
      accountId: this.actor.accountId,
      isAdmin: await this.isAdmin(),
      isReviewer: await this.isReviewer(settings),
      reviewersConfigured: settings.reviewerAccountIds.length > 0,
    };
  }

  async requireReviewer(settings?: Settings) {
    if (!(await this.isReviewer(settings))) {
      throw new UserError('Only named reviewers can do this. Ask a Jira admin to add you under Settings.', 'forbidden');
    }
  }

  async requireAdmin() {
    if (!(await this.isAdmin())) throw new UserError('Only Jira admins can change LastCleared settings.', 'forbidden');
  }

  activity(type: string, subjectId: string, before?: unknown, after?: unknown): ActivityEvent {
    return {
      id: this.newId(),
      type,
      actorAccountId: this.actor.accountId,
      subjectId,
      before: before === undefined ? undefined : JSON.stringify(before).slice(0, 4000),
      after: after === undefined ? undefined : JSON.stringify(after).slice(0, 4000),
      at: this.now(),
    };
  }

  // ---------- issue panel ----------

  async issueView(issueKey: string) {
    if (!(await this.jira.canBrowseIssue(issueKey))) {
      throw new UserError('You do not have permission to see this issue.', 'forbidden');
    }
    const s = await this.repo.snapshot();
    const canEdit = await this.jira.canEditIssue(issueKey);
    const roles = await this.roles();
    const devices = await this.devicesSummary(s);
    const changes = s.changes.filter((c) => c.issueKey === issueKey);
    const changeViews = [];
    for (const c of changes) changeViews.push(await this.changeView(s, c));
    return {
      issueKey,
      canEdit,
      ...roles,
      devices,
      changes: changeViews,
      notDevice: s.notDevice.find((n) => n.issueKey === issueKey) ?? null,
      questions: QUESTION_SET,
    };
  }

  private async devicesSummary(s: Snapshot) {
    const out = [];
    for (const b of currentBaselines(s.baselines)) {
      const characteristics = [];
      for (const c of b.characteristics) {
        const ledger = buildLedger(b, c, s.changes, s.decisions);
        characteristics.push({
          ...c,
          currentValue: ledger.currentValue,
          total: ledger.total,
          ledgerVersion: await this.repo.ledgerVersion(b.id, c.id),
        });
      }
      out.push({
        baselineId: b.id,
        deviceId: b.deviceId,
        deviceName: b.deviceName,
        clearanceNumber: b.clearanceNumber,
        clearedVersion: b.clearedVersion,
        clearedOn: b.clearedOn,
        version: b.version,
        revision: b.revision,
        isSample: b.isSample,
        confluencePageId: b.confluencePageId,
        characteristics,
      });
    }
    return out;
  }

  async changeView(s: Snapshot, c: Change) {
    const baseline = currentBaselineFor(s, c);
    const characteristic = findCharacteristic(baseline, c.characteristicId);
    const ledgerVersion = baseline ? await this.repo.ledgerVersion(baseline.id, c.characteristicId) : 0;
    const assessment = assessIn(s, c, ledgerVersion);
    const decisions = decisionsForChange(c.id, s.decisions);
    return {
      change: c,
      assessment,
      deviceName: baseline?.deviceName ?? 'Unknown device',
      characteristicName: characteristic?.name ?? 'Unknown characteristic',
      unit: characteristic?.unit,
      limits: characteristic
        ? { maxIncrease: characteristic.maxIncrease, maxDecrease: characteristic.maxDecrease, reason: characteristic.limitReason }
        : null,
      decisions,
      standingDecision: effectiveDecision(c.id, s.decisions) ?? null,
      reopensCaused: s.reopens.filter((e) => e.causedByChangeId === c.id).map((e) => this.reopenView(s, e)),
      reopensOnThis: s.reopens
        .filter((e) => e.decisionChangeId === c.id)
        .map((e) => this.reopenView(s, e)),
    };
  }

  reopenView(s: Snapshot, e: ReopenEvent) {
    const decision = s.decisions.find((d) => d.id === e.decisionId);
    const decided = s.changes.find((c) => c.id === e.decisionChangeId);
    const causing = s.changes.find((c) => c.id === e.causedByChangeId);
    const baseline = decided ? currentBaselineFor(s, decided) : undefined;
    const characteristic = decided ? findCharacteristic(baseline, decided.characteristicId) : undefined;
    const causingCharacteristic = causing ? findCharacteristic(baseline, causing.characteristicId) : undefined;
    let whatChanged = '';
    if (e.cause === 'limit_crossed') {
      whatChanged = `The total for "${characteristic?.name ?? 'this characteristic'}" would reach ${e.totalAtOpen ?? '?'}${characteristic?.unit ? ' ' + characteristic.unit : ''}, past the company limit. This decision was made when the total was ${decision?.totalAtDecision ?? '?'}${characteristic?.unit ? ' ' + characteristic.unit : ''}.`;
    } else if (e.cause === 'reasoning_affected') {
      whatChanged = `This decision relied on "${causingCharacteristic?.name ?? 'another characteristic'}", which ${causing?.issueKey ?? 'a new change'} changes from ${causing?.startingValue ?? '?'} to ${causing?.newValue ?? '?'}.`;
    } else {
      whatChanged = `The cleared baseline was corrected (revision ${e.causedByBaselineRevision ?? '?'}). A value, limit or sensitivity this decision used was edited.`;
    }
    return {
      event: e,
      reviewVersion: reviewVersion(e),
      decision: decision ?? null,
      decisionIssueKey: decided?.issueKey ?? null,
      decisionChange: decided
        ? { startingValue: decided.startingValue, newValue: decided.newValue, characteristicId: decided.characteristicId }
        : null,
      characteristicName: characteristic?.name ?? null,
      unit: characteristic?.unit,
      causedByIssueKey: causing?.issueKey ?? null,
      whatChanged,
      isOpen: e.result === undefined,
      isSample: Boolean(e.isSample),
    };
  }

  // ---------- recording a change ----------

  async saveChange(input: {
    issueKey: string;
    changeId?: string;
    baselineId: string;
    characteristicId: string;
    newValue: string;
    unit?: string;
    startingValue: string;
    ledgerVersion: number;
    answers?: QuestionAnswer[];
    evidence?: EvidenceLink[];
    submit: boolean;
  }) {
    const issueKey = cleanText(input.issueKey, 'Issue', { required: true, max: 40 });
    if (!(await this.jira.canEditIssue(issueKey))) {
      throw new UserError('You need permission to edit this issue to record a change.', 'forbidden');
    }
    const s = await this.repo.snapshot();
    const baseline = currentBaselines(s.baselines).find((b) => b.id === input.baselineId);
    if (!baseline) throw new UserError('That device baseline was not found or is no longer current. Refresh and pick again.', 'not_found');
    const characteristic = findCharacteristic(baseline, input.characteristicId);
    if (!characteristic) throw new UserError('That characteristic was not found. Refresh and pick again.', 'not_found');

    const newValue = cleanText(input.newValue, 'New value', { required: true, max: 200 });
    if (characteristic.kind === 'number' && !isDecimal(newValue)) {
      throw new UserError('Enter the new value as a plain number, like 12 or 0.5.');
    }
    const startingValue = cleanText(input.startingValue, 'Starting value', { required: true, max: 200 });
    const unit = input.unit === undefined ? characteristic.unit : cleanText(input.unit, 'Unit', { max: 20 }) || undefined;
    const answers = this.cleanAnswers(input.answers ?? []);
    const evidence = this.cleanEvidence(input.evidence ?? []);

    const currentVersion = await this.repo.ledgerVersion(baseline.id, characteristic.id);
    const versionCheck = checkLedgerVersion(Number(input.ledgerVersion), currentVersion);
    if (!versionCheck.ok) {
      throw new UserError('The total changed since you opened this. Refresh to see the latest values, then save again.', 'conflict');
    }

    let existing: Change | undefined;
    if (input.changeId) {
      existing = s.changes.find((c) => c.id === input.changeId);
      if (!existing || existing.issueKey !== issueKey) throw new UserError('That change was not found on this issue.', 'not_found');
      if (existing.lifecycle === 'withdrawn') throw new UserError('This change was withdrawn. Record a new one instead.');
      if (existing.isPastChange) throw new UserError('Past changes are edited on the Devices tab.');
    }

    const now = this.now();
    const lifecycle: Change['lifecycle'] = input.submit ? 'submitted' : existing?.lifecycle === 'submitted' ? 'submitted' : 'draft';
    const change: Change = {
      id: existing?.id ?? this.newId(),
      issueKey,
      baselineId: baseline.id,
      baselineVersion: baseline.version,
      baselineRevision: baseline.revision,
      characteristicId: characteristic.id,
      startingValue,
      newValue,
      unit,
      answers,
      questionSetVersion: QUESTION_SET_VERSION,
      evidence,
      // Any edit after submission is a new revision, so a decision on the old one goes out of date.
      revision: existing ? (existing.lifecycle === 'submitted' ? existing.revision + 1 : existing.revision) : 1,
      ledgerVersion: currentVersion,
      lifecycle,
      source: 'jira',
      isSample: existing?.isSample,
      createdBy: existing?.createdBy ?? this.actor.accountId,
      updatedAt: now,
    };

    if (lifecycle === 'submitted') {
      const claimed = await this.repo.claimLedgerVersion(baseline.id, characteristic.id, currentVersion);
      if (!claimed) {
        throw new UserError('Someone else saved a change to this characteristic at the same moment. Refresh and save again.', 'conflict');
      }
    }

    const after: Snapshot = { ...s, changes: [...s.changes.filter((c) => c.id !== change.id), change] };
    const ops: TxOp[] = [{ type: 'set', key: K.change(change.id), value: change }];
    ops.push(...this.reopenOps(after, change));
    ops.push(Repo.activityOp(this.activity(existing ? 'change.edited' : 'change.created', change.id, existing, change)));
    await this.commitChange(s, change.id, ops);
    const fresh = await this.repo.snapshot();
    return this.changeView(fresh, change);
  }

  // KVS query snapshots can lag. Serialize edits, withdrawals and review answers
  // on the same proposal, then check the existing records by key before writing.
  private async withReviewGuard<T>(scope: string, work: () => Promise<T>): Promise<T> {
    const kv = this.repo.kv;
    const key = 'review-guard:' + scope;
    const owner = this.newId();
    // A crashed resolver cannot hold this guard indefinitely. Normal exits release it immediately.
    if (!(await kv.create(key, owner, 120))) {
      throw new UserError('Another reviewer is saving. Refresh before trying again.', 'conflict');
    }
    try {
      return await work();
    } finally {
      if (await kv.get<string>(key) === owner) await kv.delete(key);
    }
  }

  private async commitChange(snapshot: Snapshot, id: string, ops: TxOp[]) {
    const prior = snapshot.changes.find(c => c.id === id);
    if (!prior) return transactChunked(this.repo.kv, ops);
    await this.withReviewGuard('change:' + id, async () => {
      const latest = await this.repo.kv.get<Change>(K.change(id));
      if (!latest || latest.revision !== prior.revision || latest.lifecycle !== prior.lifecycle) {
        throw new UserError('The proposal changed. Refresh and review it again.', 'conflict');
      }
      const open = snapshot.reopens.filter(e => e.causedByChangeId === id && !e.result);
      for (const expected of open) {
        const actual = await this.repo.kv.get<ReopenEvent>(K.reopen(expected.id));
        if (!actual || actual.result || reviewVersion(actual) !== reviewVersion(expected)) {
          throw new UserError('An earlier review changed. Refresh before editing.', 'conflict');
        }
      }
      await transactChunked(this.repo.kv, ops);
    });
  }

  /** New reopen events this change causes, and open ones it no longer causes. */
  private reopenOps(s: Snapshot, change: Change): TxOp[] {
    const ops: TxOp[] = [];
    const assessment = assessIn(s, change);
    const now = this.now();
    for (const r of planReopens(assessment, change, s.reopens)) {
      const event: ReopenEvent = { id: this.newId(), openedAt: now, isSample: change.isSample, ...r };
      ops.push({ type: 'set', key: K.reopen(event.id), value: event });
      ops.push(Repo.activityOp({ ...this.activity('reopen.opened', event.decisionId, undefined, event) }));
    }
    const open = s.reopens.filter((e) => e.causedByChangeId === change.id && e.result === undefined);
    for (const carried of reopensToCarry(open, change, assessment)) {
      ops.push({ type: 'set', key: K.reopen(carried.id), value: carried });
    }
    for (const close of reopensToClose(open, change, assessment)) {
      const old = open.find((e) => e.id === close.eventId)!;
      const updated: ReopenEvent = {
        ...old,
        result: 'closed_no_longer_applies',
        resultReason: close.reason,
        resolvedAt: now,
      };
      ops.push({ type: 'set', key: K.reopen(old.id), value: updated });
    }
    return ops;
  }

  private cleanAnswers(raw: unknown): QuestionAnswer[] {
    if (!Array.isArray(raw)) throw new UserError('Answers are not in the expected format.');
    const known = new Set(ALL_QUESTIONS.map((q) => q.id));
    const out = new Map<string, QuestionAnswer>();
    for (const a of raw.slice(0, 50)) {
      if (!a || typeof a !== 'object') continue;
      const questionId = String((a as any).questionId ?? '');
      const answer = (a as any).answer as AnswerValue;
      if (!known.has(questionId)) continue;
      if (!['yes', 'no', 'not_sure'].includes(answer)) throw new UserError('Each answer must be Yes, No or Not sure.');
      out.set(questionId, { questionId, answer, reason: cleanText((a as any).reason, 'Reason', { max: 1000 }) });
    }
    return [...out.values()];
  }

  private cleanEvidence(raw: unknown): EvidenceLink[] {
    if (!Array.isArray(raw)) throw new UserError('Evidence is not in the expected format.');
    return raw.slice(0, 20).map((e) => {
      const type = (e as any)?.type;
      if (!['jira', 'confluence', 'url'].includes(type)) throw new UserError('Evidence type must be Jira, Confluence or a link.');
      const reference = cleanText((e as any).reference, 'Evidence reference', { required: true, max: 500 });
      if (type === 'url' && !/^https:\/\//i.test(reference)) throw new UserError('Evidence links must start with https://');
      return { type, reference, label: cleanText((e as any).label, 'Evidence label', { max: 200 }) || reference };
    });
  }

  async withdrawChange(changeId: string, reason: string) {
    const s = await this.repo.snapshot();
    const change = s.changes.find((c) => c.id === changeId);
    if (!change || !change.issueKey) throw new UserError('That change was not found.', 'not_found');
    if (!(await this.jira.canEditIssue(change.issueKey))) throw new UserError('You need permission to edit this issue.', 'forbidden');
    const why = cleanText(reason, 'Reason', { required: true, max: 1000 });
    if (decisionsForChange(change.id, s.decisions).some((d) => d.outcome === 'document_to_file') || change.shippedAt) {
      throw new UserError('This change already counts in the total. The software really changed, so undo it with a new change instead.');
    }
    const updated: Change = { ...change, lifecycle: 'withdrawn', revision: change.revision + 1, updatedAt: this.now() };
    const after: Snapshot = { ...s, changes: s.changes.map((c) => (c.id === change.id ? updated : c)) };
    const ops: TxOp[] = [{ type: 'set', key: K.change(change.id), value: updated }, ...this.reopenOps(after, updated)];
    ops.push(Repo.activityOp(this.activity('change.withdrawn', change.id, { lifecycle: change.lifecycle }, { lifecycle: 'withdrawn', reason: why })));
    await this.commitChange(s, change.id, ops);
    return this.changeView(await this.repo.snapshot(), updated);
  }

  async recordNotDeviceChange(issueKey: string, reason: string) {
    if (!(await this.jira.canEditIssue(issueKey))) throw new UserError('You need permission to edit this issue.', 'forbidden');
    const why = cleanText(reason, 'Reason', { required: true, max: 1000 });
    if (why.length < MIN_REASON_LENGTH) throw new UserError(`Write a reason of at least ${MIN_REASON_LENGTH} characters.`);
    const s = await this.repo.snapshot();
    if (s.changes.some((c) => c.issueKey === issueKey && c.lifecycle !== 'withdrawn')) {
      throw new UserError('This issue already records a device change. Withdraw it first.');
    }
    const record: NotDeviceChange = { issueKey, reason: why, recordedBy: this.actor.accountId, recordedAt: this.now() };
    await transactChunked(this.repo.kv, [
      { type: 'set', key: K.notDevice(issueKey), value: record },
      Repo.activityOp(this.activity('issue.not_device_change', issueKey, undefined, record)),
    ]);
    return record;
  }

  async clearNotDeviceChange(issueKey: string) {
    if (!(await this.jira.canEditIssue(issueKey))) throw new UserError('You need permission to edit this issue.', 'forbidden');
    await transactChunked(this.repo.kv, [
      { type: 'delete', key: K.notDevice(issueKey) },
      Repo.activityOp(this.activity('issue.not_device_change_cleared', issueKey)),
    ]);
    return { ok: true };
  }

  // ---------- decisions ----------

  async recordDecision(input: { changeId: string; outcome: Outcome; reason: string; reliesOnCharacteristicIds?: string[] }) {
    const s = await this.repo.snapshot();
    await this.requireReviewer(s.settings);
    const change = s.changes.find((c) => c.id === input.changeId);
    if (!change) throw new UserError('That change was not found.', 'not_found');
    if (change.issueKey && !(await this.jira.canBrowseIssue(change.issueKey))) {
      throw new UserError('You do not have permission to see this issue.', 'forbidden');
    }
    if (!OUTCOMES.includes(input.outcome)) throw new UserError('Choose one of the three outcomes.');
    const reason = cleanText(input.reason, 'Reason', { required: true });
    const baseline = currentBaselineFor(s, change);
    const ledgerVersion = baseline ? await this.repo.ledgerVersion(baseline.id, change.characteristicId) : 0;
    const assessment = assessIn(s, change, ledgerVersion);
    const check = checkDecision({
      outcome: input.outcome,
      reason,
      reviewerAccountId: this.actor.accountId,
      isNamedReviewer: true,
      assessment,
    });
    if (!check.ok) throw new UserError(check.error);
    const relies = (input.reliesOnCharacteristicIds ?? []).filter(
      (id) => typeof id === 'string' && id !== change.characteristicId && Boolean(findCharacteristic(baseline, id)),
    );

    if (input.outcome === 'document_to_file' && baseline) {
      // Documenting changes the total. Claim the ledger so a parallel decision has to refresh.
      const claimed = await this.repo.claimLedgerVersion(baseline.id, change.characteristicId, ledgerVersion);
      if (!claimed) throw new UserError('The total changed while you were deciding. Refresh and check the numbers again.', 'conflict');
    }

    const standing = effectiveDecision(change.id, s.decisions);
    const decision: Decision = {
      id: this.newId(),
      changeId: change.id,
      changeRevision: change.revision,
      outcome: input.outcome,
      reason,
      reliesOnCharacteristicIds: relies,
      totalAtDecision: assessment.total,
      reviewerAccountId: this.actor.accountId,
      decidedAt: this.now(),
      // A new decision on a change that already has one replaces it; nothing is overwritten.
      replacesDecisionId: standing?.id,
      isSample: change.isSample,
    };
    const ops: TxOp[] = [
      { type: 'set', key: K.decision(decision.id), value: decision },
      Repo.activityOp(this.activity('decision.recorded', change.id, standing, decision)),
    ];
    await transactChunked(this.repo.kv, ops);
    const fresh = await this.repo.snapshot();
    return { decision, view: await this.changeView(fresh, change) };
  }

  async resolveReopen(input: { eventId: string; expectedVersion: string; result: 'reaffirmed' | 'replaced'; reason: string; newOutcome?: Outcome }) {
    const s = await this.repo.snapshot();
    await this.requireReviewer(s.settings);
    const event = s.reopens.find((e) => e.id === input.eventId);
    if (!event) throw new UserError('That review was not found. Refresh the page.', 'not_found');
    const reason = cleanText(input.reason, 'Reason', { required: true });
    if (input.expectedVersion !== reviewVersion(event)) {
      throw new UserError('This review changed. Refresh and check the new proposal before deciding.', 'conflict');
    }
    const check = checkResolve({ event, result: input.result, reason, reviewerAccountId: this.actor.accountId, now: this.now() });
    if (!check.ok) throw new UserError(check.error);
    const now = this.now();
    const updated: ReopenEvent = { ...event, result: input.result, resultReason: reason, resolvedBy: this.actor.accountId, resolvedAt: now };
    const ops: TxOp[] = [{ type: 'set', key: K.reopen(event.id), value: updated }];
    let replacementDecisionId: string | undefined;
    if (input.result === 'replaced') {
      if (!input.newOutcome || !OUTCOMES.includes(input.newOutcome)) throw new UserError('Choose the outcome of the new decision.');
      const old = s.decisions.find((d) => d.id === event.decisionId);
      const change = s.changes.find((c) => c.id === event.decisionChangeId);
      if (!old || !change) throw new UserError('The original decision was not found.', 'not_found');
      const replacement: Decision = {
        id: this.newId(),
        changeId: change.id,
        changeRevision: change.revision,
        outcome: input.newOutcome,
        reason,
        reliesOnCharacteristicIds: old.reliesOnCharacteristicIds,
        // A dependency event holds the triggering total (e.g. +5 seconds).
        // The reviewed decision belongs to its own measurement (e.g. +30 minutes).
        totalAtDecision: event.cause === 'reasoning_affected' ? old.totalAtDecision : event.totalAtOpen ?? old.totalAtDecision,
        reviewerAccountId: this.actor.accountId,
        decidedAt: now,
        replacesDecisionId: effectiveDecision(change.id, s.decisions)?.id ?? old.id,
        isSample: change.isSample,
      };
      replacementDecisionId = replacement.id;
      ops.push({ type: 'set', key: K.decision(replacement.id), value: replacement });
      ops.push(Repo.activityOp(this.activity('decision.replaced', change.id, old, replacement)));
    } else {
      ops.push(Repo.activityOp(this.activity('decision.reaffirmed', event.decisionChangeId, undefined, updated)));
    }
    const scope = event.causedByChangeId ? 'change:' + event.causedByChangeId : 'event:' + event.id;
    await this.withReviewGuard(scope, async () => {
      const live = await this.repo.kv.get<ReopenEvent>(K.reopen(event.id));
      if (!live || live.result || reviewVersion(live) !== input.expectedVersion) {
        throw new UserError('This review changed or was already resolved. Refresh to see the latest result.', 'conflict');
      }
      if (event.causedByChangeId) {
        const trigger = await this.repo.kv.get<Change>(K.change(event.causedByChangeId));
        if (!trigger || trigger.lifecycle !== 'submitted' || trigger.revision !== event.causedByChangeRevision) {
          throw new UserError('The proposal changed. Refresh and review it again.', 'conflict');
        }
      }
      // The answer, optional replacement and activity history must commit together.
      await this.repo.kv.transact(ops);
    });
    return { ...this.reopenView(await this.repo.snapshot(), updated), replacementDecisionId };
  }

  // ---------- what-if ----------

  async whatIf(input: { baselineId?: string; deviceName?: string; characteristicId?: string; characteristicName?: string; newValue: string }) {
    const s = await this.repo.snapshot();
    const current = currentBaselines(s.baselines);
    const baseline =
      current.find((b) => b.id === input.baselineId) ??
      current.find((b) => input.deviceName && b.deviceName.toLowerCase() === String(input.deviceName).toLowerCase()) ??
      (current.length === 1 ? current[0] : undefined);
    if (!baseline) throw new UserError('Say which device to check. No single device matched.', 'not_found');
    const characteristic =
      findCharacteristic(baseline, String(input.characteristicId ?? '')) ??
      baseline.characteristics.find(
        (c) => input.characteristicName && c.name.toLowerCase().includes(String(input.characteristicName).toLowerCase()),
      );
    if (!characteristic) throw new UserError('Say which characteristic to check. None matched.', 'not_found');
    const newValue = cleanText(input.newValue, 'New value', { required: true, max: 200 });
    const ledger = buildLedger(baseline, characteristic, s.changes, s.decisions);
    const probe: Change = {
      id: '__what_if__',
      baselineId: baseline.id,
      baselineVersion: baseline.version,
      baselineRevision: baseline.revision,
      characteristicId: characteristic.id,
      startingValue: ledger.currentValue,
      newValue,
      unit: characteristic.unit,
      answers: [],
      questionSetVersion: QUESTION_SET_VERSION,
      evidence: [],
      revision: 1,
      ledgerVersion: 0,
      lifecycle: 'submitted',
      source: 'jira',
      createdBy: this.actor.accountId,
      updatedAt: this.now(),
    };
    const assessment = assessIn({ ...s, changes: [...s.changes, probe] }, probe, 0, false);
    return {
      saved: false,
      note: 'What-if only. Nothing was saved. A person still decides on any real change.',
      deviceName: baseline.deviceName,
      characteristicName: characteristic.name,
      unit: characteristic.unit,
      clearedValue: characteristic.clearedValue,
      currentValue: ledger.currentValue,
      newValue,
      thisChange: assessment.thisChange,
      totalSinceClearance: assessment.total,
      limits: { maxIncrease: characteristic.maxIncrease, maxDecrease: characteristic.maxDecrease, reason: characteristic.limitReason },
      state: assessment.state,
      reasonCodes: assessment.reasonCodes,
      wouldReopen: assessment.decisionsToReopen.map((t) => ({
        issueKey: s.changes.find((c) => c.id === t.decisionChangeId)?.issueKey ?? null,
        cause: t.cause,
      })),
    };
  }

  // ---------- global views ----------

  /** Filters changes to those the current user may see: issue-linked ones need Browse permission. */
  async visibleChanges(s: Snapshot): Promise<Change[]> {
    const keys = [...new Set(s.changes.map((c) => c.issueKey).filter(Boolean) as string[])];
    const visible = keys.length ? await this.jira.visibleIssues(keys) : new Map();
    return s.changes.filter((c) => !c.issueKey || visible.has(c.issueKey));
  }

  async home() {
    const checkedAt = this.now();
    const s = await this.repo.snapshot();
    const visible = await this.visibleChanges(s);
    const visibleIds = new Set(visible.map((c) => c.id));
    const held = [];
    const ready = [];
    const problems = [];
    for (const c of visible) {
      if (c.lifecycle === 'withdrawn') continue;
      const v = await this.changeView(s, c);
      const item = {
        changeId: c.id,
        issueKey: c.issueKey ?? null,
        deviceName: v.deviceName,
        characteristicName: v.characteristicName,
        state: v.assessment.state,
        total: v.assessment.total,
        thisChange: v.assessment.thisChange,
        unit: v.unit,
        reasonCodes: v.assessment.reasonCodes,
        isSample: Boolean(c.isSample),
      };
      if (['held', 'out_of_date'].includes(v.assessment.state)) held.push(item);
      else if (v.assessment.state === 'ready_for_decision') ready.push(item);
      else if (['cannot_assess'].includes(v.assessment.state)) problems.push(item);
    }
    const reopened = s.reopens
      .filter((e) => e.result === undefined && visibleIds.has(e.decisionChangeId))
      .map((e) => this.reopenView(s, e));
    return {
      ...(await this.roles()),
      impact: { ...reviewImpact(visible, s.reopens), checkedAt },
      hasBaseline: s.baselines.length > 0,
      sampleLoaded: s.baselines.some((b) => b.isSample),
      held,
      ready,
      problems,
      reopened,
      devices: await this.devicesSummary(s),
    };
  }

  async ledger(baselineId: string, characteristicId: string): Promise<Ledger & { characteristic: Characteristic; deviceName: string; limitOwnerName?: string }> {
    const s = await this.repo.snapshot();
    const baseline = s.baselines.find((b) => b.id === baselineId);
    const characteristic = findCharacteristic(baseline, characteristicId);
    if (!baseline || !characteristic) throw new UserError('That characteristic was not found.', 'not_found');
    const visible = new Set((await this.visibleChanges(s)).map((c) => c.id));
    const ledger = buildLedger(baseline, characteristic, s.changes, s.decisions);
    // Hide the details of rows the user cannot see, but keep the arithmetic honest.
    const rows = ledger.rows.map((r) => (visible.has(r.changeId) ? r : { ...r, issueKey: 'Restricted' }));
    const names = characteristic.limitOwnerAccountId ? await this.jira.displayNames([characteristic.limitOwnerAccountId]) : {};
    return {
      ...ledger,
      rows,
      characteristic,
      deviceName: baseline.deviceName,
      limitOwnerName: characteristic.limitOwnerAccountId ? names[characteristic.limitOwnerAccountId] : undefined,
    };
  }

  async allChanges(filter: { baselineId?: string; characteristicId?: string; state?: string; person?: string; from?: string; to?: string } = {}) {
    const s = await this.repo.snapshot();
    const visible = await this.visibleChanges(s);
    const out = [];
    for (const c of visible) {
      if (filter.baselineId) {
        const b = s.baselines.find((x) => x.id === c.baselineId);
        const f = s.baselines.find((x) => x.id === filter.baselineId);
        if (!b || !f || b.deviceId !== f.deviceId) continue;
      }
      if (filter.characteristicId && c.characteristicId !== filter.characteristicId) continue;
      if (filter.person && c.createdBy !== filter.person) continue;
      if (filter.from && c.updatedAt < filter.from) continue;
      if (filter.to && c.updatedAt > filter.to + 'T23:59:59Z') continue;
      const v = await this.changeView(s, c);
      if (filter.state && v.assessment.state !== filter.state) continue;
      out.push(v);
    }
    return out;
  }

  async reopened() {
    const s = await this.repo.snapshot();
    const visibleIds = new Set((await this.visibleChanges(s)).map((c) => c.id));
    return {
      ...(await this.roles()),
      items: s.reopens
        .filter((e) => visibleIds.has(e.decisionChangeId))
        .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
        .map((e) => this.reopenView(s, e)),
    };
  }

  // ---------- baselines ----------

  async saveBaseline(input: {
    baselineId?: string;
    deviceName: string;
    clearanceNumber?: string;
    clearedVersion: string;
    clearedOn: string;
    characteristics: Array<Partial<Characteristic>>;
    newClearance?: boolean;
  }) {
    const s = await this.repo.snapshot();
    await this.requireReviewer(s.settings);
    const deviceName = cleanText(input.deviceName, 'Device name', { required: true, max: 120 });
    const clearedVersion = cleanText(input.clearedVersion, 'Cleared version', { required: true, max: 60 });
    const clearedOn = cleanText(input.clearedOn, 'Clearance date', { required: true, max: 10 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clearedOn)) throw new UserError('Enter the clearance date as YYYY-MM-DD.');
    const clearanceNumber = cleanText(input.clearanceNumber, '510(k) number', { max: 20 }) || undefined;
    if (clearanceNumber && !/^K\d{6}$/i.test(clearanceNumber)) throw new UserError('A 510(k) number looks like K123456.');

    const existing = input.baselineId ? s.baselines.find((b) => b.id === input.baselineId) : undefined;
    if (input.baselineId && !existing) throw new UserError('That baseline was not found.', 'not_found');
    if (!Array.isArray(input.characteristics) || input.characteristics.length === 0) {
      throw new UserError('Add at least one characteristic.');
    }
    if (input.characteristics.length > 40) throw new UserError('A baseline can have at most 40 characteristics.');

    const nextRevision = existing && !input.newClearance ? existing.revision + 1 : 1;
    const characteristics = input.characteristics.map((raw, i) => {
      const old = existing?.characteristics.find((c) => c.id === raw.id);
      const c = this.cleanCharacteristic(raw, i, old?.id);
      const changed =
        !old ||
        old.clearedValue !== c.clearedValue ||
        old.maxIncrease !== c.maxIncrease ||
        old.maxDecrease !== c.maxDecrease ||
        old.sensitivity !== c.sensitivity ||
        old.unit !== c.unit ||
        old.kind !== c.kind ||
        old.limitReason !== c.limitReason;
      c.revision = input.newClearance ? 1 : changed ? nextRevision : old?.revision ?? 1;
      if ((c.maxIncrease || c.maxDecrease) && changed) {
        c.limitOwnerAccountId = this.actor.accountId;
        c.limitSetOn = this.now().slice(0, 10);
      } else if (old) {
        c.limitOwnerAccountId = old.limitOwnerAccountId;
        c.limitSetOn = old.limitSetOn;
      }
      return c;
    });
    const ids = new Set<string>();
    for (const c of characteristics) {
      if (ids.has(c.id)) throw new UserError('Two characteristics have the same ID.');
      ids.add(c.id);
    }

    let baseline: Baseline;
    const ops: TxOp[] = [];
    if (existing && input.newClearance) {
      // A new FDA clearance: a new baseline version. Counting restarts; old history stays.
      const latest = currentBaselines(s.baselines.filter((b) => b.deviceId === existing.deviceId))[0];
      baseline = {
        id: this.newId(),
        deviceId: existing.deviceId,
        deviceName,
        clearanceNumber,
        clearedVersion,
        clearedOn,
        version: latest.version + 1,
        revision: 1,
        characteristics,
        isSample: existing.isSample,
      };
      ops.push(Repo.activityOp(this.activity('baseline.new_clearance', baseline.id, { version: latest.version }, baseline)));
    } else if (existing) {
      baseline = { ...existing, deviceName, clearanceNumber, clearedVersion, clearedOn, revision: nextRevision, characteristics };
      for (const r of baselineChangeReopens(existing, baseline, s.changes, s.decisions, s.reopens)) {
        const event: ReopenEvent = { id: this.newId(), openedAt: this.now(), isSample: existing.isSample, ...r };
        ops.push({ type: 'set', key: K.reopen(event.id), value: event });
      }
      ops.push(Repo.activityOp(this.activity('baseline.revised', baseline.id, existing, baseline)));
    } else {
      baseline = {
        id: this.newId(),
        deviceId: this.newId(),
        deviceName,
        clearanceNumber,
        clearedVersion,
        clearedOn,
        version: 1,
        revision: 1,
        characteristics,
        isSample: false,
      };
      ops.push(Repo.activityOp(this.activity('baseline.created', baseline.id, undefined, baseline)));
    }
    ops.unshift({ type: 'set', key: K.baseline(baseline.id), value: baseline });
    await transactChunked(this.repo.kv, ops);
    return baseline;
  }

  private cleanCharacteristic(raw: Partial<Characteristic>, index: number, keepId?: string): Characteristic {
    const name = cleanText(raw.name, `Characteristic ${index + 1} name`, { required: true, max: 120 });
    const kind = raw.kind ?? 'number';
    if (!['number', 'text', 'boolean'].includes(kind)) throw new UserError(`${name}: kind must be number, text or yes/no.`);
    const sensitivity = (raw.sensitivity ?? 'standard') as Sensitivity;
    if (!SENSITIVITIES.includes(sensitivity)) throw new UserError(`${name}: unknown sensitivity.`);
    const clearedValue = cleanText(raw.clearedValue, `${name}: cleared value`, { required: true, max: 200 });
    const maxIncrease = cleanText(raw.maxIncrease, `${name}: maximum increase`, { max: 40 }) || undefined;
    const maxDecrease = cleanText(raw.maxDecrease, `${name}: maximum decrease`, { max: 40 }) || undefined;
    const limitReason = cleanText(raw.limitReason, `${name}: limit reason`, { max: 1000 }) || undefined;
    if (kind === 'number') {
      if (!isDecimal(clearedValue)) throw new UserError(`${name}: the cleared value must be a plain number.`);
      for (const [label, v] of [['maximum increase', maxIncrease], ['maximum decrease', maxDecrease]] as const) {
        if (v !== undefined && (!isDecimal(v) || v.startsWith('-'))) throw new UserError(`${name}: ${label} must be a positive number.`);
      }
      if ((maxIncrease || maxDecrease) && !limitReason) {
        throw new UserError(`${name}: every limit needs a written reason. Limits belong to your company, not the FDA.`);
      }
    }
    const id = keepId ?? (cleanText(raw.id, 'ID', { max: 60 }).replace(/[^a-zA-Z0-9_-]/g, '') || this.newId());
    return {
      id,
      name,
      kind,
      clearedValue,
      unit: cleanText(raw.unit, `${name}: unit`, { max: 20 }) || undefined,
      maxIncrease: kind === 'number' ? maxIncrease : undefined,
      maxDecrease: kind === 'number' ? maxDecrease : undefined,
      limitReason,
      sensitivity,
    };
  }

  // ---------- past changes ----------

  async addPastChanges(baselineId: string, rows: Array<{ characteristicId: string; newValue: string; recordedAt: string; note?: string }>, isSample = false) {
    const s = await this.repo.snapshot();
    await this.requireReviewer(s.settings);
    const baseline = currentBaselines(s.baselines).find((b) => b.id === baselineId);
    if (!baseline) throw new UserError('That baseline was not found or is not current.', 'not_found');
    if (!Array.isArray(rows) || rows.length === 0) throw new UserError('Add at least one past change.');
    if (rows.length > 200) throw new UserError('Import at most 200 past changes at a time.');
    const sorted = [...rows].sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
    let working: Snapshot = s;
    const created: Change[] = [];
    for (const row of sorted) {
      const characteristic = findCharacteristic(baseline, row.characteristicId);
      if (!characteristic) throw new UserError(`Unknown characteristic "${row.characteristicId}".`);
      const newValue = cleanText(row.newValue, 'New value', { required: true, max: 200 });
      if (characteristic.kind === 'number' && !isDecimal(newValue)) throw new UserError(`"${newValue}" is not a plain number.`);
      const recordedAt = cleanText(row.recordedAt, 'Date', { required: true, max: 10 });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedAt)) throw new UserError('Dates must be YYYY-MM-DD.');
      if (recordedAt < baseline.clearedOn) throw new UserError(`A past change on ${recordedAt} is before the clearance date ${baseline.clearedOn}.`);
      const latest = pastChangeTooEarly(baseline, characteristic.id, working.changes, working.decisions, recordedAt);
      if (latest) throw new UserError(pastChangeTooEarlyMessage(characteristic.name, latest));
      const ledger = buildLedger(baseline, characteristic, working.changes, working.decisions);
      const change: Change = {
        id: this.newId(),
        baselineId: baseline.id,
        baselineVersion: baseline.version,
        baselineRevision: baseline.revision,
        characteristicId: characteristic.id,
        startingValue: ledger.currentValue,
        newValue,
        unit: characteristic.unit,
        answers: [],
        questionSetVersion: QUESTION_SET_VERSION,
        evidence: row.note ? [{ type: 'url', reference: 'note', label: cleanText(row.note, 'Note', { max: 300 }) }] : [],
        revision: 1,
        ledgerVersion: 0,
        lifecycle: 'submitted',
        source: isSample ? 'sample' : 'past_change',
        isPastChange: true,
        recordedAt: `${recordedAt}T00:00:00.000Z`,
        isSample,
        createdBy: this.actor.accountId,
        updatedAt: this.now(),
      };
      created.push(change);
      working = { ...working, changes: [...working.changes, change] };
    }
    const ops: TxOp[] = created.map((c) => ({ type: 'set' as const, key: K.change(c.id), value: c }));
    ops.push(Repo.activityOp(this.activity('past_changes.added', baseline.id, undefined, { count: created.length })));
    await transactChunked(this.repo.kv, ops);
    return created;
  }

  // ---------- settings ----------

  async getSettings() {
    const settings = await this.repo.settings();
    const names = await this.jira.displayNames(settings.reviewerAccountIds);
    return { settings, reviewerNames: names, ...(await this.roles()) };
  }

  async saveSettings(input: Partial<Settings>) {
    await this.requireAdmin();
    const before = await this.repo.settings();
    const projectKeys = Array.isArray(input.projectKeys)
      ? input.projectKeys.filter((k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]{0,30}$/.test(k)).slice(0, 50)
      : before.projectKeys;
    const reviewerAccountIds = Array.isArray(input.reviewerAccountIds)
      ? input.reviewerAccountIds.filter((k) => typeof k === 'string' && /^[A-Za-z0-9:_-]{6,128}$/.test(k)).slice(0, 50)
      : before.reviewerAccountIds;
    const extraSensitiveTypes = Array.isArray(input.extraSensitiveTypes)
      ? input.extraSensitiveTypes.filter((t): t is Sensitivity => SENSITIVITIES.includes(t as Sensitivity))
      : before.extraSensitiveTypes;
    const reminderDays = input.reminderDays === undefined ? before.reminderDays : Math.min(30, Math.max(1, Math.round(Number(input.reminderDays) || 3)));
    const releaseStatusNames = Array.isArray(input.releaseStatusNames)
      ? input.releaseStatusNames.map((n) => cleanText(n, 'Status name', { max: 60 })).filter(Boolean).slice(0, 10)
      : before.releaseStatusNames;
    const confluenceSpaceKey =
      input.confluenceSpaceKey === undefined ? before.confluenceSpaceKey : cleanText(input.confluenceSpaceKey, 'Confluence space key', { max: 64 }) || undefined;
    const after: Settings = {
      ...before,
      projectKeys,
      reviewerAccountIds,
      extraSensitiveTypes,
      reminderDays,
      releaseStatusNames,
      confluenceSpaceKey,
      updatedAt: this.now(),
      updatedBy: this.actor.accountId,
    };
    await transactChunked(this.repo.kv, [
      { type: 'set', key: K.settings, value: after },
      Repo.activityOp(this.activity('settings.saved', 'settings', before, after)),
    ]);
    return after;
  }

  async activityLog(limit = 100) {
    const events = await this.repo.activity(limit);
    const names = await this.jira.displayNames(events.map((e) => e.actorAccountId ?? ''));
    return events.map((e) => ({ ...e, actorName: e.actorAccountId ? names[e.actorAccountId] ?? 'Unknown person' : 'LastCleared (system)' }));
  }
}
