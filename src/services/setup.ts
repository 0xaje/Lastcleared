// Setup check (CLAUDE.md A2): what is ready, what is not, and how to fix each problem.
// Each item is checked for real; anything we cannot detect says so instead of claiming success.
import type { PrivacyRun } from './privacy';
import type { GraphPort } from '../platform/ports';
import { K, type DailyRun } from '../storage/repo';
import { RecordsService } from './records';
import { currentBaselines, LastClearedService } from './service';

export type SetupState = 'ready' | 'needs_action' | 'could_not_check' | 'optional';

export interface SetupItem {
  id: string;
  label: string;
  state: SetupState;
  detail: string;
  fix?: string;
}

export const MARKERS = {
  validatorRun: 'seen:validator',
  triggerRun: 'seen:trigger',
};

export class SetupService {
  constructor(readonly svc: LastClearedService, readonly records: RecordsService, readonly graph: GraphPort, readonly cloudId?: string) {}

  async check(): Promise<{ items: SetupItem[]; checkedAt: string }> {
    const items: SetupItem[] = [];
    const s = await this.svc.repo.snapshot();
    const settings = s.settings;

    let projects: Awaited<ReturnType<typeof this.svc.jira.projects>> = [];
    try {
      projects = await this.svc.jira.projects();
      items.push({ id: 'jira', label: 'Jira', state: projects.length ? 'ready' : 'needs_action', detail: projects.length ? `LastCleared can see ${projects.length} project(s) as you.` : 'No Jira projects are visible to you.', fix: projects.length ? undefined : 'Ask a Jira admin for Browse permission on the device project.' });
    } catch {
      items.push({ id: 'jira', label: 'Jira', state: 'could_not_check', detail: 'Jira did not answer.', fix: 'Reload the page. If it keeps happening, check the app logs.' });
    }

    items.push(
      settings.projectKeys.length
        ? { id: 'projects', label: 'Projects covered', state: 'ready', detail: settings.projectKeys.join(', ') }
        : { id: 'projects', label: 'Projects covered', state: 'needs_action', detail: 'No projects chosen, so the daily check cannot look for unassessed done work, and the workflow rule applies wherever it is added.', fix: 'Choose the device projects under Settings.' },
    );
    items.push(
      settings.reviewerAccountIds.length
        ? { id: 'reviewers', label: 'Named reviewers', state: 'ready', detail: `${settings.reviewerAccountIds.length} named reviewer(s).` }
        : { id: 'reviewers', label: 'Named reviewers', state: 'optional', detail: 'No reviewers are named, so Jira admins act as reviewers. That is fine for a trial.', fix: 'Before real use, name your regulatory reviewers under Settings so only they can record decisions.' },
    );
    const baselines = currentBaselines(s.baselines);
    items.push(
      baselines.length
        ? { id: 'baseline', label: 'Cleared baseline', state: 'ready', detail: `${baselines.length} device(s): ${baselines.map((b) => b.deviceName).join(', ')}.` }
        : { id: 'baseline', label: 'Cleared baseline', state: 'needs_action', detail: 'No device baseline yet. Nothing can be assessed without one.', fix: 'Add a device on the Devices tab, or load the fictional sample data.' },
    );

    const conf = await this.records.confluenceStatus().catch(() => ({ status: 'error' as const, help: 'Confluence could not be checked.', space: undefined }));
    items.push({
      id: 'confluence',
      label: 'Confluence records',
      state: conf.status === 'ok' ? 'ready' : 'needs_action',
      detail: conf.status === 'ok' ? `Records go to the space "${conf.space?.name}".` : conf.help,
      fix: conf.status === 'ok' ? undefined : conf.help,
    });

    const validatorSeen = await this.svc.repo.kv.get<string>(MARKERS.validatorRun);
    items.push(
      validatorSeen
        ? { id: 'workflow', label: 'Workflow release rule', state: 'ready', detail: `The rule last ran on ${validatorSeen.slice(0, 16).replace('T', ' ')} UTC.` }
        : {
            id: 'workflow',
            label: 'Workflow release rule',
            state: 'optional',
            detail: 'The rule has not run yet, so it may not be on a workflow. The Releases tab works without it.',
            fix: 'Jira admin: Project settings > Workflows > edit the workflow > select the release transition > Rules > Add rule > "LastCleared release check" > Update workflow.',
          },
    );

    const triggerSeen = await this.svc.repo.kv.get<string>(MARKERS.triggerRun);
    const daily = await this.svc.repo.kv.get<DailyRun>(K.dailyRun);
    items.push({
      id: 'alerts',
      label: 'Issue triggers and daily check',
      state: triggerSeen || daily ? (daily?.error ? 'needs_action' : 'ready') : 'could_not_check',
      detail: [
        triggerSeen ? `Last issue event handled ${triggerSeen.slice(0, 16).replace('T', ' ')} UTC.` : 'No issue event handled yet.',
        daily ? `Daily check last ran ${daily.at.slice(0, 16).replace('T', ' ')} UTC: ${daily.problemsFound} problem(s), ${daily.commentsPosted} new comment(s)${daily.error ? `, error: ${daily.error}` : ''}.` : 'The daily check has not run yet (it runs once a day).',
      ].join(' '),
      fix: daily?.error ? 'Check the app logs. The next daily run will try again.' : undefined,
    });

    const privacyRun = await this.svc.repo.kv.get<PrivacyRun>(K.privacyRun);
    items.push({
      id: 'privacy',
      label: 'Personal data reporting',
      state: privacyRun ? (privacyRun.error ? 'needs_action' : 'ready') : 'could_not_check',
      detail: privacyRun
        ? privacyRun.error
          ? `The last weekly report to Atlassian failed: ${privacyRun.error}`
          : `Stored account IDs reported to Atlassian ${privacyRun.at.slice(0, 16).replace('T', ' ')} UTC: ${privacyRun.accountsReported} account(s), ${privacyRun.closedErased} closed account(s) erased. LastCleared stores account IDs only, never names or emails.`
        : 'Not reported yet. The daily check reports stored account IDs to Atlassian once a week.',
      fix: privacyRun?.error ? 'The next daily check tries again.' : undefined,
    });

    // Teamwork Graph: one real query as the current user, on an assessed issue.
    const sample = s.changes.find((c) => c.issueKey && c.lifecycle === 'submitted');
    if (!sample?.issueKey || !this.cloudId) {
      items.push({ id: 'twg', label: 'Teamwork Graph', state: 'could_not_check', detail: 'No assessed Jira issue to test with yet.', fix: 'Record a change on an issue, or load the sample data, then check again.' });
    } else {
      const info = (await this.svc.jira.visibleIssues([sample.issueKey])).get(sample.issueKey);
      const r = info?.id ? await this.graph.relatedWork(this.cloudId, info.id) : { status: 'error' as const, items: [], message: 'Issue not visible.' };
      items.push(
        r.status === 'error'
          ? { id: 'twg', label: 'Teamwork Graph', state: 'needs_action', detail: `Teamwork Graph could not be checked: ${r.message ?? 'unknown error'}. Missed work falls back to Jira links, labelled as such.`, fix: 'If this says a permission or scope is missing, a site admin should approve the app\'s latest permissions. Otherwise Teamwork Graph (a Preview feature) may be unavailable on this site.' }
          : { id: 'twg', label: 'Teamwork Graph', state: 'ready', detail: `Answered for ${sample.issueKey}: ${r.status === 'found' ? `${r.items.length} connected item(s)` : 'no connected items visible to you'}.` },
      );
    }

    items.push({
      id: 'rovo',
      label: 'Rovo agent and skill',
      state: 'could_not_check',
      detail: 'The page checks whether Rovo is on for this site. The agent "LastCleared Guide" appears in Rovo Chat when Rovo is active.',
    });
    items.push({
      id: 'mcp',
      label: 'MCP for outside AI tools',
      state: 'optional',
      detail: 'Off by default. Outside tools connect to https://mcp.atlassian.com/forge/<app id> after an admin turns the tools on.',
      fix: 'Site admin: Atlassian Administration > Apps > Connected apps (AI) > LastCleared > turn on the tools.',
    });
    return { items, checkedAt: this.svc.now() };
  }
}
