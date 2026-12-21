# LastCleared: judge guide

A five-minute test with **fictional** sample data. No real device, company or patient data is used. Limits in the sample are example limits for the demo, not FDA numbers.

## What you need

- A Jira Cloud site where you are a **site admin** (Jira admin is enough for everything after installing).
- A Jira **software** project to hold 7 sample issues. A new empty project is best.
- Optional: Confluence on the same site, for decision records. Without it, everything else works and the screens say that Confluence cannot be reached. Tested on a second site with no Confluence on 21 December 2026.
- Optional: Rovo turned on, for the agent.

## Install (1 minute)

1. Open the installation link from the submission while signed in as a site admin.
2. Choose your site, choose **Jira** (and **Confluence** if you have it), and approve the permissions. Each permission is explained in the README.

## The five-minute test

### 1. Load the sample data
1. In Jira, open **Apps > LastCleared**.
2. Open the **Settings** tab. Under **Fictional sample data**, pick a Jira software or business project (any project you can create issues in) and choose **Load sample data**. On a brand-new site with no project, the screen says how to create one. It takes about 15 seconds.
3. Open **Home**. You should see:
   - *Demo Heart Monitor (fictional)*, cleared at 10 seconds heart-rate averaging time, with an example limit of 5 seconds either way.
   - **Earlier decisions that need another look (3).**
   - **Held changes**, including change C at **total since clearance +6 s**.

The story: changes A (10 to 12 s) and B (12 to 14 s) were each documented to file. Change C (14 to 16 s) is only +2 s on its own, but the total since clearance is +6 s, past the +5 s limit. So C is held, **and A and B reopen**, because the reasoning behind them assumed a smaller total.

### 2. See why change C is held
1. On **Home**, select the issue for change C, *Steadier heart-rate display in paediatric mode*.
2. In the issue's right-hand column, expand **LastCleared** for a short summary.
3. To act, select the **Apps** button under the issue title, then **LastCleared**. The panel shows **This change +2 s**, **Total since clearance +6 s**, the cleared value, the limit and the next step.

### 3. Review the reopened decisions
1. Open the **Reopened** tab, or scroll down the panel on change C.
2. Each reopened decision shows the old decision, its reason, the total when it was made, the new total and what caused the reopening.
3. Leave A, B and G open for now. To see the starting point, open **Releases > By label**, select the sample project, enter `lastcleared-sample` and choose **Check release**. With all seven sample issues visible, expect seven blockers.

Change G (trend window) is reopened in a different way: its reviewer said the decision relied on the averaging time, and change C changed that.

### 4. Change C to 15 seconds
1. In the panel on change C, choose **Edit change** and set the new value to **15**, then choose **Submit for assessment**.
2. The total becomes **+5 s**, exactly at the limit, which is within it. The reopened decisions on A and B close, and the history says why.
3. In **Reopened**, find the trend-window decision (G). Use the issue key assigned on your site. Choose **Reaffirm** and give a reason such as "The trend window only displays history. The revised averaging time stays within the example limit and does not change the display interval."
4. Return to C, choose **Record decision** and pick **Document to file**. A sample reason is "At 15 seconds the total is +5 seconds, within the example limit. We reviewed the trend display dependency."
5. Run the same label check again. C is ready. Three issues still block the release, covering the alarm (D), library upgrade (E) and unassessed exercise change (F).

### 5. See the Confluence record
If Confluence is configured, open the page created when you recorded the decision. If creation failed, use **Create Confluence record** in the panel to retry. The Jira decision stays saved. It is marked as fictional sample data, shows the numbers and the reopened decisions, and is linked from the Jira issue. **Reports > Check records** detects if the page is later edited or deleted.

### 6. Missed work
Open the **Missed work** tab and choose **Check for missed work**. Change F's issue is linked to an assessed change but has no assessment. If there are several pages, use **Next** to check each page. The linked issue appears as **Found**, with where the result came from: Teamwork Graph, or Jira issue links as a labelled backup. If Teamwork Graph cannot answer on your site, the screen says **Could not check**, never "nothing missed".

### 7. Ask the Rovo agent
Open **Rovo Chat**, choose the agent **LastCleared Guide**, and ask:
- "What is the current status of MOBL-xx?" (use change C's issue key)
- "Which old approvals need another look?"
- "What would changing the averaging time to 16 seconds do?"

The agent uses the same calculation as the screens. It explains and drafts, but it cannot record a decision, change a limit or edit a baseline.

### Also worth a look
- **Ledger:** every change with its step and running total, and a chart against the limits.
- **Releases:** choose **By release** or **By label**, then **Check release**, to see every change checked separately and together.
- **Reports:** CSV export, the Confluence records check, the evidence summary, and the *Changes since last clearance* draft list.
- **Settings > Setup check:** what is ready on your site, with a fix for anything missing.

When you are done, **Settings > Reset sample data** removes only the sample records and the sample issues.

## Optional setup

These need a Jira or site admin. Everything above works without them.

### Workflow release rule
This blocks a Jira transition, for example to Done, while a change is not documented to file.
1. Open your project's workflow: **Project settings > Workflows > Edit**.
2. Select the transition to Done, then **Rules > Add rule > Validate details**, and choose **LastCleared release check**.
3. Save or **Update** the workflow.
4. Try to move change C to Done before it is documented. Jira shows the reason from LastCleared, for example *"... is Held, not documented to file"*. A documented change moves.

Team-managed projects are supported. The workflow rule checks the issue moving through the transition. The **Releases** tab also checks the combined changes across visible issues in a release or label, even without the rule.

### MCP for outside AI tools
LastCleared exposes the same read-only actions through MCP, so a coding agent can check a possible change before it edits device code.
1. A site admin opens **Atlassian Administration > Apps > Sites > your site > Connected apps**, opens **LastCleared** and turns on its MCP tools. They are off by default.
2. In Claude Code, run:
   ```
   claude mcp add --transport http lastcleared https://mcp.atlassian.com/forge/bd183020-2d8b-4a70-9a07-065b113c932c
   ```
3. Start Claude Code, run `/mcp`, choose **lastcleared** and sign in to your Atlassian account in the browser.
4. Ask: *"Use LastCleared to check what changing heart-rate averaging time on Demo Heart Monitor to 16 seconds would do."* It calls `check-possible-change`, which saves nothing. The answer shows this change, the total since clearance, whether the change would be held, and which earlier decisions would reopen.

Tested on 21 December 2026 from an outside MCP client on the development install: all nine tools were listed, `check-possible-change` for 16 seconds returned +6 s, Held, and MOBL-72, MOBL-73 and MOBL-78 as the decisions that would reopen, matching the screens. A value that is not a number, and an issue the user cannot see, are refused with a clear message.

## What LastCleared does not do

It does not decide whether a change is compliant or whether a new 510(k) is needed. Code does the arithmetic and a named person decides. It is not validated software and does not provide 21 CFR Part 11 electronic signatures. It records decisions.
