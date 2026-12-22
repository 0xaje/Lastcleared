import { ChoiceField } from './common';
// Global page parts: releases, missed work, reports, past changes, Confluence pages and the setup check.
import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  DynamicTable,
  ErrorMessage,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { rovo } from '@forge/bridge';
import { STATE_LABEL, withUnit } from '../ui/text';
import { Measures, call, cardStyle, ErrorBox, SampleBadge, StateLozenge } from './common';

function IssueLink({ issueKey }: { issueKey?: string | null }) {
  if (!issueKey) return <Text>Past change</Text>;
  if (issueKey === 'Restricted') return <Text>Restricted issue</Text>;
  return (
    <Link href={`/browse/${issueKey}`} openNewTab>
      {issueKey}
    </Link>
  );
}

function Busy({ what }: { what: string }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner label={what} />
      <Text>{what}…</Text>
    </Inline>
  );
}

function deviceOptions(home: any) {
  return (home.devices || []).map((d: any) => ({ label: `${d.deviceName} · v${d.clearedVersion}`, value: d.baselineId }));
}

// ---------------- Past changes ----------------

type ManualRow = { characteristicId: string; newValue: string; recordedAt: string; note: string };

export function PastChangesPanel({ device, onDone, onCancel }: { device: any; onDone: () => void; onCancel: () => void }) {
  const [mode, setMode] = useState<'manual' | 'csv'>('manual');
  const [rows, setRows] = useState<ManualRow[]>([{ characteristicId: '', newValue: '', recordedAt: '', note: '' }]);
  const [csv, setCsv] = useState('characteristic,new value,date,note\n');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const charOptions = (device.characteristics || []).map((c: any) => ({ label: `${c.name}${c.unit ? ` (${c.unit})` : ''}`, value: c.id }));

  async function save(toSave: Array<{ characteristicId: string; newValue: string; recordedAt: string; note?: string }>) {
    setBusy(true);
    setError('');
    const r = await call('addPastChanges', { baselineId: device.baselineId, rows: toSave });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Heading as="h3" size="small">
          Past changes since clearance: {device.deviceName}
        </Heading>
        <Text>
          Add changes made after the clearance on {device.clearedOn} but before you started using LastCleared, so the total starts from the right place. Past changes count in
          the total without a new decision.
        </Text>
        <Inline space="space.100">
          <Button appearance={mode === 'manual' ? 'primary' : 'default'} onClick={() => setMode('manual')}>
            Enter by hand
          </Button>
          <Button appearance={mode === 'csv' ? 'primary' : 'default'} onClick={() => setMode('csv')}>
            Import CSV
          </Button>
        </Inline>
        {mode === 'manual' ? (
          <Stack space="space.150">
            {rows.map((row, i) => (
              <Inline key={i} space="space.100" alignBlock="end" shouldWrap>
                <Stack space="space.050">
                  <Label labelFor={`pc-char-${i}`}>Characteristic</Label>
                  <ChoiceField inputId={`pc-char-${i}`} options={charOptions} value={charOptions.find((o: any) => o.value === row.characteristicId)} onChange={(o: any) => setRows(rows.map((r, j) => (j === i ? { ...r, characteristicId: o?.value ?? '' } : r)))} />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor={`pc-val-${i}`}>New value</Label>
                  <Textfield id={`pc-val-${i}`} value={row.newValue} onChange={(e: any) => setRows(rows.map((r, j) => (j === i ? { ...r, newValue: e.target.value } : r)))} />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor={`pc-date-${i}`}>Date (YYYY-MM-DD)</Label>
                  <Textfield id={`pc-date-${i}`} value={row.recordedAt} onChange={(e: any) => setRows(rows.map((r, j) => (j === i ? { ...r, recordedAt: e.target.value } : r)))} />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor={`pc-note-${i}`}>Note (optional)</Label>
                  <Textfield id={`pc-note-${i}`} value={row.note} onChange={(e: any) => setRows(rows.map((r, j) => (j === i ? { ...r, note: e.target.value } : r)))} />
                </Stack>
                {rows.length > 1 ? (
                  <Button appearance="subtle" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                ) : null}
              </Inline>
            ))}
            <Inline space="space.100">
              <Button onClick={() => setRows([...rows, { characteristicId: '', newValue: '', recordedAt: '', note: '' }])}>Add another row</Button>
              <Button
                appearance="primary"
                isDisabled={busy || rows.some((r) => !r.characteristicId || !r.newValue || !r.recordedAt)}
                onClick={() => save(rows.map((r) => ({ ...r, note: r.note || undefined })))}
              >
                Save past changes
              </Button>
              <Button appearance="subtle" onClick={onCancel}>
                Cancel
              </Button>
            </Inline>
          </Stack>
        ) : (
          <Stack space="space.150">
            <Label labelFor="pc-csv">Paste CSV (columns: characteristic, new value, date, note)</Label>
            <TextArea id="pc-csv" value={csv} onChange={(e: any) => { setCsv(e.target.value); setPreview(null); }} />
            <Text size="small" color="color.text.subtle">
              Characteristic can be its ID or exact name. Dates are YYYY-MM-DD and must be after the clearance date. At most 200 rows. Nothing is saved until you check the preview.
            </Text>
            <Inline space="space.100">
              <Button
                isDisabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  const r = await call('previewPastChanges', { baselineId: device.baselineId, csv });
                  setBusy(false);
                  if (!r.ok) return setError(r.error);
                  setPreview(r.data);
                }}
              >
                Preview
              </Button>
              <Button appearance="subtle" onClick={onCancel}>
                Cancel
              </Button>
            </Inline>
            {preview ? (
              <Stack space="space.100">
                {preview.errors.length ? (
                  <SectionMessage appearance="warning" title={`${preview.errors.length} row(s) cannot be imported`}>
                    {preview.errors.slice(0, 20).map((e: any) => (
                      <Text key={`${e.line}-${e.message}`}>{e.line ? `Line ${e.line}: ` : ''}{e.message}</Text>
                    ))}
                  </SectionMessage>
                ) : null}
                <DynamicTable
                  label="Past changes to import"
                  emptyView={<Text>No valid rows.</Text>}
                  head={{ cells: [{ key: 'l', content: 'Line' }, { key: 'c', content: 'Characteristic' }, { key: 'v', content: 'New value' }, { key: 'd', content: 'Date' }, { key: 'n', content: 'Note' }] }}
                  rows={preview.rows.map((r: any) => ({
                    key: String(r.line),
                    cells: [{ key: 'l', content: String(r.line) }, { key: 'c', content: r.characteristicName }, { key: 'v', content: r.newValue }, { key: 'd', content: r.recordedAt }, { key: 'n', content: r.note ?? '' }],
                  }))}
                />
                <Inline>
                  <Button appearance="primary" isDisabled={busy || !preview.rows.length} onClick={() => save(preview.rows)}>
                    {`Import ${preview.rows.length} valid row(s)`}
                  </Button>
                </Inline>
              </Stack>
            ) : null}
          </Stack>
        )}
        {busy ? <Busy what="Working" /> : null}
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      </Stack>
    </Box>
  );
}

// ---------------- Confluence baseline page ----------------

export function BaselinePageButton({ device, page }: { device: any; page?: any }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(page ?? null);
  const [error, setError] = useState('');
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Button
          isDisabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            const r = await call('publishBaseline', { baselineId: device.baselineId });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            setResult({ ...r.data, state: 'ok' });
          }}
        >
          {result ? 'Update Confluence page' : 'Publish to Confluence'}
        </Button>
        {busy ? <Spinner label="Publishing" /> : null}
        {result?.url ? (
          <Link href={result.url} openNewTab>
            {result.title}
          </Link>
        ) : null}
        {result?.state === 'edited' ? <Lozenge appearance="moved">Edited in Confluence</Lozenge> : null}
        {result?.state === 'missing' ? <Lozenge appearance="removed">Page missing</Lozenge> : null}
      </Inline>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Stack>
  );
}

// ---------------- Releases ----------------

export function ReleasesTab({ sampleLoaded }: { sampleLoaded?: boolean }) {
  const [options, setOptions] = useState<any>(null);
  const [project, setProject] = useState<string | undefined>();
  const [version, setVersion] = useState<string | undefined>();
  const [by, setBy] = useState<'version' | 'label'>(sampleLoaded ? 'label' : 'version');
  const [label, setLabel] = useState(sampleLoaded ? 'lastcleared-sample' : '');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await call('releaseOptions');
    if (!r.ok) return setError(r.error);
    setOptions(r.data);
    const preferred = r.data.projects?.find((p: any) => p.key === r.data.sampleProjectKey) ?? (r.data.projects?.length === 1 ? r.data.projects[0] : undefined);
    if (preferred) setProject(preferred.key);
  }
  useEffect(() => {
    load();
  }, []);
  if (error && !options) return <ErrorBox error={error} onRetry={load} />;
  if (!options) return <Busy what="Loading releases" />;
  const projectOptions = options.projects.map((p: any) => ({ label: `${p.key} · ${p.name}`, value: p.key }));
  const versions = options.projects.find((p: any) => p.key === project)?.versions ?? [];
  const versionOptions = versions.map((v: any) => ({ label: `${v.name}${v.released ? ' (released)' : ''}`, value: v.name }));

  async function check() {
    setBusy(true);
    setError('');
    setResult(null);
    const r = await call('releaseCheck', by === 'label' ? { projectKey: project, label } : { projectKey: project, version });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setResult(r.data);
  }

  return (
    <Stack space="space.300">
      <Text>
        Choose a Jira release (fix version), or a label. LastCleared checks the issues you can see individually and together. Issues hidden by Jira permissions are outside this check. This works whether or not the workflow rule is installed.
      </Text>
      <Inline space="space.100">
        <Button isDisabled={busy} appearance={by === 'version' ? 'primary' : 'default'} onClick={() => { setBy('version'); setResult(null); setError(''); }}>
          By release
        </Button>
        <Button isDisabled={busy} appearance={by === 'label' ? 'primary' : 'default'} onClick={() => { setBy('label'); setResult(null); setError(''); }}>
          By label
        </Button>
      </Inline>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box xcss={{ width: '100%' }}>
        <Stack space="space.050">
          <Label labelFor="rel-project">Project</Label>
          <ChoiceField isDisabled={busy} inputId="rel-project" placeholder="Choose a project" options={projectOptions} value={projectOptions.find((o: any) => o.value === project)} onChange={(o: any) => { setProject(o?.value); setVersion(undefined); setResult(null); setError(''); }} />
        </Stack>
        </Box>
        {by === 'version' ? (
          <Stack space="space.050">
            <Label labelFor="rel-version">Release</Label>
            <ChoiceField isDisabled={busy} inputId="rel-version" options={versionOptions} value={versionOptions.find((o: any) => o.value === version)} onChange={(o: any) => { setVersion(o?.value); setResult(null); setError(''); }} />
          </Stack>
        ) : (
          <Stack space="space.050">
            <Label labelFor="rel-label">Label</Label>
            <Textfield isDisabled={busy} id="rel-label" value={label} onChange={(e: any) => { setLabel(e.target.value); setResult(null); setError(''); }} />
          </Stack>
        )}
        <Button appearance="primary" isDisabled={!project || (by === 'version' ? !version : !label) || busy} onClick={check}>
          Check release
        </Button>
      </Inline>
      {by === 'version' && project && !versions.length ? <Text color="color.text.subtle">This project has no releases (fix versions). Create one in Jira under Releases, then add issues to it.</Text> : null}
      {busy ? <Busy what="Checking every change" /> : null}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {result ? (
        <Stack space="space.200">
          <Measures items={[[ 'Visible issues',result.issues.length],['Ready',result.issues.filter((i:any)=>i.ready).length],['Blockers',result.blockers.length]]}/>
          {result.ready ? (
            <SectionMessage appearance="success" title={`✓ No blockers found on visible issues in ${result.version}`}>
              <Text>{`All ${result.issues.length} visible issue(s) passed the check. A reviewer may have documented a change above a company limit.`}</Text>
            </SectionMessage>
          ) : (
            <SectionMessage appearance="warning" title={`Blocked: ${result.blockers.length} problem(s) stop ${result.version}`}>
              {result.blockers.map((b: any, i: number) => (
                <Text key={i}>{`• ${b.message}`}</Text>
              ))}
            </SectionMessage>
          )}
          <DynamicTable
            label={`Issues in ${result.version}`}
            head={{ cells: [{ key: 'k', content: 'Issue' }, { key: 's', content: 'Summary' }, { key: 'st', content: 'Jira status' }, { key: 'lc', content: 'LastCleared' }, { key: 'r', content: 'Release' }] }}
            rows={result.issues.map((i: any) => ({
              key: i.issueKey,
              cells: [
                { key: 'k', content: <IssueLink issueKey={i.issueKey} /> },
                { key: 's', content: i.summary },
                { key: 'st', content: i.status },
                {
                  key: 'lc',
                  content: i.changes.length ? (
                    <Stack space="space.050">
                      {i.changes.map((c: any) => (
                        <Inline key={c.changeId} space="space.050" alignBlock="center" shouldWrap>
                          <StateLozenge state={c.state} />
                          <Text>{`${c.characteristicName}${c.total !== null ? `, total ${withUnit(c.total, c.unit)}` : ''}`}</Text>
                        </Inline>
                      ))}
                    </Stack>
                  ) : i.notDeviceReason ? (
                    <Text>{`Not a device change: ${i.notDeviceReason}`}</Text>
                  ) : (
                    <Lozenge appearance="removed">No assessment</Lozenge>
                  ),
                },
                { key: 'r', content: i.ready ? <Lozenge appearance="success">✓ Ready</Lozenge> : <Lozenge appearance="removed">✗ Blocked</Lozenge> },
              ],
            }))}
          />
          {result.combined.length ? (
            <Stack space="space.100">
              <Heading as="h3" size="small">
                All changes together
              </Heading>
              <Text size="small" color="color.text.subtle">Counted changes only: held, draft and withdrawn changes do not count until a reviewer documents them.</Text>
              {result.combined.map((c: any) => (
                <Text key={`${c.baselineId}-${c.characteristicId}`}>
                  {c.total === null
                    ? `${c.characteristicName}: not a number, so it cannot be added up. Each change goes to a person.`
                    : `${c.characteristicName}: total since clearance ${c.total}${c.unit ? ' ' + c.unit : ''}${c.overLimit ? ' — past the company limit, so every earlier decision on it was reopened for a reviewer' : ''}.`}
                </Text>
              ))}
            </Stack>
          ) : null}
          <Text size="small" color="color.text.subtle">{`Checked ${result.checkedAt.replace('T', ' ').slice(0, 16)} UTC. A reviewer still decides each change; this view only shows what is open.`}</Text>
        </Stack>
      ) : null}
    </Stack>
  );
}

// ---------------- Missed work ----------------

const STATUS_WORD: Record<string, { text: string; appearance: any }> = {
  found: { text: 'Found', appearance: 'moved' },
  none: { text: 'None found', appearance: 'default' },
  could_not_check: { text: 'Could not check', appearance: 'removed' },
};

function StatusLozenge({ status }: { status: string }) {
  const s = STATUS_WORD[status] ?? STATUS_WORD.could_not_check;
  return <Lozenge appearance={s.appearance}>{s.text}</Lozenge>;
}

export function MissedWorkTab() {
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function check(page = 1) {
    setBusy(true);
    setError('');
    setResult(null);
    const r = await call('missedWork', { page });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setResult(r.data);
  }

  return (
    <Stack space="space.300">
      <Text>
        Looks at the work connected to every assessed device change (parent, child, blocking and linked issues, and connected pull requests and deployments) and lists connected work nobody
        assessed. It asks Teamwork Graph as you, and Jira issue links as a backup. Each result says where it came from.
      </Text>
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={busy} onClick={() => check()}>
          {result ? 'Check again' : 'Check for missed work'}
        </Button>
        {busy ? <Busy what="Asking Teamwork Graph and Jira" /> : null}
      </Inline>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {result ? (
        <Stack space="space.200">
          <Measures items={[[ 'Issues checked',result.checkedIssues],['In scope',result.totalIssues],['Page',result.page+' / '+result.pages]]}/>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Heading as="h3" size="small">
              Coverage on this page
            </Heading>
            <StatusLozenge status={result.overall} />
            {result.pages > 1 ? (
              <Inline space="space.100" alignBlock="center">
                <Button isDisabled={result.page === 1} onClick={() => check(result.page - 1)}>Previous</Button>
                <Text>Page {result.page} of {result.pages} ({result.checkedIssues} of {result.totalIssues} issues)</Text>
                <Button isDisabled={!result.nextPage} onClick={() => check(result.nextPage)}>Next</Button>
              </Inline>
            ) : null}
          </Inline>
          <SectionMessage appearance="information">
            <Text>{result.note}</Text>
          </SectionMessage>
          {result.items.length ? (
            <DynamicTable
              label="Connected work with no assessment"
              head={{ cells: [{ key: 'k', content: 'Issue' }, { key: 's', content: 'Summary' }, { key: 'st', content: 'Status' }, { key: 'r', content: 'Connection' }, { key: 'src', content: 'Found by' }, { key: 'a', content: 'Next step' }] }}
              rows={result.items.map((i: any) => ({
                key: i.key,
                cells: [
                  { key: 'k', content: <IssueLink issueKey={i.key} /> },
                  { key: 's', content: i.summary },
                  { key: 'st', content: i.status },
                  { key: 'r', content: `${i.relation} ${i.connectedTo}` },
                  { key: 'src', content: i.sources.join(' + ') },
                  {
                    key: 'a',
                    content: (
                      <Link href={`/browse/${i.key}`} openNewTab>
                        Assess in its LastCleared panel
                      </Link>
                    ),
                  },
                ],
              }))}
            />
          ) : (
            <Text>{result.overall === 'none' ? 'None found in the work you can see.' : 'Nothing could be checked.'}</Text>
          )}
          {result.development.length ? (
            <Stack space="space.100">
              <Heading as="h4" size="xsmall">
                Code and deployments connected to assessed changes (Teamwork Graph)
              </Heading>
              {result.development.map((d: any, i: number) => (
                <Inline key={i} space="space.100" shouldWrap>
                  <IssueLink issueKey={d.issueKey} />
                  <Text>{`${d.kind}: ${d.title}`}</Text>
                  {d.documented ? <Lozenge appearance="success">Change documented</Lozenge> : <Lozenge appearance="removed">No completed decision</Lozenge>}
                </Inline>
              ))}
            </Stack>
          ) : null}
          <DynamicTable
            label="Where we looked"
            head={{ cells: [{ key: 'k', content: 'Assessed issue' }, { key: 't', content: 'Teamwork Graph: linked work' }, { key: 'd', content: 'Teamwork Graph: code' }, { key: 'j', content: 'Jira links (backup)' }] }}
            rows={result.reports.map((r: any) => ({
              key: r.issueKey,
              cells: [
                { key: 'k', content: <IssueLink issueKey={r.issueKey} /> },
                { key: 't', content: <StatusLozenge status={r.teamworkGraph} /> },
                { key: 'd', content: <StatusLozenge status={r.development} /> },
                { key: 'j', content: <StatusLozenge status={r.jiraLinks} /> },
              ],
            }))}
          />

        </Stack>
      ) : null}
    </Stack>
  );
}

// ---------------- Reports ----------------

export function ReportsTab({ home }: { home: any }) {
  const opts = deviceOptions(home);
  const [device, setDevice] = useState<string | undefined>(opts[0]?.value);
  const [csv, setCsv] = useState<any>(null);
  const [since, setSince] = useState<any>(null);
  const [published, setPublished] = useState<any>(null);
  const [records, setRecords] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  async function run(name: string, label: string, payload: any, set: (d: any) => void) {
    setBusy(label);
    setError('');
    const r = await call(name, payload);
    setBusy('');
    if (!r.ok) return setError(r.error);
    set(r.data);
  }

  return (
    <Stack space="space.300">
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="rep-device">Device</Label>
          <ChoiceField inputId="rep-device" options={opts} value={opts.find((o: any) => o.value === device)} onChange={(o: any) => { setDevice(o?.value); setSince(null); setPublished(null); }} />
        </Stack>
      </Inline>
      {!opts.length ? <Text>Add a device first.</Text> : null}

      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3" size="small">
            Changes since clearance
          </Heading>
          <Inline><Lozenge appearance="new">Draft for expert review</Lozenge></Inline>
          <Text>
            Check counted changes and outstanding work before sharing the draft with a reviewer.
          </Text>
          <Inline space="space.100" shouldWrap>
            <Button appearance="primary" isDisabled={!device || !!busy} onClick={() => run('reportChangesSince', 'Building the list', { baselineId: device }, setSince)}>
              Show changes since clearance
            </Button>
            <Button isDisabled={!device || !!busy} onClick={() => run('publishSummary', 'Publishing to Confluence', { baselineId: device }, setPublished)}>
              Publish printable evidence summary to Confluence
            </Button>
          </Inline>
          {published?.url ? (
            <Text>
              Published:{' '}
              <Link href={published.url} openNewTab>
                {published.title}
              </Link>
              {' '}(print or export to PDF from Confluence).
            </Text>
          ) : null}
          {since ? (
            <Stack space="space.150">
              <SectionMessage appearance="warning" title="Draft for expert review">
                <Text>{since.notice}</Text>
              </SectionMessage>
              <Inline space="space.100" alignBlock="center">
                <Text>{`${since.deviceName} · ${since.clearanceNumber ? `510(k) ${since.clearanceNumber} · ` : ''}cleared version ${since.clearedVersion} on ${since.clearedOn}`}</Text>
                <SampleBadge show={since.isSample} />
              </Inline>
              {since.characteristics.map((c: any) => (
                <Stack key={c.name} space="space.050">
                  <Heading as="h4" size="xsmall">
                    {c.name}
                  </Heading>
                  <Text>{`Cleared ${withUnit(c.clearedValue, c.unit)}, now ${withUnit(c.currentValue, c.unit)}. Total since clearance: ${c.total ?? 'not a number'}. Company limits: ${c.limits}.`}</Text>
                  {c.changes.length ? (
                    <DynamicTable
                      label={`Changes to ${c.name}`}
                      head={{ cells: [{ key: 'k', content: 'Issue' }, { key: 'f', content: 'From' }, { key: 't', content: 'To' }, { key: 's', content: 'Step' }, { key: 'r', content: 'Running total' }, { key: 'b', content: 'Counts because' }, { key: 'd', content: 'Decision' }] }}
                      rows={c.changes.map((x: any, i: number) => ({
                        key: `${c.name}-${i}`,
                        cells: [
                          { key: 'k', content: <IssueLink issueKey={x.issueKey === 'Past change' ? null : x.issueKey} /> },
                          { key: 'f', content: x.from },
                          { key: 't', content: x.to },
                          { key: 's', content: x.step ?? '' },
                          { key: 'r', content: x.runningTotal ?? '' },
                          { key: 'b', content: x.basis },
                          { key: 'd', content: x.decision },
                        ],
                      }))}
                    />
                  ) : (
                    <Text color="color.text.subtle">No counted changes.</Text>
                  )}
                </Stack>
              ))}
              <Heading as="h4" size="xsmall">
                Open items not yet counted
              </Heading>
              {since.openItems.length ? (
                since.openItems.map((o: any, i: number) => (
                  <Inline key={i} space="space.100">
                    <IssueLink issueKey={o.issueKey} />
                    <Text>{`${o.characteristic}: ${o.state}`}</Text>
                  </Inline>
                ))
              ) : (
                <Text>None.</Text>
              )}
            </Stack>
          ) : null}
        </Stack>
      </Box>

      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3" size="small">
            CSV export
          </Heading>
          <Text>Cells that start with =, +, - or @ are made safe so a spreadsheet cannot run them as formulas.</Text>
          <Inline space="space.100" shouldWrap>
            <Button isDisabled={!!busy} onClick={() => run('reportLedgerCsv', 'Building the ledger CSV', { baselineId: device }, setCsv)}>
              Ledger CSV
            </Button>
            <Button isDisabled={!!busy} onClick={() => run('reportDecisionsCsv', 'Building the decisions CSV', {}, setCsv)}>
              Decisions CSV
            </Button>
          </Inline>
          {csv ? (
            <Stack space="space.050">
              <Label labelFor="csv-out">{`${csv.filename} (${csv.rowCount} rows). Select all, copy, and save as a .csv file.`}</Label>
              <TextArea id="csv-out" value={csv.csv} isReadOnly />
            </Stack>
          ) : null}
        </Stack>
      </Box>

      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3" size="small">
            Confluence records check
          </Heading>
          <Text>Compares every page LastCleared wrote with the version it wrote, to catch edited or deleted records.</Text>
          <Inline>
            <Button isDisabled={!!busy} onClick={() => run('checkRecords', 'Checking Confluence records', {}, setRecords)}>
              Check records
            </Button>
          </Inline>
          {records ? (
            <DynamicTable
              label="Confluence records"
              emptyView={<Text>No Confluence records yet.</Text>}
              head={{ cells: [{ key: 'p', content: 'Page' }, { key: 'k', content: 'For' }, { key: 's', content: 'State' }] }}
              rows={records.map((r: any) => ({
                key: r.pageId,
                cells: [
                  { key: 'p', content: r.url ? <Link href={r.url} openNewTab>{r.title}</Link> : r.title },
                  { key: 'k', content: r.kind === 'baseline' ? 'Baseline' : r.issueKey ?? 'Decision' },
                  {
                    key: 's',
                    content:
                      r.state === 'ok' ? (
                        <Lozenge appearance="success">✓ Matches</Lozenge>
                      ) : r.state === 'edited' ? (
                        <Lozenge appearance="moved">{`⚠ Edited (v${r.version} → v${r.liveVersion})`}</Lozenge>
                      ) : r.state === 'missing' ? (
                        <Lozenge appearance="removed">✗ Missing</Lozenge>
                      ) : (
                        <Lozenge>Could not check</Lozenge>
                      ),
                  },
                ],
              }))}
            />
          ) : null}
        </Stack>
      </Box>
      {busy ? <Busy what={busy} /> : null}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Stack>
  );
}

// ---------------- Setup check ----------------

const SETUP_WORD: Record<string, { text: string; appearance: any }> = {
  ready: { text: '✓ Ready', appearance: 'success' },
  needs_action: { text: '⚠ Needs action', appearance: 'moved' },
  could_not_check: { text: '? Not checked', appearance: 'default' },
  optional: { text: 'Optional', appearance: 'new' },
};

export function SetupCheck() {
  const [data, setData] = useState<any>(null);
  const [rovoOn, setRovoOn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [daily, setDaily] = useState<{ ok: boolean; text: string } | null>(null);

  async function runDaily() {
    setBusy(true);
    setDaily(null);
    const r = await call('runDailyCheck');
    setBusy(false);
    if (!r.ok) return setDaily({ ok: false, text: r.error });
    const d = r.data;
    setDaily(
      d.error
        ? { ok: false, text: `The daily check ran but hit a problem: ${d.error}` }
        : { ok: true, text: `Daily check finished: ${d.problemsFound} problem(s) found, ${d.commentsPosted} new Jira comment(s), ${d.shippedFound} change(s) found shipped without a decision. A problem is only commented on once.` },
    );
    load();
  }

  async function load() {
    setBusy(true);
    const [r, ro] = await Promise.all([call('setupCheck'), rovo.isEnabled().catch(() => null)]);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setError('');
    setData(r.data);
    setRovoOn(ro);
  }
  useEffect(() => {
    load();
  }, []);
  if (error && !data) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return <Busy what="Checking setup" />;
  const items = data.items.map((i: any) =>
    i.id === 'rovo' && rovoOn !== null
      ? {
          ...i,
          state: rovoOn ? 'ready' : 'needs_action',
          detail: rovoOn ? 'Rovo is on for this site. Ask "LastCleared Guide" in Rovo Chat.' : 'Rovo is not on for this site, so the agent cannot be used. Everything else works.',
          fix: rovoOn ? undefined : 'Site admin: turn on Rovo in Atlassian Administration.',
        }
      : i,
  );
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Heading as="h3" size="small">
            Setup check
          </Heading>
          <Inline space="space.100">
            <Button appearance="subtle" isDisabled={busy} onClick={runDaily}>
              Run the daily check now
            </Button>
            <Button appearance="subtle" isDisabled={busy} onClick={load}>
              Check again
            </Button>
          </Inline>
        </Inline>
        {daily ? (
          <SectionMessage appearance={daily.ok ? 'success' : 'error'} title={daily.ok ? 'Daily check ran' : 'Daily check problem'}>
            <Text>{daily.text}</Text>
          </SectionMessage>
        ) : null}
        <DynamicTable
          label="Setup check"
          head={{ cells: [{ key: 'w', content: 'Part' }, { key: 's', content: 'State' }, { key: 'd', content: 'Details and fix' }] }}
          rows={items.map((i: any) => ({
            key: i.id,
            cells: [
              { key: 'w', content: i.label },
              { key: 's', content: <Lozenge appearance={(SETUP_WORD[i.state] ?? SETUP_WORD.could_not_check).appearance}>{(SETUP_WORD[i.state] ?? SETUP_WORD.could_not_check).text}</Lozenge> },
              {
                key: 'd',
                content: (
                  <Stack space="space.050">
                    <Text>{i.detail}</Text>
                    {i.fix && i.fix !== i.detail ? <Text size="small" color="color.text.subtle">{`Fix: ${i.fix}`}</Text> : null}
                  </Stack>
                ),
              },
            ],
          }))}
        />
      </Stack>
    </Box>
  );
}

export { STATE_LABEL };
