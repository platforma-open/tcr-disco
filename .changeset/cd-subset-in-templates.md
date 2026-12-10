---
"@platforma-open/milaboratories.tcrdisco-enrichment.workflow": minor
"@platforma-open/milaboratories.tcrdisco-enrichment": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.model": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.kind": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.ui": minor
"@platforma-open/milaboratories.run-tcrdisco-enrichment.software": patch
---

A project template now keeps the CD4/8 dataset and its subset column, so a block created from the template runs without picking them again. The settings still warn when the subset column has no CD4 or CD8 values; the run now stops with a message about it, where Run used to stay disabled.

A template can also be applied to a block that already exists: its settings are replaced by the template's, and its tables and charts keep their state.
