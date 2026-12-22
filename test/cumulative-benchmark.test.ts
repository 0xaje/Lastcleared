import { expect, it } from 'vitest';
import { assess, change, documented } from './helpers';

// Enumerate all ordered triples in this small, explicitly bounded domain.
// Exclude histories that would already have crossed the company limit at B.
it('checks cumulative crossings, reversals and both boundaries against integer arithmetic', () => {
  const steps = [-3,-2,-1,1,2,3];
  const counts = { evaluated:0, excluded:0, over:0, under:0, boundary:0, inside:0,
    stepOnlyFlags:0, appFlags:0, extraFlags:0, missed:0, reversed:0 };
  for (const x of steps) for (const y of steps) for (const z of steps) {
    if (Math.abs(x+y)>5) { counts.excluded++; continue; }
    const a = change({ id:'A', startingValue:'10', newValue:String(10+x) });
    const b = change({ id:'B', startingValue:a.newValue, newValue:String(10+x+y) });
    const c = change({ id:'C', startingValue:b.newValue, newValue:String(10+x+y+z) });
    const decisions = [documented(a,'2026-03-01T00:00:00Z'), documented(b,'2026-04-01T00:00:00Z')];
    const r = assess(c,{changes:[a,b,c],decisions});
    const total = x+y+z;
    const expected = Math.abs(total)>5;
    const flagged = r.reasonCodes.includes('OVER_LIMIT');
    counts.evaluated++;
    if (x*y<0 || y*z<0) counts.reversed++;
    if (total>5) counts.over++;
    else if (total< -5) counts.under++;
    else if (Math.abs(total)===5) counts.boundary++;
    else counts.inside++;
    if (Math.abs(z)>5) counts.stepOnlyFlags++;
    if (flagged) counts.appFlags++;
    if (flagged && !expected) counts.extraFlags++;
    if (!flagged && expected) counts.missed++;
    expect(Number(r.total)).toBe(total);
    expect(Number(r.thisChange)).toBe(z);
    expect(r.changesIncluded).toEqual(['A','B']);
  }
  console.log('Bounded cumulative comparison',JSON.stringify(counts));
  expect(counts.evaluated+counts.excluded).toBe(steps.length**3);
  expect(counts.over).toBeGreaterThan(0);
  expect(counts.under).toBeGreaterThan(0);
  expect(counts.boundary).toBeGreaterThan(0);
  expect(counts.missed+counts.extraFlags).toBe(0);
});
