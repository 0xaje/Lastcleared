# What should count after a new clearance?

The minimum age in the type 1 diabetes indication for Tandem's Control-IQ family went from 14 to 6 to 2 years. The 2023 FDA comparison used the version with a minimum age of 6. LastCleared calculated **−4 years** for that comparison. Subtracting the original 14 would give −12, including the eight years already covered by the previous clearance.

## Follow the FDA records

Each later record in this selected chain names the preceding device as its predicate. I assigned each decision its own baseline version. The first record is a De Novo authorization. The five subsequent records are 510(k) clearances.

| FDA decision | Source | Type 1 minimum age (years) | Step (years) | Selected difference |
|---|---|---:|---:|---|
| [2019-12-13](https://www.accessdata.fda.gov/cdrh_docs/pdf19/DEN190034.pdf) | [DEN190034, p. 1](https://www.accessdata.fda.gov/cdrh_docs/pdf19/DEN190034.pdf#page=1) | 14 | Initial | Initial De Novo authorization. |
| [2020-06-16](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K200467) | [K200467, p. 4](https://www.accessdata.fda.gov/cdrh_docs/reviews/K200467.pdf#page=4) | 6 | −8 | Expanded intended population. The review describes no device modification for this expansion (pp. 4–5). |
| [2023-11-03](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K232382) | [K232382, p. 4](https://www.accessdata.fda.gov/cdrh_docs/reviews/K232382.pdf#page=4) | 2 | −4 | Expanded population and programming ranges. |
| [2025-02-24](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K243823) | [K243823, p. 3](https://www.accessdata.fda.gov/cdrh_docs/reviews/K243823.pdf#page=3) | 2 | 0 | Added a type 2 indication for adults aged 18 and older. |
| [2025-05-21](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K250798) | [K250798, p. 4](https://www.accessdata.fda.gov/cdrh_docs/reviews/K250798.pdf#page=4) | 2 | 0 | Added Lyumjev U-100 to the compatible insulins. |
| [2026-04-24](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K260429) | [K260429, p. 4](https://www.accessdata.fda.gov/cdrh_docs/reviews/K260429.pdf#page=4) | 2 | 0 | Added use in pregnancy complicated by type 1 diabetes when the linked continuous glucose monitor is suitable for pregnancy. |

The last three comparisons kept the same type 1 minimum age. A reviewer focused on that number alone would miss the other changes. The replay represents those differences with separate yes/no fields for whether an indication or compatibility appears in the comparison. An absent listing does not establish a contraindication.

## What the local replay checked

- **19 numeric pairs.** All step and baseline totals matched subtraction of the transcribed values. Ten changed and nine stayed the same. Each endpoint of a range and each controller mode counts separately.
- **Four yes/no changes.** Preview sent all four to human review without computing a numeric total. The ten changed numbers also stayed held because no internal limits were supplied.
- **Five comparisons with previous entries for the same field.** The calculation excluded entries attached to earlier baseline versions. The harness supplied those versions explicitly.
- **Nine unchanged numbers.** The first run exposed an ambiguous reason code. After the fix, all nine returned NO_VALUE_CHANGE without WITHIN_LIMIT. Four sensitive settings still required review. The other five were ready for a decision in preview.
- **All 23 full assessments** returned cannot_assess because the replay left the questionnaire unanswered. A preview is never an approval.

These selected fields share records and are not independent cases. The public summaries do not supply company thresholds, within-clearance change histories or approval dependencies. They cannot establish that LastCleared detected a real cumulative crossing, reopened the right decisions or predicted an FDA determination. No patient outcomes, clinical validation or time savings were measured.

## A separate example of the review problem

In a [November 2022 warning letter to Abbott Point of Care Canada](https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/abbott-point-care-canada-limited-640946-11082022), FDA described a missing cumulative comparison of cartridge design changes against a cleared design. This historical example concerns physical changes outside the software replay. It says nothing about current status or whether this app could have prevented the finding.

## Reproduce the calculation

With repository dependencies installed, run **node docs/fda/replay.cjs** from the project root. The script uses the local assessment engine and rewrites [results.csv](results.csv). It makes no network requests or Jira changes. The replay runs separately from the automated tests.

I manually transcribed [these fields](fields.tsv) from the [linked sources](records.json). In K232382 the newer device appears first in the table. I recorded the predicate as the starting value and kept controller modes distinct. The profile ceiling describes the programmed setting. These historical values are not treatment guidance.

IDs, version numbers, submitted state and classification are replay metadata. I mapped controller parameters to algorithm sensitivity and age and labeling fields to standard sensitivity. Previous comparisons enter as past changes against older versions. No reviewer answers, internal limits or decisions were invented. The arithmetic check uses the same transcription, so a source-reading error could affect both calculations. There was no independent clinical review.
