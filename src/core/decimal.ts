// Exact decimal arithmetic with scaled BigInt integers.
// No floating point anywhere, so 0.1 + 0.2 is exactly 0.3.
// No Forge imports: this file is shared by every screen, trigger, validator and action.

export interface Dec {
  units: bigint; // value = units / 10^scale
  scale: number;
}

const DECIMAL_PATTERN = /^[+-]?(\d+)(\.(\d+))?$/;
const MAX_DIGITS = 30;

export function parseDecimal(input: string | null | undefined): Dec | null {
  if (input === null || input === undefined) return null;
  const text = String(input).trim();
  const match = DECIMAL_PATTERN.exec(text);
  if (!match) return null;
  const whole = match[1];
  const fraction = match[3] ?? '';
  if (whole.length + fraction.length > MAX_DIGITS) return null;
  const negative = text.startsWith('-');
  const units = BigInt(whole + fraction) * (negative ? -1n : 1n);
  return normalize({ units, scale: fraction.length });
}

export function isDecimal(input: string | null | undefined): boolean {
  return parseDecimal(input) !== null;
}

function normalize(d: Dec): Dec {
  let { units, scale } = d;
  while (scale > 0 && units % 10n === 0n) {
    units /= 10n;
    scale -= 1;
  }
  return { units, scale };
}

function align(a: Dec, b: Dec): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  const ua = a.units * 10n ** BigInt(scale - a.scale);
  const ub = b.units * 10n ** BigInt(scale - b.scale);
  return [ua, ub, scale];
}

export function add(a: Dec, b: Dec): Dec {
  const [ua, ub, scale] = align(a, b);
  return normalize({ units: ua + ub, scale });
}

export function sub(a: Dec, b: Dec): Dec {
  const [ua, ub, scale] = align(a, b);
  return normalize({ units: ua - ub, scale });
}

export function neg(a: Dec): Dec {
  return { units: -a.units, scale: a.scale };
}

export function cmp(a: Dec, b: Dec): -1 | 0 | 1 {
  const [ua, ub] = align(a, b);
  if (ua < ub) return -1;
  if (ua > ub) return 1;
  return 0;
}

export function sign(a: Dec): -1 | 0 | 1 {
  if (a.units < 0n) return -1;
  if (a.units > 0n) return 1;
  return 0;
}

export function eq(a: Dec, b: Dec): boolean {
  return cmp(a, b) === 0;
}

export function format(a: Dec): string {
  const negative = a.units < 0n;
  const digits = (negative ? -a.units : a.units).toString();
  let text: string;
  if (a.scale === 0) {
    text = digits;
  } else {
    const padded = digits.padStart(a.scale + 1, '0');
    text = `${padded.slice(0, padded.length - a.scale)}.${padded.slice(padded.length - a.scale)}`;
  }
  return negative ? `-${text}` : text;
}

/** Formats with an explicit + for positive values, e.g. "+2", "-3", "0". */
export function formatSigned(a: Dec): string {
  const s = sign(a);
  if (s > 0) return `+${format(a)}`;
  return format(a);
}

/** Compares two decimal strings. Returns null when either one is not a valid number. */
export function sameDecimal(a: string | undefined, b: string | undefined): boolean | null {
  const da = parseDecimal(a);
  const db = parseDecimal(b);
  if (!da || !db) return null;
  return eq(da, db);
}
