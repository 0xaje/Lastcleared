// Jira issue panel: record a change, see this change and the total since clearance,
// answer the FDA question check, deal with reopened decisions and record a decision.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ErrorMessage,
  Heading,
  Inline,
  Label,
  Link,
  RadioGroup,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { evaluateQuestions, describeQuestionStatus } from '../core/questions';
import { NO_PATIENT_DATA, withUnit } from '../ui/text';
import { Assessment, call, cardStyle, DecisionForm, DecisionHistory, ErrorBox, ReopenCard } from './common';

type Answer = { questionId: string; answer: 'yes' | 'no' | 'not_sure'; reason: string };

const ANSWER_OPTIONS = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
  { value: 'not_sure', label: 'Not sure' },
];

function parseEvidence(text: string) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      if (/^[A-Z][A-Z0-9_]+-\d+$/.test(line)) return { type: 'jira', reference: line, label: line };
      if (/\/wiki\//.test(line)) return { type: 'confluence', reference: line, label: line };
      return { type: 'url', reference: line, label: line };
    });
}

function QuestionCheck({ questions, answers, setAnswers }: { questions: any; answers: Answer[]; setAnswers: (a: Answer[]) => void }) {
  const result = evaluateQuestions(answers, questions.version);
  const all = [...questions.flow, ...questions.other];
  const visible = all.filter((q: any) => result.path.includes(q.id));
  const get = (id: string) => answers.find((a) => a.questionId === id);
  const set = (id: string, patch: Partial<Answer>) => {
    const cur = get(id) ?? { questionId: id, answer: 'no' as const, reason: '' };
    setAnswers([...answers.filter((a) => a.questionId !== id), { ...cur, ...patch }]);
  };
  return (
    <Stack space="space.150">
      <Heading as="h3" size="small">
        FDA question check
      </Heading>
      <Text size="small" color="color.text.subtle">
        Based on FDA's 2017 guidance on software changes, in our own words.{' '}
        <Link href={questions.sourceUrl} openNewTab>
          Read the source
        </Link>
        . Results only point toward an outcome. Every answer needs a short reason. “Not sure” is always allowed and holds the change.
      </Text>
      {visible.map((q: any) => {
        const a = get(q.id);
        return (
          <Box key={q.id} xcss={cardStyle}>
            <Stack space="space.075">
              <Text weight="semibold">
                {q.step === 'Other' ? 'Other factor' : `Step ${q.step}`}: {q.text}
              </Text>
              {q.help ? (
                <Text size="small" color="color.text.subtle">
                  {q.help}
                </Text>
              ) : null}
              <RadioGroup
                name={`q-${q.id}`}
                value={a?.answer}
                onChange={(ev: any) => set(q.id, { answer: ev.target.value })}
                options={ANSWER_OPTIONS}
              />
              <Label labelFor={`r-${q.id}`}>Reason</Label>
              <Textfield id={`r-${q.id}`} value={a?.reason ?? ''} onChange={(ev: any) => set(q.id, { reason: ev.target.value })} />
            </Stack>
          </Box>
        );
      })}
      <SectionMessage appearance={result.holds ? 'warning' : 'information'} title="Where the answers point">
        <Text>{describeQuestionStatus(result.status)}</Text>
      </SectionMessage>
      {(questions.notices || []).map((n: string) => (
        <Text key={n} size="small" color="color.text.subtle">
          • {n}
        </Text>
      ))}
    </Stack>
  );
}

function ChangeForm({ data, editing, onDone, onCancel }: { data: any; editing?: any; onDone: () => void; onCancel: () => void }) {
  const options = (data.devices || []).flatMap((d: any) =>
    (d.characteristics || []).map((c: any) => ({
      label: `${d.deviceName} — ${c.name}${c.unit ? ` (${c.unit})` : ''}`,
      value: `${d.baselineId}|${c.id}`,
    })),
  );
  const initial = editing ? `${editing.change.baselineId}|${editing.change.characteristicId}` : options[0]?.value;
  const [selected, setSelected] = useState<string | undefined>(initial);
  const [newValue, setNewValue] = useState<string>(editing?.change.newValue ?? '');
  const [answers, setAnswers] = useState<Answer[]>(editing?.change.answers ?? []);
  const [evidence, setEvidence] = useState<string>((editing?.change.evidence || []).map((e: any) => e.reference).join('\n'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [baselineId, characteristicId] = (selected ?? '|').split('|');
  const device = (data.devices || []).find((d: any) => d.baselineId === baselineId);
  const characteristic = device?.characteristics.find((c: any) => c.id === characteristicId);
  // An edit starts from the value it started from; a new change starts from the current value.
  const startingValue = editing && editing.change.characteristicId === characteristicId ? editing.change.startingValue : characteristic?.currentValue;

  async function save(submit: boolean) {
    setBusy(true);
    setError('');
    const r = await call('saveChange', {
      changeId: editing?.change.id,
      baselineId,
      characteristicId,
      newValue,
      startingValue,
      ledgerVersion: characteristic?.ledgerVersion ?? 0,
      answers,
      evidence: parseEvidence(evidence),
      submit,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Heading as="h3" size="small">
          {editing ? 'Edit this change' : 'Record a device change'}
        </Heading>
        {editing && editing.change.lifecycle === 'submitted' ? (
          <SectionMessage appearance="warning" title="Editing holds the change again">
            <Text>Saving an edit creates a new revision. Any decision on the old revision becomes out of date.</Text>
          </SectionMessage>
        ) : null}
        <Label labelFor="characteristic">What changes</Label>
        <Select
          inputId="characteristic"
          options={options}
          value={options.find((o: any) => o.value === selected)}
          onChange={(o: any) => setSelected(o?.value)}
          isDisabled={Boolean(editing)}
        />
        {characteristic ? (
          <Text size="small" color="color.text.subtle">
            Cleared value {withUnit(characteristic.clearedValue, characteristic.unit)}. Current value {withUnit(startingValue, characteristic.unit)}. Total so far{' '}
            {withUnit(characteristic.total, characteristic.unit)}.
          </Text>
        ) : null}
        <Label labelFor="new-value">New value{characteristic?.unit ? ` (${characteristic.unit})` : ''}</Label>
        <Textfield id="new-value" value={newValue} onChange={(ev: any) => setNewValue(ev.target.value)} />
        <QuestionCheck questions={data.questions} answers={answers} setAnswers={setAnswers} />
        <Label labelFor="evidence">Evidence (one per line: a Jira key, a Confluence page link or an https link)</Label>
        <TextArea id="evidence" value={evidence} onChange={(ev: any) => setEvidence(ev.target.value)} />
        <Text size="small" color="color.text.subtle">
          {NO_PATIENT_DATA}
        </Text>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" isDisabled={busy || !newValue} onClick={() => save(true)}>
            Submit for assessment
          </Button>
          <Button isDisabled={busy || !newValue} onClick={() => save(false)}>
            Save as draft
          </Button>
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}

function ChangeCard({ view, data, onChanged }: { view: any; data: any; onChanged: () => void }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'decide' | 'withdraw'>('view');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const a = view.assessment;
  const device = (data.devices || []).find((d: any) => d.baselineId === view.change.baselineId) ?? (data.devices || []).find((d: any) => d.deviceName === view.deviceName);
  const decidable = ['ready_for_decision', 'held', 'more_evidence', 'out_of_date', 'new_510k_likely'].includes(a.state) && view.change.lifecycle === 'submitted';
  const caused = (view.reopensCaused || []).filter((r: any) => r.isOpen || r.event.result);
  const onThis = view.reopensOnThis || [];

  if (mode === 'edit') return <ChangeForm data={data} editing={view} onDone={() => { setMode('view'); onChanged(); }} onCancel={() => setMode('view')} />;

  async function withdraw() {
    setError('');
    const r = await call('withdrawChange', { changeId: view.change.id, reason });
    if (!r.ok) return setError(r.error);
    setMode('view');
    onChanged();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Assessment view={view} />
        {caused.length ? (
          <Stack space="space.100">
            <Heading as="h3" size="small">
              Earlier decisions this change reopened ({caused.filter((r: any) => r.isOpen).length} still need another look)
            </Heading>
            {caused.map((r: any) => (
              <ReopenCard key={r.event.id} item={r} canResolve={data.isReviewer} onDone={onChanged} />
            ))}
          </Stack>
        ) : null}
        {onThis.filter((r: any) => r.isOpen).length ? (
          <Stack space="space.100">
            <Heading as="h3" size="small">
              This decision was reopened
            </Heading>
            {onThis.filter((r: any) => r.isOpen).map((r: any) => (
              <ReopenCard key={r.event.id} item={r} canResolve={data.isReviewer} onDone={onChanged} />
            ))}
          </Stack>
        ) : null}
        <DecisionHistory decisions={view.decisions} />
        {mode === 'decide' ? (
          <DecisionForm view={view} characteristics={device?.characteristics ?? []} onDone={() => { setMode('view'); onChanged(); }} onCancel={() => setMode('view')} />
        ) : null}
        {mode === 'withdraw' ? (
          <Stack space="space.100">
            <Label labelFor="withdraw-reason">Why will this change not go ahead? (required)</Label>
            <TextArea id="withdraw-reason" value={reason} onChange={(ev: any) => setReason(ev.target.value)} />
            {error ? <ErrorMessage>{error}</ErrorMessage> : null}
            <Inline space="space.100">
              <Button appearance="warning" onClick={withdraw}>
                Withdraw change
              </Button>
              <Button appearance="subtle" onClick={() => setMode('view')}>
                Cancel
              </Button>
            </Inline>
          </Stack>
        ) : null}
        {mode === 'view' && a.state !== 'withdrawn' ? (
          <Inline space="space.100" shouldWrap>
            {decidable && data.isReviewer ? (
              <Button appearance="primary" onClick={() => setMode('decide')}>
                Record decision
              </Button>
            ) : null}
            {data.canEdit && !view.change.isPastChange ? <Button onClick={() => setMode('edit')}>Edit change</Button> : null}
            {data.canEdit && !view.change.isPastChange && a.state !== 'documented_to_file' ? (
              <Button appearance="subtle" onClick={() => setMode('withdraw')}>
                Withdraw
              </Button>
            ) : null}
            {decidable && !data.isReviewer ? (
              <Text size="small" color="color.text.subtle">
                {data.reviewersConfigured ? 'Only named reviewers can record decisions.' : 'No reviewers are named yet, so Jira admins act as reviewers.'}
              </Text>
            ) : null}
          </Inline>
        ) : null}
      </Stack>
    </Box>
  );
}

function NotDeviceChange({ data, onChanged }: { data: any; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (data.notDevice) {
    return (
      <SectionMessage appearance="success" title="Recorded as not a device change">
        <Stack space="space.100">
          <Text>
            {data.notDevice.recordedAt.slice(0, 10)}: “{data.notDevice.reason}”
          </Text>
          {data.canEdit ? (
            <Inline>
              <Button
                appearance="subtle"
                onClick={async () => {
                  const r = await call('clearNotDeviceChange');
                  if (r.ok) onChanged();
                }}
              >
                Undo
              </Button>
            </Inline>
          ) : null}
        </Stack>
      </SectionMessage>
    );
  }
  if (!data.canEdit) return null;
  if (!open) {
    return (
      <Inline>
        <Button appearance="subtle" onClick={() => setOpen(true)}>
          This issue does not change the device
        </Button>
      </Inline>
    );
  }
  return (
    <Stack space="space.100">
      <Label labelFor="nd-reason">Why does this issue not change the device? (required)</Label>
      <TextArea id="nd-reason" value={reason} onChange={(ev: any) => setReason(ev.target.value)} />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <Inline space="space.100">
        <Button
          appearance="primary"
          onClick={async () => {
            const r = await call('notDeviceChange', { reason });
            if (!r.ok) return setError(r.error);
            setOpen(false);
            onChanged();
          }}
        >
          Record
        </Button>
        <Button appearance="subtle" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </Inline>
    </Stack>
  );
}

function App() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const r = await call('issueView');
    setLoading(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError('');
    setData(r.data);
  }

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner label="Loading LastCleared" />
        <Text>Loading changes since clearance…</Text>
      </Inline>
    );
  }
  if (error && !data) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return null;

  const active = (data.changes || []).filter((v: any) => v.change.lifecycle !== 'withdrawn');
  const withdrawn = (data.changes || []).filter((v: any) => v.change.lifecycle === 'withdrawn');

  if (!(data.devices || []).length) {
    return (
      <SectionMessage appearance="information" title="No cleared device yet">
        <Text>
          LastCleared adds up every change since the FDA last cleared a device. A reviewer first records the cleared baseline. Open LastCleared from the Apps menu
          to add a device or load fictional sample data.
        </Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      {error ? <ErrorBox error={error} onRetry={load} /> : null}
      {active.map((v: any) => (
        <ChangeCard key={v.change.id} view={v} data={data} onChanged={load} />
      ))}
      {!active.length && !adding && !data.notDevice ? (
        <Text>No device change is recorded on this issue. If it changes the device software, record what changes so it counts in the total since clearance.</Text>
      ) : null}
      {adding ? (
        <ChangeForm data={data} onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />
      ) : data.canEdit && !data.notDevice ? (
        <Inline space="space.100">
          <Button appearance={active.length ? 'default' : 'primary'} onClick={() => setAdding(true)}>
            {active.length ? 'Record another change' : 'Record a device change'}
          </Button>
        </Inline>
      ) : null}
      {!active.length ? <NotDeviceChange data={data} onChanged={load} /> : null}
      {!data.canEdit ? (
        <Text size="small" color="color.text.subtle">
          You can view this, but you need permission to edit the issue to record a change.
        </Text>
      ) : null}
      {withdrawn.length ? (
        <Text size="small" color="color.text.subtle">
          {withdrawn.length} withdrawn change(s) on this issue no longer count in the total.
        </Text>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
