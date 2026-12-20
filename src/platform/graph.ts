// Teamwork Graph (Preview) curated queries. They run as the current user, so they are used on
// screens only, never in the daily check. A missing permission gives empty results, not an error:
// callers must show "None found", never "nothing missed".
import api from '@forge/api';
import type { GraphItem, GraphPort, GraphResult } from './ports';

const PAGE = 25;
const MAX_PAGES = 4;

// One request, one alias per relation, because hierarchy edges do not say which relation they are.
const HIERARCHY = `
query lastcleared_relatedWork($id: ID!) {
  parent: jiraWorkItemHierarchy(id: $id, kinds: [PARENT], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
  child: jiraWorkItemHierarchy(id: $id, kinds: [CHILD], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
  blocks: jiraWorkItemHierarchy(id: $id, kinds: [BLOCKS], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
  blocked_by: jiraWorkItemHierarchy(id: $id, kinds: [BLOCKED_BY], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
  linked: jiraWorkItemHierarchy(id: $id, kinds: [LINKED], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
}`;

// Fallback with the fields shown in Atlassian's own example, in case a field is not available on a site.
const HIERARCHY_MIN = `
query lastcleared_relatedWorkMin($id: ID!) {
  parent: jiraWorkItemHierarchy(id: $id, kinds: [PARENT], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
  child: jiraWorkItemHierarchy(id: $id, kinds: [CHILD], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
  blocks: jiraWorkItemHierarchy(id: $id, kinds: [BLOCKS], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
  blocked_by: jiraWorkItemHierarchy(id: $id, kinds: [BLOCKED_BY], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
  linked: jiraWorkItemHierarchy(id: $id, kinds: [LINKED], first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
}`;

// Same question without the relation filter, in case a site does not support filtering by kind.
const HIERARCHY_ALL = `
query lastcleared_relatedWorkAll($id: ID!) {
  related: jiraWorkItemHierarchy(id: $id, first: ${PAGE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage }
  }
}`;

const HIERARCHY_ALL_MIN = `
query lastcleared_relatedWorkAllMin($id: ID!) {
  related: jiraWorkItemHierarchy(id: $id) {
    edges { node { __typename ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage }
  }
}`;

const DEV = `
query lastcleared_devWork($id: ID!, $after: String) {
  jiraWorkItemDevelopmentArtifacts(id: $id, first: ${PAGE}, after: $after) {
    edges { node { __typename
      ... on ExternalPullRequest { id title }
      ... on ExternalDeployment { id }
      ... on ExternalRepository { id name }
    } }
    pageInfo { hasNextPage endCursor }
  }
}`;

const DEV_MIN = `
query lastcleared_devWorkMin($id: ID!, $after: String) {
  jiraWorkItemDevelopmentArtifacts(id: $id, first: ${PAGE}, after: $after) {
    edges { node { __typename } }
    pageInfo { hasNextPage endCursor }
  }
}`;

export function workItemAri(cloudId: string, issueId: string): string {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

function issueIdFromAri(ari: string | undefined): string | undefined {
  return ari?.match(/issue\/(\d+)$/)?.[1];
}

async function run(query: string, field: string, id: string, map: (edge: any) => GraphItem | null): Promise<GraphResult> {
  const items: GraphItem[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await api.asUser().requestTeamworkGraph(query, { id, after });
    if (!res.ok) return { status: 'error', items: [], message: `Teamwork Graph answered ${res.status}.` };
    const body: any = await res.json();
    if (body?.errors?.length) {
      return { status: 'error', items: [], message: String(body.errors[0]?.message ?? 'Teamwork Graph returned an error.').slice(0, 200) };
    }
    const conn = body?.data?.[field];
    for (const edge of conn?.edges ?? []) {
      const item = map(edge);
      if (item) items.push(item);
    }
    if (!conn?.pageInfo?.hasNextPage || !conn.pageInfo.endCursor) break;
    after = conn.pageInfo.endCursor;
  }
  return { status: items.length ? 'found' : 'none', items };
}

const KIND_WORDS: Record<string, string> = {
  parent: 'parent', child: 'child', blocks: 'blocks', blocked_by: 'blocked by', linked: 'linked', related: 'connected',
};

async function runHierarchy(query: string, id: string): Promise<GraphResult> {
  const res = await api.asUser().requestTeamworkGraph(query, { id });
  if (!res.ok) return { status: 'error', items: [], message: `Teamwork Graph answered ${res.status}.` };
  const body: any = await res.json();
  if (body?.errors?.length) {
    return { status: 'error', items: [], message: String(body.errors[0]?.message ?? 'Teamwork Graph returned an error.').slice(0, 200) };
  }
  const items: GraphItem[] = [];
  let more = false;
  for (const [alias, word] of Object.entries(KIND_WORDS)) {
    const conn = body?.data?.[alias];
    if (conn?.pageInfo?.hasNextPage) more = true;
    for (const edge of conn?.edges ?? []) {
      const item = mapWorkItem({ ...edge, kind: word });
      if (item) items.push(item);
    }
  }
  return { status: items.length ? 'found' : 'none', items, message: more ? 'Only the first 25 items of each relation are shown.' : undefined };
}

function mapWorkItem(edge: any): GraphItem | null {
  const n = edge?.node;
  if (!n || (n.__typename && n.__typename !== 'JiraWorkItem')) return null;
  return {
    key: n.key ?? undefined,
    issueId: issueIdFromAri(n.id),
    title: n.summary ?? n.title ?? n.key ?? 'Work item',
    kind: edge.kind ?? 'related',
    url: n.webUrl ?? undefined,
  };
}

const DEV_WORDS: Record<string, string> = {
  ExternalPullRequest: 'pull request', ExternalCommit: 'commit', ExternalBuild: 'build',
  ExternalDeployment: 'deployment', ExternalBranch: 'branch', ExternalRepository: 'repository',
};

function mapDev(edge: any): GraphItem | null {
  const n = edge?.node;
  if (!n?.__typename) return null;
  return {
    title: n.title ?? n.displayName ?? n.displayId ?? n.name ?? DEV_WORDS[n.__typename] ?? n.__typename,
    kind: DEV_WORDS[n.__typename] ?? n.__typename,
    url: typeof n.url === 'string' && /^https:\/\//.test(n.url) ? n.url : undefined,
  };
}

async function withFallback(primary: string, minimal: string, field: string, id: string, map: (e: any) => GraphItem | null) {
  try {
    const first = await run(primary, field, id, map);
    if (first.status !== 'error') return first;
    const second = await run(minimal, field, id, map);
    return second.status === 'error' ? first : second;
  } catch (e) {
    return { status: 'error' as const, items: [], message: e instanceof Error ? e.message.slice(0, 200) : 'Teamwork Graph could not be reached.' };
  }
}

export const forgeGraph: GraphPort = {
  async relatedWork(cloudId, issueId) {
    const id = workItemAri(cloudId, issueId);
    try {
      let firstError: GraphResult | undefined;
      for (const query of [HIERARCHY, HIERARCHY_MIN, HIERARCHY_ALL, HIERARCHY_ALL_MIN]) {
        const r = await runHierarchy(query, id);
        if (r.status !== 'error') return r;
        firstError = firstError ?? r;
      }
      return firstError!;
    } catch (e) {
      return { status: 'error', items: [], message: e instanceof Error ? e.message.slice(0, 200) : 'Teamwork Graph could not be reached.' };
    }
  },
  developmentWork: (cloudId, issueId) =>
    withFallback(DEV, DEV_MIN, 'jiraWorkItemDevelopmentArtifacts', workItemAri(cloudId, issueId), mapDev),
};
