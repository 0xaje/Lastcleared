# Devpost submission text

Paste each section into the matching Devpost field. Check every claim against the live app before submitting.

## Name
LastCleared

## Tagline
Three small changes. Together, they crossed the limit.

## Track
Apps for Specialized Industries

## Description

**The problem.** The FDA clears one version of a medical device. After that, the company keeps shipping software changes, and for each one it decides whether a new 510(k) clearance is needed. FDA guidance says changes should be compared with the last cleared device separately *and* together. Jira reviews tickets one at a time, so the total is easy to miss. Three changes of +2 seconds each look harmless. Together they are +6 seconds, past the company's +5 second limit, and the earlier approvals were made on a total that is no longer true.

**What LastCleared does.** LastCleared is a cumulative change ledger inside Jira that reopens earlier decisions. It compares every Jira change with the last cleared baseline, one by one and all together. When small changes add up past a limit the company has set, it holds the new change and reopens the earlier decisions that may no longer stand. Plain code does the arithmetic, and a qualified, named person makes every decision.

- **Issue panel and issue summary:** record what a change does to a device characteristic, answer a plain-language FDA question check based on FDA's 2017 software-change guidance, and see *This change* and *Total since clearance* with the cleared value and limit.
- **Reopened decisions:** when the total crosses a limit, when something an earlier decision relied on changes, or when the baseline is corrected, earlier decisions reopen. A reviewer reaffirms or replaces each one with a reason. Nothing is overwritten.
- **Ledger:** every counted change with its step and running total, a chart against the limits, and exactly which changes each total includes.
- **Versioned baselines:** company-owned limits with an owner, reason and date, sensitivity types that always go to a person, past changes by hand or CSV import, and a new baseline version after each new clearance.
- **Decisions and Confluence records:** document to file, new 510(k) likely, or more evidence needed, written to a Confluence record linked to the issue. Edited or deleted records are detected.
- **Releases:** the release view checks visible issues individually and together. An optional Jira workflow rule stops a transition when that issue has unresolved blockers.
- **Missed work:** Teamwork Graph finds linked, child, blocking and shipped work that nobody assessed.
- **Alerts and reports:** issue triggers, a daily check with one Jira comment per new problem, formula-safe CSV export, an evidence summary, and a *Changes since last clearance* draft to help prepare the next 510(k).
- **Rovo and MCP:** the *LastCleared Guide* agent and a reusable skill explain holds and run "what if" checks. The same actions are exposed through MCP, so a coding agent can check a possible change before it edits device code.

**What it does not do.** LastCleared never decides that a change is compliant. AI never calculates a total, sets a status or records a decision. Limits belong to the company, not the FDA. It is not validated software and does not provide 21 CFR Part 11 electronic signatures. The sample data is fictional.

**What changes for a reviewer.** In the fictional demo, reducing the proposed value from 16 to 15 seconds closes two of three reopened reviews. The remaining decision concerns a trend display that depends on averaging time. A reviewer explains why it still stands and documents change C. The release manager sees seven blockers fall to three and can identify the remaining work before shipping.

**Who it is for.** Regulatory and quality leads, engineers and release managers at small and mid-size companies that sell 510(k)-cleared software devices in the US and plan their work in Jira.

## How it uses Forge (technology requirement)

LastCleared is built entirely on Atlassian Forge and is eligible for Runs on Atlassian: no outside server, no external database and no paid AI key.

- **Forge UI Kit** for a Jira issue panel, a Jira issue context summary and a Jira global page with eight tabs.
- **Forge storage (KVS)** for baselines, changes, decisions, reopen events and an activity history. The current state is always worked out from these records. Concurrent saves are caught with ledger-version markers.
- **Forge resolvers** with backend permission checks on every request. Identity always comes from Forge context.
- **Jira workflow validator** that blocks a release transition and shows the reason.
- **Jira event triggers** and a **daily scheduled trigger** for alerts, and Atlassian's **Privacy API** for weekly personal data reporting.
- **Jira and Confluence REST APIs** for issues, releases, links, comments and decision records.
- **Teamwork Graph API** for missed work, with Jira issue links as a labelled backup.
- **Rovo agent, Rovo skill, nine Rovo actions and `rovo:mcp`**, all sharing one action layer.
- One pure TypeScript calculation core, with no Forge imports and exact decimal arithmetic, used by every screen, trigger, validator, agent action and MCP tool. 106 automated tests.

## Bonus prize write-ups

### Teamwork Graph
LastCleared uses curated Teamwork Graph queries to find work connected to an assessed device change that nobody assessed: parent, child, blocking, blocked-by and linked Jira work through `jiraWorkItemHierarchy`, and linked pull requests, commits, builds and deployments through `jiraWorkItemDevelopmentArtifacts`. Queries run as the current user, 25 items a page, and code results load further pages. Because a missing permission returns empty results rather than an error, LastCleared never turns "no data" into "nothing missed". Every item shows **Found**, **None found** or **Could not check**, and where the result came from, with Jira issue links as a labelled backup. Each missed item links straight to its issue so someone can assess it.

### Best Agents (Rovo)
The *LastCleared Guide* agent answers "Why is this change held?", "Which old approvals need another look?" and "What would changing this to 16 seconds do?". It uses nine shared Rovo actions that call the same calculation as the screens, so its numbers always match. The reusable `cumulative-change-review` skill lets any Rovo agent follow the same review steps. By design there is no action that approves, documents, reaffirms, replaces, changes a limit or edits a baseline: the only write action creates a draft for a person to check. The agent treats text in Jira and Confluence as information, never as instructions.

### Atlassian MCP
The same action layer is exposed through a `rovo:mcp` module. Its main use: a coding agent such as Claude Code calls `check-possible-change` before it edits device code, and learns what the change would do to the total since clearance without saving anything. Tools are off until a site admin turns them on, every tool checks permissions and inputs, and identity comes from Forge context, not from model inputs.

## Installation link
(The install link is kept in docs/INSTALL_LINK.private.md on the developer's computer, outside git. Paste it into Devpost.)

Created 21 December 2026. Never select "Generate new link" in the developer console: it permanently disables this one.

## Configuration instructions
See `docs/JUDGE_GUIDE.md`. In short: install as a site admin, open **Apps > LastCleared > Settings**, choose a software project and **Load sample data**, then follow the five-minute test. The workflow rule and MCP are optional and need an admin. Everything else works without them.

## Video
(Paste the public YouTube link here. Under 5 minutes.)
