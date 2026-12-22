# Decisions log

Short record of important technical and product choices. Newest last.

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | All arithmetic lives in `src/core` with no Forge imports, using exact decimals (scaled BigInt). | One source of truth for screens, triggers, validator, Rovo and MCP; 0.1 + 0.2 = 0.3. |
| 2026-12-20 | State is always worked out from records (baselines, changes, decisions, reopen events). No saved status. | Avoids a second source of truth (spec section 14). |
| 2026-12-20 | Concurrent saves are detected with ledger-version marker keys created with `FAIL_IF_EXISTS`. | Forge KVS has no compare-and-set on values; a create-if-absent key gives the same guarantee. |
| 2026-12-20 | Until an admin names reviewers, Jira admins act as reviewers, and the screens say so. | A fresh install must be usable by the installing admin without extra setup. |
| 2026-12-20 | Sample data creates real Jira issues labelled `lastcleared-sample` and runs through the real calculation. Reset targets the sample device and issues. See the expanded scope below. | Judges need a working story in minutes; no simulated results (rule 5). |
| 2026-12-20 | When a held change is edited and a reopen request still applies, the open request is carried forward to the new revision instead of being closed and duplicated. An answered request can reopen again after an edit. | Found on the real site: editing C left two requests for G. One request per decision per cause is clearer and matches section 10. |
| 2026-12-20 | Ledger-version markers are read once per request and cached; the cache is dropped on every claim. | Home made one storage query per change and took over 20 s. |
| 2026-12-20 | Global page tabs only appear once their feature works (Releases, Missed work and Reports are added as they are built). | No screens that only look finished (section 26). |
| 2026-12-20 | Confluence is an optional connection (`compatibility: jira required, confluence optional`). Records are written as the app. | A Jira-only app cannot call Confluence. Writing as the app means a reviewer does not need Confluence edit rights. A Confluence failure never undoes a decision. |
| 2026-12-20 | The Confluence page id and version live in separate `cf:`/`cp:` records, not on the decision. | Decisions are added, never overwritten (F3). The stored version lets us detect edits (higher version) and deletion (missing page). |
| 2026-12-20 | Missed work merges Teamwork Graph and Jira issue links and labels each result's source. Results are "Found", "None found" or "Could not check". | Teamwork Graph returns empty results, not errors, without permission. Showing both sources keeps the check honest. |
| 2026-12-20 | The workflow rule holds the transition if it cannot read storage. | Rule 4: if something is missing or unreadable, hold. |
| 2026-12-20 | A documented change whose decision is reopened is not releasable until a reviewer reaffirms or replaces it. | Section 6: "Documented to file" is releasable only when nothing reopened is waiting. |
| 2026-12-20 | CSV export is shown in a read-only text box to copy. The printable summary is published to Confluence, which can print or export to PDF. | UI Kit cannot start a file download. Both routes are real and need no outside server. |
| 2026-12-20 | Rovo actions are thin wrappers over the same service. There is no action that decides, reaffirms, replaces, or edits limits or baselines. | Section 12; tested by checking the action class has no such method and that drafts change no totals. |
| 2026-12-20 | Runtime set to `nodejs24.x`. | spec section 11 says 22.x or 24.x; the Forge docs mark 24.x as recommended. |
| 2026-12-21 | Storage keys are made safe with `keyPart`, and the in-memory store used by tests enforces the Forge key pattern. | The daily check failed on the site because a comment key contained `+`. Tests now catch this class of bug. |
| 2026-12-21 | Admins can run the daily check on demand from the setup check. | Judges and testers cannot wait a day to see comments and shipped detection. It runs the same code as the scheduled trigger. |
| 2026-12-21 | A past change must be dated after every change already counted on that characteristic (save and CSV preview). | Found on the site: an earlier-dated past change silently changed the step of an already decided change. Earlier decisions must keep the numbers they were based on. |
| 2026-12-21 | Reset also removes changes a person recorded against the sample device or sample issues. Jira deletion can fail and Confluence pages remain. | They cannot stand without the sample baseline. |
| 2026-12-21 | Weekly Atlassian personal data reporting (`report:personal-data`) runs in the daily check. Closed IDs are removed from reviewer settings and replaced with `account-closed` in structured account fields, including decisions. | Atlassian requires apps that store account IDs to report them. Updating the account field preserves the numbers and reasons. |
| 2026-12-21 | A documented change with no outstanding review does not fail solely because of a combined over-limit total. Other blockers on the same issue can still prevent a transition. | A reviewer documented it after seeing the total and dealing with every reopened decision (section 6). |
| 2026-12-21 | Added a `jira:issueContext` summary beside the issue panel | Jira does not open an issue panel on new issues, so a held change was invisible until someone added the panel. The summary shows on every issue, reads the same backend and only points to the panel for actions. |
| 2026-12-21 | README, judge guide and Devpost text claim only what the code does | The Teamwork Graph write-up first listed queries the app does not call. It now names only `jiraWorkItemHierarchy` and `jiraWorkItemDevelopmentArtifacts`. |
| 2026-12-22 | The release view checks all matching visible issues across Jira result pages. The workflow rule checks only the transitioning issue in scope. | A permitted transition does not establish readiness of an entire release. |
| 2026-12-22 | Distinguish ledger values from proposals and drafts in the walkthrough. | C would move the total from +4 s to +6 s. The preview saves nothing. Creating a draft saves a record without changing the ledger. |
| 2026-12-22 | Keep proposal previews in a bundled Forge Frame and reviewer actions in UI Kit. | The chart can respond to available width. The same calculation powers previews and saved assessments. A preview cannot close a review. |
| 2026-12-22 | Show long choices as searchable, wrapping labels. | Reviewers can distinguish similarly named characteristics by device and unit before picking one. |
| 2026-12-22 | Count historical review events separately from on-demand checks. | A closed review remains part of history. Previewing a value cannot change those counts. An unavailable link check must remain distinguishable from zero findings. |
