# LastCleared: judge guide

**[Try LastCleared in your browser — no login required](https://0xaje.github.io/Lastcleared/)**

Select **15 s** instead of **16 s**, then choose **Apply 15 s to the sample**. Two reviews close automatically. The third needs a person. The demo runs the LastCleared calculation engine with fictional Jira data in your tab. Reset or reload to start over. Live Atlassian integrations require the installed app.

Open **Impact** to see the two automatic closures and the remaining review. Use a fictional reason of at least 10 characters, excluding leading and trailing spaces, if you choose to reaffirm it. **FDA evidence** lets you inspect the 40 public comparisons separately. Browser edits never affect your Jira site.

## Test the installed Forge app

A five-minute test with **fictional** sample data. No real device, company or patient data is used. Limits in the sample are example limits for the demo, not FDA numbers.

[Watch the demo](https://youtu.be/NwxDsalrx04) or jump to the [review outcomes](https://youtu.be/NwxDsalrx04?t=197) and [public FDA comparisons](https://youtu.be/NwxDsalrx04?t=202).

## What you need

- A **site admin** to install the app and a **Jira admin** to load the sample. A site admin must also enable MCP if you want to test it.
- An empty Jira software or business project where you can create seven issues. Use a software project for the release example. Jira admins act as reviewers until named reviewers are configured. If the site already has reviewers, ask one to do the decision steps.
- Optional Confluence on the same site for linked records and published summaries. You can still save decisions without it.
- Optional: Rovo turned on, for the agent.

## Install (1 minute)

1. Open the installation link from the submission while signed in as a site admin.
2. Choose your site, choose **Jira** (and **Confluence** if you have it), and approve the permissions. Each permission is explained in the README.

## The five-minute test

### 1. Load the sample data
1. In Jira, open **Apps > LastCleared**.
2. Open the **Settings** tab. Under **Fictional sample data**, pick a Jira software or business project (any project you can create issues in) and choose **Load sample data**. On a brand-new site with no project, the screen says how to create one. It takes about 15 seconds.
3. Open **Home**. The **Walkthrough** tab also links to each step. In a fresh sample you should see:
   - *Demo Heart Monitor (fictional)*, cleared at 10 seconds heart-rate averaging time, with an example limit of 5 seconds either way.
   - **Earlier decisions that need another look (3).**
   - **Held changes**, including change C at **total since clearance +6 s**.

The story: changes A (10 to 12 s) and B (12 to 14 s) were each documented to file. Change C (14 to 16 s) is only +2 s on its own, but the total since clearance is +6 s, past the +5 s limit. So C is held, **and A and B reopen**, because the reasoning behind them assumed a smaller total.

**Optional check on Home.** Scroll below the preview to **Review impact**. On a fresh sample with full visibility, expect six submitted Jira issues and three open review events. **Check linked work and release** runs two independent checks. Verify the project and label before scanning. See [the worked case](IMPACT.md) for the later state after decisions have been recorded. Counts vary with permissions, existing records and the stage of the review.

### 2. See why change C is held
1. On **Home**, scroll to **Held changes** and select the issue for change C, *Steadier heart-rate display in paediatric mode*.
2. In the issue's right-hand column, expand **LastCleared** for a short summary.
3. To act, select the **Apps** button under the issue title, then **LastCleared**. The panel shows **This change +2 s**, **Proposed total +6 s**, the cleared value, the limit and the next step.

To reproduce the original hold, try the optional workflow rule, Rovo explanation and MCP preview **before editing C**. Later checks use the updated ledger.

### 3. Review the reopened decisions
1. Open the **Reopened** tab, or scroll down the panel on change C.
2. Each reopened decision shows the old decision, its reason, the total when it was made, the new total and what caused the reopening.
3. Leave A, B and G open for now. To see the starting point, open **Releases > By label**, select the sample project, enter `lastcleared-sample` and choose **Check release**. With all seven sample issues visible, expect seven blockers.

Change G (trend window) is reopened in a different way: its reviewer said the decision relied on the averaging time, and change C changed that.

**What to look for.** G changed the trend window from 60 to 90 minutes. Its reviewer explicitly recorded a dependency on the averaging time. The +30 minutes belongs to G. The +6 seconds that triggered its review belongs to C.

### 4. Change C to 15 seconds
In **Home**, choose **Change characteristic** and search for **Heart-rate averaging time** if needed. Select **15 s · Limit** in the preview, or enter **15** and choose **Preview**. Expand **Earlier decisions** to compare the two removed limit triggers with the remaining dependency. The preview saves nothing. This is a projected total of +5 s. The ledger remains at 14 seconds until C is documented.

1. In the panel on change C, choose **Edit change** and set the new value to **15**, then choose **Submit for assessment**.
2. The total becomes **+5 s**, exactly at the limit, which is within it. The reopened decisions on A and B close, and the history says why.
3. In **Reopened**, find the trend-window decision (G). Use the issue key assigned on your site. Choose **Reaffirm** and enter at least 10 characters explaining your decision. For example, "The trend window only displays history. The revised averaging time stays within the example limit and does not change the display interval."
4. Return to C, choose **Record decision** and pick **Document to file**. A sample reason is "At 15 seconds the total is +5 seconds, within the example limit. We reviewed the trend display dependency."
5. Run the same label check again. C is ready. Three issues still block the release, covering the alarm (D), library upgrade (E) and unassessed exercise change (F).

If another reviewer resolves the review or a proposal edit changes the review while your form is open, refresh and read the latest details before deciding. **Replace** records a new decision. Use **Reaffirm** for this walkthrough to preserve the original decision.

### 5. See the Confluence record (optional)
If Confluence is configured, open the page created when you recorded the decision. If creation failed, use **Create Confluence record** in the panel to retry. The Jira decision stays saved. It is marked as fictional sample data, shows the numbers and the reopened decisions, and is linked from the Jira issue. **Reports > Check records** detects if the page is later edited or deleted.

### 6. Missed work
Open the **Missed work** tab and choose **Check for missed work**. Change F's issue is linked to an assessed change but has no assessment. If there are several pages, use **Next** to check each page. The linked issue appears as **Found**, with where the result came from: Teamwork Graph, or Jira issue links as a labelled backup. Check each source. If Teamwork Graph cannot answer, Jira links may still return a result. **None found** applies only to the visible results on that page. **Could not check** means the check could not establish a result.

### 7. Ask the Rovo agent (optional)
For the original hold, ask before editing C. After C is documented at 15 s, the same 16 s preview adds 1 s to the counted value and still totals +6 s since clearance.

Open **Rovo Chat**, choose the agent **LastCleared Guide**, and ask:
- "What is the current status of MOBL-xx?" (use change C's issue key)
- "Which old approvals need another look?"
- "What would changing the averaging time to 16 seconds do?"

The agent uses the same calculation as the screens. It explains and drafts, but it cannot record a decision, change a limit or edit a baseline.

### Also worth a look
- **Ledger:** every change with its step and running total, and a chart against the limits.
- **Releases:** choose **By release** or **By label**, then **Check release**, to see every change checked separately and together.
- **Reports:** ledger and decision CSV text to copy into a file, the Confluence records check, the evidence summary, and the *Changes since last clearance* draft list.
- **Settings > Setup check:** what is ready on your site, with a fix for anything missing.

### Monitoring

Jira admins can use **Settings > Setup check > Run the daily check now**. This can post Jira comments and mark changes as shipped. The search for unassessed Done issues requires covered projects and checks up to 50 results updated in the last day. The daily job checks up to 40 linked decision records and processes up to 50 candidate problems for comments. Review the release and records separately for broader coverage.

### Cleanup

**Settings > Reset sample data** removes sample records, including changes people added to the sample device or its sample issues. It attempts to delete the seven sample issues. Check for failed deletions and review any remaining Confluence pages separately. Keep real work off the sample device.

## Optional setup

A Jira admin can configure the workflow rule. A site admin enables MCP. The core review walkthrough works without either integration.

### Workflow release rule
The rule checks the transitioning issue in covered projects. With no project list configured it applies wherever added. Try it before documenting C. The rule can block a held change, an unresolved review or unassessed work. An issue explicitly marked **Not a device change** does not require a device decision.
1. Open your project's workflow: **Project settings > Workflows > Edit**.
2. Select the transition to Done, then **Rules > Add rule > Validate details**, and choose **LastCleared release check**.
3. Save or **Update** the workflow.
4. Try to move change C to Done before it is documented. Jira shows the reason from LastCleared, for example *"... is Held, not documented to file"*. LastCleared allows the sample issue through after documentation if no other blockers remain on that issue. Other Jira rules still apply.

Team-managed projects are supported. The workflow rule checks the issue moving through the transition. The **Releases** tab also checks the combined changes across visible issues in a release or label, even without the rule.

### MCP for outside AI tools
LastCleared exposes nine shared actions through MCP. The preview below saves nothing. The separate `create-change-draft` tool requires issue edit permission and saves an unassessed draft. No tool can record a decision.
1. A site admin opens **Atlassian Administration > Apps > Sites > your site > Connected apps**, opens **LastCleared** and turns on its MCP tools. They are off by default.
2. In Claude Code, run:
   ```
   claude mcp add --transport http lastcleared https://mcp.atlassian.com/forge/bd183020-2d8b-4a70-9a07-065b113c932c
   ```
3. Start Claude Code, run `/mcp`, choose **lastcleared** and sign in to your Atlassian account in the browser.
4. Ask: *"Use LastCleared to check what changing heart-rate averaging time on Demo Heart Monitor to 16 seconds would do."* It calls `check-possible-change`, which saves nothing. The answer shows this change, the total since clearance, whether the change would be held, and which earlier decisions would reopen.

Recorded on 21 December 2026 with the development ledger at 14 seconds, before C was documented: all nine tools were listed, `check-possible-change` for 16 seconds returned +6 s, Held, and MOBL-72, MOBL-73 and MOBL-78 as the decisions that would reopen, matching the screens. After C is documented at 15 seconds, a preview of 16 seconds is a +1 s step. Use the issue keys from your own site. A value that is not a number, and an issue the user cannot see, are refused with a clear message.

## What LastCleared does not do

It does not decide whether a change is compliant or whether a new 510(k) is needed. Code does the arithmetic and a named person decides. It is not validated software and does not provide 21 CFR Part 11 electronic signatures. It records decisions.
