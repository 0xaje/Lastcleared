import React, { useState } from 'react';
import { Box, Button, Heading, Inline, Label, Lozenge, Stack, Text, Textfield } from '@forge/react';
import type { reviewImpact } from '../core/impact';
import { call, cardStyle, Measures } from './common';

type Impact = ReturnType<typeof reviewImpact> & { checkedAt: string };
type Links = { items: {key:string}[]; overall:string; checkedIssues:number; totalIssues:number; pages:number;
  reports:{teamworkGraph:string; jiraLinks:string}[] };
type Release = { checkedAt:string; issues:{issueKey:string;ready:boolean}[]; blockers:unknown[] };
const count = (n:number,word:string) => n+' '+word+(n===1?'':'s');
const stamp = (date:string) => date.slice(0,16).replace('T',' ') + ' UTC';

export function ImpactCard({stats,goTo}:{stats:Impact;goTo:(n:number)=>void}) {
  const [project,setProject] = useState(stats.sampleProject);
  const [label,setLabel] = useState(project ? 'lastcleared-sample' : '');
  const [editing,setEditing] = useState(!project);
  const [busy,setBusy] = useState(false);
  const [links,setLinks] = useState<Links>();
  const [release,setRelease] = useState<Release>();
  const [errors,setErrors] = useState<string[]>([]);
  const [time,setTime] = useState('');
  function clear() {
    setLinks(undefined);
    setRelease(undefined);
    setErrors([]);
  }
  async function check() {
    clear();
    setBusy(true);
    setTime(stamp(new Date().toISOString()));
    const [m,r] = await Promise.all([
      call<Links>('missedWork',{page:1}),
      call<Release>('releaseCheck',{projectKey:project.trim(),label:label.trim()}),
    ]);
    if (m.ok) setLinks(m.data);
    if (r.ok) setRelease(r.data);
    setErrors([m.ok ? '' : 'Linked work — '+m.error,r.ok ? '' : 'Release — '+r.error].filter(Boolean));
    setBusy(false);
  }
  const partial = links?.reports.some(r => [r.teamworkGraph,r.jiraLinks].includes('could_not_check'));
  const blocked = release?.issues.filter(i => !i.ready).map(i => i.issueKey) ?? [];
  return <Box xcss={cardStyle}><Stack space="space.150">
    <Inline spread="space-between" shouldWrap alignBlock="center">
      <Heading as="h3" size="medium">Review impact</Heading>
      <Button appearance="subtle" onClick={()=>goTo(3)}>View reviews</Button>
    </Inline>
    <Text size="small" color="color.text.subtle">All visible devices · History through {stamp(stats.checkedAt)} · Each reopening counts once.</Text>
    <Measures items={[[ 'Assessed Jira issues',stats.assessedIssues],['Reviews opened',stats.reopened],
      ['Closed automatically',stats.autoClosed],['Reviewed by a person',stats.reviewed],['Still open',stats.open]]}/>
    <Text size="small">Each Jira issue with a submitted change counts once. Drafts and withdrawals are excluded.</Text>
    {stats.closedKeys.length+stats.reaffirmedKeys.length+stats.replacedKeys.length>0 ?
      <Inline space="space.150" shouldWrap alignBlock="center">
        <Text weight="semibold">Review examples</Text>
        {stats.closedKeys.length ? <Text>{'Auto-closed · '+stats.closedKeys.join(', ')}</Text> : null}
        {stats.reaffirmedKeys.length ? <Text>{'Reaffirmed · '+stats.reaffirmedKeys.join(', ')}</Text> : null}
        {stats.replacedKeys.length ? <Text>{'Replaced · '+stats.replacedKeys.join(', ')}</Text> : null}
      </Inline> : null}
    {editing ? <Stack space="space.050">
      <Label labelFor="impact-project">Release project key</Label>
      <Textfield id="impact-project" value={project} isDisabled={busy} onChange={(e:any)=>{clear(); setProject(e.target.value.toUpperCase());}}/>
      <Label labelFor="impact-label">Jira release label</Label>
      <Textfield id="impact-label" value={label} isDisabled={busy} onChange={(e:any)=>{clear(); setLabel(e.target.value);}}/>
    </Stack> : <Inline alignBlock="center" space="space.100" shouldWrap>
      <Text>Release · {project} / {label}</Text>
      <Button isDisabled={busy} appearance="subtle" onClick={()=>{clear();setEditing(true);}}>Change scope</Button>
    </Inline>}
    <Inline alignBlock="center" space="space.150" shouldWrap>
      <Button appearance="primary" isDisabled={busy || !project.trim() || !label.trim()} onClick={check}>{busy?'Checking Jira…':'Check linked work and release'}</Button>
      <Text size="small">Linked work covers all visible devices, independent of the release label.</Text>
    </Inline>
    {errors.map(e=><Text key={e} color="color.text.danger">{e}</Text>)}
    <Inline space="space.200" shouldWrap>
    {links ? <Box xcss={cardStyle}><Stack space="space.050">
      <Inline alignBlock="center" space="space.100" shouldWrap>
        <Lozenge appearance={links.overall==='could_not_check'?'moved':links.items.length?'inprogress':'default'}>
          {links.overall==='could_not_check'?'Linked work unavailable':count(links.items.length,'unassessed linked issue')+' found'}
        </Lozenge>
        <Text>{links.items.slice(0,6).map(i=>i.key).join(', ')}{links.items.length>6?' …':''}</Text>
        <Button appearance="subtle" onClick={()=>goTo(5)}>Open Missed work</Button>
      </Inline>
      <Text size="small">{time} · {links.checkedIssues} of {count(links.totalIssues,'source issue')} · Page 1 of {links.pages}. {partial?'Some sources unavailable. ':''}Permissions may hide other links.</Text>
    </Stack></Box> : null}
    {release ? <Box xcss={cardStyle}><Stack space="space.050">
      <Inline alignBlock="center" space="space.100" shouldWrap>
        <Lozenge appearance={!release.issues.length?'default':release.blockers.length?'removed':'success'}>
          {release.issues.length ? count(release.blockers.length,'release blocker') : 'No visible issues'}
        </Lozenge>
        {blocked.length ? <Text>{blocked.slice(0,6).join(', ')}{blocked.length>6?' …':''}</Text> : null}
        <Button appearance="subtle" onClick={()=>goTo(4)}>Open Releases</Button>
      </Inline>
      <Text size="small">{stamp(release.checkedAt)} · {count(release.issues.length,'visible issue')} · {count(blocked.length,'blocked issue')}. Combined checks can add blockers.</Text>
    </Stack></Box> : null}
    </Inline>
  </Stack></Box>;
}
