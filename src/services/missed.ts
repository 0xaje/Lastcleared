// Missed work (the spec 7H, section 13). Looks at work connected to every assessed device change and
// lists connected work that nobody assessed. Teamwork Graph runs as the current user; Jira issue links
// are a labelled backup. "No data" is never shown as "nothing missed".
import type { GraphPort, GraphResult } from '../platform/ports';
import { LastClearedService, UserError } from './service';

export type CheckStatus = 'found' | 'none' | 'could_not_check';

export interface MissedItem {
  key: string;
  summary: string;
  status: string;
  relation: string;
  connectedTo: string;
  sources: Array<'Teamwork Graph' | 'Jira links'>;
}

export interface DevSignal {
  issueKey: string;
  kind: string;
  title: string;
  url?: string;
  documented: boolean;
}

export interface SourceReport {
  issueKey: string;
  teamworkGraph: CheckStatus;
  teamworkGraphMessage?: string;
  development: CheckStatus;
  jiraLinks: CheckStatus;
}

const MAX_ISSUES = 15;

function status(r: GraphResult): CheckStatus {
  return r.status === 'error' ? 'could_not_check' : r.status;
}

export class MissedWorkService {
  constructor(readonly svc: LastClearedService, readonly graph: GraphPort, readonly cloudId: string | undefined) {}

  async check(pageInput: unknown = 1) {
    const page = Number(pageInput);
    if (!Number.isSafeInteger(page) || page < 1) throw new UserError('Choose a positive page number.');
    const s = await this.svc.repo.snapshot();
    const visible = await this.svc.visibleChanges(s);
    const assessedKeys = new Set([
      ...s.changes.filter((c) => c.issueKey && c.lifecycle !== 'withdrawn').map((c) => c.issueKey as string),
      ...s.notDevice.map((n) => n.issueKey),
    ]);
    const sourceKeys = [...new Set(visible.filter((c) => c.issueKey && c.lifecycle === 'submitted').map((c) => c.issueKey as string))];
    sourceKeys.sort();
    const pages = Math.max(1, Math.ceil(sourceKeys.length / MAX_ISSUES));
    if (page > pages) throw new UserError('This page no longer exists. Start again from page 1.');
    const checked = sourceKeys.slice((page - 1) * MAX_ISSUES, page * MAX_ISSUES);
    const issueInfo = await this.svc.jira.visibleIssues(checked);

    const candidates = new Map<string, MissedItem>();
    const reports: SourceReport[] = [];
    const dev: DevSignal[] = [];

    for (const key of checked) {
      const info = issueInfo.get(key);
      const report: SourceReport = { issueKey: key, teamworkGraph: 'could_not_check', development: 'could_not_check', jiraLinks: 'could_not_check' };
      if (this.cloudId && info?.id) {
        const related = await this.graph.relatedWork(this.cloudId, info.id);
        report.teamworkGraph = status(related);
        report.teamworkGraphMessage = related.message;
        // Some answers carry only the work item ID: look up the keys, as the user.
        const noKey = related.items.filter((i) => !i.key && i.issueId).map((i) => i.issueId as string);
        if (noKey.length) {
          try {
            const found = await this.svc.jira.searchAsUser(`id in (${noKey.slice(0, 50).join(',')})`, 50);
            for (const item of related.items) if (!item.key) item.key = found.find((f) => f.id === item.issueId)?.key;
          } catch {
            // Keys could not be looked up; those items cannot be shown.
          }
        }
        for (const item of related.items) {
          const k = item.key;
          if (!k || assessedKeys.has(k) || k === key) continue;
          const c = candidates.get(k) ?? { key: k, summary: item.title, status: '', relation: item.kind, connectedTo: key, sources: [] };
          if (!c.sources.includes('Teamwork Graph')) c.sources.push('Teamwork Graph');
          candidates.set(k, c);
        }
        const devWork = await this.graph.developmentWork(this.cloudId, info.id);
        report.development = status(devWork);
        const documented = s.changes
          .filter((c) => c.issueKey === key)
          .every((c) => s.decisions.some((d) => d.changeId === c.id && d.outcome === 'document_to_file'));
        for (const item of devWork.items) dev.push({ issueKey: key, kind: item.kind, title: item.title, url: item.url, documented });
      } else {
        report.teamworkGraphMessage = 'The work item ID or site ID was not available.';
      }
      try {
        const links = await this.svc.jira.relatedIssues(key);
        report.jiraLinks = links.length ? 'found' : 'none';
        for (const l of links) {
          if (assessedKeys.has(l.key) || l.key === key) continue;
          const c = candidates.get(l.key) ?? { key: l.key, summary: '', status: '', relation: l.relation, connectedTo: key, sources: [] };
          if (!c.sources.includes('Jira links')) c.sources.push('Jira links');
          candidates.set(l.key, c);
        }
      } catch {
        report.jiraLinks = 'could_not_check';
      }
      reports.push(report);
    }

    // Fill in summaries and drop anything the user cannot see.
    const details = await this.svc.jira.visibleIssues([...candidates.keys()]);
    const items = [...candidates.values()]
      .filter((c) => details.has(c.key))
      .map((c) => ({ ...c, summary: details.get(c.key)?.summary || c.summary, status: details.get(c.key)?.status ?? '' }));

    const anyChecked = reports.some((r) => r.teamworkGraph !== 'could_not_check' || r.jiraLinks !== 'could_not_check');
    const overall: CheckStatus = items.length ? 'found' : anyChecked ? 'none' : 'could_not_check';
    return {
      overall,
      items,
      development: dev,
      reports,
      checkedIssues: checked.length,
      page,
      pages,
      totalIssues: sourceKeys.length,
      nextPage: page < pages ? page + 1 : null,
      teamworkGraphUsed: reports.some((r) => r.teamworkGraph !== 'could_not_check'),
      note: (pages > 1 ? 'Results cover this page only. Check each page for missed work. ' : '') +
        'Teamwork Graph answers as you, so it only shows work you can see. Empty results can also mean missing permission or no connected code tool, so "None found" is not proof that nothing was missed.',
    };
  }
}
