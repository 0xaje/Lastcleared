import { describe, expect, it, beforeEach } from 'vitest';
import { MemoryKv } from '../src/storage/kv';
import { Repo, K } from '../src/storage/repo';
import { LastClearedService, UserError } from '../src/services/service';
import { loadSample, resetSample } from '../src/sample/sample';
import type { IssueInfo, JiraPort } from '../src/platform/ports';
import { cleanAnswers } from './helpers';

class FakeJira implements JiraPort {
  admins = new Set<string>(['admin']);
  editors = new Set<string>(['admin', 'eng', 'rev']);
  hidden = new Set<string>();
  created: string[] = [];
  deleted: string[] = [];
  links: Array<[string, string]> = [];
  constructor(public who: string) {}
  async canBrowseIssue(key: string) { return !this.hidden.has(key); }
  async canEditIssue(key: string) { return !this.hidden.has(key) && this.editors.has(this.who); }
  async isJiraAdmin() { return this.admins.has(this.who); }
  async visibleIssues(keys: string[]) {
    const m = new Map<string, IssueInfo>();
    for (const k of keys) if (!this.hidden.has(k)) m.set(k, { key: k, summary: '', status: 'To Do', statusCategory: 'new', projectKey: 'DEV', fixVersions: [], labels: [] });
    return m;
  }
  issuesAsApp = this.visibleIssues;
  async searchAsUser() { return []; }
  async projects() { return [{ key: 'DEV', name: 'Dev', type: 'software' }]; }
  async createIssue(projectKey: string) { const k = `${projectKey}-${this.created.length + 1}`; this.created.push(k); return k; }
  async linkIssues(a: string, b: string) { this.links.push([a, b]); }
  async deleteIssue(k: string) { this.deleted.push(k); return true; }
  async addComment() {}
  async displayNames() { return {}; }
}

let kv: MemoryKv;
let t = 0;
function svc(who: string, jira = new FakeJira(who)) {
  return new LastClearedService({
    repo: new Repo(kv),
    jira,
    actor: { accountId: who },
    now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, t++)).toISOString(),
  });
}

async function setupBaseline() {
  return svc('admin').saveBaseline({
    deviceName: 'Test device',
    clearedVersion: '1.0',
    clearedOn: '2026-01-01',
    characteristics: [{ id: 'avg', name: 'Averaging time', kind: 'number', clearedValue: '10', unit: 's', maxIncrease: '5', maxDecrease: '5', limitReason: 'Company limit', sensitivity: 'standard' }],
  });
}

beforeEach(() => {
  kv = new MemoryKv();
  t = 0;
});

describe('permissions', () => {
  it('a non-reviewer cannot record a decision, even by calling the backend directly', async () => {
    const b = await setupBaseline();
    await svc('admin').saveSettings({ reviewerAccountIds: ['rev-account-1'] });
    const view = await svc('eng').saveChange({ issueKey: 'DEV-1', baselineId: b.id, characteristicId: 'avg', newValue: '12', startingValue: '10', ledgerVersion: 0, answers: cleanAnswers(), submit: true });
    await expect(svc('eng').recordDecision({ changeId: view.change.id, outcome: 'document_to_file', reason: 'Looks fine to me' })).rejects.toThrow(/named reviewers/);
  });

  it('a named reviewer can decide', async () => {
    const b = await setupBaseline();
    await svc('admin').saveSettings({ reviewerAccountIds: ['reviewer-1'] });
    const view = await svc('eng').saveChange({ issueKey: 'DEV-1', baselineId: b.id, characteristicId: 'avg', newValue: '12', startingValue: '10', ledgerVersion: 0, answers: cleanAnswers(), submit: true });
    const r = await svc('reviewer-1').recordDecision({ changeId: view.change.id, outcome: 'document_to_file', reason: 'Within our limit, tested.' });
    expect(r.view.assessment.state).toBe('documented_to_file');
    expect(r.decision.reviewerAccountId).toBe('reviewer-1');
  });

  it('identity comes from context: a payload cannot set the reviewer', async () => {
    const b = await setupBaseline();
    const view = await svc('eng').saveChange({ issueKey: 'DEV-1', baselineId: b.id, characteristicId: 'avg', newValue: '12', startingValue: '10', ledgerVersion: 0, answers: cleanAnswers(), submit: true });
    const r = await svc('admin').recordDecision({ changeId: view.change.id, outcome: 'more_evidence', reason: 'Need the bench test report', reviewerAccountId: 'someone-else' } as any);
    expect(r.decision.reviewerAccountId).toBe('admin');
  });

  it('only Jira admins change settings', async () => {
    await expect(svc('eng').saveSettings({ reviewerAccountIds: ['eng'] })).rejects.toBeInstanceOf(UserError);
  });

  it('a person who cannot see the issue cannot open its panel', async () => {
    const jira = new FakeJira('eng');
    jira.hidden.add('DEV-9');
    await expect(svc('eng', jira).issueView('DEV-9')).rejects.toThrow(/permission/);
  });

  it('a person who cannot edit the issue cannot record a change', async () => {
    const b = await setupBaseline();
    await expect(svc('viewer').saveChange({ issueKey: 'DEV-1', baselineId: b.id, characteristicId: 'avg', newValue: '12', startingValue: '10', ledgerVersion: 0, submit: false })).rejects.toThrow(/permission to edit/);
  });

  it('limits need a written reason', async () => {
    await expect(svc('admin').saveBaseline({
      deviceName: 'X', clearedVersion: '1', clearedOn: '2026-01-01',
      characteristics: [{ name: 'A', kind: 'number', clearedValue: '1', maxIncrease: '2' }],
    })).rejects.toThrow(/written reason/);
  });
});

describe('saving at the same time', () => {
  it('two changes saved at once: the second must refresh', async () => {
    const b = await setupBaseline();
    const input = { issueKey: 'DEV-1', baselineId: b.id, characteristicId: 'avg', newValue: '12', startingValue: '10', ledgerVersion: 0, answers: cleanAnswers(), submit: true };
    await svc('eng').saveChange(input);
    await expect(svc('eng').saveChange({ ...input, issueKey: 'DEV-2', newValue: '11' })).rejects.toThrow(/Refresh/);
  });
});

describe('the A, B, C story through the services', () => {
  it('C is held at +6 and reopens A and B; withdrawing C closes them', async () => {
    const b = await setupBaseline();
    const s = svc('admin');
    let v = 0;
    const save = async (issueKey: string, from: string, to: string) => {
      const r = await s.saveChange({ issueKey, baselineId: b.id, characteristicId: 'avg', newValue: to, startingValue: from, ledgerVersion: v, answers: cleanAnswers(), submit: true });
      v = await s.repo.ledgerVersion(b.id, 'avg');
      return r;
    };
    const a = await save('DEV-1', '10', '12');
    await s.recordDecision({ changeId: a.change.id, outcome: 'document_to_file', reason: 'Within limit, tested.' });
    v = await s.repo.ledgerVersion(b.id, 'avg');
    const bb = await save('DEV-2', '12', '14');
    await s.recordDecision({ changeId: bb.change.id, outcome: 'document_to_file', reason: 'Within limit, tested.' });
    v = await s.repo.ledgerVersion(b.id, 'avg');
    const c = await save('DEV-3', '14', '16');
    expect(c.assessment.total).toBe('+6');
    expect(c.assessment.state).toBe('held');
    expect(c.reopensCaused.filter((r) => r.isOpen)).toHaveLength(2);
    await expect(s.recordDecision({ changeId: c.change.id, outcome: 'document_to_file', reason: 'Trying to document' })).rejects.toThrow(/reopened/);

    const w = await s.withdrawChange(c.change.id, 'Not going ahead with this.');
    expect(w.assessment.state).toBe('withdrawn');
    expect(w.reopensCaused.every((r) => !r.isOpen && r.event.result === 'closed_no_longer_applies')).toBe(true);
  });

  it('after reaffirming A and B, C can be documented with a reason', async () => {
    const b = await setupBaseline();
    const s = svc('admin');
    const mk = async (k: string, from: string, to: string) => {
      const v = await s.repo.ledgerVersion(b.id, 'avg');
      return s.saveChange({ issueKey: k, baselineId: b.id, characteristicId: 'avg', newValue: to, startingValue: from, ledgerVersion: v, answers: cleanAnswers(), submit: true });
    };
    const a = await mk('DEV-1', '10', '12');
    await s.recordDecision({ changeId: a.change.id, outcome: 'document_to_file', reason: 'Within limit, tested.' });
    const bb = await mk('DEV-2', '12', '14');
    await s.recordDecision({ changeId: bb.change.id, outcome: 'document_to_file', reason: 'Within limit, tested.' });
    const c = await mk('DEV-3', '14', '16');
    for (const r of c.reopensCaused) {
      await s.resolveReopen({ eventId: r.event.id, result: 'reaffirmed', reason: 'Reviewed again with the new total.' });
    }
    const done = await s.recordDecision({ changeId: c.change.id, outcome: 'document_to_file', reason: 'Total +6 reviewed, justified by clinical testing.' });
    expect(done.view.assessment.state).toBe('documented_to_file');
  });
});

describe('sample data', () => {
  it('loads through the real calculation and reset removes only sample data', async () => {
    const real = await setupBaseline();
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    expect(jira.created).toHaveLength(7);
    expect(jira.links).toHaveLength(1);
    const snap = await s.repo.snapshot();
    const c = snap.changes.find((x) => x.id === 'sample-change-C')!;
    const view = await s.changeView(snap, c);
    expect(view.assessment.total).toBe('+6');
    expect(view.assessment.state).toBe('held');
    const causes = view.reopensCaused.map((r) => r.event.cause).sort();
    expect(causes).toEqual(['limit_crossed', 'limit_crossed', 'reasoning_affected']);
    const d = await s.changeView(snap, snap.changes.find((x) => x.id === 'sample-change-D')!);
    expect(d.assessment.reasonCodes).toContain('SENSITIVE_TYPE');
    const e = await s.changeView(snap, snap.changes.find((x) => x.id === 'sample-change-E')!);
    expect(e.assessment.reasonCodes).toContain('QUESTIONS_NEED_REVIEW');

    await expect(loadSample(s, 'DEV')).rejects.toThrow(/already loaded/);
    const r = await resetSample(s);
    expect(r.issuesNotDeleted).toEqual([]);
    expect(jira.deleted).toHaveLength(7);
    const after = await s.repo.snapshot();
    expect(after.baselines.map((x) => x.id)).toEqual([real.id]);
    expect(after.changes).toHaveLength(0);
    expect(after.reopens).toHaveLength(0);
    expect(await kv.get(K.sample)).toBeUndefined();
  });
});

describe('editing the held sample change C to 15 s', () => {
  it('closes the limit reopens, carries the reasoning reopen forward once, and is decidable after reaffirming', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    const keyC = jira.created[2];
    const snap = await s.repo.snapshot();
    const c = snap.changes.find((x) => x.id === 'sample-change-C')!;
    const v = await s.repo.ledgerVersion(c.baselineId, c.characteristicId);
    const edited = await s.saveChange({
      issueKey: keyC, changeId: c.id, baselineId: c.baselineId, characteristicId: c.characteristicId,
      newValue: '15', startingValue: c.startingValue, ledgerVersion: v, answers: c.answers, submit: true,
    });
    expect(edited.assessment.total).toBe('+5');
    const open = edited.reopensCaused.filter((r) => r.isOpen);
    expect(open).toHaveLength(1);
    expect(open[0].event.cause).toBe('reasoning_affected');
    expect(open[0].event.causedByChangeRevision).toBe(2);
    expect(edited.reopensCaused.filter((r) => r.event.result === 'closed_no_longer_applies')).toHaveLength(2);
    expect(edited.assessment.state).toBe('held');

    await s.resolveReopen({ eventId: open[0].event.id, result: 'reaffirmed', reason: 'Trend display is unaffected at 15 s.' });
    const after = await s.changeView(await s.repo.snapshot(), (await s.repo.snapshot()).changes.find((x) => x.id === c.id)!);
    expect(after.assessment.state).toBe('ready_for_decision');
  });
});

describe('what-if', () => {
  it('saves nothing and gives the same numbers as the calculation', async () => {
    await setupBaseline();
    const s = svc('eng');
    const before = kv.data.size;
    const r = await s.whatIf({ deviceName: 'Test device', characteristicName: 'averaging', newValue: '16' });
    expect(r.saved).toBe(false);
    expect(r.totalSinceClearance).toBe('+6');
    expect(r.state).toBe('held');
    expect(kv.data.size).toBe(before);
  });
});
