// What the services need from Jira and Confluence. Real calls live in jira.ts / confluence.ts;
// tests use fakes. Identity always comes from Forge context, never from request data.

export interface IssueInfo {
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
  projects(): Promise<ProjectInfo[]>;
  createIssue(projectKey: string, summary: string, description: string, labels: string[]): Promise<string>;
  linkIssues(fromKey: string, toKey: string): Promise<void>;
  deleteIssue(issueKey: string): Promise<boolean>;
  addComment(issueKey: string, text: string): Promise<void>;
  displayNames(accountIds: string[]): Promise<Record<string, string>>;
}
