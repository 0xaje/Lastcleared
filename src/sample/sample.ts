// Fictional sample data (CLAUDE.md section 18). It is created through the real services and the
// real calculation, and every record is marked isSample so Reset removes only sample data.
import { ALL_QUESTIONS, QUESTION_SET_VERSION } from '../core/questions';
import type { Baseline, Change, Decision, QuestionAnswer, ReopenEvent } from '../core/types';
import { planReopens } from '../core/reopen';
import { transactChunked, type TxOp } from '../storage/kv';
import { K, Repo, type SampleManifest } from '../storage/repo';
import { assessIn, LastClearedService, UserError } from '../services/service';

export const SAMPLE_LABEL = 'lastcleared-sample';
export const SAMPLE_NOTE =
  'Fictional sample data created by LastCleared for demonstration. Not a real device, not real patient data, and the limits are example limits set for this demo, not FDA numbers.';

const LIMIT_REASON = 'Example limit set for this demo, not an FDA number.';

function answers(overrides: Record<string, QuestionAnswer['answer']> = {}, reasons: Record<string, string> = {}): QuestionAnswer[] {
  return ALL_QUESTIONS.map((q) => ({
    questionId: q.id,
    answer: overrides[q.id] ?? 'no',
    reason: reasons[q.id] ?? 'Reviewed by the engineer for this sample change.',
  }));
}

interface SampleIssue {
  ref: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
  summary: string;
}

export const SAMPLE_ISSUES: SampleIssue[] = [
  { ref: 'A', summary: 'Smooth heart-rate readout during patient movement' },
  { ref: 'B', summary: 'Reduce heart-rate jumps on noisy leads' },
  { ref: 'C', summary: 'Steadier heart-rate display in paediatric mode' },
  { ref: 'D', summary: 'Raise default high heart-rate alarm to 122 bpm' },
  { ref: 'E', summary: 'Upgrade signal processing library to 3.0' },
  { ref: 'F', summary: 'Tune heart-rate smoothing for exercise testing' },
  { ref: 'G', summary: 'Show 90-minute heart-rate trend on the summary screen' },
];

export async function loadSample(service: LastClearedService, projectKey: string): Promise<SampleManifest> {
  const repo = service.repo;
  const s = await repo.snapshot();
  if (!(await service.isReviewer(s.settings)) && !(await service.isAdmin())) {
    throw new UserError('Only Jira admins or named reviewers can load sample data.', 'forbidden');
  }
  if (await repo.kv.get(K.sample)) throw new UserError('Sample data is already loaded. Reset it first.');
  if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(projectKey)) throw new UserError('Choose a Jira project for the sample issues.');

  // 1. Real Jira issues, so every sample change opens in Jira like real work.
  const keys: Record<string, string> = {};
  for (const issue of SAMPLE_ISSUES) {
    keys[issue.ref] = await service.jira.createIssue(projectKey, issue.summary, SAMPLE_NOTE, [SAMPLE_LABEL]);
  }
  // F is linked to C but nobody assessed it: the Missed work tab should find it.
  await service.jira.linkIssues(keys.F, keys.C);

  const now = new Date().toISOString();
  const by = service.actor.accountId;
  const id = (suffix: string) => `sample-${suffix}`;

  const baseline: Baseline = {
    id: id('baseline'),
    deviceId: id('device'),
    deviceName: 'Demo Heart Monitor (fictional)',
    clearanceNumber: 'K000000',
    clearedVersion: '2.0',
    clearedOn: '2026-01-15',
    version: 1,
    revision: 1,
    isSample: true,
    characteristics: [
      {
        id: 'hr_avg_time', name: 'Heart-rate averaging time', kind: 'number', clearedValue: '10', unit: 's',
        maxIncrease: '5', maxDecrease: '5', limitReason: LIMIT_REASON, limitOwnerAccountId: by, limitSetOn: '2026-01-15',
        sensitivity: 'standard', revision: 1,
      },
      {
        id: 'hr_alarm_high', name: 'High heart-rate alarm threshold', kind: 'number', clearedValue: '120', unit: 'bpm',
        maxIncrease: '10', maxDecrease: '10', limitReason: LIMIT_REASON, limitOwnerAccountId: by, limitSetOn: '2026-01-15',
        sensitivity: 'alarm', revision: 1,
      },
      {
        id: 'trend_window', name: 'Heart-rate trend window', kind: 'number', clearedValue: '60', unit: 'min',
        maxIncrease: '60', maxDecrease: '30', limitReason: LIMIT_REASON, limitOwnerAccountId: by, limitSetOn: '2026-01-15',
        sensitivity: 'standard', revision: 1,
      },
      {
        id: 'dsp_library', name: 'Signal processing library', kind: 'text', clearedValue: 'dsplib 2.3',
        sensitivity: 'platform', revision: 1,
      },
    ],
  };

  const base = {
    baselineId: baseline.id, baselineVersion: 1, baselineRevision: 1, questionSetVersion: QUESTION_SET_VERSION,
    evidence: [], revision: 1, ledgerVersion: 0, lifecycle: 'submitted' as const, source: 'sample' as const,
    isSample: true, createdBy: by, updatedAt: now,
  };
  const change = (ref: string, characteristicId: string, startingValue: string, newValue: string, unit: string | undefined, a: QuestionAnswer[]): Change => ({
    ...base, id: id(`change-${ref}`), issueKey: keys[ref], characteristicId, startingValue, newValue, unit, answers: a,
  });

  const A = change('A', 'hr_avg_time', '10', '12', 's', answers());
  const B = change('B', 'hr_avg_time', '12', '14', 's', answers());
  const G = change('G', 'trend_window', '60', '90', 'min', answers());
  const C = change('C', 'hr_avg_time', '14', '16', 's', answers());
  const D = change('D', 'hr_alarm_high', '120', '122', 'bpm', answers());
  const E = change('E', 'dsp_library', 'dsplib 2.3', 'dsplib 3.0', undefined,
    answers({ of_libraries: 'yes' }, { of_libraries: 'Replaces the filtering library used for heart-rate calculation.' }));

  const decision = (c: Change, at: string, reason: string, relies: string[] = []): Decision => ({
    id: id(`decision-${c.id}`), changeId: c.id, changeRevision: 1, outcome: 'document_to_file', reason,
    reliesOnCharacteristicIds: relies, totalAtDecision: null, reviewerAccountId: by, decidedAt: at, isSample: true,
  });
  const decisions: Decision[] = [
    { ...decision(A, '2026-03-02T10:00:00.000Z', 'Small smoothing change within our limit. Bench tests passed. (Fictional sample.)'), totalAtDecision: '+2' },
    { ...decision(B, '2026-05-11T10:00:00.000Z', 'Second small smoothing change, total still within our limit. (Fictional sample.)'), totalAtDecision: '+4' },
    { ...decision(G, '2026-06-20T10:00:00.000Z', 'Trend display only. Safe because the averaging time stays near the cleared 10 s. (Fictional sample.)', ['hr_avg_time']), totalAtDecision: '+30' },
  ];

  const changes = [A, B, G, C, D, E];
  let snapshot = { ...s, baselines: [...s.baselines, baseline], changes: [...s.changes, ...changes], decisions: [...s.decisions, ...decisions] };

  // 2. Reopen events come from the real calculation, exactly as for a real change.
  const reopens: ReopenEvent[] = [];
  for (const c of [C, D, E]) {
    const assessment = assessIn(snapshot, c);
    for (const r of planReopens(assessment, c, [...snapshot.reopens, ...reopens])) {
      reopens.push({ id: id(`reopen-${c.id}-${r.decisionChangeId}`), openedAt: now, isSample: true, ...r });
    }
  }
  snapshot = { ...snapshot, reopens: [...snapshot.reopens, ...reopens] };

  const ops: TxOp[] = [
    { type: 'set', key: K.baseline(baseline.id), value: baseline },
    ...changes.map((c) => ({ type: 'set' as const, key: K.change(c.id), value: c })),
    ...decisions.map((d) => ({ type: 'set' as const, key: K.decision(d.id), value: d })),
    ...reopens.map((e) => ({ type: 'set' as const, key: K.reopen(e.id), value: e })),
  ];
  const manifest: SampleManifest = {
    loadedAt: now,
    loadedBy: by,
    projectKey,
    issueKeys: Object.values(keys),
    recordKeys: ops.map((o) => o.key),
  };
  ops.push({ type: 'set', key: K.sample, value: manifest });
  ops.push(Repo.activityOp({ id: id(`activity-${Date.now()}`), type: 'sample.loaded', actorAccountId: by, subjectId: 'sample', after: JSON.stringify({ projectKey, issues: manifest.issueKeys }), at: now }));
  await transactChunked(repo.kv, ops);
  return manifest;
}

export async function resetSample(service: LastClearedService) {
  const repo = service.repo;
  const settings = await repo.settings();
  if (!(await service.isReviewer(settings)) && !(await service.isAdmin())) {
    throw new UserError('Only Jira admins or named reviewers can reset sample data.', 'forbidden');
  }
  const manifest = await repo.kv.get<SampleManifest>(K.sample);
  const s = await repo.snapshot();
  // Remove every record marked as sample, including ones created later from sample screens.
  const keys = new Set<string>(manifest?.recordKeys ?? []);
  for (const b of s.baselines) if (b.isSample) keys.add(K.baseline(b.id));
  // Changes a person recorded against the sample device (past changes, edits on sample issues) go too:
  // they cannot stand without the sample baseline.
  const sampleBaselines = new Set(s.baselines.filter((b) => b.isSample).map((b) => b.id));
  for (const c of s.changes) if (c.isSample || sampleBaselines.has(c.baselineId)) keys.add(K.change(c.id));
  for (const d of s.decisions) if (d.isSample) keys.add(K.decision(d.id));
  for (const e of s.reopens) if (e.isSample) keys.add(K.reopen(e.id));
  // Changes recorded by people on sample issues are sample too.
  const sampleIssues = new Set(manifest?.issueKeys ?? []);
  for (const c of s.changes) if (c.issueKey && sampleIssues.has(c.issueKey)) keys.add(K.change(c.id));
  for (const n of s.notDevice) if (sampleIssues.has(n.issueKey)) keys.add(K.notDevice(n.issueKey));
  const sampleChangeIds = new Set(s.changes.filter((c) => keys.has(K.change(c.id))).map((c) => c.id));
  for (const d of s.decisions) if (sampleChangeIds.has(d.changeId)) keys.add(K.decision(d.id));
  for (const e of s.reopens) if (sampleChangeIds.has(e.decisionChangeId) || (e.causedByChangeId && sampleChangeIds.has(e.causedByChangeId))) keys.add(K.reopen(e.id));
  const sampleBaselineIds = s.baselines.filter((b) => b.isSample).map((b) => b.id);
  for (const bid of sampleBaselineIds) {
    const b = s.baselines.find((x) => x.id === bid)!;
    for (const c of b.characteristics) {
      for (const m of await repo.kv.list(K.ledgerPrefix(bid, c.id))) keys.add(m.key);
    }
  }
  // Confluence page links and comment markers that belong to sample data.
  const sampleDecisionIds = new Set(s.decisions.filter((d) => keys.has(K.decision(d.id))).map((d) => d.id));
  const sampleDeviceIds = new Set(s.baselines.filter((b) => b.isSample).map((b) => b.deviceId));
  for (const r of await repo.pageRecords()) {
    if (r.isSample || (r.kind === 'decision' && sampleDecisionIds.has(r.subjectId)) || (r.kind === 'baseline' && sampleDeviceIds.has(r.subjectId))) {
      keys.add(r.kind === 'decision' ? K.decisionRecord(r.subjectId) : K.baselinePage(r.subjectId));
    }
  }
  for (const issueKey of sampleIssues) {
    for (const m of await repo.kv.list(`cm:${issueKey}:`)) keys.add(m.key);
  }
  keys.add(K.sample);

  const ops: TxOp[] = [...keys].map((key) => ({ type: 'delete' as const, key }));
  await transactChunked(repo.kv, ops);

  const failed: string[] = [];
  for (const issueKey of manifest?.issueKeys ?? []) {
    try {
      if (!(await service.jira.deleteIssue(issueKey))) failed.push(issueKey);
    } catch {
      failed.push(issueKey);
    }
  }
  await repo.kv.set(K.activity(new Date().toISOString(), `reset-${Date.now()}`), {
    id: `reset-${Date.now()}`, type: 'sample.reset', actorAccountId: service.actor.accountId, subjectId: 'sample',
    after: JSON.stringify({ removedRecords: keys.size, issuesNotDeleted: failed }), at: new Date().toISOString(),
  });
  return { removedRecords: keys.size, issuesNotDeleted: failed };
}
