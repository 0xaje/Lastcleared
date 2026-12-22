import type { Change, ReopenEvent } from './types';

// Only permission-filtered changes may enter this projection. Never return event details.
export function reviewImpact(visible: Change[], history: ReopenEvent[]) {
  const allowed = new Set(visible.map(c => c.id));
  const submitted = visible.filter(c => c.lifecycle === 'submitted' && c.issueKey);
  const keys = new Set(submitted.map(c => c.issueKey));
  const events = history.filter(e => allowed.has(e.decisionChangeId));
  const byId = new Map(visible.map(c => [c.id,c.issueKey]));
  function examples(result: ReopenEvent['result']) {
    return [...new Set(events.filter(e => e.result === result)
      .map(e => byId.get(e.decisionChangeId)).filter((k): k is string => Boolean(k)))].sort().slice(0,4);
  }
  const sample = submitted.find(c => c.isSample)?.issueKey;
  return {
    assessedIssues: keys.size,
    reopened: events.length,
    autoClosed: events.filter(e => e.result === 'closed_no_longer_applies').length,
    reviewed: events.filter(e => e.result === 'reaffirmed' || e.result === 'replaced').length,
    open: events.filter(e => e.result === undefined).length,
    closedKeys: examples('closed_no_longer_applies'),
    reaffirmedKeys: examples('reaffirmed'),
    replacedKeys: examples('replaced'),
    sampleProject: sample?.split('-')[0] ?? '',
  };
}
