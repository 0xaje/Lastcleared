# LastCleared • FDA evidence review

22 December 2026 · [Read the three-page PDF](LastCleared-evidence.pdf) · [Download the interactive report](https://raw.githubusercontent.com/0xaje/Lastcleared/main/docs/evidence/LastCleared-evidence.html) · [Inspect all 40 comparisons](results.csv)

For interactive filters, save the HTML file and open it locally. Keep the rest of this folder alongside it to follow the local data links.

![Maximum sensor wear for FreeStyle Libre 2 went from 14 to 15 days, then stayed at 15.](LastCleared-evidence.png)

[First comparison, K222447 p. 11](https://www.accessdata.fda.gov/cdrh_docs/pdf22/K222447.pdf#page=11) · [Second comparison, K223435 p. 15](https://www.accessdata.fda.gov/cdrh_docs/pdf22/K223435.pdf#page=15)

## Read the result

Eight FDA-hosted 510(k) documents provided 40 numeric pairs for five additional families. The paired device named in the comparison served as the reference for each field. All 40 matched the expected arithmetic. Of those, only eight moved. Fourteen had an older entry available for the same field. The selected branch can be a new variant and a predicate need not be the manufacturer’s most recent internal release. These are distinct comparisons, not 40 separate devices, studies or approvals.

The earlier Control-IQ replay and constructed benchmark are separate. No synthetic change sequences were used here. Clinical or regulatory accuracy, company-limit crossings, real approvals, user time and missed safety events cannot be inferred from this exercise.

## How to audit it

1. Read [protocol.md](protocol.md) and [screening.md](screening.md). The original protocol hash is in protocol.sha256. Source decisions and comparator IDs are in [records.json](records.json). Each field in [results.csv](results.csv) links to its supporting page. Some comparisons use a second source as specified in the scope notes.
2. Inspect [inputs.json](inputs.json) and [expected.json](expected.json). The expected answers are calculated by Python Decimal from the same transcribed fields. The test harness sends only inputs to the engine. The engine has no need for the expected file. The evaluator sees the sources. There was no independent adjudicator, sealed third-party timestamp or blind human study. A shared transcription error could affect both sides.
3. Inspect [actual.json](actual.json) and [run.json](run.json). The replay uses unmodified TypeScript from [commit 1d025b5](https://github.com/0xaje/Lastcleared/commit/1d025b5ee4679047ba582da9c5ee998adc7067ea). Fields use standard sensitivity to isolate the arithmetic. Version indexes, past-entry flags and submitted status are harness metadata. No clinical answers, company limits, Jira work items or reviewer decisions are supplied. Preview disables required questions. Full mode requires answers. No result is a real approval.
4. The [history comparison](history.csv) was exploratory after the replay. It joins only same-family, same-unit fields where the first subject is the second predicate. The historical span is a separate subtraction across decisions, not the current LastCleared total. This sample has no linked field with two consecutive nonzero steps. It cannot answer how many within-clearance cumulative crossings a one-ticket rule would miss.
5. [seal.json](seal.json) covers the protocol, source files, expected results and evaluation scripts. It was generated locally before the engine ran. The sealed files use the original byte-level line endings. Preserve these bytes for verification. Do not resave the sealed inputs before rerunning.

## Reproduce in a copy

Use a separate copy of this folder, Git, Python 3.10 or newer, Node.js 22 or newer, and the LastCleared checkout with its existing TypeScript dependency and the named commit present. The local run used Node.js 24.24.0 and Python 3.15.2. No Forge credentials, site or network access are required. In PowerShell from the copied evidence directory run

    python compare.py C:\path\to\lastcleared
    python history.py

The first command verifies the seal, reads the committed core with git show, transpiles it in memory, runs both assessment modes, then scores outputs. The two commands overwrite results.csv, actual.json, run.json and history.csv in the copy. Run time and platform line endings can vary. Compare the result hashes with the originals. The files seal.py and protocol.sha256 document the initial freeze. You do not need to regenerate the expected answers. The report and graphic are fixed snapshots of the reviewed run.

## How to interpret the comparison

The strongest finding is that four older differences are still visible in the record even though the latest delta is zero. A latest-step view alone lacks that context. LastCleared correctly leaves the old differences out of the current baseline calculation. The harness explicitly assigned the baseline. We did not test automatic selection of FDA predicates or actual reviewer behavior.
