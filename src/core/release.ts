// Release check (CLAUDE.md section 7G): every change separately, and all of them together.
// No Forge imports.

import { cmp, neg, parseDecimal, sign } from './decimal';
import { RELEASABLE_STATES, type Assessment } from './calculate';
import { buildLedger, findCharacteristic } from './ledger';
import type { Baseline, Change, Decision } from './types';

export interface ReleaseBlocker {
  changeId: string;
  issueKey?: string;
  kind: 'not_ready' | 'combined_over_limit' | 'combined_no_limit' | 'unassessed_issue';
  message: string;
}

export interface CombinedTotal {
  baselineId: string;
  characteristicId: string;
  characteristicName: string;
  unit?: string;
  total: string | null;
  overLimit: boolean;
  changeIds: string[];
}

export interface ReleaseResult {
  ready: boolean;
  blockers: ReleaseBlocker[];
  combined: CombinedTotal[];
}

export interface ReleaseInput {
  /** Changes on issues in this release, with their assessments. */
  items: Array<{ change: Change; assessment: Assessment }>;
  /** Issue keys in the release that have no change and no "not a device change" record. */
  unassessedIssueKeys: string[];
  baselines: Baseline[];
  changes: Change[];
  decisions: Decision[];
}

const STATE_WORDS: Record<string, string> = {
  draft: 'Draft', ready_for_decision: 'Ready for decision', held: 'Held', cannot_assess: 'Cannot assess',
  documented_to_file: 'Documented to file', new_510k_likely: 'New 510(k) likely', more_evidence: 'More evidence needed',
  out_of_date: 'Out of date', withdrawn: 'Withdrawn',
};

export function checkRelease(input: ReleaseInput): ReleaseResult {
  const blockers: ReleaseBlocker[] = [];

  // Separately.
  for (const { change, assessment } of input.items) {
    if (change.lifecycle === 'withdrawn') continue;
    if (!RELEASABLE_STATES.includes(assessment.state)) {
      blockers.push({
        changeId: change.id,
        issueKey: change.issueKey,
        kind: 'not_ready',
        message: `${change.issueKey ?? change.id} is "${STATE_WORDS[assessment.state] ?? assessment.state}", not documented to file.`,
      });
    }
  }
  for (const key of input.unassessedIssueKeys) {
    blockers.push({
      changeId: '',
      issueKey: key,
      kind: 'unassessed_issue',
      message: `${key} has no assessment. Record its change, or mark it "Not a device change" with a reason.`,
    });
  }

  // Together: the ledger total after every counted change, per characteristic touched by this release.
  const combined: CombinedTotal[] = [];
  const touched = new Map<string, Change[]>();
  for (const { change } of input.items) {
    if (change.lifecycle === 'withdrawn') continue;
    const key = `${change.baselineId}::${change.characteristicId}`;
    touched.set(key, [...(touched.get(key) ?? []), change]);
  }
  for (const [key, releaseChanges] of touched) {
    const [baselineId, characteristicId] = key.split('::');
    const baseline = input.baselines.find((b) => b.id === baselineId);
    const characteristic = findCharacteristic(baseline, characteristicId);
    if (!baseline || !characteristic) continue;
    const ledger = buildLedger(baseline, characteristic, input.changes, input.decisions);
    let overLimit = false;
    let noLimit = false;
    if (characteristic.kind === 'number' && ledger.total !== null) {
      const total = parseDecimal(ledger.total);
      if (total) {
        const limit = parseDecimal(sign(total) > 0 ? characteristic.maxIncrease : characteristic.maxDecrease);
        if (sign(total) !== 0) {
          if (!limit) noLimit = true;
          else overLimit = cmp(sign(total) > 0 ? total : neg(total), limit) > 0;
        }
      }
    }
    combined.push({
      baselineId,
      characteristicId,
      characteristicName: characteristic.name,
      unit: characteristic.unit,
      total: ledger.total,
      overLimit,
      changeIds: releaseChanges.map((c) => c.id),
    });
    if (overLimit || noLimit) {
      for (const c of releaseChanges) {
        blockers.push({
          changeId: c.id,
          issueKey: c.issueKey,
          kind: overLimit ? 'combined_over_limit' : 'combined_no_limit',
          message: overLimit
            ? `Together, changes to "${characteristic.name}" reach ${ledger.total}${characteristic.unit ? ' ' + characteristic.unit : ''} since clearance, past the company limit. Every reopened decision must be dealt with and recorded.`
            : `Together, changes to "${characteristic.name}" move it with no limit set in that direction.`,
        });
      }
    }
  }

  // Combined over-limit totals block only when a change is not documented with its reopens dealt with:
  // a documented change already passed a reviewer who saw the total. Keep blockers for undocumented ones.
  const documented = new Set(
    input.items.filter((i) => i.assessment.state === 'documented_to_file').map((i) => i.change.id),
  );
  const finalBlockers = blockers.filter(
    (b) => !(b.kind === 'combined_over_limit' || b.kind === 'combined_no_limit') || !documented.has(b.changeId),
  );

  return { ready: finalBlockers.length === 0, blockers: finalBlockers, combined };
}

