import { ImpactCard } from './impact';
import { ChoiceField } from './common';
// LastCleared global page: what needs attention, devices and baselines, the ledger,
// reopened decisions and settings.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  xcss,
  Button,
  CheckboxGroup,
  DynamicTable,
  Frame,
  ErrorMessage,
  Heading,
  Inline,
  Label,
  LineChart,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  UserPicker,
} from '@forge/react';
import { mainReason, NO_PATIENT_DATA, REOPEN_CAUSE_TEXT, withUnit } from '../ui/text';
import { PageIntro, Measures, call, cardStyle, ErrorBox, ReopenCard, SampleBadge, StateLozenge } from './common';
import { BaselinePageButton, MissedWorkTab, PastChangesPanel, ReleasesTab, ReportsTab, SetupCheck } from './more';

const SENSITIVITY_OPTIONS = [
  { value: 'standard', label: 'Standard' },
  { value: 'alarm', label: 'Alarm' },
  { value: 'algorithm', label: 'Algorithm' },
  { value: 'input', label: 'Input' },
  { value: 'platform', label: 'Platform' },
];
const KIND_OPTIONS = [
  { value: 'number', label: 'Number' },
  { value: 'text', label: 'Text' },
  { value: 'boolean', label: 'Yes/no' },
];

function IssueLink({ issueKey }: { issueKey?: string | null }) {
  if (!issueKey) return <Text>Past change</Text>;
  if (issueKey === 'Restricted') return <Text>Restricted issue</Text>;
  return (
    <Link href={`/browse/${issueKey}`} openNewTab>
      {issueKey}
    </Link>
  );
}

function Loading({ what }: { what: string }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner label={`Loading ${what}`} />
      <Text>Loading {what}…</Text>
    </Inline>
  );
}

// ---------------- Home ----------------

function SampleLoader({ onLoaded }: { onLoaded: () => void }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [project, setProject] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [listError, setListError] = useState('');
  const loadProjects = () => {
    setLoaded(false);
    setListError('');
    call<any[]>('projects').then((r) => {
      if (r.ok) setProjects((r.data || []).filter((p) => p.type === 'software' || p.type === 'business'));
      else setListError(r.error);
      setLoaded(true);
    });
  };
  useEffect(loadProjects, []);
  const options = projects.map((p) => ({ label: `${p.key} · ${p.name}`, value: p.key }));
  if (!loaded) return <Loading what="Jira projects" />;
  if (listError || !projects.length) {
    return (
      <Stack space="space.100">
        <SectionMessage appearance="information" title={listError ? 'LastCleared could not list your Jira projects' : 'No Jira project for the sample yet'}>
          <Text>
            {listError
              ? `${listError} Try again in a moment.`
              : 'The sample creates 7 ordinary Jira issues, so it needs a Jira software or business project you can create issues in. In Jira, open Projects, then Create project, and choose any software or business template, such as Kanban or Task tracking. Then come back and select Check again.'}
          </Text>
        </SectionMessage>
        <Inline>
          <Button onClick={loadProjects}>Check again</Button>
        </Inline>
      </Stack>
    );
  }
  return (
    <Stack space="space.100">
      <Label labelFor="sample-project">Project for the 7 sample Jira issues</Label>
      <ChoiceField inputId="sample-project" options={options} value={options.find((o) => o.value === project)} onChange={(o: any) => setProject(o?.value)} />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <Inline space="space.100" alignBlock="center">
        <Button
          appearance="primary"
          isDisabled={!project || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            const r = await call('loadSample', { projectKey: project });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            onLoaded();
          }}
        >
          Load sample data
        </Button>
        {busy ? <Spinner label="Creating sample issues" /> : null}
      </Inline>
      <Text size="small" color="color.text.subtle">
        Creates a fictional “Demo Heart Monitor” with its cleared baseline, 7 Jira issues labelled lastcleared-sample, and earlier decisions. Reset removes only sample data.
      </Text>
    </Stack>
  );
}

function AttentionList({ title, items, empty }: { title: string; items: any[]; empty: string }) {
  return (
    <Stack space="space.100">
      <Heading as="h3" size="small">
        {title} ({items.length})
      </Heading>
      {!items.length ? <Text color="color.text.subtle">{empty}</Text> : null}
      {items.map((i) => (
        <Box key={i.changeId} xcss={cardStyle}>
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <StateLozenge state={i.state} />
              <IssueLink issueKey={i.issueKey} />
              <Text>
                {i.characteristicName} · {i.deviceName}
              </Text>
              <SampleBadge show={i.isSample} />
            </Inline>
            <Text>
              {i.total !== null ? `This change ${withUnit(i.thisChange, i.unit)}, total since clearance ${withUnit(i.total, i.unit)}. ` : ''}
              {mainReason(i.reasonCodes || [])}
            </Text>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function HomeTab({ data, reload, goTo }: { data: any; reload: () => void; goTo: (tab: number) => void }) {
  if (!data.hasBaseline) {
    return (
      <Stack space="space.300">
        <Stack space="space.100">
          <Heading as="h2" size="medium">
            Every change passed. Together, they made a different device.
          </Heading>
          <Text>
            The FDA clears one version of a medical device through a 510(k), its premarket clearance. After that, each software change is judged on its own. LastCleared adds
            up every change since the last clearance, holds a new change when the total goes past a limit your company set, and shows which earlier decisions need another
            look. Code does the arithmetic. A qualified person makes every decision.
          </Text>
        </Stack>
        <Box xcss={cardStyle}>
          <Stack space="space.150">
            <Heading as="h3" size="small">
              Try it with fictional sample data
            </Heading>
            {data.isAdmin || data.isReviewer ? <SampleLoader onLoaded={reload} /> : <Text>Ask a Jira admin or reviewer to load sample data.</Text>}
          </Stack>
        </Box>
        <Box xcss={cardStyle}>
          <Stack space="space.100">
            <Heading as="h3" size="small">
              Or set up your own device
            </Heading>
            <Text>Record the cleared baseline: the device, its 510(k) number, the cleared version and the characteristics that matter.</Text>
            <Inline>
              <Button onClick={() => goTo(1)}>Go to Devices</Button>
            </Inline>
          </Stack>
        </Box>
      </Stack>
    );
  }
  const openReopens = data.reopened || [];
  return (
    <Stack space="space.300">
      {data.devices.some((d:any)=>d.characteristics.some((c:any)=>c.kind==='number')) ? <Frame resource="change-review" /> : null}
      {data.impact ? <ImpactCard stats={data.impact} goTo={goTo} /> : null}
      <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
        <Heading as="h3" size="medium">Review queue</Heading>
        <Button onClick={()=>goTo(8)}>Open walkthrough</Button>
      </Inline>
      <Measures items={[[ 'Held changes',data.held.length],['Reopened decisions',openReopens.length],['Ready for decision',data.ready.length],['Cannot assess',data.problems.length]]}/>
      {data.sampleLoaded?<Text size="small" color="color.text.subtle">Sample records are fictional. The example limits are company rules. Manage sample data in Settings.</Text>:null}
      <Stack space="space.100">
        <Heading as="h3" size="small">
          Earlier decisions that need another look ({openReopens.length})
        </Heading>
        {!openReopens.length ? <Text color="color.text.subtle">None. No earlier decision is waiting.</Text> : null}
        {openReopens.slice(0, 5).map((r: any) => (
          <Text key={r.event.id}>
            • <IssueLink issueKey={r.decisionIssueKey} /> — {REOPEN_CAUSE_TEXT[r.event.cause as keyof typeof REOPEN_CAUSE_TEXT]}
            {r.causedByIssueKey ? `, caused by ${r.causedByIssueKey}` : ''}
          </Text>
        ))}
        {openReopens.length ? (
          <Inline>
            <Button onClick={() => goTo(3)}>Review reopened decisions</Button>
          </Inline>
        ) : null}
      </Stack>
      <AttentionList title="Held changes" items={data.held || []} empty="No change is held." />
      <AttentionList title="Ready for a decision" items={data.ready || []} empty="Nothing is waiting for a decision." />
      <AttentionList title="Cannot assess" items={data.problems || []} empty="No change has missing or conflicting information." />
      <Heading as="h3" size="medium">Counted device values</Heading>
      <Inline space="space.200" shouldWrap>
        {(data.devices || []).map((d: any) => (
          <Box key={d.baselineId} xcss={cardStyle}>
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center">
                <Text weight="semibold">{d.deviceName}</Text>
                <SampleBadge show={d.isSample} />
              </Inline>
              <Text size="small" color="color.text.subtle">
                {d.clearanceNumber ? `510(k) ${d.clearanceNumber} · ` : ''}cleared version {d.clearedVersion} on {d.clearedOn}
              </Text>
              {(d.characteristics || []).map((c: any) => (
                <Text key={c.id} size="small">
                  {c.name}: {withUnit(c.currentValue, c.unit)}
                  {c.kind === 'number' ? ` (total since clearance ${withUnit(c.total, c.unit)})` : ''}
                </Text>
              ))}
            </Stack>
          </Box>
        ))}
      </Inline>
    </Stack>
  );
}

// ---------------- Devices ----------------

function emptyCharacteristic() {
  return { id: '', name: '', kind: 'number', clearedValue: '', unit: '', maxIncrease: '', maxDecrease: '', limitReason: '', sensitivity: 'standard' };
}

function BaselineForm({ device, newClearance, onDone, onCancel }: { device?: any; newClearance?: boolean; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<any>(() => ({
    deviceName: device?.deviceName ?? '',
    clearanceNumber: newClearance ? '' : device?.clearanceNumber ?? '',
    clearedVersion: newClearance ? '' : device?.clearedVersion ?? '',
    clearedOn: newClearance ? '' : device?.clearedOn ?? '',
    characteristics: (device?.characteristics ?? [emptyCharacteristic()]).map((c: any) => ({ ...emptyCharacteristic(), ...c })),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setChar = (i: number, patch: any) => setForm({ ...form, characteristics: form.characteristics.map((c: any, j: number) => (i === j ? { ...c, ...patch } : c)) });

  async function save() {
    setBusy(true);
    setError('');
    const r = await call('saveBaseline', { ...form, baselineId: device?.baselineId, newClearance: Boolean(newClearance) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Heading as="h3" size="small">
          {newClearance ? `New FDA clearance for ${device.deviceName}` : device ? `Correct the baseline for ${device.deviceName}` : 'Add a cleared device'}
        </Heading>
        {device && !newClearance ? (
          <SectionMessage appearance="warning" title="Corrections are versioned">
            <Text>Saving creates a new revision. Decisions that used an edited value, limit or sensitivity are reopened for another look.</Text>
          </SectionMessage>
        ) : null}
        {newClearance ? (
          <SectionMessage appearance="information" title="Counting restarts">
            <Text>A new clearance starts a new baseline version. The total since clearance restarts from these values, and the old history stays available.</Text>
          </SectionMessage>
        ) : null}
        <Inline space="space.200" shouldWrap>
          <Stack space="space.050">
            <Label labelFor="b-name">Device name</Label>
            <Textfield id="b-name" value={form.deviceName} onChange={(e: any) => setForm({ ...form, deviceName: e.target.value })} />
          </Stack>
          <Stack space="space.050">
            <Label labelFor="b-k">510(k) number (like K123456)</Label>
            <Textfield id="b-k" value={form.clearanceNumber} onChange={(e: any) => setForm({ ...form, clearanceNumber: e.target.value })} />
          </Stack>
          <Stack space="space.050">
            <Label labelFor="b-v">Cleared software version</Label>
            <Textfield id="b-v" value={form.clearedVersion} onChange={(e: any) => setForm({ ...form, clearedVersion: e.target.value })} />
          </Stack>
          <Stack space="space.050">
            <Label labelFor="b-d">Clearance date (YYYY-MM-DD)</Label>
            <Textfield id="b-d" value={form.clearedOn} onChange={(e: any) => setForm({ ...form, clearedOn: e.target.value })} />
          </Stack>
        </Inline>
        <Heading as="h4" size="xsmall">
          Device characteristics
        </Heading>
        <Text size="small" color="color.text.subtle">
          Limits belong to your company, not the FDA. Every limit needs a written reason; you are recorded as its owner.
        </Text>
        {form.characteristics.map((c: any, i: number) => (
          <Box key={i} xcss={cardStyle}>
            <Stack space="space.100">
              <Heading as="h4" size="small">Characteristic {i+1}</Heading>
              <Inline space="space.150" shouldWrap>
                <Stack space="space.050">
                  <Label labelFor={`c-name-${i}`}>Name</Label>
                  <Textfield id={`c-name-${i}`} value={c.name} onChange={(e: any) => setChar(i, { name: e.target.value })} />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor={`c-kind-${i}`}>Kind</Label>
                  <Select inputId={`c-kind-${i}`} options={KIND_OPTIONS} value={KIND_OPTIONS.find((o) => o.value === c.kind)} onChange={(o: any) => setChar(i, { kind: o.value })} />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor={`c-sens-${i}`}>Sensitivity</Label>
                  <Select
                    inputId={`c-sens-${i}`}
                    options={SENSITIVITY_OPTIONS}
                    value={SENSITIVITY_OPTIONS.find((o) => o.value === c.sensitivity)}
                    onChange={(o: any) => setChar(i, { sensitivity: o.value })}
                  />
                </Stack>
              </Inline>
              <Inline space="space.150" shouldWrap>
                <Stack space="space.050">
                  <Label labelFor={`c-val-${i}`}>Cleared value</Label>
                  <Textfield id={`c-val-${i}`} value={c.clearedValue} onChange={(e: any) => setChar(i, { clearedValue: e.target.value })} />
                </Stack>
                {c.kind === 'number' ? (
                  <>
                    <Stack space="space.050">
                      <Label labelFor={`c-unit-${i}`}>Unit</Label>
                      <Textfield id={`c-unit-${i}`} value={c.unit ?? ''} onChange={(e: any) => setChar(i, { unit: e.target.value })} />
                    </Stack>
                    <Stack space="space.050">
                      <Label labelFor={`c-up-${i}`}>Max increase</Label>
                      <Textfield id={`c-up-${i}`} value={c.maxIncrease ?? ''} onChange={(e: any) => setChar(i, { maxIncrease: e.target.value })} />
                    </Stack>
                    <Stack space="space.050">
                      <Label labelFor={`c-down-${i}`}>Max decrease</Label>
                      <Textfield id={`c-down-${i}`} value={c.maxDecrease ?? ''} onChange={(e: any) => setChar(i, { maxDecrease: e.target.value })} />
                    </Stack>
                  </>
                ) : null}
              </Inline>
              {c.kind === 'number' ? (
                <Stack space="space.050">
                  <Label labelFor={`c-why-${i}`}>Why this limit? (required when a limit is set)</Label>
                  <Textfield id={`c-why-${i}`} value={c.limitReason ?? ''} onChange={(e: any) => setChar(i, { limitReason: e.target.value })} />
                </Stack>
              ) : null}
              {form.characteristics.length > 1 ? (
                <Inline>
                  <Button appearance="subtle" onClick={() => setForm({ ...form, characteristics: form.characteristics.filter((_: any, j: number) => j !== i) })}>
                    Remove characteristic
                  </Button>
                </Inline>
              ) : null}
            </Stack>
          </Box>
        ))}
        <Inline>
          <Button onClick={() => setForm({ ...form, characteristics: [...form.characteristics, emptyCharacteristic()] })}>Add characteristic</Button>
        </Inline>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={save}>
            Save baseline
          </Button>
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}

function DevicesTab({ data, reload }: { data: any; reload: () => void }) {
  const [editing, setEditing] = useState<{ device?: any; newClearance?: boolean } | null>(null);
  const [pastFor, setPastFor] = useState<any>(null);
  const [pages, setPages] = useState<Record<string, any>>({});
  const canEdit = data.isReviewer;
  useEffect(() => {
    call<any[]>('baselinePages').then((r) => {
      if (r.ok) setPages(Object.fromEntries((r.data || []).map((p: any) => [p.subjectId, p])));
    });
  }, []);
  if (pastFor) {
    return (
      <PastChangesPanel
        device={pastFor}
        onDone={() => {
          setPastFor(null);
          reload();
        }}
        onCancel={() => setPastFor(null)}
      />
    );
  }
  if (editing) {
    return (
      <BaselineForm
        device={editing.device}
        newClearance={editing.newClearance}
        onDone={() => {
          setEditing(null);
          reload();
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }
  return (
    <Stack space="space.300">
      {canEdit ? (
        <Inline>
          <Button appearance="primary" onClick={() => setEditing({})}>
            Add a cleared device
          </Button>
        </Inline>
      ) : (
        <Text color="color.text.subtle">Only named reviewers can add or change baselines.</Text>
      )}
      {!(data.devices || []).length ? <Text>No devices yet.</Text> : null}
      {(data.devices || []).map((d: any) => (
        <Box key={d.baselineId} xcss={cardStyle}>
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Heading as="h3" size="small">
                {d.deviceName}
              </Heading>
              <SampleBadge show={d.isSample} />
            </Inline>
            <Text size="small" color="color.text.subtle">
              {d.clearanceNumber ? `510(k) ${d.clearanceNumber} · ` : ''}cleared version {d.clearedVersion} on {d.clearedOn} · baseline version {d.version}, revision {d.revision}
            </Text>
            <Measures items={[[ 'Characteristics',d.characteristics.length],['Numeric limits',d.characteristics.filter((c:any)=>c.kind==='number'&&(c.maxIncrease!=null||c.maxDecrease!=null)).length],['Baseline revision',d.revision]]}/>
            <DynamicTable
              label={`Characteristics of ${d.deviceName}`}
              head={{
                cells: [
                  { key: 'name', content: 'Characteristic' },
                  { key: 'cleared', content: 'Cleared' },
                  { key: 'current', content: 'Current' },
                  { key: 'total', content: 'Total since clearance' },
                  { key: 'limit', content: 'Company limit' },
                  { key: 'sens', content: 'Sensitivity' },
                ],
              }}
              rows={(d.characteristics || []).map((c: any) => ({
                key: c.id,
                cells: [
                  { key: 'name', content: c.name },
                  { key: 'cleared', content: withUnit(c.clearedValue, c.unit) },
                  { key: 'current', content: withUnit(c.currentValue, c.unit) },
                  { key: 'total', content: c.kind === 'number' ? withUnit(c.total, c.unit) : 'Not added up' },
                  {
                    key: 'limit',
                    content:
                      c.kind === 'number'
                        ? `+${c.maxIncrease ?? 'none'} / -${c.maxDecrease ?? 'none'}${c.limitReason ? ` — ${c.limitReason}` : ''}`
                        : 'Any change goes to a person',
                  },
                  { key: 'sens', content: c.sensitivity === 'standard' ? 'Standard' : `${c.sensitivity} (always to a person)` },
                ],
              }))}
            />
            {canEdit ? (
              <Inline space="space.100" shouldWrap>
                <Button onClick={() => setEditing({ device: d })}>Correct baseline</Button>
                <Button onClick={() => setPastFor(d)}>Add past changes</Button>
                <Button appearance="subtle" onClick={() => setEditing({ device: d, newClearance: true })}>
                  Record a new FDA clearance
                </Button>
              </Inline>
            ) : null}
            {canEdit ? <BaselinePageButton device={d} page={pages[d.deviceId]} /> : null}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// ---------------- Ledger ----------------

function LedgerTab({ data }: { data: any }) {
  const options = (data.devices || []).flatMap((d: any) =>
    (d.characteristics || []).filter((c: any) => c.kind === 'number').map((c: any) => ({ label: `${c.name} · ${d.deviceName}`, value: `${d.baselineId}|${c.id}` })),
  );
  const [selected, setSelected] = useState<string | undefined>(options[0]?.value);
  const [ledger, setLedger] = useState<any>(null);
  const [pending, setPending] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selected) return;
    const [baselineId, characteristicId] = selected.split('|');
    let stale=false;
    setLoading(true);
    Promise.all([call('ledger', { baselineId, characteristicId }), call<any[]>('allChanges', { baselineId, characteristicId })]).then(([l, all]) => {
      if (stale) return;
      setLoading(false);
      if (!l.ok) return setError(l.error);
      setError('');
      setLedger(l.data);
      if (!all.ok) setError(all.error);
      if (all.ok) {
        const counted = new Set((l.data.rows || []).map((r: any) => r.changeId));
        setPending((all.data || []).filter((v: any) => !counted.has(v.change.id) && v.change.lifecycle !== 'withdrawn'));
      }
    });
    return ()=>{stale=true};
  }, [selected]);

  if (!options.length) return <Text>No number characteristics yet. Add a device on the Devices tab.</Text>;
  const unit = ledger?.characteristic?.unit;
  const idToKey: Record<string, string> = {};
  for (const r of ledger?.rows || []) idToKey[r.changeId] = r.issueKey ?? 'past change';

  const chart: any[] = [];
  if (ledger) {
    const c = ledger.characteristic;
    const cleared = Number(c.clearedValue);
    const counted = [{ x: 'Cleared', v: cleared }, ...ledger.rows.map((r: any) => ({ x: r.issueKey ?? 'Past change', v: Number(r.newValue) }))];
    // Waiting changes are drawn as their own line from the current value, so the chart shows
    // where a held change would take the total. They are labelled and never join the counted line.
    const waiting = pending
      .filter((v: any) => v.change.newValue !== undefined && Number.isFinite(Number(v.change.newValue)))
      .map((v: any) => ({ x: `${v.change.issueKey ?? 'Draft'} (waiting)`, v: Number(v.change.newValue) }));
    const limitRows = (x: string) => {
      chart.push({ step: x, series: 'Cleared value', value: cleared });
      if (c.maxIncrease) chart.push({ step: x, series: 'Upper limit', value: cleared + Number(c.maxIncrease) });
      if (c.maxDecrease) chart.push({ step: x, series: 'Lower limit', value: cleared - Number(c.maxDecrease) });
    };
    for (const p of counted) {
      chart.push({ step: p.x, series: 'Counted value', value: p.v });
      limitRows(p.x);
    }
    if (waiting.length) {
      chart.push({ step: counted[counted.length - 1].x, series: 'Waiting for a decision', value: counted[counted.length - 1].v });
      for (const p of waiting) {
        chart.push({ step: p.x, series: 'Waiting for a decision', value: p.v });
        limitRows(p.x);
      }
    }
    // The chart colours lines in the order they first appear, so put the two value lines first
    // to keep them in clearly different colours. The sort is stable, so the steps stay in order.
    const rank: Record<string, number> = { 'Counted value': 0, 'Waiting for a decision': 1, 'Upper limit': 2, 'Lower limit': 3, 'Cleared value': 4 };
    chart.sort((a, b) => rank[a.series] - rank[b.series]);
  }

  return (
    <Stack space="space.200">
      <Label labelFor="ledger-char">Characteristic</Label>
      <ChoiceField inputId="ledger-char" options={options} value={options.find((o: any) => o.value === selected)} onChange={(o: any) => {setPending([]);setLedger(null);setSelected(o?.value)}} />
      {error ? <ErrorBox error={error} /> : null}
      {loading ? <Loading what="the ledger" /> : null}
      {ledger && !loading ? (
        <Stack space="space.200">
          <Measures items={[[ 'Cleared',withUnit(ledger.clearedValue,unit)],['Counted now',withUnit(ledger.currentValue,unit)],['Since clearance',withUnit(ledger.total,unit)],['Waiting',pending.length]]}/>
          <Stack space="space.050">
            <Text>
              {`Company limit: +${ledger.characteristic.maxIncrease ?? 'none'} / -${ledger.characteristic.maxDecrease ?? 'none'}${unit ? ` ${unit}` : ''} from the cleared value${ledger.limitOwnerName ? `, owned by ${ledger.limitOwnerName}` : ''}.`}
            </Text>
          </Stack>
          {ledger.characteristic.limitReason ? (
            <Text size="small" color="color.text.subtle">
              Limit reason: {ledger.characteristic.limitReason}
            </Text>
          ) : null}
          <LineChart
            data={chart}
            xAccessor="step"
            yAccessor="value"
            colorAccessor="series"
            height={320}
            plotMarginRight="space.500"
            title="Value since clearance against the company limits"
            subtitle={pending.length ? 'Counted changes in order, then changes still waiting for a decision.' : 'Each point is a counted change, in order.'}
          />
          <DynamicTable
            label="Counted changes since clearance"
            caption="Counted changes, in order"
            emptyView={<Text>No change counts yet. The total is 0.</Text>}
            head={{
              cells: [
                { key: 'n', content: '#' },
                { key: 'issue', content: 'Change' },
                { key: 'why', content: 'Counts because' },
                { key: 'from', content: 'From' },
                { key: 'to', content: 'To' },
                { key: 'step', content: 'Step' },
                { key: 'total', content: 'Running total' },
                { key: 'inc', content: 'Total includes' },
              ],
            }}
            rows={(ledger.rows || []).map((r: any, i: number) => ({
              key: r.changeId,
              cells: [
                { key: 'n', content: String(i + 1) },
                { key: 'issue', content: <IssueLink issueKey={r.issueKey} /> },
                {
                  key: 'why',
                  content:
                    r.countReason === 'documented' ? (r.decisionReplaced ? 'Documented, later replaced (still counts)' : 'Documented to file') : r.countReason === 'past_change' ? 'Past change' : r.countReason === 'shipped_without_decision' ? '⚠ Shipped without decision' : r.countReason,
                },
                { key: 'from', content: withUnit(r.startingValue, unit) },
                { key: 'to', content: withUnit(r.newValue, unit) },
                { key: 'step', content: withUnit(r.step, unit) },
                { key: 'total', content: `${withUnit(r.runningTotal, unit)}${r.overLimit ? ' ⚠ over limit' : ''}` },
                { key: 'inc', content: (r.includedChangeIds || []).map((id: string) => idToKey[id] ?? 'change').join(', ') },
              ],
            }))}
          />
          <Heading as="h3" size="small">
            Not counted yet ({pending.length})
          </Heading>
          <Text size="small" color="color.text.subtle">
            Drafts, held changes and changes waiting for a decision do not count until they are documented to file or ship.
          </Text>
          {pending.map((v: any) => (
            <Inline key={v.change.id} space="space.100" alignBlock="center" shouldWrap>
              <StateLozenge state={v.assessment.state} />
              <IssueLink issueKey={v.change.issueKey} />
              <Text>
                {withUnit(v.change.startingValue, unit)} → {withUnit(v.change.newValue, unit)}; would make the total {withUnit(v.assessment.total, unit)}
              </Text>
            </Inline>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

// ---------------- Reopened ----------------

function ReopenedTab({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<any>(null);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    const r = await call('reopened');
    if (!r.ok) return setError(r.error);
    setData(r.data);
  }
  useEffect(() => {
    load();
  }, []);
  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return <Loading what="reopened decisions" />;
  const items = (data.items || []).filter((i: any) => showAll || i.isOpen);
  return (
    <Stack space="space.200">
      <Text>
        A new change can make an earlier decision wrong. These decisions were reopened because the total crossed a limit, something their reasoning relied on changed, or the
        baseline was corrected. Reopening never edits the old decision; reaffirm or replace it with a reason.
      </Text>
      <Measures items={[[ 'Open reviews',data.items.filter((i:any)=>i.isOpen).length],['Closed reviews',data.items.filter((i:any)=>!i.isOpen).length]]}/>
      <Inline space="space.100">
        <Button appearance={showAll ? 'default' : 'primary'} onClick={() => setShowAll(false)}>
          Needs another look
        </Button>
        <Button appearance={showAll ? 'primary' : 'default'} onClick={() => setShowAll(true)}>
          All history
        </Button>
      </Inline>
      {!items.length ? <Text color="color.text.subtle">{showAll ? 'No decision has ever been reopened.' : 'Nothing needs another look right now.'}</Text> : null}
      {items.map((i: any) => (
        <ReopenCard
          key={i.event.id}
          item={i}
          canResolve={data.isReviewer}
          onDone={() => {
            load();
            onChanged();
          }}
        />
      ))}
    </Stack>
  );
}

// ---------------- Settings ----------------

function SettingsTab({ home, reload }: { home: any; reload: () => void }) {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sampleNote, setSampleNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [s, p, a] = await Promise.all([call('getSettings'), call<any[]>('projects'), call<any[]>('activity')]);
    if (!s.ok) return setError(s.error);
    setData(s.data);
    setForm({ ...s.data.settings, releaseStatusText: (s.data.settings.releaseStatusNames || []).join(', ') });
    if (p.ok) setProjects(p.data || []);
    if (a.ok) setActivity(a.data || []);
  }
  useEffect(() => {
    load();
  }, []);
  if (error && !data) return <ErrorBox error={error} onRetry={load} />;
  if (!data || !form) return <Loading what="settings" />;

  const projectOptions = projects.map((p) => ({ label: `${p.key} · ${p.name}`, value: p.key }));

  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    const r = await call('saveSettings', {
      projectKeys: form.projectKeys,
      reviewerAccountIds: form.reviewerAccountIds,
      extraSensitiveTypes: form.extraSensitiveTypes,
      reminderDays: Number(form.reminderDays),
      releaseStatusNames: String(form.releaseStatusText || '').split(',').map((s: string) => s.trim()).filter(Boolean),
      confluenceSpaceKey: form.confluenceSpaceKey,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setMessage('Settings saved.');
    load();
    reload();
  }

  return (
    <Stack space="space.300">
      <Inline space="space.100" shouldWrap><Lozenge appearance="inprogress">{data.isAdmin?'Jira admin':'Jira user'}</Lozenge>
        <Lozenge appearance={data.isReviewer?'success':'default'}>{data.isReviewer?'Reviewer':'View only for decisions'}</Lozenge></Inline>
      <SetupCheck />
      <Text>
        You are signed in as {data.isAdmin ? 'a Jira admin' : 'a Jira user'}
        {data.isReviewer ? ' and can act as a reviewer' : ''}.
        {!data.reviewersConfigured ? ' No reviewers are named yet, so Jira admins act as reviewers until you name them.' : ''}
      </Text>
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3" size="small">
            Who and what is covered
          </Heading>
          {!data.isAdmin ? <Text color="color.text.subtle">Only Jira admins can change these settings.</Text> : null}
          <Text size="small" color="color.text.subtle">Named reviewers manage cleared baselines, company limits and decisions.</Text>
          <UserPicker
            label="Named reviewers"
            name="reviewers"
            isMulti
            defaultValue={form.reviewerAccountIds || []}
            onChange={(users: any) => setForm({ ...form, reviewerAccountIds: (Array.isArray(users) ? users : users ? [users] : []).map((u: any) => u.id ?? u.accountId ?? u) })}
          />
          <Label labelFor="projects">Projects covered</Label>
          <Select
            inputId="projects"
            isMulti
            options={projectOptions}
            value={projectOptions.filter((o) => (form.projectKeys || []).includes(o.value))}
            onChange={(opts: any) => setForm({ ...form, projectKeys: (opts || []).map((o: any) => o.value) })}
          />
          {projectOptions.filter(o=>(form.projectKeys||[]).includes(o.value)).map(o=><Text key={o.value} size="small">{o.label}</Text>)}
          <Heading as="h4" size="xsmall">Human review</Heading>
          <Text size="small" color="color.text.subtle">
            Alarm, algorithm, input and platform characteristics are always sensitive. Tick “Standard” to send every change to a person.
          </Text>
          <CheckboxGroup
            name="sensitive"
            value={form.extraSensitiveTypes || []}
            onChange={(v: string[]) => setForm({ ...form, extraSensitiveTypes: v || [] })}
            options={[{ value: 'standard', label: 'Standard' }]}
          />
          <Label labelFor="reminder">Reminder interval (days)</Label>
          <Textfield id="reminder" type="number" value={String(form.reminderDays ?? 3)} onChange={(e: any) => setForm({ ...form, reminderDays: e.target.value })} />
          <Label labelFor="release-status">Jira statuses that mean “released” (comma separated)</Label>
          <Textfield id="release-status" value={form.releaseStatusText} onChange={(e: any) => setForm({ ...form, releaseStatusText: e.target.value })} />
          <Label labelFor="space">Confluence space key for records</Label>
          <Textfield id="space" value={form.confluenceSpaceKey ?? ''} onChange={(e: any) => setForm({ ...form, confluenceSpaceKey: e.target.value })} />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          {message ? <Lozenge appearance="success">{message}</Lozenge> : null}
          <Inline>
            <Button appearance="primary" isDisabled={!data.isAdmin || busy} onClick={save}>
              Save settings
            </Button>
          </Inline>
        </Stack>
      </Box>
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3" size="small">
            Fictional sample data
          </Heading>
          {home.sampleLoaded ? (
            <Stack space="space.100">
              <Text>Sample data is loaded. Reset removes only sample records and the sample Jira issues. Your own data is not touched.</Text>
              <Inline>
                <Button
                  appearance="warning"
                  isDisabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setSampleNote(null);
                    const r = await call<any>('resetSample');
                    setBusy(false);
                    if (!r.ok) return setSampleNote({ ok: false, text: r.error });
                    setSampleNote({
                      ok: r.data.issuesNotDeleted.length === 0,
                      text: `Removed ${r.data.removedRecords} sample records and the sample Jira issues.${r.data.issuesNotDeleted.length ? ` Could not delete: ${r.data.issuesNotDeleted.join(', ')}. Delete them in Jira if you no longer need them.` : ''}`,
                    });
                    load();
                    reload();
                  }}
                >
                  Reset sample data
                </Button>
              </Inline>
            </Stack>
          ) : data.isAdmin || data.isReviewer ? (
            <SampleLoader
              onLoaded={() => {
                setSampleNote({ ok: true, text: 'Sample data loaded. Open Home to see the held change and the decisions that need another look.' });
                load();
                reload();
              }}
            />
          ) : (
            <Text>Ask a Jira admin to load sample data.</Text>
          )}
          {sampleNote ? (
            <SectionMessage appearance={sampleNote.ok ? 'success' : 'warning'}>
              <Text>{sampleNote.text}</Text>
            </SectionMessage>
          ) : null}
        </Stack>
      </Box>
      <Box xcss={cardStyle}>
        <Stack space="space.100">
          <Heading as="h3" size="small">
            Activity history
          </Heading>
          <Text size="small" color="color.text.subtle">
            {NO_PATIENT_DATA}
          </Text>
          <DynamicTable
            label="Activity history"
            rowsPerPage={15}
            emptyView={<Text>No activity yet.</Text>}
            head={{ cells: [{ key: 'at', content: 'When' }, { key: 'who', content: 'Who' }, { key: 'what', content: 'What' }] }}
            rows={activity.map((a) => ({
              key: a.id,
              cells: [
                { key: 'at', content: a.at.replace('T', ' ').slice(0, 16) },
                { key: 'who', content: a.actorName },
                { key: 'what', content: a.type.replace(/[._]/g, ' ') },
              ],
            }))}
          />
        </Stack>
      </Box>
    </Stack>
  );
}

const panelStyle = xcss({ backgroundColor: 'elevation.surface.sunken', borderRadius:'border.radius', width: '100%' });

// ---------------- App ----------------

function App() {
  const [revision, setRevision] = useState(0);
  const [home, setHome] = useState<any>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(0);

  async function load() {
    const r = await call('home');
    if (!r.ok) return setError(r.error);
    setError('');
    setHome(r.data);
    setRevision(v=>v+1);
  }
  useEffect(() => {
    load();
  }, []);

  if (error && !home) return <ErrorBox error={error} onRetry={load} />;
  if (!home) return <Loading what="LastCleared" />;
  const openCount = (home.reopened || []).length;

  return (
    <Stack space="space.200">
      <PageIntro index={tab} refresh={load} sample={home.sampleLoaded}/>
      {error?<ErrorBox error={error} onRetry={load}/>:null}
      <Tabs id="lastcleared-tabs" selected={tab} onChange={(i: number) => setTab(i)}>
        <TabList>
          <Tab>Home</Tab>
          <Tab>Devices</Tab>
          <Tab>Ledger</Tab>
          <Tab>{openCount ? `Reopened (${openCount})` : 'Reopened'}</Tab>
          <Tab>Releases</Tab>
          <Tab>Missed work</Tab>
          <Tab>Reports</Tab>
          <Tab>Settings</Tab>
          <Tab>Walkthrough</Tab>
        </TabList>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>
            {tab===0?<HomeTab key={revision} data={home} reload={load} goTo={setTab} />:null}
          </Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>
            <DevicesTab data={home} reload={load} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 2 ? <LedgerTab data={home} /> : <Text>Open the Ledger tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 3 ? <ReopenedTab onChanged={load} /> : <Text>Open the Reopened tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 4 ? <ReleasesTab sampleLoaded={home.sampleLoaded} /> : <Text>Open the Releases tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 5 ? <MissedWorkTab /> : <Text>Open the Missed work tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 6 ? <ReportsTab home={home} /> : <Text>Open the Reports tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel>
          <Box padding="space.200" xcss={panelStyle}>{tab === 7 ? <SettingsTab home={home} reload={load} /> : <Text>Open the Settings tab to load it.</Text>}</Box>
        </TabPanel>
        <TabPanel><Box padding="space.200" xcss={panelStyle}><Stack space="space.200">
          {[
            ['01   Establish the baseline','In the fictional example, the cleared monitor averages heart rate over 10 seconds. The company allows an increase of 5 seconds.','Devices',1],
            ['02   Trace the counted changes','Two documented changes bring the value to 12 and then 14 seconds. Check the live ledger for later decisions.','Ledger',2],
            ['03   Compare 16 and 15 seconds','Preview 16 seconds for a total of +6, then 15 for +5. A preview saves nothing. The step depends on the current ledger.','Home',0],
            ['04   Review the assumptions','A change back within the limit can close limit-based reviews. A decision that relied on the averaging time itself can still need a reviewer.','Reopened',3],
            ['05   Check the release','Look for unassessed work and check the whole release before moving a change to Done.','Releases',4]
          ].map(([title,body,destination,i])=><Box key={title} xcss={cardStyle}><Stack space="space.100">
            <Heading as="h3" size="small">{title}</Heading><Text>{body}</Text><Inline><Button onClick={()=>setTab(Number(i))}>Open {destination}</Button></Inline>
          </Stack></Box>)}
        </Stack></Box></TabPanel>
      </Tabs>
    </Stack>
  );
}


ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
