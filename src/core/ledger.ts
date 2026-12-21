// Which changes count toward the total since clearance, in a fixed order. No Forge imports.

import { cmp, eq, formatSigned, neg, parseDecimal, sign, sub } from './decimal';
import type { Baseline, Change, Characteristic, Decision } from './types';

/** Decisions for one change, oldest first. */
export function decisionsForChange(changeId: string, decisions: Decision[]): Decision[] {
  return decisions
    .filter((d) => d.changeId === changeId)
    .sort((a, b) => (a.decidedAt === b.decidedAt ? a.id.localeCompare(b.id) : a.decidedAt.localeCompare(b.decidedAt)));
}

/** The decision that currently stands for a change: the newest one that nothing replaced. */
export function effectiveDecision(changeId: string, decisions: Decision[]): Decision | undefined {
  const own = decisionsForChange(changeId, decisions);
  const replaced = new Set(own.map((d) => d.replacesDecisionId).filter(Boolean) as string[]);
  const standing = own.filter((d) => !replaced.has(d.id));
  return standing[standing.length - 1];
}

export type CountReason = 'documented' | 'past_change' | 'shipped_without_decision';

export interface CountedEntry {
  change: Change;
  orderAt: string;
  countReason: CountReason;
  /** Decision that made it count (first document_to_file), if any. */
  countingDecision?: Decision;
  /** Decision standing now, which may differ if it was replaced. */
  standingDecision?: Decision;
}

export function findCharacteristic(baseline: Baseline | null | undefined, id: string): Characteristic | undefined {
  return baseline?.characteristics.find((c) => c.id === id);
}

/**
 * Changes that count, for one characteristic of one baseline version, ordered by decision time then ID.
 * - Documented to file counts, and keeps counting even if that decision is later replaced.
 * - Past changes entered during setup count.
 * - A change that shipped without a completed decision counts (and is shown as a problem).
 * - Draft and withdrawn changes do not count.
 */
export function countedChanges(
  baseline: Baseline,
  characteristicId: string,
  changes: Change[],
  decisions: Decision[],
): CountedEntry[] {
  const entries: CountedEntry[] = [];
  for (const change of changes) {
    if (change.baselineId !== baseline.id) continue;
    if (change.baselineVersion !== baseline.version) continue;
    if (change.characteristicId !== characteristicId) continue;
    if (change.lifecycle !== 'submitted') continue;

    const own = decisionsForChange(change.id, decisions);
    const documented = own.find((d) => d.outcome === 'document_to_file');
    const standing = effectiveDecision(change.id, decisions);

    if (change.isPastChange) {
      entries.push({
        change,
        orderAt: change.recordedAt ?? change.updatedAt,
        countReason: 'past_change',
        countingDecision: documented,
        standingDecision: standing,
      });
    } else if (documented) {
      entries.push({
        change,
        orderAt: documented.decidedAt,
        countReason: 'documented',
        countingDecision: documented,
        standingDecision: standing,
      });
    } else if (change.shippedAt) {
      entries.push({
        change,
        orderAt: change.shippedAt,
        countReason: 'shipped_without_decision',
        standingDecision: standing,
      });
    }
  }
  entries.sort((a, b) =>
    a.orderAt === b.orderAt ? a.change.id.localeCompare(b.change.id) : a.orderAt.localeCompare(b.orderAt),
  );
  return entries;
}

export interface LedgerRow {
  changeId: string;
  issueKey?: string;
  countReason: CountReason;
  orderAt: string;
  startingValue: string; // value before this change, from the ledger
  recordedStartingValue: string; // what the change itself recorded
  newValue: string;
  step: string | null; // signed, numbers only
  runningTotal: string | null; // signed, numbers only
  includedChangeIds: string[];
  overLimit: boolean;
  problem?: 'shipped_without_decision' | 'starting_value_mismatch' | 'invalid_number';
  /** The decision that made it count was later replaced. The change still counts: the software really changed. */
  decisionReplaced?: boolean;
  isSample?: boolean;
}

export interface Ledger {
  baselineId: string;
  baselineVersion: number;
  characteristicId: string;
  clearedValue: string;
  currentValue: string;
  total: string | null;
  rows: LedgerRow[];
}

/** Builds the full ledger with running totals. Reversals simply bring the total back down. */
export function buildLedger(
  baseline: Baseline,
  characteristic: Characteristic,
  changes: Change[],
  decisions: Decision[],
): Ledger {
  const entries = countedChanges(baseline, characteristic.id, changes, decisions);
  const numeric = characteristic.kind === 'number';
  const cleared = numeric ? parseDecimal(characteristic.clearedValue) : null;
  const maxInc = parseDecimal(characteristic.maxIncrease);
  const maxDec = parseDecimal(characteristic.maxDecrease);

  let previous = characteristic.clearedValue;
  const included: string[] = [];
  const rows: LedgerRow[] = [];

  for (const entry of entries) {
    included.push(entry.change.id);
    const row: LedgerRow = {
      changeId: entry.change.id,
      issueKey: entry.change.issueKey,
      countReason: entry.countReason,
      orderAt: entry.orderAt,
      startingValue: previous,
      recordedStartingValue: entry.change.startingValue,
      newValue: entry.change.newValue,
      step: null,
      runningTotal: null,
      includedChangeIds: [...included],
      overLimit: false,
      decisionReplaced: !!(entry.countingDecision && entry.standingDecision && entry.standingDecision.id !== entry.countingDecision.id),
      isSample: entry.change.isSample,
    };
    if (entry.countReason === 'shipped_without_decision') row.problem = 'shipped_without_decision';

    if (numeric) {
      const prev = parseDecimal(previous);
      const next = parseDecimal(entry.change.newValue);
      const recordedStart = parseDecimal(entry.change.startingValue);
      if (!prev || !next || !cleared) {
        row.problem = 'invalid_number';
      } else {
        row.step = formatSigned(sub(next, prev));
        const total = sub(next, cleared);
        row.runningTotal = formatSigned(total);
        // A missing limit in the direction of the change is treated as over: never shown as safe.
        if (sign(total) > 0) row.overLimit = maxInc ? cmp(total, maxInc) > 0 : true;
        if (sign(total) < 0) row.overLimit = maxDec ? cmp(neg(total), maxDec) > 0 : true;
        if (!recordedStart || !eq(recordedStart, prev)) {
          row.problem = row.problem ?? 'starting_value_mismatch';
        }
      }
    } else if (entry.change.startingValue.trim() !== previous.trim()) {
      row.problem = row.problem ?? 'starting_value_mismatch';
    }

    rows.push(row);
    previous = entry.change.newValue;
  }

  let total: string | null = null;
  if (numeric && cleared) {
    const current = parseDecimal(previous);
    total = current ? formatSigned(sub(current, cleared)) : null;
  }

  return {
    baselineId: baseline.id,
    baselineVersion: baseline.version,
    characteristicId: characteristic.id,
    clearedValue: characteristic.clearedValue,
    currentValue: previous,
    total,
    rows,
  };
}

/**
 * A past change must come after every change already counted on that characteristic.
 * Inserting one earlier would change the step and total that later decisions were based on.
 * Returns the date (YYYY-MM-DD) of the latest counted change, or null when the date is fine.
 */
export function pastChangeTooEarly(
  baseline: Baseline,
  characteristicId: string,
  changes: Change[],
  decisions: Decision[],
  recordedAt: string,
): string | null {
  const counted = countedChanges(baseline, characteristicId, changes, decisions);
  const latest = counted.length ? counted[counted.length - 1].orderAt.slice(0, 10) : null;
  return latest && recordedAt <= latest ? latest : null;
}

export function pastChangeTooEarlyMessage(name: string, latest: string): string {
  return `A change to "${name}" already counts from ${latest}. Past changes must be dated after it, so earlier decisions keep the numbers they were based on. Record a later change on a Jira issue instead.`;
}
