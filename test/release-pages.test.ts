import { describe, expect, it, vi } from 'vitest';
import { forgeJira } from '../src/platform/jira';
import { releaseValidator } from '../src/handlers';
import { LastClearedService } from '../src/services/service';
import { ReleaseService } from '../src/services/release';
import { MemoryKv } from '../src/storage/kv';
import { Repo } from '../src/storage/repo';

const requestJira = vi.hoisted(() => vi.fn());
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira }) },
  route: () => '/rest/api/3/search/jql',
  privacy: {},
}));
vi.mock('@forge/kvs', () => ({ kvs: {}, WhereConditions: {} }));

function check() {
  const svc = new LastClearedService({ repo: new Repo(new MemoryKv()), jira: forgeJira, actor: { accountId: 'reviewer' } });
  return new ReleaseService(svc).check({ projectKey: 'DEV', label: 'demo' });
}

describe('release boundaries', () => {
  it('follows Jira tokens past 200 and includes the last blocker', async () => {
    const keys = Array.from({ length: 201 }, (_, i) => ({ key: 'DEV-' + (i + 1) }));
    requestJira.mockReset().mockImplementation(async (_, options) => {
      const { nextPageToken, maxResults } = JSON.parse(options.body);
      expect(maxResults).toBeLessThanOrEqual(100);
      const start = Number(nextPageToken ?? 0);
      const end = start + maxResults;
      return { ok: true, json: async () => ({
        issues: keys.slice(start, end), isLast: end >= keys.length,
        nextPageToken: end < keys.length ? String(end) : undefined,
      }) };
    });
    const result = await check();
    expect(requestJira).toHaveBeenCalledTimes(3);
    expect(result.issues).toHaveLength(201);
    expect(result.blockers.some(b => b.issueKey === 'DEV-201')).toBe(true);
  });

  it('never declares an empty search ready', async () => {
    requestJira.mockResolvedValue({ ok: true, json: async () => ({ issues: [], isLast: true }) });
    await expect(check()).rejects.toThrow(/No visible issues/);
  });

  it.each([{ issues: [], isLast: false }, { issues: [{}] }, { issues: [], nextPageToken: 'repeated' }])(
    'refuses incomplete or looping pages %#', async page => {
      requestJira.mockResolvedValue({ ok: true, json: async () => page });
      await expect(check()).rejects.toThrow(/Jira/);
    });

  it.each([undefined, 'invalid', 123])('holds a transition with an unusable issue key %s', async key => {
    expect(await releaseValidator({ issue: { key } })).toMatchObject({ result: false, errorMessage: expect.stringContaining('issue') });
  });
});
