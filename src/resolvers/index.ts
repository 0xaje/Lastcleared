// Backend for the issue panel and the global page. Resolvers only coordinate:
// identity comes from Forge context, logic lives in the services, numbers come from src/core.
import Resolver from '@forge/resolver';
import { ForgeKv } from '../storage/forge-kv';
import { Repo } from '../storage/repo';
import { forgeJira, isIssueKey } from '../platform/jira';
import { forgeConfluence } from '../platform/confluence';
import { forgeGraph } from '../platform/graph';
import { currentBaselines, LastClearedService, UserError } from '../services/service';
import { RecordsService } from '../services/records';
import { ReleaseService } from '../services/release';
import { MissedWorkService } from '../services/missed';
import { ReportsService } from '../services/reports';
import { SetupService } from '../services/setup';
import { AlertService } from '../services/alerts';
import { privacy } from '@forge/api';
import { runPrivacyReport } from '../services/privacy';
import { previewPastChanges } from '../core/csv';
import { loadSample, resetSample } from '../sample/sample';

const resolver = new Resolver();

type Ctx = { accountId?: string; cloudId?: string; extension?: { issue?: { key?: string } } };

function serviceFor(context: Ctx) {
  return new LastClearedService({
    repo: new Repo(new ForgeKv()),
    jira: forgeJira,
    actor: { accountId: String(context?.accountId ?? '') },
  });
}

/** The issue the panel is open on. Taken from context, never from the payload. */
function contextIssueKey(context: Ctx): string {
  const key = context?.extension?.issue?.key;
  if (!isIssueKey(key)) throw new UserError('Open this from a Jira issue.');
  return key;
}

const records = (s: LastClearedService) => new RecordsService(s, forgeConfluence);

/** Creates the Confluence record for a new decision. A Confluence problem never undoes the decision. */
async function recordFor(s: LastClearedService, decisionId: string | undefined) {
  if (!decisionId) return null;
  try {
    const r = await records(s).createDecisionRecord(decisionId);
    return { ok: true, url: r.url, title: r.title, issueLinked: r.issueLinked };
  } catch (error) {
    return { ok: false, error: error instanceof UserError ? error.message : 'The decision is saved, but the Confluence record could not be created. Try "Create Confluence record" again.' };
  }
}

type Handler = (service: LastClearedService, payload: any, context: Ctx) => Promise<unknown>;

function define(name: string, handler: Handler) {
  resolver.define(name, async ({ payload, context }) => {
    try {
      const service = serviceFor(context as Ctx);
      return { ok: true, data: await handler(service, payload ?? {}, context as Ctx) };
    } catch (error) {
      if (error instanceof UserError) return { ok: false, error: error.message, code: error.code };
      // Log only the error message: no personal data or issue text.
      console.error(`${name} failed:`, error instanceof Error ? error.message : 'unknown error');
      return { ok: false, error: 'Something went wrong on our side. Try again, and if it keeps happening check the app logs.', code: 'internal' };
    }
  });
}

// Issue panel
define('issueView', async (s, _p, ctx) => {
  const view = await s.issueView(contextIssueKey(ctx));
  const decisionIds = view.changes.flatMap((c) => c.decisions.map((d) => d.id));
  const recordStates = decisionIds.length ? await records(s).recordsForDecisions(decisionIds).catch(() => ({})) : {};
  return { ...view, records: recordStates };
});
define('saveChange', (s, p, ctx) => s.saveChange({ ...p, issueKey: contextIssueKey(ctx) }));
define('withdrawChange', (s, p, ctx) => {
  contextIssueKey(ctx);
  return s.withdrawChange(String(p.changeId ?? ''), p.reason);
});
define('recordDecision', async (s, p) => {
  const r = await s.recordDecision(p);
  return { ...r, record: await recordFor(s, r.decision.id) };
});
define('resolveReopen', async (s, p) => {
  const r = await s.resolveReopen(p);
  return { ...r, record: await recordFor(s, r.replacementDecisionId) };
});
define('createDecisionRecord', async (s, p) => recordFor(s, String(p.decisionId ?? '')));
define('notDeviceChange', (s, p, ctx) => s.recordNotDeviceChange(contextIssueKey(ctx), p.reason));
define('clearNotDeviceChange', (s, _p, ctx) => s.clearNotDeviceChange(contextIssueKey(ctx)));
define('whatIf', (s, p) => s.whatIf(p));

// Global page
define('home', (s) => s.home());
define('ledger', (s, p) => s.ledger(String(p.baselineId ?? ''), String(p.characteristicId ?? '')));
define('allChanges', (s, p) => s.allChanges(p));
define('reopened', (s) => s.reopened());
define('saveBaseline', (s, p) => s.saveBaseline(p));
define('addPastChanges', (s, p) => s.addPastChanges(String(p.baselineId ?? ''), p.rows));
define('previewPastChanges', async (s, p) => {
  await s.requireReviewer();
  const csv = typeof p.csv === 'string' ? p.csv : '';
  if (csv.length > 100_000) throw new UserError('The CSV is too large. Import at most 200 rows at a time.');
  const snap = await s.repo.snapshot();
  const baseline = currentBaselines(snap.baselines).find((b) => b.id === p.baselineId);
  if (!baseline) throw new UserError('Choose a current device baseline.', 'not_found');
  return previewPastChanges(csv, baseline, { changes: snap.changes, decisions: snap.decisions });
});
define('publishBaseline', (s, p) => records(s).publishBaseline(String(p.baselineId ?? '')));
define('baselinePages', async (s) => (await records(s).checkRecords()).filter((r) => r.kind === 'baseline'));
define('checkRecords', (s) => records(s).checkRecords());
define('getSettings', (s) => s.getSettings());
define('saveSettings', (s, p) => s.saveSettings(p));
define('activity', (s) => s.activityLog());
define('projects', (s) => s.jira.projects());
define('loadSample', (s, p) => loadSample(s, String(p.projectKey ?? '')));
define('resetSample', (s) => resetSample(s));
// Runs the same daily check the scheduled trigger runs, on demand. Jira admins only.
define('runDailyCheck', async (s) => {
  await s.requireAdmin();
  const run = await new AlertService(s.repo, forgeJira, forgeConfluence).daily();
  await runPrivacyReport(s.repo, (accounts) => privacy.reportPersonalData(accounts), new Date());
  return { problemsFound: run.problemsFound, commentsPosted: run.commentsPosted, shippedFound: run.shippedFound, error: run.error ?? null };
});
define('setupCheck', (s, _p, ctx) => new SetupService(s, records(s), forgeGraph, ctx.cloudId).check());

// Releases
define('releaseOptions', (s) => new ReleaseService(s).options());
define('releaseCheck', (s, p) => new ReleaseService(s).check(p));

// Missed work (Teamwork Graph as the current user, with Jira links as a labelled backup)
define('missedWork', (s, p, ctx) => new MissedWorkService(s, forgeGraph, ctx.cloudId).check(p.page));

// Reports
define('reportLedgerCsv', (s, p) => new ReportsService(s, forgeConfluence).ledgerCsv(p.baselineId ? String(p.baselineId) : undefined));
define('reportDecisionsCsv', (s) => new ReportsService(s, forgeConfluence).decisionsCsv());
define('reportChangesSince', (s, p) => new ReportsService(s, forgeConfluence).changesSinceClearance(String(p.baselineId ?? '')));
define('publishSummary', (s, p) => new ReportsService(s, forgeConfluence).publishSummary(String(p.baselineId ?? '')));

export const handler = resolver.getDefinitions();
