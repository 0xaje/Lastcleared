# LastCleared

**Every change passed. Together, they made a different device.**

LastCleared is an Atlassian Forge app for Jira and Confluence, for teams that build FDA-cleared medical device software. It adds up every software change made since the FDA last cleared the device (its 510(k) clearance, the FDA's premarket clearance for a device), compares the total with limits the company set, and holds a new change when the total goes too far. It also shows which **earlier** decisions need another look because of the new change.

Plain code does the arithmetic. A named reviewer makes every decision. LastCleared never says a change is compliant, and it is not an FDA tool, software validation, or a 21 CFR Part 11 electronic signature system. It records decisions.

## The problem

The FDA clears one version of a device. After that, the company decides for each software change whether it needs a new 510(k). FDA guidance (*Deciding When to Submit a 510(k) for a Software Change to an Existing Device*, 2017) says changes should be compared with the last cleared device **separately and together**. Jira reviews tickets one at a time, so the total is easy to miss: three changes of +2 seconds each look fine on their own, but together they are +6 seconds, past a +5 second limit.

## What it does

| Area | What you get |
|---|---|
| **Issue panel** | Record what a change does to a device characteristic, answer a plain-language FDA question check, and see **This change** and **Total since clearance** with the cleared value and limit. The state and the reason are always shown in words. |
| **Reopened decisions** | When the total crosses a limit, or something an earlier decision relied on changes, the earlier decisions reopen. A reviewer reaffirms or replaces each one with a reason. The new change stays held until they are all dealt with. |
| **Ledger** | Every counted change in order, with starting value, new value, step and running total, a chart against the limits, and exactly which changes each total includes. |
| **Devices** | Versioned cleared baselines: number, text or yes/no characteristics, separate increase and decrease limits, each with an owner, reason and date. Past changes by hand or CSV import with a preview. A new FDA clearance starts a new baseline version and keeps the old history. |
| **Decisions and records** | Document to file, New 510(k) likely, or More evidence needed, each with a required reason, reviewer and time. Decisions are added, never overwritten. Each one can be written to a Confluence record linked to the Jira issue, and LastCleared detects when a record is edited or deleted. |
| **Releases** | A release view that checks every change in a Jira release (fix version) or label, separately and all together, and lists exactly what blocks it. A Jira workflow rule blocks the release step using the same check. |
| **Missed work** | Teamwork Graph finds parent, child, blocking and linked work, pull requests and deployments connected to assessed changes that nobody assessed. Jira issue links are a labelled backup. Results are **Found**, **None found** or **Could not check**, never "nothing missed". |
| **Alerts** | Jira triggers react when an issue changes. A daily check finds changes that shipped without a decision, waiting decisions, edited records and unassessed done work, and posts one Jira comment per new problem. |
| **Reports** | CSV export of the ledger and decisions (formula-safe), a printable evidence summary in Confluence, and a **Changes since last clearance** draft list to help prepare a future 510(k). |
| **Rovo agent, skill and actions** | *LastCleared Guide* answers "Why is this change held?", "Which old approvals need another look?" and "What would changing this to 16 seconds do?" using nine shared actions. The `cumulative-change-review` skill can be used by other agents. |
| **MCP** | The same actions are exposed through `rovo:mcp`, so a coding agent can run `check-possible-change` before it edits device code. |

There is **no** action, agent tool or MCP tool that decides, documents, reaffirms, replaces, changes a limit or edits a baseline. Those happen only on the LastCleared screens, by a named reviewer, with identity taken from Forge context.

## How it is built

- **Forge UI Kit** for the issue panel and the global page. No Custom UI, no outside server, no external database, no paid AI key. The Forge CLI reports the app as eligible for **Runs on Atlassian**.
- **`src/core`**: pure TypeScript with no Forge imports. The calculation, the FDA question check, reopening rules, the release check and CSV handling. Exact decimals (scaled BigInt), so 0.1 + 0.2 = 0.3. Every screen, trigger, workflow rule, Rovo action and MCP tool uses this same code.
- **Forge storage (KVS)** for baselines, changes, decisions, reopen events and activity history. State is always worked out from these records, never saved as a second source of truth. Two changes saved at the same moment cannot both use the same starting value (ledger-version markers created with `FAIL_IF_EXISTS`).
- **Jira REST API, Confluence REST API, Teamwork Graph API** behind small ports in `src/platform`, so services are tested with fakes.
- 97 automated tests (`npm test`).

```
src/core        calculation, questions, reopening, release check, CSV (no Forge imports)
src/storage     key-value store port, records, versions
src/services    changes, decisions, releases, missed work, alerts, reports, setup, privacy
src/platform    Jira, Confluence, Teamwork Graph
src/resolvers   backend for the screens, with permission checks
src/rovo        shared actions for the agent, skill and MCP
src/frontend    issue panel and global page (UI Kit)
src/sample      fictional sample data
skills/         cumulative-change-review/SKILL.md
test/           unit and service tests
```

## Permissions (scopes) and why each is needed

| Scope | Why |
|---|---|
| `storage:app` | Store baselines, changes, decisions and history in Forge storage. |
| `report:personal-data` | Report stored Atlassian account IDs to Atlassian each week and erase closed accounts, as Atlassian requires. |
| `read:jira-work` | Read issues, releases, links and statuses for the panel, release view, triggers and daily check. |
| `write:jira-work` | Post one comment per new problem, link records to issues, and create and delete the fictional sample issues. |
| `read:jira-user` | Show reviewer and limit-owner names. |
| `read:page:confluence`, `write:page:confluence`, `read:space:confluence` | Write baseline pages and decision records, and detect edited or deleted records. Confluence is optional. |
| `read:graph:issue:jira`, `read:graph:pull-request:external`, `read:graph:deployment:external`, `read:graph:repository:external` | Teamwork Graph queries for missed work. They run as the current user. |

Who can do what is checked on the backend for every request, not only by hiding buttons:

| Action | Who |
|---|---|
| View | People who can see the related Jira project and issue |
| Draft a change | People who can edit the issue |
| Baselines, limits, decisions, reopened reviews | Named reviewers (Jira admins until reviewers are named) |
| Settings, sample data | Jira admins |

## Data and privacy

Privacy policy: https://one-atlas-ouxo.atlassian.net/wiki/external/OGQ2YWRiOTBlNDBkNDdkZDliNzYzMDI3NDk3ODUwYWY (support: lastcleared.support@gmail.com)

- **Stored:** device baselines and characteristics, changes, question-check answers, decisions and reasons, reopen events, settings, and an activity history. People are stored as Atlassian **account IDs** only, never names or emails.
- **Never stored:** patient information. The screens say so. Do not enter it.
- **Personal data reporting:** once a week the daily check reports every stored account ID through Atlassian's Privacy API. For a closed account, every stored copy of its ID is replaced with `account-closed`.
- **Logs:** only error messages, never personal data or issue text.
- **Uninstalling:** Forge soft-deletes the app's storage and Atlassian keeps it for its standard retention period (28 days at the time of writing) before destroying it. Jira comments, Confluence pages and sample issues the app created stay on the site. Use **Settings > Reset sample data** before uninstalling to remove the sample issues.

## Install and try it

See [docs/JUDGE_GUIDE.md](docs/JUDGE_GUIDE.md) for a five-minute walkthrough with the fictional sample data, and the optional setup for the workflow rule and MCP.

## Develop

Requires Node.js 22 or 24 and the Forge CLI. On Windows, run `forge` from PowerShell.

```
npm install
npm test
npm run typecheck
forge lint
forge deploy -e development
forge install -e development
```

## What it does not do

- It does not decide whether a change needs a new 510(k). It shows the numbers and the question check as "points toward", and a qualified person decides.
- Limits are the company's own, with an owner and a written reason. The FDA does not set them.
- It covers software changes to 510(k)-cleared devices in the US. Labeling and other non-software changes follow different FDA guidance, and device-specific guidance may take priority.
- It is not validated software and does not provide 21 CFR Part 11 electronic signatures.

## License

Copyright 2026 the LastCleared author. All rights reserved.
