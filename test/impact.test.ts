import { expect, it } from 'vitest';
import { reviewImpact } from '../src/core/impact';
import { MemoryKv } from '../src/storage/kv';
import { Repo } from '../src/storage/repo';
import { LastClearedService } from '../src/services/service';
import { FakeJira } from './fakes';
import { loadSample } from '../src/sample/sample';

async function fixture() {
  const jira = new FakeJira('admin');
  const s = new LastClearedService({repo:new Repo(new MemoryKv()), jira, actor:{accountId:'admin'}});
  await loadSample(s, 'DEV');
  return {jira,s,...await s.repo.snapshot()};
}

it('counts only distinct Jira issues with submitted changes', async () => {
  const {changes} = await fixture();
  const c = changes[0];
  const impact = reviewImpact([c,c,{...c,issueKey:'DEV-11',lifecycle:'draft'},
    {...c,issueKey:'DEV-12',lifecycle:'withdrawn'},{...c,issueKey:undefined}],[]);
  expect(impact.assessedIssues).toBe(1);
  expect(reviewImpact([],[])).toMatchObject({assessedIssues:0, reopened:0, sampleProject:''});
});

it('does not count restricted decisions or alter stored history', async () => {
  const {jira,s,changes,reopens} = await fixture();
  const before = await s.repo.snapshot();
  const key = changes.find(c => c.id===reopens[0].decisionChangeId)!.issueKey!;
  jira.hidden.add(key);
  expect((await s.home()).impact).toMatchObject({assessedIssues:5,reopened:2,open:2});
  expect((await s.home()).impact.closedKeys).toEqual([]);
  expect(await s.repo.snapshot()).toEqual(before);
});

it('counts events, including repeat reviews, without mixing automatic and human closures', async () => {
  const {changes,reopens} = await fixture();
  const e = reopens[0];
  expect(reviewImpact(changes,[e,{...e,id:'2',result:'closed_no_longer_applies'},
    {...e,id:'3',result:'replaced'},{...e,id:'4',result:'reaffirmed'}]))
    .toMatchObject({reopened:4,autoClosed:1,reviewed:2,open:1});
});

it('tracks the actual sample edit and reaffirmation across snapshots', async () => {
  const {s,changes} = await fixture();
  const c = changes.find(x=>x.id==='sample-change-C')!;
  expect((await s.home()).impact).toMatchObject({assessedIssues:6,reopened:3,open:3,autoClosed:0,reviewed:0});
  const ledgerVersion = await s.repo.ledgerVersion(c.baselineId,c.characteristicId);
  await s.saveChange({issueKey:c.issueKey!,changeId:c.id,baselineId:c.baselineId,characteristicId:c.characteristicId,
    newValue:'15',startingValue:c.startingValue,ledgerVersion,answers:c.answers,submit:true});
  const h = await s.home();
  expect(h.impact).toMatchObject({reopened:3,open:1,autoClosed:2,reviewed:0});
  await s.resolveReopen({eventId:h.reopened[0].event.id,expectedVersion:h.reopened[0].reviewVersion,result:'reaffirmed',reason:'Display interval unchanged.'});
  const impact = (await s.home()).impact;
  expect(impact).toMatchObject({reopened:3,open:0,autoClosed:2,reviewed:1});
  expect(impact.closedKeys).toHaveLength(2);
  expect(impact.reaffirmedKeys).toHaveLength(1);
  (s.jira as FakeJira).hidden.add(impact.reaffirmedKeys[0]);
  expect((await s.home()).impact.reaffirmedKeys).toEqual([]);
});
