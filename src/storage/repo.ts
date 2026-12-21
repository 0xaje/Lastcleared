// Records in storage, by key prefix. Current state is always derived from these records.
import type { Kv, TxOp } from './kv';
import { keyPart } from './kv';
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

/** A Confluence page the app created, with the version it wrote, so later edits can be detected. */
export interface PageRecord {
  subjectId: string; // decision id, or device id for baseline pages
  kind: 'decision' | 'baseline';
  pageId: string;
  version: number;
  title: string;
  url?: string;
  issueKey?: string;
  issueLinked?: boolean;
  createdAt: string;
  createdBy: string;
  isSample?: boolean;
}

export interface DailyRun {
  at: string;
  commentsPosted: number;
  problemsFound: number;
  shippedFound: number;
  error?: string;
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
  comment: (issueKey: string, problem: string) => `cm:${keyPart(issueKey)}:${keyPart(problem)}`,
  decisionRecord: (decisionId: string) => `cf:${decisionId}`,
  baselinePage: (deviceId: string) => `cp:${deviceId}`,
  dailyRun: 'daily-run',
  privacyRun: 'privacy-run',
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

  private markerCache?: Promise<Map<string, number>>;

  /** All ledger-version markers, read once per request (one storage query instead of one per change). */
  private markerCounts(): Promise<Map<string, number>> {
    if (!this.markerCache) {
      this.markerCache = this.kv.list<number>('lv:').then((entries) => {
        const counts = new Map<string, number>();
        for (const e of entries) {
          const prefix = e.key.slice(0, e.key.lastIndexOf(':') + 1);
          counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
        }
        return counts;
      });
    }
    return this.markerCache;
  }

  async ledgerVersion(baselineId: string, characteristicId: string): Promise<number> {
    return (await this.markerCounts()).get(K.ledgerPrefix(baselineId, characteristicId)) ?? 0;
  }

  /**
   * Claims the next ledger version. Fails (returns false) when someone else saved first,
   * so two changes saved at the same moment cannot both use the same starting value.
   */
  async claimLedgerVersion(baselineId: string, characteristicId: string, expected: number): Promise<boolean> {
    // Always re-read after a claim attempt, whatever the result.
    this.markerCache = undefined;
    return this.kv.create(K.ledgerMarker(baselineId, characteristicId, expected + 1), expected + 1);
  }

  async pageRecords(): Promise<PageRecord[]> {
    const [d, b] = await Promise.all([this.kv.list<PageRecord>('cf:'), this.kv.list<PageRecord>('cp:')]);
    return [...d, ...b].map((e) => e.value);
  }

  async activity(limit = 200): Promise<ActivityEvent[]> {
    const all = await this.kv.list<ActivityEvent>('ac:');
    return all.map((e) => e.value).reverse().slice(0, limit);
  }

  static activityOp(event: ActivityEvent): TxOp {
    return { type: 'set', key: K.activity(event.at, event.id), value: event };
  }
}
