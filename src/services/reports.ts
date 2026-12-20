// Reports and exports (CLAUDE.md 7J): CSV of the ledger and decisions (formula-safe), a printable
// evidence summary for one device, and a draft "changes since last clearance" list. All numbers come
// from the same ledger code as the screens. The draft is labelled for expert review.
import { toCsv } from '../core/csv';
import { buildLedger, effectiveDecision } from '../core/ledger';
import { esc } from '../core/records';
import type { Baseline } from '../core/types';
import type { ConfluencePort } from '../platform/ports';
import { transactChunked } from '../storage/kv';
import { Repo, type Snapshot } from '../storage/repo';
import { OUTCOME_TEXT, STATE_LABEL } from '../ui/text';
import { CONFLUENCE_HELP } from './records';
import { assessIn, currentBaselines, LastClearedService, UserError } from './service';

const COUNT_WORDS: Record<string, string> = {
  documented: 'Documented to file',
  past_change: 'Past change (entered at setup)',
  shipped_without_decision: 'Shipped without a completed decision (problem)',
};

export interface ChangesSinceClearance {
  deviceName: string;
  clearanceNumber?: string;
  clearedVersion: string;
  clearedOn: string;
  baselineVersion: number;
  isSample: boolean;
  characteristics: Array<{
    name: string;
    unit?: string;
    clearedValue: string;
    currentValue: string;
    total: string | null;
    limits: string;
    changes: Array<{ issueKey: string; from: string; to: string; step: string | null; runningTotal: string | null; basis: string; decision: string }>;
  }>;
  openItems: Array<{ issueKey: string; characteristic: string; state: string }>;
  notice: string;
}

export class ReportsService {
  constructor(readonly svc: LastClearedService, readonly confluence: ConfluencePort | null) {}

  private async visibleSnapshot(): Promise<{ s: Snapshot; visible: Set<string> }> {
    const s = await this.svc.repo.snapshot();
    const visible = new Set((await this.svc.visibleChanges(s)).map((c) => c.id));
    return { s, visible };
  }

  private baseline(s: Snapshot, baselineId: string): Baseline {
    const b = currentBaselines(s.baselines).find((x) => x.id === baselineId) ?? s.baselines.find((x) => x.id === baselineId);
    if (!b) throw new UserError('Choose a device.', 'not_found');
    return b;
  }

  async ledgerCsv(baselineId?: string) {
    const { s, visible } = await this.visibleSnapshot();
    const baselines = baselineId ? [this.baseline(s, baselineId)] : currentBaselines(s.baselines);
    const rows: unknown[][] = [[
      'Device', 'Baseline version', 'Characteristic', 'Unit', 'Cleared value', 'Order', 'Jira issue', 'Counts because',
      'Starting value', 'New value', 'Step', 'Running total', 'Over company limit', 'Problem', 'Sample data',
    ]];
    for (const b of baselines) {
      for (const c of b.characteristics) {
        const ledger = buildLedger(b, c, s.changes, s.decisions);
        ledger.rows.forEach((r, i) => {
          rows.push([
            b.deviceName, `${b.version}.${b.revision}`, c.name, c.unit ?? '', c.clearedValue, i + 1,
            visible.has(r.changeId) ? r.issueKey ?? 'Past change' : 'Restricted', (COUNT_WORDS[r.countReason] ?? r.countReason) + (r.decisionReplaced ? ' (decision later replaced; still counts)' : ''),
            r.startingValue, r.newValue, r.step ?? '', r.runningTotal ?? '', r.overLimit ? 'Yes' : 'No', r.problem ?? '', r.isSample ? 'Fictional' : '',
          ]);
        });
      }
    }
    return { filename: 'lastcleared-ledger.csv', csv: toCsv(rows), rowCount: rows.length - 1 };
  }

  async decisionsCsv() {
    const { s, visible } = await this.visibleSnapshot();
    const names = await this.svc.jira.displayNames(s.decisions.map((d) => d.reviewerAccountId));
    const rows: unknown[][] = [[
      'Decided at (UTC)', 'Jira issue', 'Device', 'Characteristic', 'From', 'To', 'Outcome', 'Reason', 'Total at decision',
      'Reviewer', 'Replaces decision', 'Decision ID', 'Change revision', 'Sample data',
    ]];
    const sorted = [...s.decisions].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt) || a.id.localeCompare(b.id));
    for (const d of sorted) {
      const c = s.changes.find((x) => x.id === d.changeId);
      if (!c || !visible.has(c.id)) continue;
      const b = s.baselines.find((x) => x.id === c.baselineId);
      const ch = b?.characteristics.find((x) => x.id === c.characteristicId);
      rows.push([
        d.decidedAt, c.issueKey ?? 'Past change', b?.deviceName ?? '', ch?.name ?? c.characteristicId, c.startingValue, c.newValue,
        OUTCOME_TEXT[d.outcome] ?? d.outcome, d.reason, d.totalAtDecision ?? '', names[d.reviewerAccountId] ?? 'Named reviewer',
        d.replacesDecisionId ?? '', d.id, d.changeRevision, d.isSample ? 'Fictional' : '',
      ]);
    }
    // Reopened reviews are decisions too: include their results.
    for (const e of [...s.reopens].sort((a, b) => a.openedAt.localeCompare(b.openedAt))) {
      const c = s.changes.find((x) => x.id === e.decisionChangeId);
      if (!c || !visible.has(c.id) || !e.result) continue;
      rows.push([
        e.resolvedAt ?? '', c.issueKey ?? 'Past change', '', '', '', '', `Reopened review: ${e.result.replace(/_/g, ' ')}`, e.resultReason ?? '',
        e.totalAtOpen ?? '', e.resolvedBy ? names[e.resolvedBy] ?? 'Named reviewer' : 'LastCleared (system)', e.decisionId, e.id, '', e.isSample ? 'Fictional' : '',
      ]);
    }
    return { filename: 'lastcleared-decisions.csv', csv: toCsv(rows), rowCount: rows.length - 1 };
  }

  /** Draft list of changes since the last clearance, for a future 510(k). Not a submission. */
  async changesSinceClearance(baselineId: string): Promise<ChangesSinceClearance> {
    const { s, visible } = await this.visibleSnapshot();
    const b = this.baseline(s, baselineId);
    const characteristics = b.characteristics.map((c) => {
      const ledger = buildLedger(b, c, s.changes, s.decisions);
      return {
        name: c.name,
        unit: c.unit,
        clearedValue: c.clearedValue,
        currentValue: ledger.currentValue,
        total: ledger.total,
        limits: c.kind === 'number' ? `+${c.maxIncrease ?? 'none'} / -${c.maxDecrease ?? 'none'}` : 'Not a number: every change goes to a person',
        changes: ledger.rows.map((r) => {
          const d = effectiveDecision(r.changeId, s.decisions);
          return {
            issueKey: visible.has(r.changeId) ? r.issueKey ?? 'Past change' : 'Restricted',
            from: r.startingValue,
            to: r.newValue,
            step: r.step,
            runningTotal: r.runningTotal,
            basis: (COUNT_WORDS[r.countReason] ?? r.countReason) + (r.decisionReplaced ? ' (decision later replaced; still counts)' : ''),
            decision: d ? `${OUTCOME_TEXT[d.outcome]}: ${d.reason}` : 'No decision recorded',
          };
        }),
      };
    });
    const openItems = [];
    for (const c of s.changes) {
      if (c.baselineId !== b.id || c.lifecycle !== 'submitted' || !visible.has(c.id)) continue;
      const a = assessIn(s, c);
      if (a.state === 'documented_to_file' || a.counted) continue;
      openItems.push({ issueKey: c.issueKey ?? 'Past change', characteristic: b.characteristics.find((x) => x.id === c.characteristicId)?.name ?? '', state: STATE_LABEL[a.state] });
    }
    return {
      deviceName: b.deviceName,
      clearanceNumber: b.clearanceNumber,
      clearedVersion: b.clearedVersion,
      clearedOn: b.clearedOn,
      baselineVersion: b.version,
      isSample: b.isSample,
      characteristics,
      openItems,
      notice:
        'DRAFT for expert review. FDA guidance expects a new 510(k) to describe changes made since the last clearance; this list is a starting point built from recorded changes, not a submission and not a regulatory conclusion.',
    };
  }

  private summaryBody(r: ChangesSinceClearance): string {
    const table = (head: string[], rows: unknown[][]) =>
      '<table><tbody><tr>' + head.map((h) => `<th>${esc(h)}</th>`).join('') + '</tr>' +
      rows.map((row) => '<tr>' + row.map((c) => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
    return (
      (r.isSample ? '<p><strong>Fictional sample data.</strong> Not a real device.</p>' : '') +
      `<p><strong>${esc(r.notice)}</strong></p>` +
      table(['Device', '510(k) number', 'Cleared version', 'Cleared on', 'Baseline version'], [[r.deviceName, r.clearanceNumber ?? 'Not recorded', r.clearedVersion, r.clearedOn, r.baselineVersion]]) +
      r.characteristics.map((c) =>
        `<h3>${esc(c.name)}</h3><p>Cleared ${esc(c.clearedValue)}${esc(c.unit ? ' ' + c.unit : '')}, now ${esc(c.currentValue)}${esc(c.unit ? ' ' + c.unit : '')}. ${c.total === null ? 'Not a number, so it cannot be added up: every change goes to a person.' : `Total since clearance: ${esc(c.total)}${esc(c.unit ? ' ' + c.unit : '')}. Company limits: ${esc(c.limits)} (set by the company, not the FDA).`}</p>` +
        (c.changes.length
          ? table(['Jira issue', 'From', 'To', 'Step', 'Running total', 'Counts because', 'Decision'], c.changes.map((x) => [x.issueKey, x.from, x.to, x.step ?? '', x.runningTotal ?? '', x.basis, x.decision]))
          : '<p>No counted changes.</p>'),
      ).join('') +
      '<h3>Open items not yet counted</h3>' +
      (r.openItems.length ? table(['Jira issue', 'Characteristic', 'State'], r.openItems.map((o) => [o.issueKey, o.characteristic, o.state])) : '<p>None.</p>') +
      `<p><em>Created by LastCleared on ${esc(new Date().toISOString().slice(0, 10))}. Recorded decisions by named reviewers; not FDA approval, not software validation, not a 21 CFR Part 11 signature. No patient information is stored.</em></p>`
    );
  }

  /** Publishes the printable evidence summary to Confluence, where it can be printed or exported to PDF. */
  async publishSummary(baselineId: string) {
    const s = await this.svc.repo.snapshot();
    await this.svc.requireReviewer(s.settings);
    if (!this.confluence) throw new UserError(CONFLUENCE_HELP.not_connected);
    const space = await this.confluence.space(s.settings.confluenceSpaceKey ?? '');
    if (space.status !== 'ok' || !space.space) throw new UserError(CONFLUENCE_HELP[space.status]);
    const report = await this.changesSinceClearance(baselineId);
    const title = `LastCleared evidence summary: ${report.deviceName} v${report.baselineVersion} (${this.svc.now().slice(0, 16).replace('T', ' ')} UTC)`.slice(0, 250);
    const page = await this.confluence.createPage(space.space.id, title, this.summaryBody(report));
    await transactChunked(this.svc.repo.kv, [Repo.activityOp(this.svc.activity('report.summary_published', baselineId, undefined, { pageId: page.id }))]);
    return { title: page.title, url: page.url, pageId: page.id };
  }
}
