// Records in storage, by key prefix. Current state is always derived from these records.
import type { Kv, TxOp } from './kv';
import type { ActivityEvent, Baseline, Change, Decision, ReopenEvent, Sensitivity } from '../core/types';

export interface Settings {
  projectKeys: string[];
  reviewerAccountIds: string[];
  confluenceSpaceKey?: string;
  extraSensitiveTypes: Sensitivity[];
  reminderDays: number;
  /** Status names that count as a release step for the workflow rule and shipped detection. */
  releaseStatusNames: string[];
  sampleProjectKey?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  projectKeys: [],
  reviewerAccountIds: [],
  extraSensitiveTypes: [],
  reminderDays: 3,
  releaseStatusNames: ['Done', 'Released'],
};

export interface NotDeviceChange {
  issueKey: string;
  reason: string;
  recordedBy: string;
  recordedAt: string;
  isSample?: boolean;
}

export interface SampleManifest {
  loadedAt: string;
  loadedBy: string;
  projectKey: string;
  issueKeys: string[];
  recordKeys: string[];
}

export interface CommentRecord {
  issueKey: string;
  problem: string;
  postedAt: string;
}

export interface Snapshot {
  baselines: Baseline[];
  changes: Change[];
  decisions: Decision[];
  reopens: ReopenEvent[];
  notDevice: NotDeviceChange[];
  settings: Settings;
}

export const K = {
  baseline: (id: string) => `bl:${id}`,
  change: (id: string) => `ch:${id}`,
  decision: (id: string) => `dc:${id}`,
  reopen: (id: string) => `ro:${id}`,
  notDevice: (issueKey: string) => `nd:${issueKey}`,
  activity: (at: string, id: string) => `ac:${at}:${id}`,
  ledgerMarker: (baselineId: string, characteristicId: string, n: number) =>
    `lv:${baselineId}:${characteristicId}:${String(n).padStart(8, '0')}`,
  ledgerPrefix: (baselineId: string, characteristicId: string) => `lv:${baselineId}:${characteristicId}:`,
  comment: (issueKey: string, problem: string) => `cm:${issueKey}:${problem}`,
  settings: 'settings',
  sample: 'sample-manifest',
};

export class Repo {
  constructor(readonly kv: Kv) {}

  async snapshot(): Promise<Snapshot> {
    const [baselines, changes, decisions, reopens, notDevice, settings] = await Promise.all([
      this.kv.list<Baseline>('bl:'),
      this.kv.list<Change>('ch:'),
      this.kv.list<Decision>('dc:'),
      this.kv.list<ReopenEvent>('ro:'),
      this.kv.list<NotDeviceChange>('nd:'),
      this.settings(),
    ]);
    return {
      baselines: baselines.map((e) => e.value),
      changes: changes.map((e) => e.value),
      decisions: decisions.map((e) => e.value),
      reopens: reopens.map((e) => e.value),
      notDevice: notDevice.map((e) => e.value),
      settings,
    };
  }

  async settings(): Promise<Settings> {
    const s = await this.kv.get<Settings>(K.settings);
    return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  }

  async ledgerVersion(baselineId: string, characteristicId: string): Promise<number> {
    const markers = await this.kv.list<number>(K.ledgerPrefix(baselineId, characteristicId));
    return markers.length;
  }

  /**
   * Claims the next ledger version. Fails (returns false) when someone else saved first,
   * so two changes saved at the same moment cannot both use the same starting value.
   */
  async claimLedgerVersion(baselineId: string, characteristicId: string, expected: number): Promise<boolean> {
    return this.kv.create(K.ledgerMarker(baselineId, characteristicId, expected + 1), expected + 1);
  }

  async activity(limit = 200): Promise<ActivityEvent[]> {
    const all = await this.kv.list<ActivityEvent>('ac:');
    return all.map((e) => e.value).reverse().slice(0, limit);
  }

  static activityOp(event: ActivityEvent): TxOp {
    return { type: 'set', key: K.activity(event.at, event.id), value: event };
  }
}
