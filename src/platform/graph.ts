// Teamwork Graph (Preview) curated queries. They run as the current user, so they are used on
// screens only, never in the daily check. A missing permission gives empty results, not an error:
// callers must show "None found", never "nothing missed".
import api from '@forge/api';
import type { GraphItem, GraphPort, GraphResult } from './ports';

const PAGE = 25;
const MAX_PAGES = 4;

const HIERARCHY = `
query LastClearedRelatedWork($id: ID!, $after: String) {
  jiraWorkItemHierarchy(id: $id, kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY, LINKED], first: ${PAGE}, after: $after) {
    edges { kind node { __typename ... on JiraWorkItem { id key summary webUrl } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

// Fallback with fewer fields, in case a field is not available on a site.
const HIERARCHY_MIN = `
query LastClearedRelatedWorkMin($id: ID!, $after: String) {
  jiraWorkItemHierarchy(id: $id, kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY, LINKED], first: ${PAGE}, after: $after) {
    edges { node { __typename ... on JiraWorkItem { id } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

const DEV = `
query LastClearedDevWork($id: ID!, $after: String) {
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
query LastClearedDevWorkMin($id: ID!, $after: String) {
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
  PARENT: 'parent', CHILD: 'child', BLOCKS: 'blocks', BLOCKED_BY: 'blocked by', LINKED: 'linked',
};

function mapWorkItem(edge: any): GraphItem | null {
  const n = edge?.node;
  if (!n || (n.__typename && n.__typename !== 'JiraWorkItem')) return null;
  return {
    key: n.key ?? undefined,
    issueId: issueIdFromAri(n.id),
    title: n.summary ?? n.key ?? 'Work item',
    kind: KIND_WORDS[edge.kind] ?? 'related',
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
  relatedWork: (cloudId, issueId) =>
    withFallback(HIERARCHY, HIERARCHY_MIN, 'jiraWorkItemHierarchy', workItemAri(cloudId, issueId), mapWorkItem),
  developmentWork: (cloudId, issueId) =>
    withFallback(DEV, DEV_MIN, 'jiraWorkItemDevelopmentArtifacts', workItemAri(cloudId, issueId), mapDev),
};
