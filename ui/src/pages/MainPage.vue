<script setup lang="ts">
import type { ColumnUniversalId, DatasetSelection, PlRef } from "@platforma-sdk/model";
import { toColumnId } from "@platforma-open/milaboratories.tcrdisco-enrichment.model";
import { createDatasetSelection, createPrimaryRef } from "@platforma-sdk/model";
import {
  PlAccordionSection,
  PlAgDataTableV2,
  PlAlert,
  PlBlockPage,
  PlBtnGhost,
  PlCheckbox,
  PlColumnValueDropdownMulti,
  PlDatasetSelector,
  PlDropdown,
  PlDropdownMulti,
  PlIcon24,
  PlNumberField,
  PlRow,
  PlSlideModal,
  PlTabs,
  PlTooltip,
  usePlColumnValueSettings,
  usePlDataTableSettingsV2,
} from "@platforma-sdk/ui-vue";
import { computed, ref, watch } from "vue";
import { useApp } from "../app";
import { useColumnValues } from "../column_values";

const app = useApp();

const reportContent = computed(
  () => (app.model.outputs as { reportContent?: string })?.reportContent,
);

const settingsAreShown = ref(false);
const showSettings = () => {
  settingsAreShown.value = true;
};

// Instantiate the settings composable once. It tracks the model/sheets getters
// internally. Wrapping it in a `computed(() => …().value)` re-instantiates it on
// every reactive tick, which churns the table settings and drives a
// non-converging recompute↔"Invalid PTable handle" loop on the latest SDK.
const tableSettings = usePlDataTableSettingsV2({
  model: () => app.model.outputs.pt,
  sheets: () => app.model.outputs.sheets,
});

// The main table is per-chain: alpha and beta have different columns, so their
// grid/filter state must not share one object (else filters carry the wrong
// chain's column ids after switching). Route the v-model to the active chain's
// state.
const currentTableState = computed({
  get: () =>
    app.model.data.selectedChain === "beta"
      ? app.model.data.tableStateBeta
      : app.model.data.tableState,
  set: (value) => {
    if (app.model.data.selectedChain === "beta") app.model.data.tableStateBeta = value;
    else app.model.data.tableState = value;
  },
});

// The resets below run on the person's own picks only, not as watchers of the data. Params put
// onto the block from outside (a template, params written onto a live block) arrive whole and
// consistent; a watcher would undo them, e.g. clear the numerators that came with a new
// contrast factor.

// The alpha dataset, or the dataset narrowed by one of its subsets. A new pick drops the
// beta subset, a CD4/8 dataset that is now the main one is cleared, and the page title names
// the pick.
const mainSelection = computed<DatasetSelection | undefined>({
  get: () => {
    const { mainRef, filterRef } = app.model.data;
    if (mainRef === undefined) return undefined;
    return createDatasetSelection(
      createPrimaryRef(toRef(mainRef), filterRef === undefined ? undefined : toRef(filterRef)),
    );
  },
  set: (selection) => {
    const mainRef = selection && toColumnId(selection.primary.column);
    const filter = selection?.primary.filter;
    const filterRef = filter && toColumnId(filter);
    if (mainRef !== app.model.data.mainRef || filterRef !== app.model.data.filterRef)
      app.model.data.betaFilterRef = undefined;
    app.model.data.mainRef = mainRef;
    app.model.data.filterRef = filterRef;
    if (mainRef !== undefined && app.model.data.cdRef === mainRef) app.model.data.cdRef = undefined;
    if (selection === undefined) return;
    const option = app.model.outputs.datasetOptions?.find(
      (o) => toColumnId(o.primary.ref) === mainRef,
    );
    const label =
      filter === undefined
        ? option?.primary.label
        : option?.filters?.find((f) => toColumnId(f.ref) === filterRef)?.label;
    if (label) app.model.data.title = "Miltenyi TCRdisco - " + label;
  },
});

// A new contrast factor names other groups, so the picked ones are cleared.
function setContrastFactor(id?: ColumnUniversalId) {
  if (id === app.model.data.contrastFactor) return;
  app.model.data.contrastFactor = id;
  app.model.data.numerators = [];
  app.model.data.denominators = [];
}

// A contrast factor removed from the design is no longer part of it: it is cleared, and the
// groups picked from it with it.
function setCovariates(ids: ColumnUniversalId[]) {
  app.model.data.covariateRefs = ids;
  const current = app.model.data.contrastFactor;
  if (current !== undefined && !ids.includes(current)) setContrastFactor(undefined);
}

const metadataOptions = computed(() => app.model.outputs.metadataOptions);

// CD4/8 dropdown: same options as main, but exclude the main dataset
const cdRefInputOptions = computed(() => {
  const opts = app.model.outputs.inputOptions;
  const main = app.model.data.mainRef;
  if (opts === undefined || !main) return opts;
  return opts.filter((o) => o.value !== main);
});

// The design covariates the result pool still provides. A contrast factor picked from a covariate
// it no longer provides is not among them and shows as not available.
const contrastFactorOptions = computed(() => {
  const options = metadataOptions.value;
  if (options === undefined) return undefined;
  return app.model.data.covariateRefs.flatMap(
    (id) => options.find((option) => option.value === id) ?? [],
  );
});

/**
 * What the numerator and denominator pickers offer: the values of the contrast factor column
 * picked now.
 */
const contrastValues = usePlColumnValueSettings({
  source: () => app.model.outputs.contrastValues,
  valueColumn: () => app.model.data.contrastFactor,
});

const cdSubsetValues = useColumnValues({
  source: () => app.model.outputs.cdSubsetValues,
  column: () => app.model.data.cdSubsetCol,
});

// The CD4/8 check of the values of the selected subset column. `undefined` while
// no subset column is picked. Drives the live warning below.
const cdSubsetCheck = computed((): CdSubsetCheck | undefined => {
  const state = cdSubsetValues.value;
  if (state === undefined) return undefined;
  switch (state.type) {
    case "loading":
      return { type: "loading" };
    case "failed":
      return { type: "unavailable", reason: state.message };
  }
  return {
    type: "read",
    column: state.column,
    hasSubsets: state.values.some((value) => {
      const label = value.toLowerCase();
      return label === "cd4" || label === "cd8";
    }),
    firstValues: state.values.slice(0, 5),
  };
});

// A column read without CD4 or CD8 values is recorded in data, and the model keeps Run
// disabled while it stays picked. Only a read result is written: while the values load or
// cannot be read, nothing is known, and a block whose settings are never opened is left to
// the run's own check (subset-assignment.R). Written only on a change, since every recompute
// of the output reads the values again.
watch(
  cdSubsetCheck,
  (check) => {
    if (check?.type !== "read") return;
    const invalidColumn = check.hasSubsets ? undefined : check.column;
    if (app.model.data.invalidCdSubsetCol !== invalidColumn)
      app.model.data.invalidCdSubsetCol = invalidColumn;
  },
  { immediate: true },
);

// Why the subset column cannot be checked, shown under its picker.
const cdSubsetColError = computed(() => {
  const check = cdSubsetCheck.value;
  return check?.type === "unavailable" ? check.reason : undefined;
});

const requiredError = (v: number | undefined) =>
  v === undefined ? "Value is required" : undefined;

// Internals

function toRef(id: ColumnUniversalId): PlRef {
  return JSON.parse(id) as PlRef;
}

/** The CD4/8 check of the subset column, as far as its values are read. */
type CdSubsetCheck =
  | { type: "loading" }
  /** The values of the column cannot be read. */
  | { type: "unavailable"; reason: string }
  | {
      type: "read";
      /** The subset column the values were read from. */
      column: ColumnUniversalId;
      /** Whether any value is "CD4" or "CD8", in any letter case. */
      hasSubsets: boolean;
      /** The first values of the column, in natural order, to show when it has no subsets. */
      firstValues: string[];
    };
</script>

<template>
  <PlBlockPage>
    <template #title>{{ app.model.data.title }}</template>
    <template #append>
      <PlBtnGhost @click.stop="showSettings">
        Settings
        <template #append>
          <PlIcon24 name="settings" />
        </template>
      </PlBtnGhost>
    </template>

    <PlAlert v-if="reportContent" type="warn" class="report-warning">
      <span style="white-space: pre-line">{{ reportContent }}</span>
    </PlAlert>
    <!-- Remount the table on chain switch: `currentTableState` swaps
         synchronously but `outputs.pt` (with its chain-specific default filters)
         recomputes async, so reconciling in place leaves stale default-filter
         column ids ("Inconsistent value"). Keying re-inits cleanly, as reopening
         the page does. `selectedChain` is a plain string — no flicker. -->
    <PlAgDataTableV2
      :key="app.model.data.selectedChain ?? 'alpha'"
      v-model="currentTableState"
      :settings="tableSettings"
      not-ready-text="Data is not computed"
      show-columns-panel
      show-export-button
    >
      <template #before-sheets>
        <PlTabs
          v-model="app.model.data.selectedChain"
          :options="[
            { value: 'alpha', label: 'TCR Alpha Chain' },
            { value: 'beta', label: 'TCR Beta Chain' },
          ]"
          :top-line="false"
        />
      </template>
    </PlAgDataTableV2>
  </PlBlockPage>

  <PlSlideModal v-model="settingsAreShown">
    <template #title>Settings</template>
    <PlDatasetSelector
      v-model="mainSelection"
      :options="app.model.outputs.datasetOptions"
      label="Select main dataset"
      clearable
      required
    >
      <template #tooltip>
        Select the main dataset containing TCR alpha and beta chain clonotype counts for
        differential abundance analysis. A subset of it restricts the alpha chain analysis.
      </template>
    </PlDatasetSelector>
    <PlDropdown
      v-if="
        app.model.data.filterRef &&
        (app.model.outputs.betaFilterOptions || app.model.data.betaFilterRef)
      "
      v-model="app.model.data.betaFilterRef"
      :options="app.model.outputs.betaFilterOptions"
      label="Beta chain subset"
      clearable
    >
      <template #tooltip>
        Optionally restrict the beta chain analysis to a subset of the beta clonotypes. Without one,
        the beta chain is analysed on the whole dataset.
      </template>
    </PlDropdown>
    <PlDropdownMulti
      :model-value="app.model.data.covariateRefs"
      :options="metadataOptions"
      label="Design"
      required
      @update:model-value="setCovariates"
    >
      <template #tooltip>
        Select the metadata columns that describe your experimental design. These columns will be
        used to build the statistical model for differential abundance analysis. Examples include:
        Condition, Treatment, Replicate, Batch, or any other experimental variables that may affect
        clonotype abundance.
      </template>
    </PlDropdownMulti>
    <PlDropdown
      :model-value="app.model.data.contrastFactor"
      :options="contrastFactorOptions"
      label="Contrast factor"
      required
      @update:model-value="setContrastFactor"
    >
      <template #tooltip>
        Select the metadata column that defines the experimental groups you want to compare. The
        analysis will identify clonotypes that are differentially abundant between groups defined by
        this column.
      </template>
    </PlDropdown>
    <PlColumnValueDropdownMulti
      v-model="app.model.data.numerators"
      :settings="contrastValues"
      label="Numerator"
      required
    >
      <template #tooltip>
        Select one or more experimental conditions to compare against the baseline (denominator).
      </template>
    </PlColumnValueDropdownMulti>
    <PlColumnValueDropdownMulti
      v-model="app.model.data.denominators"
      :settings="contrastValues"
      label="Denominator/s"
      required
    >
      <template #tooltip>
        Select the control or baseline condition that will serve as the reference for comparison. If
        multiple denominators are selected, only clonotypes that are differentially enriched for
        each numerator when compared individually against all selected denominators (excluding cases
        where the numerator matches the denominator) will be considered as enriched.
      </template>
    </PlColumnValueDropdownMulti>
    <!-- Content hidden until you click THRESHOLD PARAMETERS -->
    <PlAccordionSection label="THRESHOLD PARAMETERS">
      <PlRow>
        <PlNumberField
          v-model="app.model.data.log2FcThreshold"
          label="Log2(FC)"
          :errorMessage="requiredError(app.model.data.log2FcThreshold)"
          :minValue="0"
          :step="0.1"
        >
          <template #tooltip>
            Set the minimum log2 fold change threshold (keep ≥ log2(FC)) and the maximum adjusted
            p-value threshold (keep ≤ adjusted p-value) for identifying significantly enriched or
            depleted clonotypes.
          </template>
        </PlNumberField>
        <PlNumberField
          v-model="app.model.data.pAdjThreshold"
          label="Adjusted p-value"
          :errorMessage="requiredError(app.model.data.pAdjThreshold)"
          :minValue="0"
          :maxValue="1"
          :step="0.01"
        />
      </PlRow>
      <PlRow>
        <PlNumberField
          v-model="app.model.data.thresholdCounts"
          label="Min UMI counts"
          :errorMessage="requiredError(app.model.data.thresholdCounts)"
          :minValue="0"
          :step="1"
          placeholder="0"
        >
          <template #tooltip>
            A clonotype must have at least "Min counts" in at least "Min (numerator) replicates" to
            be accepted as significantly enriched.
          </template>
        </PlNumberField>
        <PlNumberField
          v-model="app.model.data.thresholdSamples"
          label="Min replicates"
          :errorMessage="requiredError(app.model.data.thresholdSamples)"
          :minValue="0"
          :step="1"
          placeholder="0"
        />
      </PlRow>
    </PlAccordionSection>
    <PlCheckbox v-model="app.model.data.findTcrAbPairs">
      Find TCR A/B pairs
      <PlTooltip class="info">
        <template #tooltip>
          When enabled, the analysis will identify paired TCR alpha and beta chains by correlating
          the frequencies of differentially enriched clonotypes across matching samples. Only
          clonotypes that show positive correlation in their enrichment patterns will be considered
        </template>
      </PlTooltip>
    </PlCheckbox>
    <PlDropdown
      v-if="!app.model.outputs.barcodeColPresent && app.model.data.findTcrAbPairs"
      v-model="app.model.data.pairingMetadataCol"
      :options="metadataOptions"
      label="Pairing metadata column"
      clearable
    >
      <template #tooltip>
        Select the metadata column that will be used to match samples between alpha and beta chains
        for pairing analysis. This column should contain values that uniquely identify matching
        samples across both chains.
      </template>
    </PlDropdown>
    <!-- Content hidden until you click -->
    <PlAccordionSection label="CD4/8 subset assignment">
      <PlDropdown
        v-model="app.model.data.cdRef"
        :options="cdRefInputOptions"
        label="Select CD4/8 dataset (optional)"
        clearable
      >
        <template #tooltip>
          Optionally select a dataset that contains CD4/CD8 cell subset information. If provided,
          clonotypes from the main dataset will be assigned to either CD4+ or CD8+ T cell subsets
          based on this dataset.
        </template>
      </PlDropdown>
      <PlDropdown
        v-if="app.model.data.cdRef"
        v-model="app.model.data.cdSubsetCol"
        :options="metadataOptions"
        :error="cdSubsetColError"
        label="CD4/8 metadata column"
        clearable
      >
        <template #tooltip>
          Select the metadata column from the CD4/8 dataset that contains the cell subset labels.
          This column must contain values that include "CD4" or "CD8" (case-insensitive) to identify
          CD4+ and CD8+ T cell subsets. The analysis will use this information to assign clonotypes
          from the main dataset to the appropriate T cell subset based on matching clonotypes.
        </template>
      </PlDropdown>
      <PlAlert
        v-if="
          app.model.data.cdRef &&
          app.model.data.cdSubsetCol &&
          cdSubsetCheck?.type === 'read' &&
          !cdSubsetCheck.hasSubsets
        "
        type="warn"
      >
        {{
          "Warning: The selected column doen't have any CD4 or CD8 values. please choose a column that has.\
        First 5 values are: " + cdSubsetCheck.firstValues.join(", ")
        }}
      </PlAlert>
    </PlAccordionSection>
  </PlSlideModal>
</template>
