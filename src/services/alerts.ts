// Alerts (CLAUDE.md 7I): Jira triggers update the record when an issue changes, and a daily check
// looks for out-of-date items, waiting decisions and unassessed shipped work. Each new problem gets one
// Jira comment; the comment key is stored so the same problem is never commented twice.
// Runs as the app, without a user, so it never calls Teamwork Graph (which needs a user).
import { effectiveDecision, findCharacteristic } from '../core/ledger';
import type { ConfluencePort, JiraPort } from '../platform/ports';
import { transactChunked, type TxOp } from '../storage/kv';
import { K, Repo, type DailyRun, type Snapshot } from '../storage/repo';
import { mainReason, nextStep, STATE_LABEL } from '../ui/text';
import { assessIn, currentBaselineFor } from './service';

export interface Problem {
  issueKey: string;
  key: string; // stable id: one comment per key, ever
  text: string;
}

const DAY = 24 * 60 * 60 * 1000;

function isReleaseStatus(s: Snapshot, status: string, category: string): boolean {
  return category === 'done' || s.settings.releaseStatusNames.map((n) => n.toLowerCase()).includes(status.toLowerCase());
}

/** Problems for the changes on one issue. Pure given the snapshot and ledger versions. */
export async function problemsForIssue(s: Snapshot, repo: Repo, issueKey: string, now: Date, includeReminders: boolean): Promise<Problem[]> {
  const out: Problem[] = [];
  const reminderMs = Math.max(1, s.settings.reminderDays) * DAY;
  for (const c of s.changes.filter((x) => x.issueKey === issueKey && x.lifecycle !== 'withdrawn')) {
    const baseline = currentBaselineFor(s, c);
    const ch = findCharacteristic(baseline, c.characteristicId);
    const lv = baseline ? await repo.ledgerVersion(baseline.id, c.characteristicId) : 0;
    const a = assessIn(s, c, lv);
    const name = ch?.name ?? 'a device characteristic';
    const u = ch?.unit ? ' ' + ch.unit : '';
    if (c.lifecycle === 'draft') continue;
    if (c.shippedAt && !effectiveDecision(c.id, s.decisions)) {
      out.push({
        issueKey,
        key: `shipped:${c.id}:r${c.revision}`,
        text: `LastCleared: this issue reached a release status, but its change to "${name}" has no completed decision. It now counts in the total since clearance (${a.total ?? '?'}${u}) and is shown as a problem. A named reviewer should record a decision in the LastCleared panel.`,
      });
    }
    if (a.state === 'held') {
      out.push({
        issueKey,
        key: `held:${c.id}:r${c.revision}:${a.reasonCodes.slice().sort().join('+')}`,
        text: `LastCleared: the change to "${name}" is held. ${mainReason(a.reasonCodes)} Total since clearance: ${a.total ?? 'not a number'}${a.total ? u : ''}. Next step: ${nextStep(a.state, a.reasonCodes)}`,
      });
    } else if (a.state === 'out_of_date') {
      out.push({
        issueKey,
        key: `stale:${c.id}:r${c.revision}`,
        text: `LastCleared: the decision on the change to "${name}" is out of date because something changed after it was made. ${nextStep(a.state, a.reasonCodes)}`,
      });
    } else if (a.state === 'cannot_assess') {
      out.push({
        issueKey,
        key: `cannot:${c.id}:r${c.revision}:${a.reasonCodes.slice().sort().join('+')}`,
        text: `LastCleared cannot assess the change to "${name}". ${mainReason(a.reasonCodes)} ${nextStep(a.state, a.reasonCodes)}`,
      });
    } else if (includeReminders && a.state === 'ready_for_decision' && now.getTime() - Date.parse(c.updatedAt) > reminderMs) {
      out.push({
        issueKey,
        key: `waiting:${c.id}:r${c.revision}`,
        text: `LastCleared reminder: the change to "${name}" has waited more than ${s.settings.reminderDays} day(s) for a reviewer's decision. State: ${STATE_LABEL[a.state]}.`,
      });
    }
  }
  if (includeReminders) {
    const onIssue = new Set(s.changes.filter((x) => x.issueKey === issueKey).map((x) => x.id));
    for (const e of s.reopens) {
      if (e.result !== undefined || !onIssue.has(e.decisionChangeId)) continue;
      if (now.getTime() - Date.parse(e.openedAt) <= reminderMs) continue;
      const causing = s.changes.find((x) => x.id === e.causedByChangeId);
      out.push({
        issueKey,
        key: `reopen:${e.id}`,
        text: `LastCleared reminder: an earlier decision on this issue needs another look${causing?.issueKey ? ` because of ${causing.issueKey}` : ''}, and has waited more than ${s.settings.reminderDays} day(s). A named reviewer should reaffirm or replace it under Reopened.`,
      });
    }
  }
  return out;
}

export class AlertService {
  constructor(readonly repo: Repo, readonly jira: JiraPort, readonly confluence: ConfluencePort | null, readonly now: () => Date = () => new Date()) {}

  /** Posts one comment for each problem not commented before. Returns how many were posted. */
  async postNew(problems: Problem[]): Promise<number> {
    let posted = 0;
    for (const p of problems.slice(0, 50)) {
      const key = K.comment(p.issueKey, p.key).slice(0, 480);
      // Claim the key first, so two triggers running together cannot both comment.
      const claimed = await this.repo.kv.create(key, { issueKey: p.issueKey, problem: p.key, postedAt: this.now().toISOString() });
      if (!claimed) continue;
      try {
        await this.jira.addComment(p.issueKey, p.text);
        posted++;
      } catch {
        // Let the next run try again.
        await this.repo.kv.delete(key);
      }
    }
    return posted;
  }

  /** Marks changes that reached a release status without a completed decision. */
  private async markShipped(s: Snapshot, issueKey: string): Promise<number> {
    const ops: TxOp[] = [];
    for (const c of s.changes) {
      if (c.issueKey !== issueKey || c.lifecycle !== 'submitted' || c.shippedAt || effectiveDecision(c.id, s.decisions)) continue;
      const baseline = currentBaselineFor(s, c);
      if (baseline) {
        const lv = await this.repo.ledgerVersion(baseline.id, c.characteristicId);
        await this.repo.claimLedgerVersion(baseline.id, c.characteristicId, lv);
      }
      const at = this.now().toISOString();
      const updated = { ...c, shippedAt: at };
      ops.push({ type: 'set', key: K.change(c.id), value: updated });
      ops.push(
        Repo.activityOp({ id: `shipped-${c.id}-${Date.now()}`, type: 'change.shipped_without_decision', subjectId: c.id, after: JSON.stringify({ shippedAt: at }), at }),
      );
    }
    if (ops.length) await transactChunked(this.repo.kv, ops);
    return ops.length / 2;
  }

  /** Jira trigger: an issue was created or updated. */
  async onIssueEvent(issueKey: string, status: string, statusCategory: string) {
    let s = await this.repo.snapshot();
    if (!s.changes.some((c) => c.issueKey === issueKey)) return { posted: 0, shipped: 0 };
    let shipped = 0;
    if (isReleaseStatus(s, status, statusCategory)) {
      shipped = await this.markShipped(s, issueKey);
      if (shipped) s = await this.repo.snapshot();
    }
    const posted = await this.postNew(await problemsForIssue(s, this.repo, issueKey, this.now(), false));
    return { posted, shipped };
  }

  /** Daily scheduled check, using Jira data only. */
  async daily(): Promise<DailyRun> {
    const run: DailyRun = { at: this.now().toISOString(), commentsPosted: 0, problemsFound: 0, shippedFound: 0 };
    try {
      let s = await this.repo.snapshot();
      const issueKeys = [...new Set(s.changes.filter((c) => c.issueKey && c.lifecycle !== 'withdrawn').map((c) => c.issueKey as string))];
      // Catch issues that reached a release status while no trigger ran.
      const info = await this.jira.issuesAsApp(issueKeys);
      for (const [key, issue] of info) {
        if (isReleaseStatus(s, issue.status, issue.statusCategory)) run.shippedFound += await this.markShipped(s, key);
      }
      if (run.shippedFound) s = await this.repo.snapshot();
      const problems = [];
      for (const key of issueKeys) {
        if (!info.has(key)) continue; // deleted or not readable: nothing to comment on
        problems.push(...(await problemsForIssue(s, this.repo, key, this.now(), true)));
      }
      // Confluence records that were edited or deleted.
      if (this.confluence) {
        for (const r of (await this.repo.pageRecords()).filter((x) => x.kind === 'decision' && x.issueKey).slice(0, 40)) {
          try {
            const live = await this.confluence.getPage(r.pageId);
            if (!live || live.status !== 'current') {
              problems.push({ issueKey: r.issueKey!, key: `record-missing:${r.subjectId}`, text: 'LastCleared: the Confluence decision record for this issue is missing, or the app can no longer see it. The decision is still saved in LastCleared; a reviewer can create the record again from the panel.' });
            } else if (live.version > r.version) {
              problems.push({ issueKey: r.issueKey!, key: `record-edited:${r.subjectId}:v${live.version}`, text: `LastCleared: the Confluence decision record for this issue was edited after it was written (version ${r.version} to ${live.version}). The recorded decision in LastCleared is unchanged. Check that the page still matches it.` });
            }
          } catch {
            // Could not check today; try again tomorrow. Never treat this as "fine".
          }
        }
      }
      // Shipped work in covered projects with no assessment at all.
      if (s.settings.projectKeys.length) {
        const assessed = new Set([...s.changes.map((c) => c.issueKey), ...s.notDevice.map((n) => n.issueKey)]);
        const jql = `project in (${s.settings.projectKeys.map((k) => `"${k}"`).join(',')}) AND statusCategory = Done AND updated >= -1d ORDER BY updated DESC`;
        try {
          for (const issue of await this.jira.searchAsApp(jql, 50)) {
            if (assessed.has(issue.key)) continue;
            problems.push({
              issueKey: issue.key,
              key: 'unassessed',
              text: 'LastCleared: this issue is done but has no device-change assessment. If it changes the device, record the change in the LastCleared panel. If not, mark it "Not a device change" with a reason.',
            });
          }
        } catch {
          run.error = 'The search for unassessed work failed.';
        }
      }
      run.problemsFound = problems.length;
      run.commentsPosted = await this.postNew(problems);
    } catch (e) {
      run.error = e instanceof Error ? e.message.slice(0, 200) : 'unknown error';
    }
    await this.repo.kv.set(K.dailyRun, run);
    return run;
  }
}
