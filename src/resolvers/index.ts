// Backend for the issue panel and the global page. Resolvers only coordinate:
// identity comes from Forge context, logic lives in the service, numbers come from src/core.
import Resolver from '@forge/resolver';
import { ForgeKv } from '../storage/forge-kv';
import { Repo } from '../storage/repo';
import { forgeJira, isIssueKey } from '../platform/jira';
import { LastClearedService, UserError } from '../services/service';
import { loadSample, resetSample } from '../sample/sample';

const resolver = new Resolver();

type Ctx = { accountId?: string; extension?: { issue?: { key?: string } } };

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
define('issueView', (s, _p, ctx) => s.issueView(contextIssueKey(ctx)));
define('saveChange', (s, p, ctx) => s.saveChange({ ...p, issueKey: contextIssueKey(ctx) }));
define('withdrawChange', (s, p, ctx) => {
  contextIssueKey(ctx);
  return s.withdrawChange(String(p.changeId ?? ''), p.reason);
});
define('recordDecision', (s, p) => s.recordDecision(p));
define('resolveReopen', (s, p) => s.resolveReopen(p));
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
define('getSettings', (s) => s.getSettings());
define('saveSettings', (s, p) => s.saveSettings(p));
define('activity', (s) => s.activityLog());
define('projects', (s) => s.jira.projects());
define('loadSample', (s, p) => loadSample(s, String(p.projectKey ?? '')));
define('resetSample', (s) => resetSample(s));

export const handler = resolver.getDefinitions();
