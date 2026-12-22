# Screening log • scope fixed before execution

These are the documents reviewed in detail, not all search hits. This is a convenience sample. Search included 510(k) decision reviews and 510(k) summaries in the FDA database. Eight paired filings were included. The comparator IDs are references, not additional independently scored filings. Titles, dates and PDF links are in records.json. Each input row links to a PDF page.

## Retained blocks and omissions

- K243214 and K253737 · G7 to G7 15 Day, then only the 15 Day branch. Use the explicit measurement range on p. 9 of K253737's review, corroborated by the [510(k) summary p. 6](https://www.accessdata.fda.gov/cdrh_docs/pdf25/K253737.pdf#page=6). The review's descriptive text on p. 5 renders a conflicting lower unit. The two matching tables support mg/dL. Omit warmup in the second comparison because there is no unambiguous paired row for that branch. Shelf life and wear are separate fields. The minimum ages describe different product variants, not a withdrawal of the earlier product.
- K222447 and K223435 · standard FreeStyle Libre 2 sensor. Exclude Libre 3 and MediRx and unrelated silent-mode functionality. [K233537](https://www.accessdata.fda.gov/cdrh_docs/pdf23/K233537.pdf#page=12) is beyond this chain's two-pair cap. The coexistence of two sensors is not a duration change.
- K251779 and K261461 · glucose targets, storage and age minima. The target row in the first document ends across pp. 8–9. Qualitative adaptation changes are outside the numeric test.
- K201525 · minimum age and explicit Apple ECG thresholds, excluding AF split into new categories, OS version identifiers and clinical performance metrics. Interpret the high boundary as the value following >, not the first qualifying integer.
- K230292 · duration and two ECG bands compared only against the named secondary ECG predicate. [K240909](https://www.accessdata.fda.gov/cdrh_docs/pdf24/K240909.pdf#page=8) gives clinical performance by heart-rate group. Do not infer new software thresholds from those study groups.
- A table cell marked Same or Identical is transcribed as the corresponding value for that exact property. Mixed software, label and physical system specifications are included. Device specifications here are historical, not instructions for care.

## Other screened documents

- [K202359](https://www.accessdata.fda.gov/cdrh_docs/pdf20/K202359.pdf#page=6) · Zio comparison gives qualitative changes and form factor, no paired numerical field in Table 1.
- [K262390](https://www.accessdata.fda.gov/cdrh_docs/pdf26/K262390.pdf#page=6) and [K250914](https://www.accessdata.fda.gov/cdrh_docs/pdf25/K250914.pdf#page=6) · different manufacturer's bone age comparator.
- [K222176](https://www.accessdata.fda.gov/cdrh_docs/pdf22/K222176.pdf#page=9) · BoneView uses different age conditions by anatomical site. A strict adult boundary and a pediatric age band are not a single comparable minimum. [K242171](https://www.accessdata.fda.gov/cdrh_docs/pdf24/K242171.pdf#page=7) uses a different product as predicate.
- K261725 · attempted PDF retrieval returned no usable text. No values inferred.
- K240902 · short review did not provide the paired values for a separate test. Used as a named predicate in K243214 only.

The Control-IQ material from the earlier evaluation is excluded. The separate synthetic benchmark has no part in these results.
