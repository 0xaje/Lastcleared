import type { ConfluencePage, ConfluencePort, GraphPort, GraphResult, IssueInfo, JiraPort } from '../src/platform/ports';

export class FakeJira implements JiraPort {
  admins = new Set<string>(['admin']);
  editors = new Set<string>(['admin', 'eng', 'rev']);
  hidden = new Set<string>();
  created: string[] = [];
  deleted: string[] = [];
  links: Array<[string, string]> = [];
  comments: Array<[string, string]> = [];
  remoteLinks: Array<[string, string]> = [];
  status = new Map<string, { status: string; statusCategory: string; fixVersions?: string[] }>();
  related = new Map<string, Array<{ key: string; relation: string }>>();
  searchResult: IssueInfo[] = [];
  constructor(public who: string) {}
  private info(k: string): IssueInfo {
    const st = this.status.get(k);
    return { id: String(10000 + Number(k.split('-')[1] ?? 0)), key: k, summary: `Summary ${k}`, status: st?.status ?? 'To Do', statusCategory: st?.statusCategory ?? 'new', projectKey: k.split('-')[0], fixVersions: st?.fixVersions ?? [], labels: [] };
  }
  async canBrowseIssue(key: string) { return !this.hidden.has(key); }
  async canEditIssue(key: string) { return !this.hidden.has(key) && this.editors.has(this.who); }
  async isJiraAdmin() { return this.admins.has(this.who); }
  async visibleIssues(keys: string[]) {
    const m = new Map<string, IssueInfo>();
    for (const k of keys) if (!this.hidden.has(k)) m.set(k, this.info(k));
    return m;
  }
  async issuesAsApp(keys: string[]) {
    const m = new Map<string, IssueInfo>();
    for (const k of keys) m.set(k, this.info(k));
    return m;
  }
  async searchAsUser(jql: string) {
    const v = jql.match(/fixVersion = "([^"]+)"/)?.[1];
    if (v) return [...this.status.entries()].filter(([, s]) => s.fixVersions?.includes(v)).map(([k]) => this.info(k)).filter((i) => !this.hidden.has(i.key));
    return this.searchResult;
  }
  async searchAsApp() { return this.searchResult; }
  async relatedIssues(key: string) { return this.related.get(key) ?? []; }
  async projectVersions() { return [{ id: '1', name: '2.1', released: false }]; }
  async addRemoteLink(issueKey: string, url: string) { this.remoteLinks.push([issueKey, url]); }
  async siteUrl() { return 'https://example.atlassian.net'; }
  async projects() { return [{ key: 'DEV', name: 'Dev', type: 'software' }]; }
  async createIssue(projectKey: string) { const k = `${projectKey}-${this.created.length + 1}`; this.created.push(k); return k; }
  async linkIssues(a: string, b: string) { this.links.push([a, b]); }
  async deleteIssue(k: string) { this.deleted.push(k); return true; }
  async addComment(k: string, text: string) { this.comments.push([k, text]); }
  async displayNames() { return {}; }
}

export class FakeConfluence implements ConfluencePort {
  pages = new Map<string, ConfluencePage & { body: string }>();
  connected = true;
  next = 100;
  async space(key: string) {
    if (!this.connected) return { status: 'not_connected' as const };
    if (!key) return { status: 'no_space' as const };
    if (key !== 'REG') return { status: 'space_not_found' as const };
    return { status: 'ok' as const, space: { id: '9', key: 'REG', name: 'Regulatory' } };
  }
  /** Titles still held by pages in the trash, which Confluence will not reuse. */
  heldTitles = new Set<string>();
  async createPage(_spaceId: string, title: string, body: string) {
    if (this.heldTitles.has(title) || [...this.pages.values()].some((p) => p.title === title)) throw new Error('Confluence did not create the page (400)');
    const id = String(this.next++);
    const page = { id, version: 1, title, status: 'current', url: `/wiki/spaces/REG/pages/${id}`, body };
    this.pages.set(id, page);
    return page;
  }
  async updatePage(id: string, title: string, body: string, version: number) {
    const page = { id, version, title, status: 'current', url: `/wiki/spaces/REG/pages/${id}`, body };
    this.pages.set(id, page);
    return page;
  }
  async getPage(id: string) { return this.pages.get(id) ?? null; }
}

export class FakeGraph implements GraphPort {
  related: GraphResult = { status: 'none', items: [] };
  dev: GraphResult = { status: 'none', items: [] };
  async relatedWork() { return this.related; }
  async developmentWork() { return this.dev; }
}
