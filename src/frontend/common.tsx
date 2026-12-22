// Parts shared by the issue panel and the global page.
import React, { useState } from 'react';
import {
  Box,
  Button,
  CheckboxGroup,
  ErrorMessage,
  Heading,
  Inline,
  Label,
  Lozenge,
  RadioGroup,
  Select,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  TextArea,
  xcss,
} from '@forge/react';
import { MIN_REASON_LENGTH } from '../core/decisions';
import { invoke } from '@forge/bridge';
import {
  limitSummary,
  mainReason,
  nextStep,
  OUTCOME_TEXT,
  REOPEN_CAUSE_TEXT,
  SAMPLE_BADGE,
  sortedReasons,
  STATE_APPEARANCE,
  STATE_LABEL,
  withUnit,
} from '../ui/text';

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export async function call<T = any>(name: string, payload: Record<string, unknown> = {}): Promise<Result<T>> {
  try {
    return (await invoke(name, payload)) as Result<T>;
  } catch {
    return { ok: false, error: 'Could not reach LastCleared. Check your connection and try again.', code: 'network' };
  }
}

export const cardStyle = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

export const numberStyle = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderRadius: 'border.radius',
  padding: 'space.150',
  minWidth: '140px',
});

export function StateLozenge({ state }: { state: keyof typeof STATE_LABEL }) {
  return (
    <Lozenge appearance={STATE_APPEARANCE[state]} isBold>
      {STATE_LABEL[state]}
    </Lozenge>
  );
}

export function SampleBadge({ show }: { show?: boolean }) {
  if (!show) return null;
  return <Lozenge appearance="new">{SAMPLE_BADGE}</Lozenge>;
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <SectionMessage appearance="error" title="Something needs attention">
      <Stack space="space.100">
        <Text>{error}</Text>
        {onRetry ? (
          <Inline>
            <Button onClick={onRetry}>Try again</Button>
          </Inline>
        ) : null}
      </Stack>
    </SectionMessage>
  );
}

export function BigNumber({ label, value, unit, note }: { label: string; value: string | null; unit?: string; note?: string }) {
  return (
    <Box xcss={numberStyle}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Heading as="span" size="xlarge">
          {withUnit(value, unit)}
        </Heading>
        {note ? (
          <Text size="small" color="color.text.subtle">
            {note}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

/** Cleared value, limits and the new value on one line, in words (never colour alone). */
export function LimitLine({ a, unit, limits }: { a: any; unit?: string; limits: any }) {
  if (a.kind !== 'number') {
    return (
      <Text>
        Cleared: {withUnit(a.clearedValue, unit)} · New: {withUnit(a.newValue, unit)} · Text and yes/no values go to a person.
      </Text>
    );
  }
  const up = limits?.maxIncrease ? `+${limits.maxIncrease}` : 'none set';
  const down = limits?.maxDecrease ? `-${limits.maxDecrease}` : 'none set';
  const summary = limitSummary(a.reasonCodes || [], a.total);
  return (
    <Stack space="space.050">
      <Text>
        Cleared {withUnit(a.clearedValue, unit)} → now {withUnit(a.currentValue, unit)} → this change makes it{' '}
        {withUnit(a.newValue, unit)}
      </Text>
      <Text size="small" color="color.text.subtle">
        Company limit: {up} / {down}
        {unit ? ` ${unit}` : ''} from the cleared value. {summary}
        {limits?.reason ? ` Limit reason: ${limits.reason}` : ''}
      </Text>
    </Stack>
  );
}

export function Assessment({ view }: { view: any }) {
  const a = view.assessment;
  const reasons = sortedReasons(a.reasonCodes || []);
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <StateLozenge state={a.state} />
        <Text weight="semibold">
          {view.characteristicName} · {view.deviceName}
        </Text>
        <SampleBadge show={view.change?.isSample} />
      </Inline>
      <Text>{mainReason(a.reasonCodes || [])}</Text>
      {view.change?.startingValue != null && view.change?.newValue != null ?
        <Text weight="semibold">{withUnit(view.change.startingValue,view.unit)} → {withUnit(view.change.newValue,view.unit)}</Text> : null}
      {a.kind === 'number' && a.thisChange != null && a.total != null ? (
        <Inline space="space.200" shouldWrap>
          <BigNumber label="This change" value={a.thisChange} unit={view.unit} />
          <BigNumber label={view.change?.lifecycle==='draft'?'Proposed total':'Total since clearance'} value={a.total} unit={view.unit} note={`${(a.changesIncluded || []).filter((id: string) => id !== view.change?.id).length} earlier counted changes · ${view.change?.lifecycle === "draft" ? "Draft excluded from ledger" : "Includes this change"}`} />
        </Inline>
      ) : null}
      <LimitLine a={a} unit={view.unit} limits={view.limits} />
      <SectionMessage appearance="information" title="Next step">
        <Text>{nextStep(a.state, a.reasonCodes || [])}</Text>
      </SectionMessage>
      {reasons.length > 1 ? (
        <Stack space="space.050">
          <Text weight="semibold">All reasons</Text>
          {reasons.map((r) => (
            <Text key={r}>• {r}</Text>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

export function ReopenCard({ item, canResolve, onDone }: { item: any; canResolve: boolean; onDone: () => void }) {
  return <ReviewForm key={item.reviewVersion} item={item} canResolve={canResolve} onDone={onDone} />;
}

function ReviewForm({ item, canResolve, onDone }: { item: any; canResolve: boolean; onDone: () => void }) {
  const [mode, setMode] = useState<'none' | 'reaffirmed' | 'replaced'>('none');
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<string>('more_evidence');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const e = item.event;

  function resetDraft() {
    setMode('none');
    setReason('');
    setOutcome('more_evidence');
    setError('');
  }

  async function submit() {
    setBusy(true);
    setError('');
    const r = await call('resolveReopen', { eventId: e.id, expectedVersion: item.reviewVersion, result: mode, reason, newOutcome: mode === 'replaced' ? outcome : undefined });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    resetDraft();
    onDone();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={item.isOpen ? 'moved' : e.result === 'closed_no_longer_applies' ? 'default' : 'success'} isBold>
            {item.isOpen ? 'Needs another look' : e.result === 'reaffirmed' ? 'Reaffirmed' : e.result === 'replaced' ? 'Replaced' : 'Closed'}
          </Lozenge>
          <Text weight="semibold">
            {item.decisionIssueKey ?? 'Past change'} · {item.characteristicName ?? ''}
          </Text>
          <Text size="small" color="color.text.subtle">
            {REOPEN_CAUSE_TEXT[e.cause as keyof typeof REOPEN_CAUSE_TEXT]}
          </Text>
          <SampleBadge show={item.isSample} />
        </Inline>
        {item.decision ? (
          <Text>
            Earlier decision: {OUTCOME_TEXT[item.decision.outcome as keyof typeof OUTCOME_TEXT]} — “{item.decision.reason}”
            {item.decision.totalAtDecision ? ` (total then: ${withUnit(item.decision.totalAtDecision, item.unit)})` : ''}
          </Text>
        ) : null}
        <Text>
          What is different now: {item.whatChanged}
          {item.causedByIssueKey ? ` Caused by ${item.causedByIssueKey}.` : ''}
        </Text>
        {!item.isOpen && e.resultReason ? (
          <Text size="small" color="color.text.subtle">
            Result reason: {e.resultReason}
          </Text>
        ) : null}
        {item.isOpen && canResolve && mode === 'none' ? (
          <Inline space="space.100">
            <Button onClick={() => setMode('reaffirmed')}>Reaffirm</Button>
            <Button onClick={() => setMode('replaced')}>Replace</Button>
          </Inline>
        ) : null}
        {item.isOpen && !canResolve ? (
          <Text size="small" color="color.text.subtle">
            A named reviewer must reaffirm or replace this decision.
          </Text>
        ) : null}
        {mode !== 'none' ? (
          <Stack space="space.100">
            {mode === 'replaced' ? (
              <Stack space="space.050">
                <Label labelFor={`outcome-${e.id}`}>New decision</Label>
                <RadioGroup
                  name={`outcome-${e.id}`}
                  value={outcome}
                  onChange={(ev: any) => setOutcome(ev.target.value)}
                  options={Object.entries(OUTCOME_TEXT).map(([value, label]) => ({ value, label }))}
                />
              </Stack>
            ) : null}
            <Label labelFor={`reason-${e.id}`}>
              Reason for {mode === 'reaffirmed' ? 'reaffirming' : 'replacing'} (at least {MIN_REASON_LENGTH} characters)
            </Label>
            <TextArea id={`reason-${e.id}`} value={reason} onChange={(ev: any) => setReason(ev.target.value)} />
            {error ? <ErrorMessage>{error}</ErrorMessage> : null}
            <Inline space="space.100">
              <Button appearance="primary" isDisabled={busy || reason.trim().length < MIN_REASON_LENGTH} onClick={submit}>
                {mode === 'reaffirmed' ? 'Record reaffirmation' : 'Record replacement'}
              </Button>
              <Button appearance="subtle" isDisabled={busy} onClick={resetDraft}>
                Cancel
              </Button>
            </Inline>
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}

export function DecisionForm({ view, characteristics, onDone, onCancel }: { view: any; characteristics: any[]; onDone: () => void; onCancel: () => void }) {
  const [outcome, setOutcome] = useState('document_to_file');
  const [reason, setReason] = useState('');
  const [relies, setRelies] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const others = (characteristics || []).filter((c) => c.id !== view.change.characteristicId);

  async function submit() {
    setBusy(true);
    setError('');
    const r = await call('recordDecision', { changeId: view.change.id, outcome, reason, reliesOnCharacteristicIds: relies });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Heading as="h3" size="small">
          Record a decision
        </Heading>
        <Text size="small" color="color.text.subtle">
          Your name and reason will be recorded. Earlier decisions stay in the history.
        </Text>
        <Label labelFor="decision-outcome">Outcome</Label>
        <RadioGroup
          name="decision-outcome"
          value={outcome}
          onChange={(ev: any) => setOutcome(ev.target.value)}
          options={Object.entries(OUTCOME_TEXT).map(([value, label]) => ({ value, label }))}
        />
        <Label labelFor="decision-reason">Reason for this decision</Label>
        <Text size="small" color="color.text.subtle">Explain the evidence and assumptions you relied on. Use at least 10 characters.</Text>
        <TextArea id="decision-reason" value={reason} onChange={(ev: any) => setReason(ev.target.value)} />
        {others.length ? (
          <Stack space="space.050">
            <Text weight="semibold">Does your reasoning rely on any other characteristic?</Text>
            <Text size="small" color="color.text.subtle">
              If one of these changes later, this decision will be reopened for another look.
            </Text>
            <CheckboxGroup
              name="relies"
              value={relies}
              onChange={(v: string[]) => setRelies(v || [])}
              options={others.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Stack>
        ) : null}
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={submit}>
            Record decision
          </Button>
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}

export function DecisionHistory({ decisions }: { decisions: any[] }) {
  if (!(decisions || []).length) return null;
  return (
    <Stack space="space.050">
      <Text weight="semibold">Decision history</Text>
      {[...decisions].reverse().map((d) => (
        <Text key={d.id} size="small">
          {d.decidedAt.slice(0, 10)} · {OUTCOME_TEXT[d.outcome as keyof typeof OUTCOME_TEXT]} · revision {d.changeRevision}
          {d.replacesDecisionId ? ' · replaces an earlier decision' : ''} — “{d.reason}”
        </Text>
      ))}
    </Stack>
  );
}


const sections = [
  ['Change review', 'Compare a proposal with the cleared device and follow the decisions it affects.'],
  ['Device baselines', 'Compare the cleared version with the latest counted values and company limits.'],
  ['Change ledger', 'Trace each counted change from clearance. Proposals appear separately.'],
  ['Earlier decisions', 'Review the original reasoning before reaffirming or replacing a decision.'],
  ['Release readiness', 'Check each issue and the combined effect of the release.'],
  ['Missed work', 'Find linked issues and development activity that still need assessment.'],
  ['Reports & evidence', 'Prepare a draft for review, check linked records or export the ledger.'],
  ['Workspace settings', 'Check connections, reviewer access and monitoring coverage.'],
  ['Walkthrough', 'Follow one change from the cleared baseline to a human decision.'],
];
export function PageIntro({index, sample, refresh}:{index:number;sample:boolean;refresh:()=>void}) {
  return <Inline space="space.150" alignBlock="center" shouldWrap spread="space-between">
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading as="h2" size="large">{sections[index][0]}</Heading>
        <SampleBadge show={sample}/>
      </Inline>
      <Text color="color.text.subtle">{sections[index][1]}</Text>
    </Stack>
    <Button onClick={refresh}>Refresh</Button>
  </Inline>;
}
export function Measures({items}:{items:[string,string|number][]}) {
  return <Inline space="space.150" shouldWrap>
    {items.map(([label,value])=><Box key={label} xcss={numberStyle}>
      <Stack space="space.050"><Text color="color.text.subtle" size="small">{label}</Text>
      <Heading as="span" size="large">{String(value)}</Heading></Stack>
    </Box>)}
  </Inline>;
}


// Keep the identifying part first. Full selections stay readable in narrow issue panels.
type Choice = { label: string; value: string };
export function ChoiceField({inputId,options,value,onChange,isDisabled,placeholder}:{
  inputId:string; options:Choice[]; value?:Choice; onChange:(choice:Choice)=>void; isDisabled?:boolean;placeholder?:string;
}) {
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const matches=options.filter(o=>o.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  if (isDisabled && value) return <Text weight="semibold">{value.label}</Text>;
  if (!options.some(o=>o.label.length>24)) return (
    <Select inputId={inputId} options={options} value={value??null} placeholder={placeholder||'Choose an option'}
      isDisabled={isDisabled} onChange={(o:any)=>{if(o)onChange(o)}}/>
  );
  return <Stack space="space.100">
    <Inline space="space.100" shouldWrap alignBlock="center">
      <Text weight="semibold">{value?.label??placeholder??'No selection yet'}</Text>
      <Button isDisabled={isDisabled} onClick={()=>{setQuery('');setOpen(!open)}}>{open?'Close choices':value?'Change selection':'Choose'}</Button>
    </Inline>
    {open&&!isDisabled?<Box xcss={cardStyle}><Stack space="space.100">
      <Label labelFor={inputId}>Filter choices</Label>
      <Textfield id={inputId} value={query} onChange={(e:any)=>setQuery(e.target.value)}/>
      {!matches.length?<Text>No matches. Try a shorter name.</Text>:null}
      {matches.length>20?<Text>Showing 20 of {matches.length}. Use the filter to narrow the list.</Text>:null}
      {matches.length?<RadioGroup name={inputId+'-choices'} options={matches.slice(0,20)} value={value?.value}
        onChange={(e:any)=>{const option=matches.find(o=>o.value===e.target.value);if(option){onChange(option);setOpen(false);setQuery('')}}}/>:null}
    </Stack></Box>:null}
  </Stack>;
}
