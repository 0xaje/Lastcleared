import { K } from '../storage/repo';
// Release view and workflow rule (the spec 7G). Both use the same check from src/core/release.ts:
// every change separately and all of them together. The release view works without the workflow rule.
import { checkRelease, type ReleaseResult } from '../core/release';
import { findCharacteristic } from '../core/ledger';
import type { IssueInfo } from '../platform/ports';
import type { Repo, Snapshot } from '../storage/repo';
import { assessIn, currentBaselineFor, LastClearedService, UserError } from './service';

export interface ReleaseIssueRow {
  issueKey: string;
  summary: string;
  status: string;
  notDeviceReason?: string;
  changes: Array<{ changeId: string; characteristicName: string; state: string; total: string | null; unit?: string }>;
  ready: boolean;
}

export interface ReleaseView extends ReleaseResult {
  issues: ReleaseIssueRow[];
  checkedAt: string;
}

/** Pure coordination: snapshot + issues in, release result out. Used by the screen and the validator. */
export async function releaseCheckFor(s: Snapshot, repo: Repo, issues: Array<Pick<IssueInfo, 'key' | 'summary' | 'status'>>, now: string): Promise<ReleaseView> {
  if (!issues.length) throw new UserError('No visible issues matched. Check the project, release or label, and your Jira permissions.');
  const versions = new Map<string, number>();
  const keys = new Set(issues.map((i) => i.key));
  const items: Array<{ change: Snapshot['changes'][number]; assessment: ReturnType<typeof assessIn> }> = [];
  for (const c of s.changes) {
    if (!c.issueKey || !keys.has(c.issueKey) || c.lifecycle === 'withdrawn') continue;
    const baseline = currentBaselineFor(s, c);
    let lv = 0;
    if (baseline) {
      const key = JSON.stringify([baseline.id, c.characteristicId]);
      lv = versions.get(key) ?? await repo.ledgerVersion(baseline.id, c.characteristicId);
      versions.set(key, lv);
    }
    items.push({ change: c, assessment: assessIn(s, c, lv) });
  }
  const withChange = new Set(items.map((i) => i.change.issueKey));
  const notDevice = new Map(s.notDevice.map((n) => [n.issueKey, n]));
  const unassessed = issues.map((i) => i.key).filter((k) => !withChange.has(k) && !notDevice.has(k));
  const result = checkRelease({ items, unassessedIssueKeys: unassessed, baselines: s.baselines, changes: s.changes, decisions: s.decisions });
  const blockedKeys = new Set(result.blockers.map((b) => b.issueKey));
  const rows: ReleaseIssueRow[] = issues.map((i) => ({
    issueKey: i.key,
    summary: i.summary,
    status: i.status,
    notDeviceReason: notDevice.get(i.key)?.reason,
    changes: items
      .filter((it) => it.change.issueKey === i.key)
      .map((it) => {
        const ch = findCharacteristic(currentBaselineFor(s, it.change), it.change.characteristicId);
        return { changeId: it.change.id, characteristicName: ch?.name ?? 'Unknown', state: it.assessment.state, total: it.assessment.total, unit: ch?.unit };
      }),
    ready: !blockedKeys.has(i.key),
  }));
  return { ...result, issues: rows, checkedAt: now };
}

function jqlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export class ReleaseService {
  constructor(readonly svc: LastClearedService) {}

  async options() {
    const settings = await this.svc.repo.settings();
    const projects = (await this.svc.jira.projects()).filter((p) => settings.projectKeys.length === 0 || settings.projectKeys.includes(p.key));
    const out = [];
    for (const p of projects.slice(0, 20)) {
      out.push({ ...p, versions: await this.svc.jira.projectVersions(p.key) });
    }
    const sample: any = await this.svc.repo.kv.get(K.sample).catch(() => undefined);
    return { projects: out, sampleProjectKey: sample?.projectKey as string | undefined };
  }

  async check(input: { projectKey: string; version?: string; label?: string }) {
    const projectKey = String(input.projectKey ?? '');
    const version = String(input.version ?? '').trim();
    const label = String(input.label ?? '').trim();
    if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(projectKey)) throw new UserError('Choose a project.');
    if (label && !/^[^\s"]{1,255}$/.test(label)) throw new UserError('A Jira label has no spaces or quotes.');
    if (!label && (!version || version.length > 255)) throw new UserError('Choose a release (fix version) or enter a label.');
    const scope = label ? `labels = ${jqlString(label)}` : `fixVersion = ${jqlString(version)}`;
    // As the user: they only see issues they may see.
    const issues = await this.svc.jira.searchAsUser(`project = ${jqlString(projectKey)} AND ${scope} ORDER BY key ASC`, Number.MAX_SAFE_INTEGER);
    const s = await this.svc.repo.snapshot();
    const view = await releaseCheckFor(s, this.svc.repo, issues, this.svc.now());
    return { projectKey, version: label ? `label ${label}` : version, ...view };
  }
}

/**
 * Workflow validator decision for one issue moving through a release step.
 * Returns a plain message a Jira user can act on.
 */
export async function validateIssueForRelease(s: Snapshot, repo: Repo, issueKey: string, projectKey: string | undefined, now: string) {
  const covered = s.settings.projectKeys.length === 0 || (projectKey ? s.settings.projectKeys.includes(projectKey) : true);
  if (!covered) return { result: true as const };
  const view = await releaseCheckFor(s, repo, [{ key: issueKey, summary: '', status: '' }], now);
  if (view.ready) return { result: true as const };
  const first = view.blockers[0];
  const more = view.blockers.length > 1 ? ` (${view.blockers.length - 1} more problem${view.blockers.length > 2 ? 's' : ''} in the LastCleared panel)` : '';
  return {
    result: false as const,
    errorMessage: `LastCleared: ${first.message}${more} Open the LastCleared panel on ${issueKey} to see what to do.`.slice(0, 1000),
  };
}
