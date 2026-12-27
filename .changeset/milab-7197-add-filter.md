---
"@platforma-open/milaboratories.tcrdisco-enrichment": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.kind": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.model": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.ui": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.workflow": minor
"@platforma-open/milaboratories.run-tcrdisco-enrichment.software": minor
---

Accept subset filters (e.g. a Repertoire Labeling label or Lead Selection picks). The main TCR alpha dataset is picked with its subsets, listed with buildDatasetOptions (requireEnrichments: false); dataset labels are unchanged. When the alpha dataset is filtered and the paired beta dataset has subsets, a beta subset can be picked too; without an alpha subset the beta chain always runs on the whole data.

Each chain is cut to its subset right after the sample QC, so the QC drops the same samples as on the full data, and every later step works on the cut: differential abundance, enriched frequencies and the alpha-beta pairing. Results of a filtered chain have a trace rooted in its subset, and its exported robust enrichment carries pl7.app/inputSubset in its domain. Runs without a subset are unchanged.

On a subset run the workflow records each chain's samples as the QC left them, before the cut, and the differential abundance script builds that chain's count matrix over them. A sample holding none of the selected clonotypes counts as zeros instead of dropping out of the comparison, and the chains keep the separate sample lists the QC gave them. Without a subset the samples still come from the chain's own table. The script also keeps the count matrix two-dimensional when a single clonotype survives the count filter, and returns empty results for that case rather than failing inside DESeq2.

DESeq2 estimates its size factors from the cut counts, so a filtered run normalizes within the subset. Log fold changes and adjusted p-values for the same clonotype can differ from an unfiltered run, and the difference is largest when the subset keeps very different shares of each sample's reads.
