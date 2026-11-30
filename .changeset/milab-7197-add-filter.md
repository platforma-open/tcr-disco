---
"@platforma-open/milaboratories.tcrdisco-enrichment": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.kind": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.model": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.ui": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.workflow": minor
---

Accept subset filters (e.g. a Repertoire Labeling label or Lead Selection picks). The main TCR alpha dataset is picked with its subsets, listed with buildDatasetOptions (requireEnrichments: false); dataset labels are unchanged. When the alpha dataset is filtered and the paired beta dataset has subsets, a beta subset can be picked too; without an alpha subset the beta chain always runs on the whole data.

Each chain is cut to its subset right after the sample QC, so the QC drops the same samples as on the full data, and every later step works on the cut: differential abundance, enriched frequencies and the alpha-beta pairing. Results of a filtered chain have a trace rooted in its subset, and its exported robust enrichment carries pl7.app/inputSubset in its domain. Runs without a subset are unchanged.
