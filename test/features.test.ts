import { describe, expect, it, beforeEach } from 'vitest';
import { MemoryKv } from '../src/storage/kv';
import { K, Repo } from '../src/storage/repo';
import { LastClearedService } from '../src/services/service';
import { loadSample } from '../src/sample/sample';
import { parseCsv, previewPastChanges, safeCell, toCsv } from '../src/core/csv';
import { decisionPageBody, esc } from '../src/core/records';
import { RecordsService } from '../src/services/records';
import { ReleaseService, validateIssueForRelease } from '../src/services/release';
import { AlertService } from '../src/services/alerts';
import { MissedWorkService } from '../src/services/missed';
import { ReportsService } from '../src/services/reports';
import { RovoActions } from '../src/rovo/actions';
import { baseline, char } from './helpers';
import { FakeConfluence, FakeGraph, FakeJira } from './fakes';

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

beforeEach(() => {
  kv = new MemoryKv();
  t = 0;
});

// Sample issues are created in order A..G as DEV-1..DEV-7.
const KEY = { A: 'DEV-1', B: 'DEV-2', C: 'DEV-3', D: 'DEV-4', E: 'DEV-5', F: 'DEV-6', G: 'DEV-7' };

describe('CSV import and export', () => {
  const b = baseline([char(), char({ id: 'alarm', name: 'High alarm', clearedValue: '120', unit: 'bpm', sensitivity: 'alarm' })]);

  it('parses quoted fields, doubled quotes and CRLF', () => {
    expect(parseCsv('a,"b,c","d ""q"""\r\n1,2,3\r\n')).toEqual([['a', 'b,c', 'd "q"'], ['1', '2', '3']]);
  });

  it('previews valid rows and reports bad rows by line, saving nothing', () => {
    const csv = [
      'characteristic,new value,date,note',
      'avg,12,2026-02-01,first',
      'Heart-rate averaging time,14,2026-03-01,',
      'unknown,1,2026-03-01,',
      'avg,abc,2026-03-01,',
      'avg,13,2025-12-01,',
      'avg,13,03/01/2026,',
    ].join('\n');
    const p = previewPastChanges(csv, b);
    expect(p.rows.map((r) => r.newValue)).toEqual(['12', '14']);
    expect(p.errors.map((e) => e.line)).toEqual([4, 5, 6, 7]);
    expect(p.errors[2].message).toMatch(/before the clearance date/);
  });

  it('rejects a missing header, an unclosed quote and too many rows', () => {
    expect(previewPastChanges('foo,bar\n1,2', b).errors[0].message).toMatch(/header/);
    expect(previewPastChanges('characteristic,new value,date\n"avg,12,2026-02-01', b).errors[0].message).toMatch(/not closed/);
    const many = ['characteristic,new value,date', ...Array.from({ length: 205 }, () => 'avg,12,2026-02-01')].join('\n');
    expect(previewPastChanges(many, b).errors[0].message).toMatch(/more than/);
  });

  it('makes exported cells safe from spreadsheet formulas', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(safeCell('+cmd')).toBe("'+cmd");
    expect(safeCell('@SUM(1)')).toBe("'@SUM(1)");
    expect(safeCell('-3')).toBe('-3');
    expect(safeCell('+2')).toBe('+2');
    expect(toCsv([['a', 'b,c']])).toBe('a,"b,c"\r\n');
  });

  it('escapes Confluence record text so issue text cannot become markup', () => {
    expect(esc('<script>&"\'')).toBe('&lt;script&gt;&amp;&quot;&#39;');
  });
});

describe('Confluence records', () => {
  it('creates a decision record, links it to the issue and detects edits and deletion', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    await s.saveSettings({ confluenceSpaceKey: 'REG' });
    const conf = new FakeConfluence();
    const records = new RecordsService(s, conf);
    const snap = await s.repo.snapshot();
    const decisionA = snap.decisions.find((d) => d.changeId === 'sample-change-A')!;
    const rec = await records.createDecisionRecord(decisionA.id);
    expect(rec.issueKey).toBe(KEY.A);
    expect(jira.remoteLinks[0]).toEqual([KEY.A, `https://example.atlassian.net${rec.url}`]);
    expect(conf.pages.get(rec.pageId)!.body).toMatch(/Fictional sample data/);
    expect(conf.pages.get(rec.pageId)!.body).toMatch(/not an FDA decision/);
    // Creating again returns the same record, not a second page.
    expect((await records.createDecisionRecord(decisionA.id)).pageId).toBe(rec.pageId);
    expect(conf.pages.size).toBe(1);

    expect((await records.checkRecords())[0].state).toBe('ok');
    conf.pages.get(rec.pageId)!.version = 2;
    expect((await records.checkRecords())[0].state).toBe('edited');
    const trashed = conf.pages.get(rec.pageId)!;
    conf.pages.delete(rec.pageId);
    conf.heldTitles.add(trashed.title);
    expect((await records.checkRecords())[0].state).toBe('missing');

    // A missing record can be created again, even while the old title is held by the trash.
    const again = await records.createDecisionRecord(decisionA.id);
    expect(again.pageId).not.toBe(rec.pageId);
    expect(again.title).toMatch(/recreated/);
    expect((await records.checkRecords())[0].state).toBe('ok');
    expect((await s.repo.activity()).some((a) => a.type === 'confluence.decision_record_recreated')).toBe(true);
  });

  it('says what to do when Confluence is not connected or no space is set, and keeps the decision', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const conf = new FakeConfluence();
    const records = new RecordsService(s, conf);
    const d = (await s.repo.snapshot()).decisions[0];
    await expect(records.createDecisionRecord(d.id)).rejects.toThrow(/Choose a Confluence space/);
    await s.saveSettings({ confluenceSpaceKey: 'REG' });
    conf.connected = false;
    await expect(records.createDecisionRecord(d.id)).rejects.toThrow(/cannot reach Confluence/);
    expect((await s.repo.snapshot()).decisions.find((x) => x.id === d.id)).toBeTruthy();
  });

  it('only reviewers can create records or publish the baseline page', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    await s.saveSettings({ confluenceSpaceKey: 'REG', reviewerAccountIds: ['reviewer-1'] });
    const eng = new RecordsService(svc('eng'), new FakeConfluence());
    await expect(eng.publishBaseline('sample-baseline')).rejects.toThrow(/named reviewers/);
  });

  it('publishes the baseline page once and updates the same page later', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    await s.saveSettings({ confluenceSpaceKey: 'REG' });
    const conf = new FakeConfluence();
    const records = new RecordsService(s, conf);
    const first = await records.publishBaseline('sample-baseline');
    const second = await records.publishBaseline('sample-baseline');
    expect(second.pageId).toBe(first.pageId);
    expect(second.version).toBe(2);
    expect(conf.pages.get(first.pageId)!.body).toMatch(/not an FDA number/);
  });
});

describe('release view and workflow rule', () => {
  it('blocks a release with held C, unassessed F and undecided D, and says why', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    for (const k of Object.values(KEY)) jira.status.set(k, { status: 'In Progress', statusCategory: 'indeterminate', fixVersions: ['2.1'] });
    const r = await new ReleaseService(s).check({ projectKey: 'DEV', version: '2.1' });
    expect(r.ready).toBe(false);
    const blocked = new Set(r.blockers.map((b) => b.issueKey));
    expect(blocked.has(KEY.C)).toBe(true);
    expect(blocked.has(KEY.F)).toBe(true); // no assessment at all
    expect(r.blockers.find((b) => b.issueKey === KEY.A)!.message).toMatch(/not documented/); // its decision is reopened by C
    expect(r.blockers.find((b) => b.issueKey === KEY.F)!.message).toMatch(/Not a device change/);
    const combined = r.combined.find((c) => c.characteristicId === 'hr_avg_time')!;
    expect(combined.total).toBe('+4'); // A and B counted; C is held and does not count yet
  });

  it('the validator blocks C with a clear message, and allows A once its reopened decision is reaffirmed', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    let snap = await s.repo.snapshot();
    const c = await validateIssueForRelease(snap, s.repo, KEY.C, 'DEV', 'now');
    expect(c.result).toBe(false);
    expect(c.errorMessage).toMatch(/LastCleared: .*DEV-3/);
    expect((await validateIssueForRelease(snap, s.repo, KEY.A, 'DEV', 'now')).result).toBe(false);
    const reopenA = snap.reopens.find((e) => e.decisionChangeId === 'sample-change-A' && e.result === undefined)!;
    await s.resolveReopen({ eventId: reopenA.id, expectedVersion: s.reopenView(snap, reopenA).reviewVersion, result: 'reaffirmed', reason: 'Still within the intended use; tested again.' });
    snap = await s.repo.snapshot();
    expect((await validateIssueForRelease(snap, s.repo, KEY.A, 'DEV', 'now')).result).toBe(true);
  });

  it('the validator ignores projects outside the covered list', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    await s.saveSettings({ projectKeys: ['OTHER'] });
    const snap = await s.repo.snapshot();
    expect((await validateIssueForRelease(snap, s.repo, KEY.C, 'DEV', 'now')).result).toBe(true);
  });

  it('hides issues the user cannot see from the release view', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    for (const k of Object.values(KEY)) jira.status.set(k, { status: 'To Do', statusCategory: 'new', fixVersions: ['2.1'] });
    jira.hidden.add(KEY.C);
    const r = await new ReleaseService(s).check({ projectKey: 'DEV', version: '2.1' });
    expect(r.issues.map((i) => i.issueKey)).not.toContain(KEY.C);
  });
});

describe('alerts', () => {
  it('comments once per new problem and never repeats', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    const alerts = new AlertService(s.repo, jira, null);
    await alerts.onIssueEvent(KEY.C, 'In Progress', 'indeterminate');
    const first = jira.comments.filter(([k]) => k === KEY.C).length;
    expect(first).toBe(1);
    expect(jira.comments[0][1]).toMatch(/held/);
    await alerts.onIssueEvent(KEY.C, 'In Progress', 'indeterminate');
    expect(jira.comments.filter(([k]) => k === KEY.C).length).toBe(1);
  });

  it('marks a change that reached Done without a decision as shipped: it counts and is a problem', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    const alerts = new AlertService(s.repo, jira, null);
    const r = await alerts.onIssueEvent(KEY.C, 'Done', 'done');
    expect(r.shipped).toBe(1);
    const snap = await s.repo.snapshot();
    expect(snap.changes.find((c) => c.id === 'sample-change-C')!.shippedAt).toBeTruthy();
    const ledger = await s.ledger('sample-baseline', 'hr_avg_time');
    expect(ledger.total).toBe('+6');
    expect(ledger.rows.at(-1)!.problem).toBe('shipped_without_decision');
    expect(jira.comments.some(([k, text]) => k === KEY.C && /no completed decision/.test(text))).toBe(true);
  });

  it('daily check comments on unassessed done work in covered projects, once', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    await s.saveSettings({ projectKeys: ['DEV'] });
    jira.searchResult = [{ key: KEY.F, summary: '', status: 'Done', statusCategory: 'done', projectKey: 'DEV', fixVersions: [], labels: [] }];
    const alerts = new AlertService(s.repo, jira, null);
    const run = await alerts.daily();
    expect(run.error).toBeUndefined();
    expect(jira.comments.some(([k, text]) => k === KEY.F && /no device-change assessment/.test(text))).toBe(true);
    const before = jira.comments.length;
    await alerts.daily();
    expect(jira.comments.length).toBe(before);
    expect(await kv.get(K.dailyRun)).toBeTruthy();
  });
});

describe('missed work', () => {
  it('reaches links beyond the first 15 visible issues from Jira and Rovo', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    const change = (await s.repo.snapshot()).changes.find(c => c.id === 'sample-change-C')!;
    for (let n = 10; n < 21; n++) {
      const id = 'extra-' + n;
      await kv.set(K.change(id), { ...change, id, issueKey: 'ZZ-' + n });
    }
    jira.hidden.add('ZZ-19');
    jira.related.set('ZZ-20', [{ key: KEY.F, relation: 'linked' }]);
    const graph = new FakeGraph();
    const missed = new MissedWorkService(s, graph, 'cloud-1');
    const first = await missed.check();
    expect(first.checkedIssues).toBe(15);
    expect(first.nextPage).toBe(2);
    const last = await missed.check(first.nextPage);
    expect(last.nextPage).toBeNull();
    expect(last.reports.map(r => r.issueKey)).toEqual(['ZZ-20']);
    expect(last.items.map(i => i.key)).toContain(KEY.F);
    const action = await new RovoActions(s, graph, 'cloud-1').listUnassessedWork({ page: '2' });
    expect(action.items.map(i => i.issueKey)).toContain(KEY.F);
    await expect(missed.check(0)).rejects.toThrow(/page/);
    await expect(missed.check(3)).rejects.toThrow(/page/);
  });

  it('finds F through Jira links, labels the source and never says "none" when nothing could be checked', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    jira.related.set(KEY.C, [{ key: KEY.F, relation: 'relates to' }]);
    const graph = new FakeGraph();
    graph.related = { status: 'error', items: [], message: 'no permission' };
    const r = await new MissedWorkService(s, graph, 'cloud-1').check();
    expect(r.overall).toBe('found');
    const f = r.items.find((i) => i.key === KEY.F)!;
    expect(f.sources).toEqual(['Jira links']);
    expect(f.connectedTo).toBe(KEY.C);
    expect(r.reports.find((x) => x.issueKey === KEY.C)!.teamworkGraph).toBe('could_not_check');
  });

  it('merges Teamwork Graph and Jira results and skips assessed work', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    jira.related.set(KEY.C, [{ key: KEY.F, relation: 'relates to' }]);
    const graph = new FakeGraph();
    graph.related = { status: 'found', items: [{ key: KEY.F, title: 'F', kind: 'linked' }, { key: KEY.A, title: 'A', kind: 'linked' }] };
    const r = await new MissedWorkService(s, graph, 'cloud-1').check();
    expect(r.items.find((i) => i.key === KEY.F)!.sources.sort()).toEqual(['Jira links', 'Teamwork Graph']);
    expect(r.items.find((i) => i.key === KEY.A)).toBeUndefined();
  });

  it('reports "could not check" when no source answered', async () => {
    const jira = new FakeJira('admin');
    const s = svc('admin', jira);
    await loadSample(s, 'DEV');
    jira.relatedIssues = async () => { throw new Error('down'); };
    const graph = new FakeGraph();
    graph.related = { status: 'error', items: [] };
    const r = await new MissedWorkService(s, graph, 'cloud-1').check();
    expect(r.overall).toBe('could_not_check');
  });
});

describe('reports', () => {
  it('exports the ledger with the same totals as the screens', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const r = await new ReportsService(s, null).ledgerCsv('sample-baseline');
    expect(r.csv).toMatch(/Heart-rate averaging time/);
    expect(r.csv.split('\r\n')[0]).toMatch(/^Device,/);
    const ledger = await s.ledger('sample-baseline', 'hr_avg_time');
    expect(r.csv).toContain(`,${ledger.rows.at(-1)!.runningTotal},`);
  });

  it('builds the changes-since-clearance draft, labelled for expert review', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const r = await new ReportsService(s, null).changesSinceClearance('sample-baseline');
    expect(r.notice).toMatch(/DRAFT for expert review/);
    expect(r.characteristics.find((c) => c.name.includes('averaging'))!.total).toBe('+4');
    expect(r.openItems.some((o) => o.issueKey === KEY.C)).toBe(true);
  });
});

describe('Rovo and MCP actions', () => {
  it('give the same numbers as the screens', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const a = new RovoActions(s, new FakeGraph(), 'cloud-1');
    const hold: any = await a.explainHold({ issueKey: KEY.C });
    expect(hold.held).toBe(true);
    expect(hold.changes[0].totalSinceClearance).toBe('+6 s');
    expect(hold.changes[0].earlierDecisionsNeedingAnotherLook.map((x: any) => x.issueKey).sort()).toEqual([KEY.A, KEY.B, KEY.G].sort());
    const what: any = await a.checkPossibleChange({ characteristicName: 'averaging', newValue: '16' });
    expect(what.saved).toBe(false);
    expect(what.totalSinceClearance).toBe('+6 s');
  });

  it('take the issue from Jira context when the input is invalid, and reject nonsense', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const a = new RovoActions(s, new FakeGraph());
    const r: any = await a.getChangeStatus({ issueKey: 'drop table', context: { jira: { issueKey: KEY.C } } });
    expect(r.issueKey).toBe(KEY.C);
    await expect(a.getChangeStatus({ issueKey: 'nope' })).rejects.toThrow(/issue key/);
    await expect(a.checkPossibleChange({ characteristicName: 'averaging' })).rejects.toThrow(/new value/);
    await expect(a.checkPossibleChange({ characteristicName: 'averaging', newValue: '=DROP TABLE' })).rejects.toThrow(/plain number/);
  });

  it('respect Jira permissions', async () => {
    const jira = new FakeJira('eng');
    const s = svc('admin');
    await loadSample(s, 'DEV');
    jira.hidden.add(KEY.C);
    const a = new RovoActions(svc('eng', jira), new FakeGraph());
    await expect(a.explainHold({ issueKey: KEY.C })).rejects.toThrow(/permission/);
  });

  it('cannot record decisions: drafts only, and nothing changes the totals', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const a = new RovoActions(s, new FakeGraph());
    const before = await s.ledger('sample-baseline', 'hr_avg_time');
    const decisionsBefore = (await s.repo.snapshot()).decisions.length;
    const draft: any = await a.draftDecisionText({ issueKey: KEY.C });
    expect(draft.saved).toBe(false);
    const created: any = await a.createChangeDraft({ issueKey: KEY.F, characteristicName: 'averaging', newValue: '11' });
    expect(created.created).toBe('draft');
    const snap = await s.repo.snapshot();
    expect(snap.decisions.length).toBe(decisionsBefore);
    expect(snap.changes.find((c) => c.issueKey === KEY.F)!.lifecycle).toBe('draft');
    expect((await s.ledger('sample-baseline', 'hr_avg_time')).total).toBe(before.total);
    // The action class exposes no method that decides.
    const methods = Object.getOwnPropertyNames(RovoActions.prototype).join(' ');
    expect(methods).not.toMatch(/approve|document|reaffirm|replace|limit|baseline|recordDecision/i);
  });

  it('will not create a draft without edit permission', async () => {
    const s = svc('admin');
    await loadSample(s, 'DEV');
    const a = new RovoActions(svc('viewer'), new FakeGraph());
    await expect(a.createChangeDraft({ issueKey: KEY.F, characteristicName: 'averaging', newValue: '11' })).rejects.toThrow(/permission/);
  });
});

describe('decision record body', () => {
  it('includes the facts and the boundary notice', () => {
    const b = baseline();
    const body = decisionPageBody({
      decision: { id: 'd1', changeId: 'c1', changeRevision: 1, outcome: 'document_to_file', reason: 'Tested <ok>', reliesOnCharacteristicIds: [], totalAtDecision: '2', reviewerAccountId: 'r', decidedAt: '2026-12-20T00:00:00Z' },
      change: { id: 'c1', issueKey: 'DEV-1', baselineId: 'b1', baselineVersion: 1, baselineRevision: 1, characteristicId: 'avg', startingValue: '10', newValue: '12', answers: [], questionSetVersion: 'v1', evidence: [], revision: 1, ledgerVersion: 0, lifecycle: 'submitted', source: 'jira', createdBy: 'e', updatedAt: '' },
      baseline: b, characteristicName: 'Avg', unit: 's', thisChange: '+2', total: '+2', limits: '+5 / -5', includedIssueKeys: ['DEV-1'], reopens: [], reviewerName: 'Rev', questionSummary: 'Points toward documenting',
    });
    expect(body).toContain('Tested &lt;ok&gt;');
    expect(body).toContain('not an FDA decision');
  });
});
