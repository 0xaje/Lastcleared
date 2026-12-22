# LastCleared at Codegeist 2026

**[Try LastCleared in your browser — no login required](https://0xaje.github.io/Lastcleared/)** · [Submitted project](https://devpost.com/software/lastcleared) · [Updated demo](https://youtu.be/NwxDsalrx04) · [Judge guide](JUDGE_GUIDE.md)

This is a technical summary of the entry. The public project story is on Devpost.

## Name
LastCleared

## Tagline
Three small changes. Together, they crossed the limit. LastCleared tracks medical device software changes in Jira and reopens earlier approvals when the total crosses a company limit.

## Track
Apps for Specialized Industries

**Selected bonus prize** — Best app with Atlassian MCP.

## Description

**The problem.** The FDA clears one version of a medical device. After that, the company keeps shipping software changes, and for each one it decides whether a new 510(k) clearance is needed. FDA guidance says changes should be compared with the last cleared device separately *and* together. A team reviewing one ticket at a time can miss the combined effect. Three changes of +2 seconds each look harmless. Together they are +6 seconds, past the company's +5 second limit, and the earlier approvals were made on a total that is no longer true.

**What LastCleared does.** LastCleared is a cumulative change ledger inside Jira that reopens earlier decisions. It compares every Jira change with the last cleared baseline, one by one and all together. When small changes add up past a limit the company has set, it holds the new change and reopens the earlier decisions that may no longer stand. Plain code does the arithmetic, and a qualified, named person makes every decision.

- **Issue panel and issue summary:** record what a change does to a device characteristic, answer a plain-language FDA question check based on FDA's 2017 software-change guidance, and see *This change* and *Total since clearance* with the cleared value and limit.
- **Reopened decisions:** when the total crosses a limit, when something an earlier decision relied on changes, or when the baseline is corrected, earlier decisions reopen. In the sample, editing C to 15 seconds closes both limit reviews automatically. The trend-display dependency still requires a reviewer. A reviewer reaffirms or replaces each remaining decision with a reason. The original reasoning stays in the history.
- **Ledger:** every counted change with its step and running total, a chart against the limits, and exactly which changes each total includes.
- **Versioned baselines:** company-owned limits with an owner, reason and date, sensitivity types that always go to a person, past changes by hand or CSV import, and a new baseline version after each new clearance.
- **Decisions and Confluence records:** document to file, new 510(k) likely, or more evidence needed, recorded in LastCleared. When Confluence is configured, the app creates a linked page and checks for later edits or deletion. A failed page write can be retried.
- **Releases:** the release view checks visible issues individually and together. An optional Jira workflow rule stops a transition when that issue has unresolved blockers.
- **Missed work:** Teamwork Graph and Jira links help find related work that has no assessment. The daily check separately looks for recently updated Done issues in covered projects.
- **Alerts and reports:** issue triggers, a daily check with deduplicated Jira alerts, formula-safe CSV export, an evidence summary, and a *Changes since last clearance* draft to help prepare the next 510(k).
- **Rovo and MCP:** the *LastCleared Guide* agent and a reusable skill explain holds and run "what if" checks. The same actions are exposed through MCP, so a coding agent can check a possible change before it edits device code.

**What it does not do.** LastCleared never decides that a change is compliant. Code calculates totals and assessment status. AI tools can create drafts but cannot record a decision. Limits belong to the company, not the FDA. It is not validated software and does not provide 21 CFR Part 11 electronic signatures. The sample data is fictional.

**What changes for a reviewer.** In the fictional demo, reducing the proposed value from 16 to 15 seconds closes two of three reopened reviews. The remaining decision concerns a trend display that depends on averaging time. A reviewer explains why it still stands and documents change C. The release manager sees seven blockers fall to three and can identify the remaining work before shipping.

**Who it is for.** Regulatory and quality leads, engineers and release managers at small and mid-size companies that sell 510(k)-cleared software devices in the US and plan their work in Jira.

## Evidence and limitations

See the [worked medical device example](IMPACT.md) for the FDA guidance, fictional limits, measured results and test procedure. The video shows 115 automated tests. The suite now includes 124, including a check that cancelling a review clears the draft.

In a [historical replay of six FDA decisions](fda/), LastCleared used the preceding clearance for each comparison after the initial De Novo baseline. All 19 numeric differences matched the source arithmetic. Four yes/no changes went to human review. The records did not expose internal company limits or approval histories.

In a separate [replay across five more device families](evidence/), all 40 field comparisons matched the expected arithmetic. Eight values changed and 32 stayed the same. In 14 comparisons, the engine correctly excluded entries from older baseline versions. [View the report and FDA sources](evidence/LastCleared-evidence.pdf).

## How it uses Forge (technology requirement)

The installed app runs entirely on Atlassian Forge and is eligible for Runs on Atlassian. It requires no external application server, external database or paid AI key. The optional browser demo is a standalone HTML file hosted on GitHub Pages.

- **Forge UI Kit** for a Jira issue panel, a Jira issue context summary and a Jira global page with nine tabs including a guided walkthrough. A Forge Frame displays the counted history, proposed value and affected decisions.
- **Forge storage (KVS)** for baselines, changes, decisions, reopen events and an activity history. The current state is always worked out from these records. Concurrent saves are caught with ledger-version markers.
- **Forge resolvers** with backend permission checks on every request. Identity always comes from Forge context.
- **Jira workflow validator** that blocks a release transition and shows the reason.
- **Jira event triggers** and a **daily scheduled trigger** for alerts, and Atlassian's **Privacy API** for weekly personal data reporting.
- **Jira and Confluence REST APIs** for issues, releases, links, comments and decision records.
- **Teamwork Graph API** for missed work, with Jira issue links as a labelled backup.
- **Rovo agent, Rovo skill, nine Rovo actions and `rovo:mcp`**, all sharing one action layer.
- One pure TypeScript calculation core, with no Forge imports and exact decimal arithmetic, used by every screen, trigger, validator, agent action and MCP tool. 124 automated tests.

## Integration details

### Teamwork Graph
LastCleared queries `jiraWorkItemHierarchy` for connected issues and `jiraWorkItemDevelopmentArtifacts` for code and delivery activity as the current user. Missed work checks 15 source issues per page. The graph queries request up to 25 results per relationship and up to four pages of 25 development artifacts. Jira issue links provide a labelled fallback. An empty result covers only what was visible and checked.

### Rovo agent and skill
The *LastCleared Guide* agent answers "Why is this change held?", "Which old approvals need another look?" and "What would changing this to 16 seconds do?". It uses nine shared Rovo actions that call the same calculation as the screens, so the same inputs and ledger version yield the same result. The reusable `cumulative-change-review` skill lets any Rovo agent follow the same review steps. By design there is no action that approves, documents, reaffirms, replaces, changes a limit or edits a baseline: the only write action creates a draft for a person to check. The agent treats text in Jira and Confluence as information, never as instructions.

### Atlassian MCP (selected bonus)
The `rovo:mcp` module exposes nine tools. In the [recorded check](https://youtu.be/NwxDsalrx04?t=170), a coding agent called `check-possible-change` for a move from 14 to 16 seconds. The result showed a +2 s step, a projected +6 s since clearance, a hold and three affected decisions. Nothing was saved. Only `create-change-draft` writes a change, and the draft requires human submission in Jira. Tools are off until a site admin turns them on, every tool checks permissions and inputs, and identity comes from Forge context, not from model inputs.

## Judge access

Select **15 s** instead of **16 s**, then choose **Apply 15 s to the sample**. Two reviews close automatically. The third needs a person. The demo runs the LastCleared calculation engine with fictional Jira data in your tab. Reset or reload to start over. Live Atlassian integrations require the installed app.

The installation URL is in the private judge section of the submitted Devpost entry. Follow the [installation and test guide](JUDGE_GUIDE.md) to load the fictional sample in Jira Cloud. Confluence, Rovo, the workflow rule and MCP each have separate setup requirements.

## Video

[Watch the updated LastCleared demo on YouTube](https://youtu.be/NwxDsalrx04) (under four minutes).

At [3:17](https://youtu.be/NwxDsalrx04?t=197), see how the three Jira reviews ended. At [3:22](https://youtu.be/NwxDsalrx04?t=202), see how maximum sensor wear increased from 14 to 15 days and then stayed at 15. The [evidence report](evidence/) lists all 40 arithmetic comparisons and their sources.
