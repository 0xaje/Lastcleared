// Confluence page bodies (storage format) for baselines and decision records. No Forge imports.
// Every value is escaped: text from Jira or users is data, never markup.
import type { Baseline, Change, Decision, ReopenEvent } from './types';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const OUTCOME: Record<string, string> = {
  document_to_file: 'Document to file',
  new_510k_likely: 'New 510(k) likely',
  more_evidence: 'More evidence needed',
};

function table(head: string[], rows: unknown[][]): string {
  return (
    '<table><tbody><tr>' +
    head.map((h) => `<th>${esc(h)}</th>`).join('') +
    '</tr>' +
    rows.map((r) => '<tr>' + r.map((c) => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') +
    '</tbody></table>'
  );
}

function notice(isSample: boolean): string {
  const parts = [
    '<p><em>Created by LastCleared. This is a recorded decision by a named reviewer. It is not an FDA decision, not software validation, and not a 21 CFR Part 11 electronic signature. No patient information is stored.</em></p>',
  ];
  if (isSample) parts.unshift('<p><strong>Fictional sample data.</strong> Not a real device. Limits are example limits set for this demo, not FDA numbers.</p>');
  return parts.join('');
}

export function baselinePageTitle(b: Baseline): string {
  return `LastCleared baseline: ${b.deviceName} v${b.version}.${b.revision}`.slice(0, 250);
}

export function baselinePageBody(b: Baseline, limitOwnerNames: Record<string, string> = {}): string {
  return (
    notice(b.isSample) +
    `<h2>${esc(b.deviceName)}</h2>` +
    table(
      ['510(k) number', 'Cleared version', 'Cleared on', 'Baseline version', 'Revision'],
      [[b.clearanceNumber ?? 'Not recorded', b.clearedVersion, b.clearedOn, b.version, b.revision]],
    ) +
    '<h3>Characteristics and company limits</h3>' +
    '<p>Limits belong to the company, not the FDA. Each limit has a written reason and an owner.</p>' +
    table(
      ['Characteristic', 'Kind', 'Cleared value', 'Max increase', 'Max decrease', 'Sensitivity', 'Limit reason', 'Limit owner', 'Set on'],
      b.characteristics.map((c) => [
        c.name,
        c.kind,
        `${c.clearedValue}${c.unit ? ' ' + c.unit : ''}`,
        c.maxIncrease ?? '—',
        c.maxDecrease ?? '—',
        c.sensitivity,
        c.limitReason ?? '—',
        c.limitOwnerAccountId ? limitOwnerNames[c.limitOwnerAccountId] ?? 'Recorded account' : '—',
        c.limitSetOn ?? '—',
      ]),
    )
  );
}

export interface DecisionRecordInput {
  decision: Decision;
  change: Change;
  baseline: Baseline;
  characteristicName: string;
  unit?: string;
  thisChange: string | null;
  total: string | null;
  limits: string;
  includedIssueKeys: string[];
  reopens: Array<{ event: ReopenEvent; issueKey: string | null }>;
  reviewerName: string;
  questionSummary: string;
}

export function decisionPageTitle(i: DecisionRecordInput): string {
  return `LastCleared decision: ${i.change.issueKey ?? 'past change'} ${OUTCOME[i.decision.outcome]} ${i.decision.decidedAt.slice(0, 16).replace('T', ' ')}`.slice(0, 250);
}

export function decisionPageBody(i: DecisionRecordInput): string {
  const u = i.unit ? ' ' + i.unit : '';
  return (
    notice(Boolean(i.decision.isSample)) +
    `<h2>${esc(OUTCOME[i.decision.outcome])}</h2>` +
    table(
      ['Jira issue', 'Device', 'Characteristic', 'From', 'To', 'This change', 'Total since clearance', 'Company limit'],
      [[i.change.issueKey ?? 'Past change', i.baseline.deviceName, i.characteristicName, i.change.startingValue + u, i.change.newValue + u, (i.thisChange ?? '—') + (i.thisChange ? u : ''), (i.total ?? '—') + (i.total ? u : ''), i.limits]],
    ) +
    `<h3>Reason</h3><p>${esc(i.decision.reason)}</p>` +
    table(
      ['Reviewer', 'Decided at (UTC)', 'Change revision', 'Baseline', 'Replaces decision'],
      [[i.reviewerName, i.decision.decidedAt, i.decision.changeRevision, `v${i.baseline.version}.${i.baseline.revision}`, i.decision.replacesDecisionId ?? '—']],
    ) +
    `<h3>Changes included in the total</h3><p>${esc(i.includedIssueKeys.join(', ') || 'None')}</p>` +
    `<h3>FDA question check (points toward, not a final answer)</h3><p>${esc(i.questionSummary)}</p>` +
    (i.reopens.length
      ? '<h3>Earlier decisions reopened by this change</h3>' +
        table(
          ['Decision on', 'Cause', 'Result', 'Reason'],
          i.reopens.map((r) => [r.issueKey ?? 'past change', r.event.cause.replace(/_/g, ' '), r.event.result?.replace(/_/g, ' ') ?? 'open', r.event.resultReason ?? '']),
        )
      : '') +
    (i.decision.reliesOnCharacteristicIds.length
      ? `<p>The reasoning relies on: ${esc(i.decision.reliesOnCharacteristicIds.join(', '))}. A change to any of them reopens this decision.</p>`
      : '') +
    `<p>Decision ID: ${esc(i.decision.id)}</p>`
  );
}
