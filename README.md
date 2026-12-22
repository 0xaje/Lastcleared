<div align="center">

# LastCleared

### Three small changes. Together, they crossed the limit.

**When software changes, which earlier approvals can you still rely on?**

LastCleared compares Jira changes with the last cleared medical device. When the total exceeds a company limit, it holds the proposal and reopens earlier decisions for review. It also flags decisions on other features when a reviewer recorded a dependency on the changed value.

[![CI](https://github.com/0xaje/Lastcleared/actions/workflows/ci.yml/badge.svg)](https://github.com/0xaje/Lastcleared/actions/workflows/ci.yml)
![124 tests](https://img.shields.io/badge/tests-124%20passing-2ea44f)
![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC)
![Runs on Atlassian](https://img.shields.io/badge/Runs%20on%20Atlassian-eligible-0052CC)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)
![Rovo agent, skill, MCP](https://img.shields.io/badge/Rovo-agent%20%C2%B7%20skill%20%C2%B7%20MCP-6554C0)
![Teamwork Graph](https://img.shields.io/badge/Teamwork%20Graph-API-36B37E)

**[Try LastCleared in your browser — no login required](https://0xaje.github.io/Lastcleared/)**

**[Codegeist submission](https://devpost.com/software/lastcleared)** · **[Demo video](#demo-video)** · **[The story in 30 seconds](#the-story-in-30-seconds)** · **[Try it in 5 minutes](#try-it-in-5-minutes)** · **[How it works](#how-it-works)** · **[What it will never do](#what-lastcleared-will-never-do)**

<img src="docs/images/ui-held.png" alt="Fictional sample replay with a two-second step and a six-second total" width="900">

</div>

---

## The story in 30 seconds

The FDA clears **one version** of a medical device. After that, the company keeps shipping small software changes. For each one it decides: does this need a new FDA clearance (a **510(k)**), or can we write down our reasoning and carry on (**document to file**)?

Reviewing Jira tickets one at a time can hide the combined effect. LastCleared shows both the individual change and the total since clearance. In this fictional example, the monitor starts with a 10-second heart-rate averaging window.

| | Change | Value | This change | Total since clearance | Company limit ±5 s | Result |
|---|---|---:|---:|---:|---|---|
| **A** | Smoother heart-rate readout | 10 → 12 s | +2 s | +2 s | within | Documented ✓ |
| **B** | Fewer jumps on noisy leads | 12 → 14 s | +2 s | +4 s | within | Documented ✓ |
| **C** | Steadier display in paediatric mode | 14 → 16 s | +2 s | **+6 s** | **over** | **Held. A and B reopen** |

Each step adds just two seconds. The third takes the total past the example company limit. The reviewer must also revisit G, a trend display decision that relied on averaging time.

Most tools ask *"Is this change okay?"* LastCleared also asks ***"Are the decisions we already made still okay?"*** That second question is the heart of the product.

> The sample device, its numbers and its limits are fictional. Limits belong to the company, with an owner and a written reason. The FDA does not set them.

---

## Why one review stays open

The fictional heart monitor starts at 10 seconds. Each of three changes adds 2 seconds. The third proposal takes the total to +6 seconds against a company limit of +5. A reviewer then edits the proposal from 16 to 15 seconds.

| Earlier decision | Why it reopened | After the edit |
| --- | --- | --- |
| A and B, the first two averaging changes | The total crossed the company limit | Both close automatically at +5 seconds |
| G, the trend display | Its reviewer recorded a dependency on averaging time | Stays open because 15 seconds still differs from the prior 14 seconds |

G changed a display window from 60 to 90 **minutes**. Its own total stays +30 minutes. The +5 **seconds** belongs to the averaging change that triggered the review. A named reviewer records why G can stand or replaces the decision.

## Evidence for reviewers

A change from 14 to 16 seconds is a two-second step. Against the cleared 10-second baseline it is a six-second increase. The fictional company allows five seconds. In the [worked case and benchmark](docs/IMPACT.md), the team revises the proposal to 15 seconds. Two reviews close automatically. A separate dependency still needs a human decision.

In **Home**, scroll below the chart to **Review impact**. It counts submitted Jira issues and reopening events separately. Choose **Check linked work and release** for two live checks. Linked work covers the first page of visible source issues across devices. The release check uses the displayed project and label. Open the individual tabs for full results.

## Interactive browser demo

[Open the sample without signing in](https://0xaje.github.io/Lastcleared/).

Select **15 s** instead of **16 s**, then choose **Apply 15 s to the sample**. Two reviews close automatically. The third needs a person. The demo runs the LastCleared calculation engine with fictional Jira data in your tab. Reset or reload to start over. Live Atlassian integrations require the installed app.

The separate [gh-pages branch](https://github.com/0xaje/Lastcleared/tree/gh-pages) serves the standalone demo. Its **Impact** tab shows the fictional review history. **FDA evidence** uses public records. The installed Forge app runs independently of this site.

## Demo video

**[Watch the updated LastCleared demo on YouTube](https://youtu.be/NwxDsalrx04)** (under four minutes). You can [try the same scenario in Jira](docs/JUDGE_GUIDE.md).

| Time | Scene |
|---|---|
| [0:00](https://youtu.be/NwxDsalrx04?t=0) | Three small changes |
| [0:14](https://youtu.be/NwxDsalrx04?t=14) | The total crosses the company limit |
| [0:28](https://youtu.be/NwxDsalrx04?t=28) | Jira holds C at +6 s |
| [0:44](https://youtu.be/NwxDsalrx04?t=44) | Earlier decisions reopen |
| [1:04](https://youtu.be/NwxDsalrx04?t=64) | The reviewer checks the guidance questions |
| [1:20](https://youtu.be/NwxDsalrx04?t=80) | Preview 15 seconds without saving |
| [1:31](https://youtu.be/NwxDsalrx04?t=91) | Edit C, review G and document C |
| [1:45](https://youtu.be/NwxDsalrx04?t=105) | Open the Confluence decision record |
| [1:58](https://youtu.be/NwxDsalrx04?t=118) | Trace the running total in the ledger |
| [2:05](https://youtu.be/NwxDsalrx04?t=125) | C is ready, but three release blockers remain |
| [2:18](https://youtu.be/NwxDsalrx04?t=138) | Jira blocks the move to Done |
| [2:25](https://youtu.be/NwxDsalrx04?t=145) | Find missed work with Teamwork Graph |
| [2:39](https://youtu.be/NwxDsalrx04?t=159) | Ask the Rovo agent |
| [2:50](https://youtu.be/NwxDsalrx04?t=170) | Check a proposed change through MCP |
| [3:02](https://youtu.be/NwxDsalrx04?t=182) | Forge architecture and 115 automated tests |
| [3:17](https://youtu.be/NwxDsalrx04?t=197) | Review outcomes in the Jira demo |
| [3:22](https://youtu.be/NwxDsalrx04?t=202) | Follow sensor wear across two FDA filings |
| [3:30](https://youtu.be/NwxDsalrx04?t=210) | Check the [40 arithmetic comparisons](docs/evidence/) across five device families |
| [3:35](https://youtu.be/NwxDsalrx04?t=215) | Who makes the decision |

---

## Walk through it

Start in **Home**. Choose **Change characteristic** and search by name or unit. The solid line shows counted values. The dashed segment shows a proposal. Use **Walkthrough** to jump to each step. [See the demo after review](docs/images/ui-home.png), where the ledger already counts 15 seconds. A new 16-second draft is now a one-second step, with the same six-second total since clearance.

<img src="docs/images/ui-choices.png" alt="Home with the searchable characteristic list open in Jira" width="920">

The first comparison, expanded decisions, 15-second preview and dark theme use the app’s review component running the fictional sample locally with the original issue keys. The other Jira captures show the demo site after review. The Confluence page and Rovo answer come from the original run. Issue keys depend on the site.

### 1. The change is held, and the reason is in plain words

The engineer records what changes: averaging time from 14 to 16 seconds. LastCleared shows the two numbers that matter, **this change (+2 s)** and **the total since clearance (+6 s)**, with the cleared value, the limit and the next step.

<img src="docs/images/ui-held.png" alt="Fictional sample replay with a two-second step and a six-second total" width="900">

### 2. Earlier decisions reopen

The new change pushed the total past the limit, so the decisions on A and B **reopen**. Each one shows the old reason, the total at that time, what is different now and which change caused it. A third decision (on the trend window) reopens for another reason: **its reasoning relied on the averaging time**, and C changes that.

<img src="docs/images/ui-open.png" alt="Three earlier decisions with their original reasons" width="900">

The reviewer must **Reaffirm** or **Replace** each decision that remains open, with a written reason. If an edit removes the cause, the review closes automatically. The new change stays held until every reopened decision is dealt with. A review adds an event and preserves the earlier decision and its rationale.

### 3. An FDA question check in plain language

The questions follow FDA's 2017 guidance on software changes, in our own words, with a link to the source. Every answer needs a short reason. "Not sure" is always allowed, and it holds the change. Results only **point toward** an outcome.

<img src="docs/images/ui-form.png" alt="Jira editor with the counted total, reasons entered and uncertainty option" width="900">

### 4. "What if?" before anyone writes code

Ask what a possible value would do to the total. Nothing is saved. Here, 15 seconds lands exactly at the limit (+5 s). The preview shows which reviews would lose their trigger. The dependency on averaging time still needs human review.

<img src="docs/images/ui-limit.png" alt="15-second preview with two limit triggers removed and one review still open" width="900">

### 5. Fix the change, review it, decide

The team edits C to 15 seconds. The total becomes **+5 s**. The reviews for A and B close automatically, and the history records why. Only the trend-window decision still needs a look. The reviewer reaffirms it, then records a decision on C.

<img src="docs/images/ui-decisions.png" alt="Two closed reviews and the separate reaffirmation" width="900">

### 6. A decision record in Confluence, linked to the issue

When Confluence is configured, LastCleared attempts to create a linked record for each decision. If that fails, the decision remains saved in Jira’s LastCleared panel and the reviewer can retry. LastCleared checks the record later. It warns if someone **edited** or **deleted** it, and it can recreate a deleted record.

<img src="docs/images/confluence-record.jpg" alt="Confluence decision record with the change, total and company limit" width="850">

### 7. The ledger: every change, in order, against the limits

<img src="docs/images/ui-ledger.png" alt="Ledger after review with 15 seconds counted and a separate draft" width="900">

Choose a device and characteristic. The ledger counts documented changes, imported or manually entered past changes, and changes marked as shipped without a decision. Drafts and withdrawn changes do not count. The chart distinguishes proposals from counted values. The capture shows 15 seconds counted after review and a later draft of 16 seconds. Before C is documented, the sample ledger is at +4 s and C would take it to +6 s. Reversals bring the total back down and stay visible.

### 8. Releases: checked separately **and** together

Pick a Jira release or a label. LastCleared checks the Jira issues you can see individually and together. The optional workflow rule checks the single issue being transitioned. In the fictional sample, the release starts with seven blockers. Once C is documented, three remain for the alarm, library upgrade and unassessed exercise change.

<img src="docs/images/ui-results.png" alt="Four ready issues and three release blockers" width="900">

### 9. Missed work, found through Teamwork Graph

LastCleared looks for work connected to an assessed change that nobody assessed: parent, child, blocking and linked issues, pull requests and deployments. Jira issue links are a labelled backup. Every result says **Found**, **None found** or **Could not check**, and where it came from. An empty result is never shown as "nothing missed".

<img src="docs/images/ui-graph.png" alt="MOBL-77 found by Teamwork Graph and Jira links" width="900">

### 10. Ask Rovo, get the same numbers as the screen

The **LastCleared Guide** agent explains holds and reopened decisions using the app's own actions. It can also create an unassessed draft for someone with issue edit permission. Only a reviewer can record a decision.

<img src="docs/images/rovo-agent.jpg" alt="Rovo agent: MOBL-74 is held because the total would be +6 s; MOBL-72, 73 and 78 need another look" width="850">

### 11. A coding agent checks before it edits device code (MCP)

The same actions are available through `rovo:mcp`. An outside AI tool, signed in through Atlassian, called `check-possible-change` before C was documented. The ledger was at 14 s. Here is the recorded response for a proposal of 16 s.

```json
{
  "saved": false,
  "note": "What-if only. Nothing was saved. A person still decides on any real change.",
  "device": "Demo Heart Monitor (fictional)",
  "characteristic": "Heart-rate averaging time",
  "clearedValue": "10 s",
  "currentValue": "14 s",
  "possibleNewValue": "16 s",
  "thisChange": "+2 s",
  "totalSinceClearance": "+6 s",
  "companyLimits": {
    "maxIncrease": "5",
    "maxDecrease": "5",
    "reason": "Example limit set for this demo, not an FDA number."
  },
  "wouldBe": "Held",
  "reasons": [
    "The total since clearance is past the company limit.",
    "Earlier decisions were reopened by this change and must be dealt with first."
  ],
  "earlierDecisionsThatWouldReopen": [
    "MOBL-72",
    "MOBL-73",
    "MOBL-78"
  ],
  "boundary": "LastCleared does the arithmetic with company-set limits; a named reviewer decides. Nothing here is a compliance finding or an FDA decision."
}
```

### 12. Setup check, light and dark

**Settings → Setup check** shows the available checks, recent trigger activity and setup steps. The workflow indicator reports a previous run. Confirm the rule on the intended transition. Check Rovo availability on the site and verify MCP activation in Connected apps.

<img src="docs/images/ui-setup.png" alt="Demo setup check with Rovo ready" width="900">

<img src="docs/images/ui-night.png" alt="Change review in dark mode, sample replay" width="900">

---

## Who it is for

| Person | Their question | What LastCleared gives them |
|---|---|---|
| **Regulatory or quality lead** | Does what we ship still match what was cleared? | The running total, held changes, reopened decisions and records |
| **Engineer** | Will this change raise a regulatory question? | A check inside the Jira issue, and "what if?" before coding |
| **Release manager** | Can this release go out? | One release view with everything still open |
| **Auditor or consultant** | How was each decision made? | The decision trail, review reasons, CSV exports and linked Confluence records |

LastCleared is built for small and mid-size companies that sell 510(k)-cleared software devices in the US and plan their work in Jira, such as AI imaging and patient monitoring companies.

---

## Try it in 5 minutes

Judges can find the installation link in the private **Additional info** section of the Devpost entry. See the [judge guide](docs/JUDGE_GUIDE.md) for setup and expected results.

1. A site admin installs LastCleared. A Jira admin loads the sample. If reviewers are already configured, ask a named reviewer to make the decisions.
2. In Jira, open **Apps → LastCleared → Settings → Fictional sample data**. Pick an empty software or business project where you can create issues, then select **Load sample data**. This creates seven Jira issues.
3. Open held change C. If Rovo is available, ask **LastCleared Guide** why C is held before editing it.
4. Inspect A, B and G under **Reopened**. Leave them open.
5. Edit C to 15 seconds and submit it for assessment. At +5 s the reviews for A and B close automatically.
6. Reaffirm G with a reason, then return to C and choose **Document to file** with a reason. Open its record if Confluence is configured.
7. Check the project under **Releases → By label** using `lastcleared-sample`. With all seven issues visible, three blockers remain. Open **Missed work** to find the linked, unassessed issue.

The core Jira review works without Confluence, Rovo, MCP or a workflow rule. The [judge guide](docs/JUDGE_GUIDE.md#optional-setup) explains how to try those integrations.

---

## How it works

```mermaid
flowchart LR
    subgraph Jira
      P[Issue panel]
      G[Global page]
      V[Workflow rule]
      T[Issue triggers and daily check]
    end
    subgraph AI[Rovo and outside AI tools]
      A[LastCleared Guide agent]
      S[cumulative-change-review skill]
      M[MCP server]
    end
    P --> SV
    G --> SV
    V --> SV
    T --> SV
    A --> RA
    S --> RA
    M --> RA
    RA[Shared actions: read, what-if, draft only] --> SV[Services with permission checks]
    SV --> C[src/core: one pure TypeScript calculation]
    SV --> KV[(Forge storage)]
    SV --> CF[Confluence records]
    SV --> TG[Teamwork Graph]
```

**One calculation, everywhere.** The issue panel, ledger, release view, workflow rule, triggers, Rovo actions and MCP tools all call the same pure TypeScript in `src/core`, which has no Forge imports. The same inputs and ledger version give the same calculation across these views.

**Exact arithmetic.** The app stores decimal values as text and calculates with scaled integers, so 0.1 + 0.2 is exactly 0.3. A total exactly at the limit is within it. Different units are never converted; the change is marked *Cannot assess*.

**Decision history.** The app derives the assessment from stored records. Reaffirming or replacing a decision preserves its earlier reasoning. The privacy process can replace a closed account’s identifier. Resetting fictional data removes the associated sample history.

**Concurrent changes.** A ledger-version marker uses `FAIL_IF_EXISTS` to detect conflicting saves on the same ledger. Refresh before retrying. If the workflow validator cannot read the data it needs, it blocks the transition.

### Atlassian platform features used

| Feature | What it does in LastCleared |
|---|---|
| `jira:issuePanel`, `jira:issueContext` | The context shows a summary. Open the panel to record, assess and review changes |
| `jira:globalPage` | Home, Devices, Ledger, Reopened, Releases, Missed work, Reports, Settings, Walkthrough |
| `jira:workflowValidator` | Blocks a release step when a change is not ready, with a clear message |
| `trigger` (issue events) | Re-checks a change when its issue changes |
| `scheduledTrigger` | Daily check for changes shipped without a decision, waiting decisions and edited records; one Jira comment per new problem |
| Forge storage | Baselines, changes, decisions, reopen events, history |
| Confluence REST API | Baseline pages, decision records, evidence summary |
| Teamwork Graph API | Missed linked work, pull requests and deployments, run as the current user |
| `rovo:agent`, `rovo:skill`, `action` | The LastCleared Guide agent, the reusable `cumulative-change-review` skill and nine shared actions |
| `rovo:mcp` | The same actions for outside AI tools, off until a site admin turns them on |
| Personal data reporting | Weekly report of stored account IDs; closed account IDs removed from reviewer settings and replaced in structured history fields |

Forge UI Kit hosts the Jira views. A bundled Frame renders the interactive chart and preview on Home and the issue panel. No outside server, no external database, no paid AI key. The Forge CLI reports the app as eligible for **Runs on Atlassian**.

---

## What LastCleared will never do

- **It never decides that a change is compliant.** Code does the arithmetic. A qualified, named person decides.
- **Code calculates totals and assessment status. A human records the decision.** The agent and MCP tools can explain, run "what if" and create a draft. There is **no** tool to approve, document, reaffirm, replace, change a limit or edit a baseline. Identity always comes from Forge context, never from what a model sends.
- **It never presents a limit as an FDA number.** Every limit has an owner, a reason and a date.
- **It never turns "no data" into "nothing missed".**
- It is not FDA approval, not validated software and not a 21 CFR Part 11 electronic signature system. It keeps **recorded decisions**.
- It covers software changes to 510(k)-cleared devices in the US. Labeling and other non-software changes follow different FDA guidance, and device-specific guidance may take priority.

FDA sources: [Deciding When to Submit a 510(k) for a Software Change to an Existing Device (2017)](https://www.fda.gov/media/99785/download) · [Deciding When to Submit a 510(k) for a Change to an Existing Device (2017)](https://www.fda.gov/media/99812/download)

---

## Everything it does

| Area | What you get |
|---|---|
| **Cleared baselines** | Versioned devices with number, text or yes/no characteristics. Separate increase and decrease limits, each with an owner, reason and date. Sensitivity: standard, alarm, algorithm, input or platform. A new FDA clearance starts a new baseline version and keeps the old history. Can be published to Confluence when configured. |
| **Past changes** | Entered by hand or imported from CSV, with a preview that rejects bad rows. |
| **Change assessment** | One or more characteristic changes per issue, the FDA question check, evidence links, and "Not a device change" with a reason. Editing an assessed change holds it again. Sensitive types, and text or yes/no values, always go to a person. |
| **Reopened decisions** | Three causes: the total crossed a limit, the reasoning of an earlier decision was affected, or the baseline changed. Reaffirm or Replace, each with a reason. A reopen closes on its own, with the reason recorded, if its cause is withdrawn or edited away. An edit carries forward a still-open review. A later revision can reopen an answered one. |
| **Decisions and records** | Document to file, New 510(k) likely, or More evidence needed, with a required reason, reviewer and time. With Confluence configured, a linked record with edit and deletion checks. |
| **Ledger** | Every counted change, its step and running total, and a chart against the limits, by device and characteristic. |
| **Releases** | By fix version or label, separately and together, with the exact blockers. Works with or without the workflow rule. |
| **Missed work** | Teamwork Graph, with Jira links as a labelled backup, and one click to start an assessment. |
| **Alerts** | Issue triggers and a daily check. The app uses stored markers to avoid duplicate Jira comments. See [monitoring limits](docs/JUDGE_GUIDE.md#monitoring). |
| **Reports** | CSV export of the ledger and decisions (safe from spreadsheet formulas), an evidence summary for publication to Confluence, and a *Changes since last clearance* draft list to help prepare a future 510(k). |
| **Rovo and MCP** | An agent, a skill, nine shared actions and an MCP server. |
| **Sample data** | Load a fictional device and seven Jira issues. Reset removes associated sample records and attempts to delete the sample issues. See [cleanup](docs/JUDGE_GUIDE.md#cleanup). |

---

## Tested

The video shows the original 115 tests. Nine further tests cover replacement totals, review conflicts, retries, reason validation and clearing cancelled drafts. The 124 automated tests include review outcomes, a bounded calculation benchmark and limit messages. The [demo](https://youtu.be/NwxDsalrx04?t=197) shows two reviews closing automatically and one requiring a person.

In a [historical replay of six FDA decisions](docs/fda/), LastCleared used the preceding clearance for each comparison after the initial De Novo baseline. All 19 numeric differences matched the source arithmetic. Four yes/no changes went to human review. The records did not expose internal company limits or approval histories.

In a separate [replay across five more device families](docs/evidence/), all 40 field comparisons matched the expected arithmetic. Eight values changed and 32 stayed the same. In 14 comparisons, the engine correctly excluded entries from older baseline versions. [View the report and FDA sources](docs/evidence/LastCleared-evidence.pdf).

- **124 automated tests** (`npm test`) cover:
  - every calculation case, including 0.1 + 0.2, exactly at the limit, mismatched units, an out-of-date starting value, two saves at once, withdrawn and replaced changes, and new baseline versions
  - every path through the question check
  - every way a decision reopens, closes or must not repeat
  - permissions for each role, and CSV files with bad data
  - release searches beyond 200 issues, incomplete Jira pages, invalid workflow events and missed work beyond the first 15 issues
  - proof that Rovo and MCP actions cannot record decisions
- **On real Atlassian sites**, recorded as they were run:
  - The full A, B, C story on the development site: the edit to 15 s, reaffirm, the decision and the Confluence record.
  - An install from the judges' install link on a **second, clean site** with no projects, no Confluence and no Rovo. The empty-site message, sample load, C held at +6 s, A and B reopened, reaffirm and the "cannot reach Confluence" message all worked.
  - The workflow rule blocked a held change and let a documented one through.
  - A Confluence record deleted by hand was detected and recreated.
  - An outside MCP client signed in, listed all nine tools and ran `check-possible-change`. Values that are not plain numbers, and issues the user cannot see, were refused.
  - Keyboard only (visible focus, arrow keys between tabs, reaffirm with Enter) and dark theme.

---

## Permissions and privacy

**Browser demo.** GitHub Pages serves the public HTML file. The demo keeps your edits and review reasons in memory in the current tab. Reloading or resetting clears the sample edits. Use fictional information only. The demo does not connect to your Jira site or send your entries to Forge.

**Installed Forge app.** These permissions apply to the installed app.

| Scope | Why |
|---|---|
| `storage:app` | Store baselines, changes, decisions and history |
| `report:personal-data` | Report stored account IDs to Atlassian and erase closed accounts |
| `read:jira-work` | Read issues, releases, links and statuses |
| `write:jira-work` | One comment per new problem, record links, and the fictional sample issues |
| `read:jira-user` | Show reviewer and limit-owner names |
| `read:page:confluence`, `write:page:confluence`, `read:space:confluence` | Baseline pages and decision records (Confluence is optional) |
| `read:graph:issue:jira`, `read:graph:pull-request:external`, `read:graph:deployment:external`, `read:graph:repository:external` | Teamwork Graph queries for missed work |

Every request is checked on the backend. Hiding a button is never the only check.

| Action | Who |
|---|---|
| Issue details | Jira visibility applies. The ledger retains numeric contributions and masks restricted issue keys |
| Draft a change | People who can edit the issue |
| Baselines, limits, decisions, reopened reviews | Named reviewers (Jira admins until reviewers are named) |
| Settings, sample data | Jira admins |

- **Stored:** baselines, changes, answers, decisions and reasons, reopen events, settings and activity history. Structured identity fields store Atlassian **account IDs**. Confluence records can include display names.
- **Patient data:** Do not enter patient information in reasons, evidence or other free-text fields.
- **Logs:** Operational counts and error messages. See [data handling and optional MCP access](docs/PRIVACY.md).
- **Uninstalling:** Forge storage follows [Atlassian’s retention rules](https://developer.atlassian.com/platform/forge/runtime-reference/storage-api/). Uninstalling leaves Jira and Confluence content on the site. Review the [cleanup steps](docs/JUDGE_GUIDE.md#cleanup) first.
- **[Repository privacy policy](docs/PRIVACY.md)** · Published copy: https://one-atlas-ouxo.atlassian.net/wiki/external/OGQ2YWRiOTBlNDBkNDdkZDliNzYzMDI3NDk3ODUwYWY · Support: lastcleared.support@gmail.com

---

## Develop

Build the Frame with **npm run build** before Forge lint or deployment. Run **npm run test:review** locally with Google Chrome installed to check the interactive preview at four widths and verify that it leaves storage unchanged.

CI uses Node.js 22. The deployed Forge runtime is Node.js 24. Run Forge commands from the app root in PowerShell on Windows. Replace the example site with your development site. Only maintainers with Forge access can deploy this app.

```
npm ci
npm run build
npm run lint
npm run typecheck
npm test
forge lint
forge deploy -e development --non-interactive
forge install -e development --site example.atlassian.net --product jira --non-interactive
```

```
src/core        calculation, question check, reopening, release check, CSV (no Forge imports)
src/storage     key-value store port, records, versions
src/services    changes, decisions, releases, missed work, alerts, reports, setup, privacy
src/platform    Jira, Confluence, Teamwork Graph
src/resolvers   backend for the screens, with permission checks
src/rovo        shared actions for the agent, skill and MCP
review          chart, search and proposal preview bundled into resource/review
src/frontend    issue panel, context summary and global page (UI Kit)
src/sample      fictional sample data
skills/         cumulative-change-review/SKILL.md
test/           unit and service tests
```

Design decisions are logged in [docs/DECISIONS.md](docs/DECISIONS.md).

---

## What comes next

Pilot customers and review by regulatory professionals. Validation documents to help customers qualify the tool for their own use. Electronic signatures designed against 21 CFR Part 11. Predetermined change control plans. Other regions, such as the EU. None of these is claimed as done today.

## License

Copyright 2026 the LastCleared author. All rights reserved.
