// Jira issue context: a short summary that Jira shows on every issue without anyone adding it.
// It reads the same backend as the issue panel and only points to the panel for actions,
// so a held change is visible the moment someone opens the issue.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { mainReason, withUnit } from '../ui/text';
import { cardStyle, call, ErrorBox, SampleBadge, StateLozenge } from './common';

function App() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  async function load() {
    const r = await call('issueView');
    if (!r.ok) return setError(r.error);
    setError('');
    setData(r.data);
  }
  useEffect(() => {
    load();
  }, []);

  if (error && !data) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return <Spinner label="Loading LastCleared" />;

  const active = (data.changes || []).filter((v: any) => v.change.lifecycle !== 'withdrawn');
  const openPanel = 'To act, open the LastCleared panel: select the Apps button under the issue title, then LastCleared.';

  if (!(data.devices || []).length) {
    return <Text>No cleared device is set up in LastCleared yet.</Text>;
  }
  if (data.notDevice) {
    return <Text>{`Recorded as not a device change: ${data.notDevice.reason}`}</Text>;
  }
  if (!active.length) {
    return (
      <Stack space="space.100">
        <Text>No device change is recorded on this issue.</Text>
        <Text size="small" color="color.text.subtle">
          {`If it changes the device software, record it so it counts in the total since clearance. ${openPanel}`}
        </Text>
      </Stack>
    );
  }

  const openReopens = active.reduce((n: number, v: any) => n + (v.reopensCaused || []).filter((r: any) => r.isOpen).length, 0);
  return (
    <Stack space="space.150">
      {active.map((v: any) => {
        const a = v.assessment;
        return (
          <Box key={v.change.id} xcss={cardStyle}><Stack space="space.100">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <StateLozenge state={a.state} />
              <SampleBadge show={v.change.isSample} />
            </Inline>
            <Text weight="semibold">{v.characteristicName}</Text>
            {a.thisChange !== null && a.thisChange !== undefined ? (
              <Stack space="space.050"><Text size="small">This change {withUnit(a.thisChange,v.unit)}</Text><Text weight="bold">{v.change.lifecycle==='draft'?'Proposed total':'Since clearance'} {withUnit(a.total,v.unit)}</Text></Stack>
            ) : null}
            {v.change.lifecycle==='draft'?<Text size="small">Draft only. The counted value has not changed.</Text>:null}
            <Text size="small">{mainReason(a.reasonCodes || [])}</Text>
          </Stack></Box>
        );
      })}
      {openReopens ? (
        <SectionMessage appearance="warning">
          <Text>{`${openReopens} earlier decision(s) need another look because of this issue.`}</Text>
        </SectionMessage>
      ) : null}
      <Text size="small" color="color.text.subtle">
        {openPanel}
      </Text>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
