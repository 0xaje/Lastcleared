# Decisions log

Short record of important technical and product choices. Newest last.

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | All arithmetic lives in `src/core` with no Forge imports, using exact decimals (scaled BigInt). | One source of truth for screens, triggers, validator, Rovo and MCP; 0.1 + 0.2 = 0.3. |
| 2026-12-20 | State is always worked out from records (baselines, changes, decisions, reopen events). No saved status. | Avoids a second source of truth (CLAUDE.md section 14). |
| 2026-12-20 | Concurrent saves are detected with ledger-version marker keys created with `FAIL_IF_EXISTS`. | Forge KVS has no compare-and-set on values; a create-if-absent key gives the same guarantee. |
| 2026-12-20 | Until an admin names reviewers, Jira admins act as reviewers, and the screens say so. | A fresh install must be usable by the installing admin without extra setup. |
| 2026-12-20 | Sample data creates real Jira issues labelled `lastcleared-sample` and runs through the real calculation. Reset deletes only records marked as sample and the issues it created. | Judges need a working story in minutes; no simulated results (rule 5). |
| 2026-12-20 | When a held change is edited and a reopen request still applies, the open request is carried forward to the new revision instead of being closed and duplicated. An answered request can reopen again after an edit. | Found on the real site: editing C left two requests for G. One request per decision per cause is clearer and matches section 10. |
| 2026-12-20 | Ledger-version markers are read once per request and cached; the cache is dropped on every claim. | Home made one storage query per change and took over 20 s. |
| 2026-12-20 | Global page tabs only appear once their feature works (Releases, Missed work and Reports are added as they are built). | No screens that only look finished (section 26). |
