// Jira REST calls. asUser for anything shown to a person (so Jira's own permissions apply),
// asApp only for app-owned writes (sample data, comments) and background checks.
import { ERASED_ACCOUNT } from '../services/privacy';
import api, { route } from '@forge/api';
import type { IssueInfo, JiraPort, ProjectInfo } from './ports';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;
const FIELDS = ['summary', 'status', 'project', 'fixVersions', 'labels'];

export function isIssueKey(value: unknown): value is string {
  return typeof value === 'string' && ISSUE_KEY.test(value);
}

type Requester = ReturnType<typeof api.asUser> | ReturnType<typeof api.asApp>;

function toIssue(raw: any): IssueInfo {
  const f = raw?.fields ?? {};
  return {
    id: raw.id ? String(raw.id) : undefined,
    key: raw.key,
    summary: f.summary ?? '',
    status: f.status?.name ?? '',
    statusCategory: f.status?.statusCategory?.key ?? '',
    projectKey: f.project?.key ?? '',
    fixVersions: (f.fixVersions ?? []).map((v: any) => v.name),
    labels: f.labels ?? [],
  };
}

async function search(requester: Requester, jql: string, max: number): Promise<IssueInfo[]> {
  const out: IssueInfo[] = [];
  const seen = new Set<string>();
  let nextPageToken: string | undefined;
  do {
    const body: Record<string, unknown> = { jql, fields: FIELDS, maxResults: Math.min(100, max - out.length) };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const res = await requester.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Jira search failed (${res.status})`);
    const data: any = await res.json();
    if (!Array.isArray(data?.issues) || data.issues.some((issue: any) => !isIssueKey(issue?.key))) {
      throw new Error('Jira returned an invalid search page.');
    }
    out.push(...data.issues.map(toIssue));
    nextPageToken = data.nextPageToken;
    if (nextPageToken) {
      if (typeof nextPageToken !== 'string' || seen.has(nextPageToken)) throw new Error('Invalid Jira pagination token.');
      seen.add(nextPageToken);
    } else if (data.isLast === false) {
      throw new Error('Jira omitted the next search page.');
    }
  } while (nextPageToken && out.length < max);
  return out;
}

async function byKeys(requester: Requester, keys: string[]): Promise<Map<string, IssueInfo>> {
  const valid = [...new Set(keys.filter(isIssueKey))];
  const map = new Map<string, IssueInfo>();
  for (let i = 0; i < valid.length; i += 50) {
    const chunk = valid.slice(i, i + 50);
    try {
      const issues = await search(requester, `key in (${chunk.join(',')})`, chunk.length);
      for (const issue of issues) map.set(issue.key, issue);
    } catch {
      // A deleted or unknown key makes JQL fail for the whole chunk. Fall back to one at a time.
      for (const key of chunk) {
        const res = await requester.requestJira(route`/rest/api/3/issue/${key}?fields=${FIELDS.join(',')}`);
        if (res.ok) map.set(key, toIssue(await res.json()));
      }
    }
  }
  return map;
}

async function hasPermissions(issueKey: string, permissions: string[]): Promise<boolean> {
  if (!isIssueKey(issueKey)) return false;
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${permissions.join(',')}`);
  if (!res.ok) return false;
  const data: any = await res.json();
  return permissions.every((p) => data?.permissions?.[p]?.havePermission === true);
}

function adf(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n\n').map((para) => ({ type: 'paragraph', content: [{ type: 'text', text: para }] })),
  };
}

export const forgeJira: JiraPort = {
  canBrowseIssue: (key) => hasPermissions(key, ['BROWSE_PROJECTS']),
  canEditIssue: (key) => hasPermissions(key, ['BROWSE_PROJECTS', 'EDIT_ISSUES']),

  async isJiraAdmin() {
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!res.ok) return false;
    const data: any = await res.json();
    return data?.permissions?.ADMINISTER?.havePermission === true;
  },

  visibleIssues: (keys) => byKeys(api.asUser(), keys),
  issuesAsApp: (keys) => byKeys(api.asApp(), keys),
  searchAsUser: (jql, max) => search(api.asUser(), jql, max),
  searchAsApp: (jql, max) => search(api.asApp(), jql, max),

  async relatedIssues(issueKey) {
    if (!isIssueKey(issueKey)) return [];
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=parent,subtasks,issuelinks`);
    if (!res.ok) throw new Error(`Could not read links for the issue (${res.status})`);
    const f: any = ((await res.json()) as any)?.fields ?? {};
    const out: Array<{ key: string; relation: string }> = [];
    if (f.parent?.key) out.push({ key: f.parent.key, relation: 'parent' });
    for (const s of f.subtasks ?? []) if (s?.key) out.push({ key: s.key, relation: 'child' });
    for (const l of f.issuelinks ?? []) {
      if (l.outwardIssue?.key) out.push({ key: l.outwardIssue.key, relation: l.type?.outward ?? 'linked' });
      if (l.inwardIssue?.key) out.push({ key: l.inwardIssue.key, relation: l.type?.inward ?? 'linked' });
    }
    return out;
  },

  async siteUrl() {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (!res.ok) return null;
    const data: any = await res.json();
    return typeof data?.baseUrl === 'string' ? data.baseUrl.replace(/\/$/, '') : null;
  },

  async projectVersions(projectKey) {
    if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(projectKey)) return [];
    const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}/versions`);
    if (!res.ok) return [];
    const data: any = await res.json();
    return (Array.isArray(data) ? data : [])
      .map((v: any) => ({ id: String(v.id), name: String(v.name), released: Boolean(v.released) }))
      .reverse();
  },

  async addRemoteLink(issueKey, url, title, globalId) {
    if (!isIssueKey(issueKey)) return;
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ globalId, object: { url, title: title.slice(0, 255) } }),
    });
    if (!res.ok) throw new Error(`Could not link the record to the issue (${res.status})`);
  },

  async projects(): Promise<ProjectInfo[]> {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&orderBy=name`);
    if (!res.ok) return [];
    const data: any = await res.json();
    return (data.values ?? []).map((p: any) => ({ key: p.key, name: p.name, type: p.projectTypeKey }));
  },

  async createIssue(projectKey, summary, description, labels) {
    const metaRes = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
    if (!metaRes.ok) throw new Error(`Could not read issue types for ${projectKey} (${metaRes.status})`);
    const meta: any = await metaRes.json();
    const types: any[] = (meta.issueTypes ?? meta.values ?? []).filter((t: any) => !t.subtask);
    const type = types.find((t) => t.name === 'Task') ?? types.find((t) => t.name === 'Story') ?? types[0];
    if (!type) throw new Error(`Project ${projectKey} has no issue type we can create.`);
    const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fields: { project: { key: projectKey }, issuetype: { id: type.id }, summary, description: adf(description), labels },
      }),
    });
    if (!res.ok) throw new Error(`Could not create a sample issue in ${projectKey} (${res.status})`);
    const created: any = await res.json();
    return created.key as string;
  },

  async linkIssues(fromKey, toKey) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }),
    });
    if (!res.ok) throw new Error(`Could not link ${fromKey} to ${toKey} (${res.status})`);
  },

  async deleteIssue(issueKey) {
    if (!isIssueKey(issueKey)) return false;
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?deleteSubtasks=true`, { method: 'DELETE' });
    return res.ok || res.status === 404;
  },

  async addComment(issueKey, text) {
    if (!isIssueKey(issueKey)) return;
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: adf(text) }),
    });
    if (!res.ok) throw new Error(`Could not comment on ${issueKey} (${res.status})`);
  },

  async displayNames(accountIds) {
    // An account Atlassian reported as closed is stored as ERASED_ACCOUNT and is never looked up.
    const erased = accountIds.includes(ERASED_ACCOUNT);
    const ids = [...new Set(accountIds.filter((id) => typeof id === 'string' && id.length > 0 && id !== ERASED_ACCOUNT))].slice(0, 100);
    if (ids.length === 0) return erased ? { [ERASED_ACCOUNT]: 'Closed account' } : {};
    const params = new URLSearchParams();
    params.append('maxResults', '100');
    for (const id of ids) params.append('accountId', id);
    const res = await api.asApp().requestJira(route`/rest/api/3/user/bulk?${params}`);
    if (!res.ok) return {};
    const data: any = await res.json();
    const out: Record<string, string> = {};
    for (const u of data.values ?? []) out[u.accountId] = u.displayName;
    if (erased) out[ERASED_ACCOUNT] = 'Closed account';
    return out;
  },
};
