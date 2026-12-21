// CSV import (past changes) and safe CSV export. No Forge imports.
import { isDecimal } from './decimal';
import type { Baseline, Change, Decision } from './types';
import { pastChangeTooEarly, pastChangeTooEarlyMessage } from './ledger';

/** Parses RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string, maxRows = 1000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === '') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      if (rows.length > maxRows) throw new Error(`The file has more than ${maxRows} rows.`);
    } else field += ch;
  }
  if (inQuotes) throw new Error('A quoted value is not closed.');
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export interface PastChangeRow {
  characteristicId: string;
  newValue: string;
  recordedAt: string;
  note?: string;
}

export interface CsvPreview {
  rows: Array<PastChangeRow & { line: number; characteristicName: string }>;
  errors: Array<{ line: number; message: string }>;
}

const HEADER_ALIASES: Record<string, keyof PastChangeRow> = {
  characteristic: 'characteristicId',
  characteristicid: 'characteristicId',
  'characteristic id': 'characteristicId',
  'new value': 'newValue',
  newvalue: 'newValue',
  value: 'newValue',
  date: 'recordedAt',
  'changed on': 'recordedAt',
  recordedat: 'recordedAt',
  note: 'note',
  notes: 'note',
  reason: 'note',
};

/**
 * Validates past changes from CSV against a baseline. Expected columns:
 * characteristic (id or exact name), new value, date (YYYY-MM-DD), note (optional).
 * Nothing is saved here; the screen shows this preview first.
 */
export function previewPastChanges(text: string, baseline: Baseline, existing?: { changes: Change[]; decisions: Decision[] }): CsvPreview {
  const errors: CsvPreview['errors'] = [];
  let table: string[][];
  try {
    table = parseCsv(text, 200);
  } catch (e) {
    return { rows: [], errors: [{ line: 0, message: e instanceof Error ? e.message : 'The file could not be read.' }] };
  }
  if (table.length < 2) return { rows: [], errors: [{ line: 0, message: 'Add a header row and at least one change.' }] };
  const header = table[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()]);
  for (const needed of ['characteristicId', 'newValue', 'recordedAt'] as const) {
    if (!header.includes(needed)) {
      return { rows: [], errors: [{ line: 1, message: 'The header must have the columns: characteristic, new value, date (and optionally note).' }] };
    }
  }
  const rows: CsvPreview['rows'] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (k: keyof PastChangeRow) => (cells[header.indexOf(k)] ?? '').trim();
    const charRef = get('characteristicId');
    const ch = baseline.characteristics.find((c) => c.id === charRef || c.name.toLowerCase() === charRef.toLowerCase());
    if (!ch) return errors.push({ line, message: `Unknown characteristic "${charRef.slice(0, 60)}".` });
    const newValue = get('newValue');
    if (!newValue) return errors.push({ line, message: 'The new value is empty.' });
    if (newValue.length > 200) return errors.push({ line, message: 'The new value is too long.' });
    if (ch.kind === 'number' && !isDecimal(newValue)) return errors.push({ line, message: `"${newValue.slice(0, 40)}" is not a plain number.` });
    const recordedAt = get('recordedAt');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedAt) || Number.isNaN(Date.parse(recordedAt))) {
      return errors.push({ line, message: 'The date must be YYYY-MM-DD.' });
    }
    if (recordedAt < baseline.clearedOn) return errors.push({ line, message: `${recordedAt} is before the clearance date ${baseline.clearedOn}.` });
    if (existing) {
      const latest = pastChangeTooEarly(baseline, ch.id, existing.changes, existing.decisions, recordedAt);
      if (latest) return errors.push({ line, message: pastChangeTooEarlyMessage(ch.name, latest) });
    }
    const note = get('note').slice(0, 300) || undefined;
    rows.push({ line, characteristicId: ch.id, characteristicName: ch.name, newValue, recordedAt, note });
  });
  return { rows, errors };
}

/** A cell that a spreadsheet will never run as a formula. */
export function safeCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(safeCell).join(',')).join('\r\n') + '\r\n';
}
