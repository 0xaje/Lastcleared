import { expect, it, vi } from 'vitest';
import { MIN_REASON_LENGTH } from '../src/core/decisions';
import { MemoryKv } from '../src/storage/kv';
import { Repo, K } from '../src/storage/repo';
import { LastClearedService } from '../src/services/service';
import { loadSample } from '../src/sample/sample';
import { FakeJira } from './fakes';

async function setup() {
  const kv = new MemoryKv();
  const jira = new FakeJira('admin');
  const client = () => new LastClearedService({ repo: new Repo(kv), jira, actor: { accountId: 'admin' } });
  const service = client();
  await loadSample(service, 'DEV');
  const home = await service.home();
  const review = home.reopened.find(r => r.event.cause === 'reasoning_affected')!;
  const limit = home.reopened.find(r => r.event.cause === 'limit_crossed')!;
  const c = (await service.repo.snapshot()).changes.find(x => x.id === 'sample-change-C')!;
  const edit = async () => service.saveChange({
    issueKey: c.issueKey!, changeId: c.id, baselineId: c.baselineId, characteristicId: c.characteristicId,
    newValue: '15', startingValue: c.startingValue, answers: c.answers, submit: true,
    ledgerVersion: await service.repo.ledgerVersion(c.baselineId, c.characteristicId),
  });
  const answer = (r = review) => ({ eventId: r.event.id, expectedVersion: r.reviewVersion,
    result: 'reaffirmed' as const, reason: 'Display interval still supported.' });
  return { service, kv, review, limit, answer, edit, client };
}

it('records the trend total in minutes and retains the separate averaging trigger in seconds', async () => {
  const { service, edit, answer } = await setup();
  await edit();
  const g = (await service.home()).reopened[0];
  expect(g.event.totalAtOpen).toBe('+5');
  expect(g.unit).toBe('min');
  const result = await service.resolveReopen({ ...answer(g), result: 'replaced', newOutcome: 'more_evidence' });
  const { decisions } = await service.repo.snapshot();
  expect(decisions.find(d => d.id === result.replacementDecisionId)).toMatchObject({
    totalAtDecision: '+30', replacesDecisionId: g.event.decisionId, reliesOnCharacteristicIds: ['hr_avg_time'],
  });
  expect(decisions.find(d => d.id === g.event.decisionId)?.totalAtDecision).toBe('+30');
});

it('uses the new total for a same-characteristic limit replacement', async () => {
  const { service, limit, answer } = await setup();
  const r = await service.resolveReopen({ ...answer(limit), result: 'replaced', newOutcome: 'more_evidence' });
  expect((await service.repo.snapshot()).decisions.find(d => d.id === r.replacementDecisionId)?.totalAtDecision).toBe('+6');
});

it('rejects an old or missing form version and accepts the refreshed form', async () => {
  const { service, edit, answer, review } = await setup();
  await edit();
  const g = (await service.home()).reopened[0];
  expect(g.event.id).toBe(review.event.id);
  expect(g.reviewVersion).not.toBe(review.reviewVersion);
  await expect(service.resolveReopen(answer())).rejects.toMatchObject({ code: 'conflict' });
  await expect(service.resolveReopen({ ...answer(g), expectedVersion: '' })).rejects.toMatchObject({ code: 'conflict' });
  await service.resolveReopen(answer(g));
  expect((await service.home()).impact).toMatchObject({ open: 0, autoClosed: 2, reviewed: 1 });
});

it('allows just one simultaneous answer from independent service requests', async () => {
  const { service, client, answer, review } = await setup();
  const results = await Promise.allSettled([
    client().resolveReopen(answer()),
    client().resolveReopen({ ...answer(), result: 'replaced', newOutcome: 'more_evidence', reason: 'Additional testing required.' }),
  ]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: 'conflict' } });
  const s = await service.repo.snapshot();
  const event = s.reopens.find(e => e.id === review.event.id)!;
  expect(s.decisions.filter(d => d.replacesDecisionId === review.event.decisionId)).toHaveLength(event.result === 'replaced' ? 1 : 0);
  expect((await service.home()).impact.reviewed).toBe(1);
});

it('rejects an already resolved review even if a query returns an old snapshot', async () => {
  const { service, client, answer } = await setup();
  const stale = client();
  const snapshot = await stale.repo.snapshot();
  await service.resolveReopen(answer());
  vi.spyOn(stale.repo, 'snapshot').mockResolvedValue(snapshot);
  await expect(stale.resolveReopen(answer())).rejects.toMatchObject({ code: 'conflict' });
});

it('rejects a stale edit instead of overwriting a completed reaffirmation', async () => {
  const { service, edit, client, answer, review, kv } = await setup();
  const saved = await service.repo.snapshot();
  await client().resolveReopen(answer());
  vi.spyOn(service.repo, 'snapshot').mockResolvedValueOnce(saved);
  await expect(edit()).rejects.toMatchObject({ code: 'conflict' });
  expect(await kv.get(K.reopen(review.event.id))).toMatchObject({result: 'reaffirmed'});
});

it('releases the guard on transaction failure and permits retry', async () => {
  const { service, kv, answer } = await setup();
  vi.spyOn(kv, 'transact').mockRejectedValueOnce(new Error('Simulated failure'));
  await expect(service.resolveReopen(answer())).rejects.toThrow('Simulated failure');
  expect(await kv.list('review-guard:')).toHaveLength(0);
  expect((await service.home()).impact.open).toBe(3);
  await service.resolveReopen(answer());
  expect((await service.home()).impact.open).toBe(2);
});

it('enforces ten trimmed characters including the exact boundary', async () => {
  const { service, answer } = await setup();
  expect(MIN_REASON_LENGTH).toBe(10);
  for (const length of [0, 4, 5, 7, 9]) {
    await expect(service.resolveReopen({ ...answer(), reason: ' '+ 'a'.repeat(length)+' ' })).rejects.toThrow();
  }
  await service.resolveReopen({ ...answer(), reason: '1234567890' });
});
