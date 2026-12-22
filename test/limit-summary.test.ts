import { expect, it } from 'vitest';
import { assess, baseline, change, char } from './helpers';
import { limitSummary } from '../src/ui/text';

const noLimits = baseline([char({ maxIncrease: undefined, maxDecrease: undefined })]);

it('does not claim a limit comparison at zero displacement', () => {
  for (const b of [noLimits, baseline()]) {
    const r = assess(change({ newValue: '10.00' }), { baseline: b });
    expect(r.reasonCodes).toContain('NO_VALUE_CHANGE');
    expect(r.reasonCodes).not.toContain('WITHIN_LIMIT');
    expect(limitSummary(r.reasonCodes, r.total)).toBe('No change.');
  }
});

it('keeps a missing directional limit on hold', () => {
  for (const newValue of ['9','11']) {
    const r = assess(change({ newValue }), { baseline: noLimits });
    expect(r.state).toBe('held');
    expect(limitSummary(r.reasonCodes, r.total)).toBe('No limit set for this direction.');
  }
});

it('distinguishes returning to baseline from an unchanged step above the limit', () => {
  const past = change({ newValue: '16', isPastChange: true });
  const run = (newValue: string) => assess(change({ startingValue: '16', newValue }), { changes: [past] });
  const back = run('10');
  expect(back.reasonCodes).not.toContain('WITHIN_LIMIT');
  expect(limitSummary(back.reasonCodes, back.total)).toBe('Back at the cleared value.');
  const same = run('16');
  expect(same.reasonCodes).toContain('NO_VALUE_CHANGE');
  expect(limitSummary(same.reasonCodes, same.total)).toBe('⚠ Over the limit.');
});

it('requires a real comparison for a positive limit message', () => {
  expect(limitSummary(['INVALID_NUMBER'], null)).toBe('Limit comparison unavailable.');
  expect(limitSummary(['WITHIN_LIMIT','LIMIT_MISSING_REASON'], '+1')).toBe('The limit needs a written reason.');
  expect(limitSummary(['AT_LIMIT'], '+5')).toBe('Exactly at the limit.');
  expect(limitSummary(['WITHIN_LIMIT'], '+1')).toBe('Within the limit.');
});
