// Shared Rovo actions (spec section 12). The agent, the skill and the MCP server all use these.
// Rules: identity comes from Forge context, never from inputs; every input is validated; permissions are
// checked as the user; numbers come only from src/core through the service. There is deliberately no
// action to approve, document, reaffirm, replace, change a limit or edit a baseline.
import { buildLedger, findCharacteristic } from '../core/ledger';
import type { GraphPort } from '../platform/ports';
import { MissedWorkService } from '../services/missed';
import { currentBaselines, LastClearedService, UserError } from '../services/service';
import { mainReason, nextStep, OUTCOME_TEXT, sortedReasons, STATE_LABEL } from '../ui/text';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;
const BOUNDARY =
  'LastCleared does the arithmetic with company-set limits; a named reviewer decides. Nothing here is a compliance finding or an FDA decision.';

function str(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '';
}

/** Takes the issue key from the input if valid, else from the Jira context Rovo passes deterministically. */
export function issueKeyFrom(payload: any): string {
  const fromInput = str(payload?.issueKey, 40).toUpperCase();
  if (ISSUE_KEY.test(fromInput)) return fromInput;
  const fromContext = str(payload?.context?.jira?.issueKey, 40);
  if (ISSUE_KEY.test(fromContext)) return fromContext;
  throw new UserError('Give a Jira issue key, such as MOBL-12.');
}

export class RovoActions {
  constructor(readonly svc: LastClearedService, readonly graph: GraphPort, readonly cloudId?: string) {}

  private withUnit(v: string | null | undefined, unit?: string) {
    return v === null || v === undefined ? null : `${v}${unit ? ' ' + unit : ''}`;
  }

  private async findCharacteristic(deviceName: string, characteristicName: string) {
    const s = await this.svc.repo.snapshot();
    const current = currentBaselines(s.baselines);
    const baseline =
      current.find((b) => deviceName && b.deviceName.toLowerCase().includes(deviceName.toLowerCase())) ??
      (current.length === 1 ? current[0] : undefined);
    if (!baseline) throw new UserError(current.length ? `Say which device. Devices: ${current.map((b) => b.deviceName).join(', ')}.` : 'No device baseline exists yet.');
    const q = characteristicName.toLowerCase();
    const characteristic =
      baseline.characteristics.find((c) => c.id.toLowerCase() === q || c.name.toLowerCase() === q) ??
      baseline.characteristics.find((c) => q && c.name.toLowerCase().includes(q));
    if (!characteristic) throw new UserError(`Say which characteristic. Options: ${baseline.characteristics.map((c) => c.name).join(', ')}.`);
    return { s, baseline, characteristic };
  }

  async getDeviceStatus(payload: any) {
    const home = await this.svc.home();
    const name = str(payload?.deviceName).toLowerCase();
    const devices = home.devices.filter((d) => !name || d.deviceName.toLowerCase().includes(name));
    return {
      devices: devices.map((d) => ({
        device: d.deviceName,
        fictionalSample: d.isSample,
        clearance: d.clearanceNumber ?? 'not recorded',
        clearedVersion: d.clearedVersion,
        baselineVersion: `${d.version}.${d.revision}`,
        characteristics: d.characteristics.map((c) => ({
          name: c.name,
          clearedValue: this.withUnit(c.clearedValue, c.unit),
          currentValue: this.withUnit(c.currentValue, c.unit),
          totalSinceClearance: this.withUnit(c.total, c.unit),
          companyLimits: c.kind === 'number' ? { maxIncrease: c.maxIncrease ?? 'none set', maxDecrease: c.maxDecrease ?? 'none set', reason: c.limitReason ?? 'none' } : 'not a number: every change goes to a person',
          sensitivity: c.sensitivity,
        })),
      })),
      openProblems: {
        held: home.held.filter((h) => !name || h.deviceName.toLowerCase().includes(name)).map((h) => ({ issueKey: h.issueKey, characteristic: h.characteristicName, state: STATE_LABEL[h.state as keyof typeof STATE_LABEL], total: this.withUnit(h.total, h.unit) })),
        reopenedDecisions: home.reopened.length,
        cannotAssess: home.problems.length,
      },
      source: 'LastCleared ledger (same calculation as the screens)',
      boundary: BOUNDARY,
    };
  }

  async getChangeStatus(payload: any) {
    const issueKey = issueKeyFrom(payload);
    const view = await this.svc.issueView(issueKey);
    if (!view.changes.length) {
      return { issueKey, recorded: false, notDeviceChange: view.notDevice ? view.notDevice.reason : null, message: view.notDevice ? 'Marked "Not a device change".' : 'No device change is recorded on this issue yet.', boundary: BOUNDARY };
    }
    return {
      issueKey,
      changes: view.changes.map((c) => ({
        device: c.deviceName,
        characteristic: c.characteristicName,
        from: this.withUnit(c.change.startingValue, c.unit),
        to: this.withUnit(c.change.newValue, c.unit),
        lifecycle: c.change.lifecycle,
        state: STATE_LABEL[c.assessment.state],
        reason: mainReason(c.assessment.reasonCodes),
        nextStep: nextStep(c.assessment.state, c.assessment.reasonCodes),
        thisChange: this.withUnit(c.assessment.thisChange, c.unit),
        totalSinceClearance: this.withUnit(c.assessment.total, c.unit),
        standingDecision: c.standingDecision ? OUTCOME_TEXT[c.standingDecision.outcome] : 'none',
        earlierDecisionsReopened: c.reopensCaused.filter((r) => r.isOpen).map((r) => r.decisionIssueKey),
        fictionalSample: Boolean(c.change.isSample),
      })),
      boundary: BOUNDARY,
    };
  }

  async explainHold(payload: any) {
    const issueKey = issueKeyFrom(payload);
    const view = await this.svc.issueView(issueKey);
    const held = view.changes.filter((c) => ['held', 'cannot_assess', 'out_of_date'].includes(c.assessment.state));
    if (!held.length) {
      return { issueKey, held: false, message: view.changes.length ? `Not held. State: ${view.changes.map((c) => STATE_LABEL[c.assessment.state]).join(', ')}.` : 'No device change is recorded on this issue.' };
    }
    const out = [];
    for (const c of held) {
      const ledger = await this.svc.ledger(c.change.baselineId, c.change.characteristicId).catch(() => null);
      const included = ledger?.rows.filter((r) => c.assessment.changesIncluded.includes(r.changeId)) ?? [];
      out.push({
        characteristic: c.characteristicName,
        state: STATE_LABEL[c.assessment.state],
        reasons: sortedReasons(c.assessment.reasonCodes),
        thisChange: this.withUnit(c.assessment.thisChange, c.unit),
        totalSinceClearance: this.withUnit(c.assessment.total, c.unit),
        companyLimits: c.limits,
        changesIncludedInTotal: included.map((r) => ({ issueKey: r.issueKey ?? 'past change', from: r.startingValue, to: r.newValue, step: r.step, runningTotal: r.runningTotal })),
        thisChangeWouldMakeTotal: this.withUnit(c.assessment.total, c.unit),
        earlierDecisionsNeedingAnotherLook: c.reopensCaused.filter((r) => r.isOpen).map((r) => ({ issueKey: r.decisionIssueKey, why: r.whatChanged })),
        nextHumanAction: nextStep(c.assessment.state, c.assessment.reasonCodes),
      });
    }
    return { issueKey, held: true, changes: out, boundary: BOUNDARY };
  }

  async checkPossibleChange(payload: any) {
    const newValue = str(payload?.newValue, 60);
    if (!newValue) throw new UserError('Give the possible new value, such as 16.');
    const { baseline, characteristic } = await this.findCharacteristic(str(payload?.deviceName), str(payload?.characteristicName));
    requirePlainNumber(characteristic.kind, newValue);
    const r = await this.svc.whatIf({ baselineId: baseline.id, characteristicId: characteristic.id, newValue });
    const visible = await this.svc.jira.visibleIssues(r.wouldReopen.map((w) => w.issueKey ?? '').filter(Boolean));
    return {
      saved: false,
      note: r.note,
      device: r.deviceName,
      characteristic: r.characteristicName,
      clearedValue: this.withUnit(r.clearedValue, r.unit),
      currentValue: this.withUnit(r.currentValue, r.unit),
      possibleNewValue: this.withUnit(r.newValue, r.unit),
      thisChange: this.withUnit(r.thisChange, r.unit),
      totalSinceClearance: this.withUnit(r.totalSinceClearance, r.unit),
      companyLimits: r.limits,
      wouldBe: STATE_LABEL[r.state as keyof typeof STATE_LABEL] ?? r.state,
      reasons: sortedReasons(r.reasonCodes),
      earlierDecisionsThatWouldReopen: r.wouldReopen.map((w) => (w.issueKey && visible.has(w.issueKey) ? w.issueKey : 'restricted or past change')),
      boundary: BOUNDARY,
    };
  }

  async listOpenReviews() {
    const home = await this.svc.home();
    return {
      heldChanges: home.held.map((h) => ({ issueKey: h.issueKey, device: h.deviceName, characteristic: h.characteristicName, state: STATE_LABEL[h.state as keyof typeof STATE_LABEL], reason: mainReason(h.reasonCodes), total: this.withUnit(h.total, h.unit) })),
      waitingForDecision: home.ready.map((h) => ({ issueKey: h.issueKey, characteristic: h.characteristicName, total: this.withUnit(h.total, h.unit) })),
      reopenedDecisions: home.reopened.map((r) => ({ decisionOn: r.decisionIssueKey, causedBy: r.causedByIssueKey, why: r.whatChanged })),
      cannotAssess: home.problems.map((p) => ({ issueKey: p.issueKey, reason: mainReason(p.reasonCodes) })),
      nextHumanAction: 'A named reviewer deals with each item in the LastCleared panel or the Reopened tab.',
    };
  }

  async listUnassessedWork(payload?: { page?: string | number }) {
    const r = await new MissedWorkService(this.svc, this.graph, this.cloudId).check(payload?.page);
    return {
      page: r.page, pages: r.pages, nextPage: r.nextPage, checkedIssues: r.checkedIssues, totalIssues: r.totalIssues,
      overall: r.overall === 'found' ? 'Found' : r.overall === 'none' ? 'None found' : 'Could not check',
      items: r.items.map((i) => ({ issueKey: i.key, summary: i.summary, status: i.status, relation: i.relation, connectedTo: i.connectedTo, source: i.sources.join(' and ') })),
      developmentSignals: r.development.map((d) => ({ issueKey: d.issueKey, kind: d.kind, title: d.title, documented: d.documented })),
      note: r.note,
    };
  }

  async getChangeHistory(payload: any) {
    const { baseline, characteristic } = await this.findCharacteristic(str(payload?.deviceName), str(payload?.characteristicName));
    const ledger = await this.svc.ledger(baseline.id, characteristic.id);
    return {
      device: baseline.deviceName,
      characteristic: characteristic.name,
      clearedValue: this.withUnit(ledger.clearedValue, characteristic.unit),
      currentValue: this.withUnit(ledger.currentValue, characteristic.unit),
      totalSinceClearance: this.withUnit(ledger.total, characteristic.unit),
      rows: ledger.rows.map((r, i) => ({ order: i + 1, issueKey: r.issueKey ?? 'past change', countsBecause: r.countReason, from: r.startingValue, to: r.newValue, step: r.step, runningTotal: r.runningTotal, overLimit: r.overLimit, problem: r.problem ?? null })),
      source: 'LastCleared ledger',
    };
  }

  async draftDecisionText(payload: any) {
    const issueKey = issueKeyFrom(payload);
    const view = await this.svc.issueView(issueKey);
    if (!view.changes.length) throw new UserError('No device change is recorded on this issue.');
    const c = view.changes[0];
    const a = c.assessment;
    const facts = {
      issueKey,
      device: c.deviceName,
      characteristic: c.characteristicName,
      from: this.withUnit(c.change.startingValue, c.unit),
      to: this.withUnit(c.change.newValue, c.unit),
      thisChange: this.withUnit(a.thisChange, c.unit),
      totalSinceClearance: this.withUnit(a.total, c.unit),
      companyLimits: c.limits,
      state: STATE_LABEL[a.state],
      reasons: sortedReasons(a.reasonCodes),
      evidence: c.change.evidence.map((e) => e.label || e.reference),
      reopenedEarlierDecisions: c.reopensCaused.map((r) => ({ issueKey: r.decisionIssueKey, open: r.isOpen })),
    };
    return {
      saved: false,
      status: 'DRAFT ONLY. Not saved and not a decision. A named reviewer must check, edit and record any decision on the LastCleared screen.',
      facts,
      draftTemplate: `Change ${issueKey} moves ${facts.characteristic} from ${facts.from} to ${facts.to} (${facts.thisChange ?? 'not a number'} this change, ${facts.totalSinceClearance ?? 'n/a'} since clearance; company limits ${c.limits ? `+${c.limits.maxIncrease ?? 'none'}/-${c.limits.maxDecrease ?? 'none'}` : 'n/a'}). [Reviewer: state your assessment of risk, intended use and testing, and the evidence relied on.]`,
    };
  }

  async createChangeDraft(payload: any) {
    const issueKey = issueKeyFrom(payload);
    const newValue = str(payload?.newValue, 60);
    if (!newValue) throw new UserError('Give the new value.');
    if (!(await this.svc.jira.canEditIssue(issueKey))) throw new UserError('You need permission to edit this issue to draft a change.', 'forbidden');
    const { s, baseline, characteristic } = await this.findCharacteristic(str(payload?.deviceName), str(payload?.characteristicName));
    if (!findCharacteristic(baseline, characteristic.id)) throw new UserError('Unknown characteristic.');
    requirePlainNumber(characteristic.kind, newValue);
    const ledger = buildLedger(baseline, characteristic, s.changes, s.decisions);
    const result = await this.svc.saveChange({
      issueKey,
      baselineId: baseline.id,
      characteristicId: characteristic.id,
      newValue,
      startingValue: ledger.currentValue,
      ledgerVersion: await this.svc.repo.ledgerVersion(baseline.id, characteristic.id),
      answers: [],
      evidence: [],
      submit: false,
    });
    return {
      created: 'draft',
      issueKey,
      characteristic: characteristic.name,
      from: this.withUnit(ledger.currentValue, characteristic.unit),
      to: this.withUnit(newValue, characteristic.unit),
      note: 'A draft only. It does not count in any total and is not assessed until the engineer completes the question check and submits it in the LastCleared panel on the issue.',
      changeId: (result as any)?.change?.id ?? (result as any)?.id ?? null,
    };
  }
}

/** Number characteristics take a plain number, so a model's typo is refused with a clear message. */
function requirePlainNumber(kind: string, value: string) {
  if (kind === 'number' && !/^[+-]?\d+(\.\d+)?$/.test(value.trim())) {
    throw new UserError('Give the value as a plain number in the characteristic\'s unit, such as 16.');
  }
}
