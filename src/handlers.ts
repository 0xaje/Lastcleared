// Forge entry points other than the screen resolvers: the workflow rule, Jira triggers, the daily
// check and the Rovo actions. Each one builds the same services the screens use.
import { ForgeKv } from './storage/forge-kv';
import { Repo } from './storage/repo';
import { forgeJira, isIssueKey } from './platform/jira';
import { forgeConfluence } from './platform/confluence';
import { forgeGraph } from './platform/graph';
import { LastClearedService, UserError } from './services/service';
import { validateIssueForRelease } from './services/release';
import { AlertService } from './services/alerts';
import { MARKERS } from './services/setup';
import { RovoActions } from './rovo/actions';
import { privacy } from '@forge/api';
import { runPrivacyReport } from './services/privacy';

function repo() {
  return new Repo(new ForgeKv());
}

// ---------- workflow validator ----------

export async function releaseValidator(event: any) {
  const issueKey = event?.issue?.key;
  if (!isIssueKey(issueKey)) {
    return { result: false, errorMessage: 'LastCleared could not identify the Jira issue. Check the issue key and retry the transition.' };
  }
  try {
    const r = repo();
    await r.kv.set(MARKERS.validatorRun, new Date().toISOString());
    const s = await r.snapshot();
    return await validateIssueForRelease(s, r, issueKey, issueKey.split('-')[0], new Date().toISOString());
  } catch (error) {
    // Rule 4: if we cannot read the record, hold rather than show it as safe.
    console.error('release validator failed:', error instanceof Error ? error.message : 'unknown error');
    return { result: false, errorMessage: 'LastCleared could not check this issue right now, so the release step is held. Try again in a minute, or open the LastCleared panel.' };
  }
}

// ---------- Jira triggers ----------

export async function issueEvents(event: any) {
  if (event?.selfGenerated) return;
  const issue = event?.issue;
  if (!isIssueKey(issue?.key)) return;
  try {
    const r = repo();
    await r.kv.set(MARKERS.triggerRun, new Date().toISOString());
    const status = issue?.fields?.status?.name ?? '';
    const category = issue?.fields?.status?.statusCategory?.key ?? '';
    await new AlertService(r, forgeJira, null).onIssueEvent(issue.key, status, category);
  } catch (error) {
    console.error('issue event failed:', error instanceof Error ? error.message : 'unknown error');
  }
}

// ---------- daily check ----------

export async function dailyCheck() {
  try {
    const r = repo();
    const run = await new AlertService(r, forgeJira, forgeConfluence).daily();
    console.log(`daily check: ${run.problemsFound} problems, ${run.commentsPosted} comments, ${run.shippedFound} shipped${run.error ? ', error' : ''}`);
    // Atlassian personal data reporting, at most once every 7 days.
    const p = await runPrivacyReport(r, (accounts) => privacy.reportPersonalData(accounts), new Date());
    if (!p.skipped) console.log(`personal data report: ${p.accountsReported} accounts, ${p.closedErased} erased${p.error ? ', error' : ''}`);
  } catch (error) {
    console.error('daily check failed:', error instanceof Error ? error.message : 'unknown error');
  }
}

// ---------- Rovo actions (agent, skill and MCP share these) ----------

type ActionFn = (a: RovoActions, payload: any) => Promise<unknown>;

function action(fn: ActionFn) {
  return async (payload: any, context: any) => {
    try {
      // Identity from context only. Inputs can be invented by a model.
      const accountId = String(context?.principal?.accountId ?? context?.accountId ?? '');
      const service = new LastClearedService({ repo: repo(), jira: forgeJira, actor: { accountId } });
      const cloudId = context?.cloudId ?? payload?.context?.cloudId;
      return await fn(new RovoActions(service, forgeGraph, cloudId), payload ?? {});
    } catch (error) {
      if (error instanceof UserError) return { error: error.message };
      console.error('rovo action failed:', error instanceof Error ? error.message : 'unknown error');
      return { error: 'LastCleared could not answer right now. Try again, or open the LastCleared screens in Jira.' };
    }
  };
}

export const getDeviceStatus = action((a, p) => a.getDeviceStatus(p));
export const getChangeStatus = action((a, p) => a.getChangeStatus(p));
export const explainHold = action((a, p) => a.explainHold(p));
export const checkPossibleChange = action((a, p) => a.checkPossibleChange(p));
export const listOpenReviews = action((a) => a.listOpenReviews());
export const listUnassessedWork = action((a, p) => a.listUnassessedWork(p));
export const getChangeHistory = action((a, p) => a.getChangeHistory(p));
export const draftDecisionText = action((a, p) => a.draftDecisionText(p));
export const createChangeDraft = action((a, p) => a.createChangeDraft(p));
