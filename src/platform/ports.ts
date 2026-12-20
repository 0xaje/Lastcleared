// What the services need from Jira and Confluence. Real calls live in jira.ts / confluence.ts;
// tests use fakes. Identity always comes from Forge context, never from request data.

export interface IssueInfo {
  id?: string;
  key: string;
  summary: string;
  status: string;
  statusCategory: string; // 'new' | 'indeterminate' | 'done'
  projectKey: string;
  fixVersions: string[];
  labels: string[];
}

export interface ProjectInfo {
  key: string;
  name: string;
  type: string;
}

export interface JiraPort {
  canBrowseIssue(issueKey: string): Promise<boolean>;
  canEditIssue(issueKey: string): Promise<boolean>;
  isJiraAdmin(): Promise<boolean>;
  /** Issues the current user can see, from this list. */
  visibleIssues(keys: string[]): Promise<Map<string, IssueInfo>>;
  /** Read issues as the app (used by triggers and the release check). */
  issuesAsApp(keys: string[]): Promise<Map<string, IssueInfo>>;
  searchAsUser(jql: string, max: number): Promise<IssueInfo[]>;
  /** Background search as the app (daily check). */
  searchAsApp(jql: string, max: number): Promise<IssueInfo[]>;
  /** Parent, sub-tasks and issue links the current user can see (Jira search backup for missed work). */
  relatedIssues(issueKey: string): Promise<Array<{ key: string; relation: string }>>;
  /** Fix versions of a project, newest first. */
  projectVersions(projectKey: string): Promise<Array<{ id: string; name: string; released: boolean }>>;
  /** Adds a link from the issue to a web page (used for the Confluence decision record). */
  addRemoteLink(issueKey: string, url: string, title: string, globalId: string): Promise<void>;
  /** The site's base URL, such as https://example.atlassian.net. */
  siteUrl(): Promise<string | null>;
  projects(): Promise<ProjectInfo[]>;
  createIssue(projectKey: string, summary: string, description: string, labels: string[]): Promise<string>;
  linkIssues(fromKey: string, toKey: string): Promise<void>;
  deleteIssue(issueKey: string): Promise<boolean>;
  addComment(issueKey: string, text: string): Promise<void>;
  displayNames(accountIds: string[]): Promise<Record<string, string>>;
}

export interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
}

export interface ConfluencePage {
  id: string;
  version: number;
  title: string;
  status: string;
  url?: string;
}

/** 'ok' when the app can use Confluence; otherwise why not, so the screen can say what to do. */
export type ConfluenceStatus = 'ok' | 'not_connected' | 'no_space' | 'space_not_found' | 'error';

export interface ConfluencePort {
  space(key: string): Promise<{ status: ConfluenceStatus; space?: ConfluenceSpace }>;
  createPage(spaceId: string, title: string, storageBody: string): Promise<ConfluencePage>;
  updatePage(pageId: string, title: string, storageBody: string, nextVersion: number): Promise<ConfluencePage>;
  /** null when the page no longer exists or the app cannot read it. */
  getPage(pageId: string): Promise<ConfluencePage | null>;
}

export interface GraphItem {
  key?: string;
  issueId?: string;
  title: string;
  kind: string;
  url?: string;
}

/** Result of one Teamwork Graph question. 'error' means we could not check, never "nothing found". */
export interface GraphResult {
  status: 'found' | 'none' | 'error';
  items: GraphItem[];
  message?: string;
}

export interface GraphPort {
  /** Parent, child, blocking and linked work items, as the current user. */
  relatedWork(cloudId: string, issueId: string): Promise<GraphResult>;
  /** Pull requests, commits, builds and deployments linked to the work item, as the current user. */
  developmentWork(cloudId: string, issueId: string): Promise<GraphResult>;
}
