// Confluence records: the readable baseline page and one page per decision (CLAUDE.md B8, F4, F5).
// Pages are written as the app, so a reviewer does not need Confluence edit rights. The app keeps the
// page version it wrote; a higher version means someone edited the record, a missing page means it was
// deleted or the app lost access. Both show a warning. Nothing here changes a decision.
import { buildLedger, findCharacteristic } from '../core/ledger';
import { describeQuestionStatus, evaluateQuestions } from '../core/questions';
import { baselinePageBody, baselinePageTitle, decisionPageBody, decisionPageTitle } from '../core/records';
import type { ConfluencePort, ConfluenceStatus } from '../platform/ports';
import { transactChunked } from '../storage/kv';
import { K, Repo, type PageRecord } from '../storage/repo';
import { assessIn, currentBaselineFor, currentBaselines, LastClearedService, UserError } from './service';

export type RecordState = 'ok' | 'edited' | 'missing' | 'could_not_check' | 'not_created';

export const CONFLUENCE_HELP: Record<ConfluenceStatus, string> = {
  ok: 'Confluence is connected.',
  not_connected:
    'LastCleared cannot reach Confluence: this site may not have Confluence, or the app is not connected to it. Decisions are still saved in LastCleared, and everything else works. To get decision records, a site admin adds Confluence to the site and connects LastCleared to it (Atlassian Administration > Apps > LastCleared).',
  no_space: 'Choose a Confluence space under Settings so decision records have somewhere to go.',
  space_not_found: 'The Confluence space in Settings was not found, or the app cannot see it. Check the space key under Settings.',
  error: 'Confluence answered with an error. Try again later. Decisions are still saved in LastCleared.',
};

export class RecordsService {
  constructor(readonly svc: LastClearedService, readonly confluence: ConfluencePort) {}

  async confluenceStatus() {
    const settings = await this.svc.repo.settings();
    const result = await this.confluence.space(settings.confluenceSpaceKey ?? '');
    return { status: result.status, space: result.space, help: CONFLUENCE_HELP[result.status] };
  }

  private async targetSpace() {
    const { status, space, help } = await this.confluenceStatus();
    if (status !== 'ok' || !space) throw new UserError(help, 'invalid');
    return space;
  }

  /** Publishes (or updates) the readable baseline page for a device. */
  async publishBaseline(baselineId: string) {
    const s = await this.svc.repo.snapshot();
    await this.svc.requireReviewer(s.settings);
    const baseline = currentBaselines(s.baselines).find((b) => b.id === baselineId);
    if (!baseline) throw new UserError('That baseline was not found or is not current.', 'not_found');
    const space = await this.targetSpace();
    const owners = await this.svc.jira.displayNames(baseline.characteristics.map((c) => c.limitOwnerAccountId ?? ''));
    const title = baselinePageTitle(baseline);
    const body = baselinePageBody(baseline, owners);
    const existing = await this.svc.repo.kv.get<PageRecord>(K.baselinePage(baseline.deviceId));
    let page;
    if (existing) {
      const live = await this.confluence.getPage(existing.pageId).catch(() => null);
      page = live
        ? await this.confluence.updatePage(existing.pageId, title, body, live.version + 1)
        : await this.confluence.createPage(space.id, title, body);
    } else {
      page = await this.confluence.createPage(space.id, title, body);
    }
    const record: PageRecord = {
      subjectId: baseline.deviceId,
      kind: 'baseline',
      pageId: page.id,
      version: page.version,
      title: page.title,
      url: page.url,
      createdAt: this.svc.now(),
      createdBy: this.svc.actor.accountId,
      isSample: baseline.isSample,
    };
    await transactChunked(this.svc.repo.kv, [
      { type: 'set', key: K.baselinePage(baseline.deviceId), value: record },
      Repo.activityOp(this.svc.activity('confluence.baseline_published', baseline.id, existing, record)),
    ]);
    return record;
  }

  /** Creates the Confluence record for a decision and links it to the Jira issue. */
  async createDecisionRecord(decisionId: string) {
    const s = await this.svc.repo.snapshot();
    await this.svc.requireReviewer(s.settings);
    const decision = s.decisions.find((d) => d.id === decisionId);
    if (!decision) throw new UserError('That decision was not found.', 'not_found');
    const existing = await this.svc.repo.kv.get<PageRecord>(K.decisionRecord(decisionId));
    if (existing) {
      // Reuse the record only while its page is still there. A page in the trash or deleted
      // gets a new record, so a reviewer is never stuck with a link to nothing.
      let live: Awaited<ReturnType<ConfluencePort['getPage']>> | undefined;
      try {
        live = await this.confluence.getPage(existing.pageId);
      } catch {
        throw new UserError('LastCleared could not check the existing record in Confluence. Try again in a moment.', 'conflict');
      }
      if (live && live.status !== 'trashed' && live.status !== 'deleted') return existing;
    }
    const change = s.changes.find((c) => c.id === decision.changeId);
    if (!change) throw new UserError('The change for that decision was not found.', 'not_found');
    if (change.issueKey && !(await this.svc.jira.canBrowseIssue(change.issueKey))) {
      throw new UserError('You do not have permission to see this issue.', 'forbidden');
    }
    const baseline = currentBaselineFor(s, change);
    if (!baseline) throw new UserError('The baseline for that change was not found.', 'not_found');
    const characteristic = findCharacteristic(baseline, change.characteristicId);
    const space = await this.targetSpace();
    const assessment = assessIn(s, change);
    const ledger = characteristic ? buildLedger(baseline, characteristic, s.changes, s.decisions) : null;
    const included = (ledger?.rows ?? [])
      .filter((r) => assessment.changesIncluded.includes(r.changeId))
      .map((r) => r.issueKey ?? 'past change');
    const reopens = s.reopens
      .filter((e) => e.causedByChangeId === change.id)
      .map((event) => ({ event, issueKey: s.changes.find((c) => c.id === event.decisionChangeId)?.issueKey ?? null }));
    const names = await this.svc.jira.displayNames([decision.reviewerAccountId]);
    const q = change.answers.length ? describeQuestionStatus(evaluateQuestions(change.answers, change.questionSetVersion).status) : 'Not answered (past change or text value).';
    const input = {
      decision,
      change,
      baseline,
      characteristicName: characteristic?.name ?? change.characteristicId,
      unit: characteristic?.unit,
      thisChange: assessment.thisChange,
      total: decision.totalAtDecision ?? assessment.total,
      limits: characteristic
        ? `+${characteristic.maxIncrease ?? 'none'} / -${characteristic.maxDecrease ?? 'none'}${characteristic.unit ? ' ' + characteristic.unit : ''} (company limit, not an FDA number)`
        : 'Unknown',
      includedIssueKeys: included,
      reopens,
      reviewerName: names[decision.reviewerAccountId] ?? 'Named reviewer',
      questionSummary: `${q} Question set ${change.questionSetVersion}.`,
    };
    const title = decisionPageTitle(input);
    const body = decisionPageBody(input);
    let page;
    if (existing) {
      // The old page may still hold its title in the trash, so the new one says it was recreated.
      page = await this.confluence.createPage(space.id, `${title} (recreated ${this.svc.now().slice(0, 16).replace('T', ' ')})`, body);
    } else {
      page = await this.confluence.createPage(space.id, title, body);
    }
    let issueLinked = false;
    if (change.issueKey && page.url) {
      try {
        const site = page.url.startsWith('http') ? '' : await this.svc.jira.siteUrl();
        const url = page.url.startsWith('http') ? page.url : site ? site + page.url : undefined;
        if (url) {
          await this.svc.jira.addRemoteLink(change.issueKey, url, `LastCleared decision record: ${page.title}`, `lastcleared-decision-${decision.id}`);
          issueLinked = true;
        }
      } catch {
        issueLinked = false;
      }
    }
    const record: PageRecord = {
      subjectId: decision.id,
      kind: 'decision',
      pageId: page.id,
      version: page.version,
      title: page.title,
      url: page.url,
      issueKey: change.issueKey,
      issueLinked,
      createdAt: this.svc.now(),
      createdBy: this.svc.actor.accountId,
      isSample: decision.isSample,
    };
    await transactChunked(this.svc.repo.kv, [
      { type: 'set', key: K.decisionRecord(decision.id), value: record },
      Repo.activityOp(
        this.svc.activity(existing ? 'confluence.decision_record_recreated' : 'confluence.decision_record_created', change.id, existing, record),
      ),
    ]);
    return record;
  }

  /** Checks app-created pages against the version the app wrote. */
  async checkRecords(subjectIds?: string[]) {
    const all = await this.svc.repo.pageRecords();
    const records = subjectIds ? all.filter((r) => subjectIds.includes(r.subjectId)) : all;
    const out: Array<PageRecord & { state: RecordState; liveVersion?: number }> = [];
    for (const r of records.slice(0, 60)) {
      try {
        const live = await this.confluence.getPage(r.pageId);
        if (!live || live.status === 'trashed' || live.status === 'deleted') out.push({ ...r, state: 'missing' });
        else if (live.version > r.version) out.push({ ...r, state: 'edited', liveVersion: live.version });
        else out.push({ ...r, state: 'ok', liveVersion: live.version });
      } catch {
        out.push({ ...r, state: 'could_not_check' });
      }
    }
    return out;
  }

  /** The decision records for one issue's decisions, with their state. */
  async recordsForDecisions(decisionIds: string[]) {
    const checked = await this.checkRecords(decisionIds);
    const map: Record<string, { state: RecordState; url?: string; title?: string; liveVersion?: number; version?: number; issueLinked?: boolean }> = {};
    for (const id of decisionIds) map[id] = { state: 'not_created' };
    for (const r of checked) map[r.subjectId] = { state: r.state, url: r.url, title: r.title, liveVersion: r.liveVersion, version: r.version, issueLinked: r.issueLinked };
    return map;
  }
}

export const RECORD_STATE_TEXT: Record<RecordState, string> = {
  ok: 'Confluence record matches what was recorded.',
  edited: 'The Confluence record was edited after LastCleared wrote it. The decision in LastCleared is unchanged; check the page.',
  missing: 'The Confluence record is missing, or the app can no longer see it.',
  could_not_check: 'Could not check the Confluence record right now.',
  not_created: 'No Confluence record yet.',
};
