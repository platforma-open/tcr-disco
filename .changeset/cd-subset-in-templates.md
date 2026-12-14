---
"@platforma-open/milaboratories.tcrdisco-enrichment.workflow": minor
"@platforma-open/milaboratories.tcrdisco-enrichment": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.model": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.kind": minor
"@platforma-open/milaboratories.tcrdisco-enrichment.ui": minor
"@platforma-open/milaboratories.run-tcrdisco-enrichment.software": patch
---

A project template now keeps the CD4/8 dataset and its subset column, so a block created from the template runs without picking them again. When the settings find no CD4 or CD8 values in the subset column, they warn and Run stays disabled until another column is picked. A block whose settings were never opened, such as one made from a template, is checked when it runs: the run stops with a message about the column.

A template can also be applied to a block that already exists: its settings are replaced by the template's, and its tables and charts keep their state.

Settings that come from a template are held to the rules the settings page keeps: Run stays disabled when the contrast factor is not a Design column, when a numerator or denominator is not a value of the contrast factor, or when the CD4/8 dataset is the main dataset.
