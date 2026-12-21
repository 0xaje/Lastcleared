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
  SectionMessage,
  Stack,
  Text,
  TextArea,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import {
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
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

export const numberStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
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
  const over = (a.reasonCodes || []).includes('OVER_LIMIT');
  return (
    <Stack space="space.050">
      <Text>
        Cleared {withUnit(a.clearedValue, unit)} → now {withUnit(a.currentValue, unit)} → this change makes it{' '}
        {withUnit(a.newValue, unit)}
      </Text>
      <Text size="small" color="color.text.subtle">
        Company limit: {up} / {down}
        {unit ? ` ${unit}` : ''} from the cleared value. {over ? '⚠ Over the limit.' : 'Within the limit.'}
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
      {a.kind === 'number' ? (
        <Inline space="space.200" shouldWrap>
          <BigNumber label="This change" value={a.thisChange} unit={view.unit} />
          <BigNumber label="Total since clearance" value={a.total} unit={view.unit} note={`Earlier counted changes: ${(a.changesIncluded || []).filter((id: string) => id !== view.change?.id).length}, plus this one`} />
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
  const [mode, setMode] = useState<'none' | 'reaffirmed' | 'replaced'>('none');
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<string>('more_evidence');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const e = item.event;

  async function submit() {
    setBusy(true);
    setError('');
    const r = await call('resolveReopen', { eventId: e.id, result: mode, reason, newOutcome: mode === 'replaced' ? outcome : undefined });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setMode('none');
    setReason('');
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
              Reason for {mode === 'reaffirmed' ? 'reaffirming' : 'replacing'} (required)
            </Label>
            <TextArea id={`reason-${e.id}`} value={reason} onChange={(ev: any) => setReason(ev.target.value)} />
            {error ? <ErrorMessage>{error}</ErrorMessage> : null}
            <Inline space="space.100">
              <Button appearance="primary" isDisabled={busy} onClick={submit}>
                {mode === 'reaffirmed' ? 'Record reaffirmation' : 'Record replacement'}
              </Button>
              <Button appearance="subtle" onClick={() => setMode('none')}>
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
          This is a recorded decision by a named reviewer. LastCleared does the arithmetic; you decide. Decisions are added, never overwritten.
        </Text>
        <Label labelFor="decision-outcome">Outcome</Label>
        <RadioGroup
          name="decision-outcome"
          value={outcome}
          onChange={(ev: any) => setOutcome(ev.target.value)}
          options={Object.entries(OUTCOME_TEXT).map(([value, label]) => ({ value, label }))}
        />
        <Label labelFor="decision-reason">Reason (required, at least 10 characters)</Label>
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
