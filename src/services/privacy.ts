// Atlassian personal data reporting (user privacy guide for app developers).
// LastCleared stores Atlassian account IDs only: who created a change, who decided, who resolved a
// reopened decision, limit owners, named reviewers and activity history. It stores no names, emails
// or patient information. Once a week the daily check reports every stored account ID. For an account
// Atlassian reports as closed, every stored copy of the ID is replaced with ERASED_ACCOUNT.
// No Forge imports: the reporter is passed in, so this is unit tested.

import { transactChunked, type TxOp } from '../storage/kv';
import { K, type Repo } from '../storage/repo';
import type { ActivityEvent } from '../core/types';

export const ERASED_ACCOUNT = 'account-closed';
export const REPORT_EVERY_DAYS = 7;

export type PersonalDataReporter = (
  accounts: Array<{ accountId: string; updatedAt: string }>,
) => Promise<Array<{ accountId: string; status: 'updated' | 'closed' }>>;

export interface PrivacyRun {
  at: string;
  accountsReported: number;
  closedErased: number;
  skipped?: 'not_due';
  error?: string;
}

const real = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id !== ERASED_ACCOUNT && id !== 'unknown';

/** Every stored account ID with the oldest time we stored it (the age Atlassian asks for). */
export async function storedAccounts(repo: Repo): Promise<Map<string, string>> {
  const s = await repo.snapshot();
  const activity = await repo.kv.list<ActivityEvent>('ac:');
  const oldest = new Map<string, string>();
  const add = (id: unknown, at: string | undefined) => {
    if (!real(id)) return;
    const when = at && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : new Date(0).toISOString();
    const prev = oldest.get(id);
    if (!prev || when < prev) oldest.set(id, when);
  };
  for (const b of s.baselines) for (const c of b.characteristics) add(c.limitOwnerAccountId, c.limitSetOn);
  for (const c of s.changes) add(c.createdBy, c.updatedAt);
  for (const d of s.decisions) add(d.reviewerAccountId, d.decidedAt);
  for (const r of s.reopens) add(r.resolvedBy, r.resolvedAt);
  for (const n of s.notDevice) add(n.recordedBy, n.recordedAt);
  for (const p of await repo.pageRecords()) add(p.createdBy, p.createdAt);
  for (const id of s.settings.reviewerAccountIds) add(id, undefined);
  for (const e of activity) add(e.value.actorAccountId, e.value.at);
  const sample = await repo.kv.get<{ loadedBy?: string; loadedAt?: string }>(K.sample);
  add(sample?.loadedBy, sample?.loadedAt);
  return oldest;
}

/** Replaces a closed account's ID everywhere it is stored. Returns the storage operations. */
export async function eraseOps(repo: Repo, closed: Set<string>): Promise<TxOp[]> {
  if (closed.size === 0) return [];
  const ops: TxOp[] = [];
  const swap = (id: string | undefined) => (id && closed.has(id) ? ERASED_ACCOUNT : id);
  const s = await repo.snapshot();
  for (const b of s.baselines) {
    if (!b.characteristics.some((c) => c.limitOwnerAccountId && closed.has(c.limitOwnerAccountId))) continue;
    ops.push({ type: 'set', key: K.baseline(b.id), value: { ...b, characteristics: b.characteristics.map((c) => ({ ...c, limitOwnerAccountId: swap(c.limitOwnerAccountId) })) } });
  }
  for (const c of s.changes) if (closed.has(c.createdBy)) ops.push({ type: 'set', key: K.change(c.id), value: { ...c, createdBy: ERASED_ACCOUNT } });
  for (const d of s.decisions) if (closed.has(d.reviewerAccountId)) ops.push({ type: 'set', key: K.decision(d.id), value: { ...d, reviewerAccountId: ERASED_ACCOUNT } });
  for (const r of s.reopens) if (r.resolvedBy && closed.has(r.resolvedBy)) ops.push({ type: 'set', key: K.reopen(r.id), value: { ...r, resolvedBy: ERASED_ACCOUNT } });
  for (const n of s.notDevice) if (closed.has(n.recordedBy)) ops.push({ type: 'set', key: K.notDevice(n.issueKey), value: { ...n, recordedBy: ERASED_ACCOUNT } });
  for (const p of await repo.pageRecords()) {
    if (!closed.has(p.createdBy)) continue;
    ops.push({ type: 'set', key: p.kind === 'baseline' ? K.baselinePage(p.subjectId) : K.decisionRecord(p.subjectId), value: { ...p, createdBy: ERASED_ACCOUNT } });
  }
  if (s.settings.reviewerAccountIds.some((id) => closed.has(id))) {
    ops.push({ type: 'set', key: K.settings, value: { ...s.settings, reviewerAccountIds: s.settings.reviewerAccountIds.filter((id) => !closed.has(id)) } });
  }
  const sample = await repo.kv.get<{ loadedBy?: string }>(K.sample);
  if (sample?.loadedBy && closed.has(sample.loadedBy)) ops.push({ type: 'set', key: K.sample, value: { ...sample, loadedBy: ERASED_ACCOUNT } });
  for (const e of await repo.kv.list<ActivityEvent>('ac:')) {
    if (e.value.actorAccountId && closed.has(e.value.actorAccountId)) ops.push({ type: 'set', key: e.key, value: { ...e.value, actorAccountId: ERASED_ACCOUNT } });
  }
  return ops;
}

/** Reports stored account IDs at most once a week, and erases closed accounts. Never throws. */
export async function runPrivacyReport(repo: Repo, report: PersonalDataReporter, now: Date, force = false): Promise<PrivacyRun> {
  const at = now.toISOString();
  try {
    const last = await repo.kv.get<PrivacyRun>(K.privacyRun);
    if (!force && last && !last.error && now.getTime() - Date.parse(last.at) < REPORT_EVERY_DAYS * 86_400_000) {
      return { at, accountsReported: 0, closedErased: 0, skipped: 'not_due' };
    }
    const accounts = [...(await storedAccounts(repo)).entries()].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
    const updates = accounts.length ? await report(accounts) : [];
    const closed = new Set((updates ?? []).filter((u) => u.status === 'closed').map((u) => u.accountId));
    const ops = await eraseOps(repo, closed);
    const run: PrivacyRun = { at, accountsReported: accounts.length, closedErased: closed.size };
    ops.push({ type: 'set', key: K.privacyRun, value: run });
    await transactChunked(repo.kv, ops);
    return run;
  } catch (error) {
    const run: PrivacyRun = { at, accountsReported: 0, closedErased: 0, error: await describeError(error) };
    try {
      await repo.kv.set(K.privacyRun, run);
    } catch {
      // Nothing more we can do; the next daily run tries again.
    }
    return run;
  }
}

/** Forge's helper rejects with the HTTP response itself, not an Error. Keep the status and a short reason. */
async function describeError(error: unknown): Promise<string> {
  if (error instanceof Error) return error.message.slice(0, 200);
  const r = error as { status?: number; text?: () => Promise<string> };
  if (typeof r?.status === 'number') {
    let body = '';
    try {
      body = r.text ? (await r.text()).slice(0, 150) : '';
    } catch {
      body = '';
    }
    return `Atlassian answered HTTP ${r.status}${body ? `: ${body}` : ''}`;
  }
  return 'unknown error';
}
