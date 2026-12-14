# @platforma-open/milaboratories.tcrdisco-enrichment

## 2.1.0

### Minor Changes

- 28c1dc6: A project template now keeps the CD4/8 dataset and its subset column, so a block created from the template runs without picking them again. When the settings find no CD4 or CD8 values in the subset column, they warn and Run stays disabled until another column is picked. A block whose settings were never opened, such as one made from a template, is checked when it runs: the run stops with a message about the column.

  A template can also be applied to a block that already exists: its settings are replaced by the template's, and its tables and charts keep their state.

  Settings that come from a template are held to the rules the settings page keeps: Run stays disabled when the contrast factor is not a Design column, when a numerator or denominator is not a value of the contrast factor, or when the CD4/8 dataset is the main dataset.

### Patch Changes

- Updated dependencies [28c1dc6]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.3.3

## 2.0.1

### Patch Changes

- 9038c3d: The block is now called Miltenyi TCRdisco. In existing projects, the new name appears after you pick the dataset again.
- Updated dependencies [9038c3d]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.3.2

## 2.0.0

### Major Changes

- 0d09745: The main dataset, CD4/CD8 dataset, CD4/CD8 subset, design covariate, contrast factor and pairing metadata columns are stored as column ids of the result pool instead of references to upstream outputs or column labels, and the numerator and denominator groups as column value references to the contrast factor column, so the block that produced the metadata knows which of its values this block uses. The options of every column picker are built by the model. A CD4/CD8 subset column that is gone keeps Run disabled and is shown as not available, and one whose values cannot be read says why under its picker, instead of the block waiting for its values; why the values of the contrast factor column cannot be read is shown under the numerator and denominator pickers. Opening a project created before this change keeps the picked columns, converted to the new ids, and keeps the numerators and denominators, converted to column value references to the same contrast factor column. Picked values are always text, so a group picked from a numeric column still matches its value. Picks that cannot be converted are reset and must be picked again: the pairing metadata column, which was stored as a column label that names no producing block, the numerators and denominators of a block that had no contrast factor column picked, and the sequence, label and color columns of the alignment that were picked from upstream blocks. Until the pairing metadata column is picked again, TCR alpha/beta pairs are found by the "Barcode ID" metadata column, as for a block that never had one picked. The initialization params of the kind carry the same column ids and references, so templates made for an earlier version of the kind cannot be applied.
  Numerators and denominators that are no longer among the values of the contrast factor column stay selected and are marked as not available instead of being removed silently, with a tooltip naming the block that was to provide them, as a link to it, and what went wrong. Changing the contrast factor still clears them.

## 1.3.9

### Patch Changes

- 64007a8: Release every package through npm trusted publishing (OIDC) so each package's trusted publisher is used before it expires.
- Updated dependencies [64007a8]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.3.1

## 1.3.8

### Patch Changes

- 26600ac: Update graph-maker to 1.9.0. Saved volcano charts (alpha and beta) drop their grouping color mapping once, so the Up/Down/NS palette declared on the regulation direction column applies to them too.

## 1.3.7

### Patch Changes

- 4819a25: Change block name

## 1.3.6

### Patch Changes

- a4ec239: Update SDK: PlAgDataTable no longer recreates its grid in an endless loop

## 1.3.5

### Patch Changes

- 994e755: Move to workflow-tengo 6.11.1

## 1.3.4

### Patch Changes

- 039af51: Update description and release block

## 1.3.3

### Patch Changes

- cbd767a: Update SDK and MSA

## 1.3.2

### Patch Changes

- 417bee3: Add registry-serve-url

## 1.3.1

### Patch Changes

- 90192e3: Revert registry

## 1.3.0

### Minor Changes

- 41ba15b: Add the block-kind package, so the block satisfies the canonical structure of block-tools 2.14.3 (every block must declare exactly one sibling `kind/`) and can be created from a project template.

  `BlockParams` carries the analysis only — the input dataset, the contrast factor and its numerators/denominators, covariates, the A/B pairing switch and its metadata column, and the four thresholds. View state is out by design, and so are `cdRef` / `cdSubsetCol`: the args lambda refuses a `cdRef` whose subset column has not been confirmed to hold CD4/CD8 values, and that confirmation is only produced when a user picks the column in the UI, so a template-set pair would leave the block permanently args-invalid.

  The model gains the three wiring points 1.82.0 requires: `new DataModelBuilder({ kind })`, `init(({ params }) => …)` falling back to the hand-created defaults for every field, and `templateParams()` projecting the same fields back out for template export.

- 66f209d: Enriched-clonotypes heatmap: log-transformed blue-red frequency map with CDR3 + V-gene Y labels, ranked by a per-clonotype "Mean numerator frequency" — the mean of the clonotype's per-replicate fraction over the numerator replicates where it is present.

  Per-chain state for the volcano plot and the enriched-clonotypes heatmap: alpha and beta keep independent chart state, so a custom data-mapping on one chain no longer becomes inconsistent after switching to the other. Both charts also precompute per-chain pFrames/columns, so switching chains does not trigger a model recompute.

- 66f209d: Migrate block to BlockModelV3. Persisted state is unchanged for existing projects via a legacy upgrader; UI bindings move from `app.model.args` / `app.model.ui` to the unified `app.model.data`. The CD4/CD8 subset validation no longer writes back from a watched output — the validity is snapshotted into data only on the user's column selection.

  Fix a latent data-loss bug in the contrast-factor watcher: it was watching a fresh `[contrastFactor]` array, so Vue saw a change on every `data` reconcile and cleared the user's numerator/denominator selection even when the contrast factor was unchanged. It now watches the ref directly and only resets on a genuine change.

  Fix the data tables never settling ("error ↔ updating" loop): `usePlDataTableSettingsV2` was wrapped in `computed(() => …().value)`, re-instantiating the composable every tick and driving a non-converging table recompute / stale-handle loop. It is now called once at setup (Main and Pairs pages).

### Patch Changes

- d6494fa: Drop the stale `test` script from the workflow package, which failed CI with `sh: 1: vitest: not found`.

  The script survived the structurer migration, but `vitest` is centralized in the `test` package and is not a workflow dependency. The workflow has no test files, so the canonical end-state for it is no `test` script at all; the `test` package keeps running `vitest run --passWithNoTests`.

- 6ae7506: Prune `renv.lock` from 196 packages to the 57-package runtime closure of the three packages the R scripts actually load (`optparse`, `jsonlite`, `DESeq2`).

  The lock was copied in from an upstream project at scaffold time and only ever added to, never pruned. The 139 removed packages were unreachable dev tooling — `devtools`, the tidyverse metapackage, `shiny`, `rmarkdown`, the git clients, and `tcrgrapher` (no longer referenced by any script). Several were among the slowest source compiles in the image (`sass`, `httpuv`, `ragg`/`systemfonts`/`textshaping`, `data.table`, `edgeR`), so the docker `renv::restore()` layer — 1419 s of a 1473 s cold build — shrinks accordingly.

  Retained package versions are unchanged; the new lock is a strict subset of the old one. No behavior change.

- d485fc7: Block Run while any threshold parameter is empty.

  Clearing a `PlNumberField` writes `undefined`, which previously reached the workflow as a missing threshold. `BlockData` now types the four thresholds as `number | undefined` (what the field can actually produce), the args lambda throws on each so Run is disabled, and the field shows "Value is required" so the user can see which one is holding the run back.

- Updated dependencies [66f209d]
- Updated dependencies [6ae7506]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.3.0

## 1.2.2

### Patch Changes

- c475f61: Unblock TCR Disco against current upstream Samples & Data and Miltenyi TCR/BCR Clonotyping releases.

  - Bump `@platforma-sdk/block-tools` to 2.9.0, `@platforma-sdk/tengo-builder` to 3.0.3, and `@platforma-sdk/workflow-tengo` to 5.26.0 to clear the CI floor. The workflow-tengo bump also fixes empty TCR AB Pairs — older 5.8.1 silently dropped the synthesized Barcode ID column from the metadata TSV.
    - `tengo-builder` major bump (2.x → 3.0): adds a `wasm` artefact type and build-time size guards (≤ 2 MiB per WASM, ≤ 3.4 MiB per gzipped template pack). TCR Disco ships no WASM and its template pack is well under the cap, so the bump is observationally a no-op here.
    - `workflow-tengo` at 5.26.0 (latest in the 5.x line). Verified against the 5.20–5.26 changelog: the synthesize-fix that restores the Barcode ID PColumn in `pframes.tsvFileBuilder` landed earlier in the 5.x series, and none of the breaking or behavior changes in the 5.20–5.26 window apply to TCR Disco — the block uses no `.gpuMemory()`, no `exec.builder().writeFile`, no in-place input mutation, and no WASM imports. Verified end-to-end on S&D v2 v1.17.3 with multiplexed data.
  - Add a `multiplexing-source` workflow resolver that synthesizes a "Barcode ID" metadata column from S&D 2.7.0+'s new `pl7.app/sequencing/multiplexingRules` upstream column.
  - Teach the model's `barcodeColPresent` output to detect single-tag `multiplexingRules` columns so the UI auto-hides the manual pairing-metadata dropdown on the new shape. The detection inspects `rulesCols[0]` only — symmetric with the workflow's resolver, which also tries column 0 only.
  - Guard `wf.resolve(args.cdSubsetCol)` against undefined refs.
  - Stabilize the heatmap pages' `dataStateKey` so navigating away no longer resets the user's filters back to defaults. Behavior change worth flagging: the new key composition is `selectedChain | numerators | denominators`, which intentionally omits `mainRef` / `contrastFactor` (their ref identities flicker during initial mount and re-trigger the reset). One observable consequence: saved heatmap filters now survive when the user changes the contrast factor, where the previous `:data-state-key` invalidated them. The block goes stale on contrast change, so users still see the prompt to re-Run.

  Pre-migration projects that still emit the legacy `Barcode ID` metadata column continue to work unchanged.

- Updated dependencies [c475f61]
  - @platforma-open/milaboratories.tcrdisco-enrichment.workflow@1.2.2
  - @platforma-open/milaboratories.tcrdisco-enrichment.model@1.2.1
  - @platforma-open/milaboratories.tcrdisco-enrichment.ui@1.2.1

## 1.2.1

### Patch Changes

- Updated dependencies [c41f0b3]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.2.1
  - @platforma-open/milaboratories.tcrdisco-enrichment.workflow@1.2.1

## 1.2.0

### Minor Changes

- abc392c: New changeset

### Patch Changes

- Updated dependencies [7cb8720]
- Updated dependencies [abc392c]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.2.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.workflow@1.2.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.model@1.2.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.ui@1.2.0

## 1.1.1

### Patch Changes

- Updated dependencies [c4d0ead]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.1.1
  - @platforma-open/milaboratories.tcrdisco-enrichment.workflow@1.1.1
  - @platforma-open/milaboratories.tcrdisco-enrichment.model@1.1.1
  - @platforma-open/milaboratories.tcrdisco-enrichment.ui@1.1.1

## 1.1.0

### Minor Changes

- ede2472: First block version

### Patch Changes

- Updated dependencies [ede2472]
  - @platforma-open/milaboratories.run-tcrdisco-enrichment.software@1.1.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.workflow@1.1.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.model@1.1.0
  - @platforma-open/milaboratories.tcrdisco-enrichment.ui@1.1.0
