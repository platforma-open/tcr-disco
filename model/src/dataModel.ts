import type { BlockParams } from "@platforma-open/milaboratories.tcrdisco-enrichment.kind";
import { kind } from "@platforma-open/milaboratories.tcrdisco-enrichment.kind";
import type {
  ColumnUniversalId,
  ColumnValueId,
  PlMultiSequenceAlignmentModel,
  PlRef,
} from "@platforma-sdk/model";
import {
  createColumnValueId,
  createGlobalPObjectId,
  createPlDataTableStateV2,
  DataModelBuilder,
  isColumnUniversalId,
  isColumnValueId,
  isPlRef,
} from "@platforma-sdk/model";
import type {
  BlockData,
  BlockDataV1,
  BlockDataV2,
  BlockDataV3,
  BlockDataV4,
  BlockDataV5,
  LegacyBlockArgs,
  LegacyUiState,
} from "./types";

// Fresh enriched-clonotypes heatmap state. The Y label-part default (show
// CDR3-aa + V-gene, hide the clone-key axis) is NOT stored here — it lives on the
// GraphMaker `defaultAxesSettings` prop (see FrequenciesHeatmapPage), so it
// re-resolves against the current chain's sources on every switch.
function defaultFreqHeatmapState(): BlockData["frequenciesHeatmapState"] {
  return {
    title: "Enriched clonotypes heatmap",
    // Plain heatmap layer: ySortBy is dropped while a Y dendrogram exists, so
    // clustering and frequency-sorting can't coexist.
    template: "heatmap",
    layersSettings: {
      heatmap: {
        // Log-normalized frequencies by default (base-10, after row scaling).
        transform: "log",
        normalizationDirection: "row",
        normalizationMethod: "standardScaling",
        NAValueAs: null,
        showEmptyColumns: true,
      },
    },
    axesSettings: {
      axisX: { cellSize: 20 },
      // Label parts come from `defaultAxesSettings` (see the factory comment).
      // sorting "desc" ranks by the ySortBy column (mean numerator frequency, wired
      // in FrequenciesHeatmapPage).
      axisY: { cellSize: 20, sorting: "desc" },
    },
  };
}

// Fresh volcano-plot state. A factory so alpha and beta get independent objects.
function defaultGraphState(): BlockData["graphState"] {
  return {
    title: "Volcano plot",
    template: "dots",
    currentTab: null,
  };
}

// Drops a chart's saved color mappings for the sources bound to its Grouping
// input, so they are seeded afresh. graph-maker (>= 1.9) reads the
// `pl7.app/graph/palette` annotation only when it creates a mapping; a mapping
// already saved in `dataBindAes` wins. A volcano saved before that keeps its own
// colors for the regulation direction and never picks up the Up/Down/NS palette
// the column declares. `dataBindAes` is keyed by the ids graph-maker gives the
// selected sources, so the entries are found through the Grouping selection
// rather than by column name.
function withGroupingColorsReseeded(state: BlockData["graphState"]): BlockData["graphState"] {
  const aes = state.dataBindAes;
  if (aes === undefined) return state;
  const components = state.optionsState?.components as
    | Record<string, { selectorStates?: { selectedSource: string }[] } | undefined>
    | undefined;
  const grouping = new Set(
    (components?.grouping?.selectorStates ?? []).map((s) => s.selectedSource),
  );
  if (grouping.size === 0) return state;
  const kept = Object.fromEntries(Object.entries(aes).filter(([source]) => !grouping.has(source)));
  return { ...state, dataBindAes: kept };
}

// Moves stored data to column ids. A ref to an upstream output becomes the
// result-pool id of that output, which names the same block and column. The
// compared groups were plain values of the contrast factor column, so each becomes
// a value id of that column's new id; without a contrast factor ref they name no
// column and are dropped. The pairing column was the label of a metadata column,
// which names no producing block, so it is dropped, to be picked again. The
// alignment settings drop the upstream columns they name by anchored ids.
function toColumnIds(data: BlockDataV4): BlockDataV5 {
  const { mainRef, cdRef, cdSubsetCol, contrastFactor } = data;
  const contrastColumn = isPlRef(contrastFactor) ? plRefToColumnId(contrastFactor) : undefined;
  return {
    ...data,
    mainRef: mainRef === undefined ? undefined : plRefToColumnId(mainRef),
    cdRef: cdRef === undefined ? undefined : plRefToColumnId(cdRef),
    cdSubsetCol: cdSubsetCol === undefined ? undefined : plRefToColumnId(cdSubsetCol),
    pairingMetadataCol: undefined,
    alignmentModel: withoutAnchoredColumns(data.alignmentModel),
    covariateRefs: data.covariateRefs.map(plRefToColumnId),
    contrastFactor: contrastFactor === undefined ? undefined : plRefToColumnId(contrastFactor),
    numerators: toColumnValueIds(data.numerators, contrastColumn),
    denominators: toColumnValueIds(data.denominators, contrastColumn),
  };
}

// Alignment settings without the upstream columns picked by anchored ids. The
// sequence, label and markup columns next to the results were once named relative
// to the main dataset; such an id names no column now. A list holding one is reset
// and is picked again from its defaults. Columns of this block's results and axes
// keep their ids.
function withoutAnchoredColumns(
  model: PlMultiSequenceAlignmentModel,
): PlMultiSequenceAlignmentModel {
  const { sequenceColumnIds, labelColumnIds, colorScheme, ...rest } = model;
  const markupColumnIds = colorScheme?.type === "markup" ? colorScheme.columnIds : [];
  return {
    ...rest,
    ...(sequenceColumnIds?.every(isColumnUniversalId) && { sequenceColumnIds }),
    ...(labelColumnIds?.every((id) => id.type === "axis" || isColumnUniversalId(id.id)) && {
      labelColumnIds,
    }),
    ...(colorScheme !== undefined && markupColumnIds.every(isColumnUniversalId) && { colorScheme }),
  };
}

function plRefToColumnId(ref: PlRef): ColumnUniversalId {
  return createGlobalPObjectId(ref.blockId, ref.name);
}

// A pick that already is a value id is kept as is; a plain value becomes a value
// id of `column` holding its text, the form every column value id carries: text
// stays as stored, a number becomes its decimal text. Order and repeats are kept.
function toColumnValueIds(
  picks: readonly unknown[],
  column: ColumnUniversalId | undefined,
): ColumnValueId[] {
  return picks.flatMap((pick) => {
    if (isColumnValueId(pick)) return [pick];
    if (column === undefined) return [];
    if (typeof pick === "string" || (typeof pick === "number" && Number.isFinite(pick)))
      return [createColumnValueId({ column, value: String(pick) })];
    return [];
  });
}

// Single source of truth for fresh-project defaults, reused by both `init`
// (new projects) and `upgradeLegacy` (fallbacks for fields absent in V1 state).
// Mirrors the pre-V3 `.withArgs` / `.withUiState` defaults exactly.
function defaultData(): BlockData {
  return {
    covariateRefs: [],
    numerators: [],
    denominators: [],
    findTcrAbPairs: false,
    thresholdCounts: 10,
    thresholdSamples: 3,
    log2FcThreshold: 3,
    pAdjThreshold: 0.05,
    title: "Miltenyi TCRdisco",
    selectedChain: "alpha",
    tableState: createPlDataTableStateV2(),
    tableStateBeta: createPlDataTableStateV2(),
    pairsTableState: createPlDataTableStateV2(),
    graphState: defaultGraphState(),
    graphStateBeta: defaultGraphState(),
    pairsHeatmapState: {
      title: "TCR A/B pairs correlation heatmap",
      template: "heatmapClustered",
      layersSettings: {
        heatmapClustered: {
          dendrogramX: false,
          dendrogramY: false,
        },
      },
      axesSettings: {
        axisX: { cellSize: 20 },
        axisY: { cellSize: 20 },
      },
    },
    frequenciesHeatmapState: defaultFreqHeatmapState(),
    frequenciesHeatmapStateBeta: defaultFreqHeatmapState(),
    alignmentModel: {},
  };
}

export const blockDataModel = new DataModelBuilder({ kind })
  .from<BlockDataV1>("v1")
  // Fires once per project saved under the V1 model. The `name` arg field is
  // intentionally dropped — nothing read it.
  .upgradeLegacy<LegacyBlockArgs, LegacyUiState>(({ args, uiState }) => {
    const d = defaultData();
    return {
      mainRef: args.mainRef,
      cdRef: args.cdRef,
      cdSubsetCol: args.cdSubsetCol,
      pairingMetadataCol: args.pairingMetadataCol,
      covariateRefs: args.covariateRefs ?? [],
      contrastFactor: args.contrastFactor,
      numerators: args.numerators ?? [],
      denominators: args.denominators ?? [],
      findTcrAbPairs: args.findTcrAbPairs ?? d.findTcrAbPairs,
      thresholdCounts: args.thresholdCounts ?? d.thresholdCounts,
      thresholdSamples: args.thresholdSamples ?? d.thresholdSamples,
      log2FcThreshold: args.log2FcThreshold ?? d.log2FcThreshold,
      pAdjThreshold: args.pAdjThreshold ?? d.pAdjThreshold,
      title: uiState?.title ?? d.title,
      selectedChain: uiState?.selectedChain ?? d.selectedChain,
      cdSubsetColValid: uiState?.cdSubsetColValid ?? false,
      tableState: uiState?.tableState ?? d.tableState,
      tableStateBeta: d.tableStateBeta,
      pairsTableState: uiState?.pairsTableState ?? d.pairsTableState,
      graphState: uiState?.graphState ?? d.graphState,
      graphStateBeta: d.graphStateBeta,
      pairsHeatmapState: uiState?.pairsHeatmapState ?? d.pairsHeatmapState,
      frequenciesHeatmapState: uiState?.frequenciesHeatmapState ?? d.frequenciesHeatmapState,
      frequenciesHeatmapStateBeta: d.frequenciesHeatmapStateBeta,
      alignmentModel: uiState?.alignmentModel ?? d.alignmentModel,
    };
  })
  // v2: split the main table's state per chain. Existing data has only
  // `tableState` (shared); give it a fresh `tableStateBeta`.
  .migrate<BlockDataV2>("v2", (prev) => ({
    ...prev,
    tableStateBeta: prev.tableStateBeta ?? createPlDataTableStateV2(),
  }))
  // v3: split the volcano and enriched-clonotypes-heatmap states per chain.
  // Sharing one state across chains broke when a user's custom data-mapping
  // referenced a column absent in the other chain ("inconsistent" on switch).
  .migrate<BlockDataV3>("v3", (prev) => ({
    ...prev,
    graphStateBeta: prev.graphStateBeta ?? defaultGraphState(),
    frequenciesHeatmapStateBeta: prev.frequenciesHeatmapStateBeta ?? defaultFreqHeatmapState(),
  }))
  // v4: graph-maker 1.9 — let the regulation-direction palette seed both
  // volcanos' grouping colors.
  .migrate<BlockDataV4>("v4", (prev) => ({
    ...prev,
    graphState: withGroupingColorsReseeded(prev.graphState),
    graphStateBeta: withGroupingColorsReseeded(prev.graphStateBeta),
  }))
  // v5: columns become result-pool ids, the compared groups column value ids.
  .migrate<BlockDataV5>("v5", toColumnIds)
  // v6: the CD4/CD8 subset column is checked when the block runs, so the UI's
  // snapshot of that check no longer gates Run and is dropped.
  .migrate<BlockData>("v6", ({ cdSubsetColValid: _, ...data }) => data)
  // Middle layers that know `applyParams` (see index.ts) call this without params and put
  // the params on with it; older ones hand the params here, so they go through the same
  // function.
  .init(({ params }) =>
    params === undefined ? defaultData() : applyParams(defaultData(), params),
  );

/** The analysis of `data` as the kind's params: what a template carries for this block. */
export function templateParams(data: BlockData): BlockParams {
  return {
    title: data.title,
    mainRef: data.mainRef,
    filterRef: data.filterRef,
    betaFilterRef: data.betaFilterRef,
    contrastFactor: data.contrastFactor,
    numerators: data.numerators,
    denominators: data.denominators,
    covariateRefs: data.covariateRefs,
    cdRef: data.cdRef,
    cdSubsetCol: data.cdSubsetCol,
    findTcrAbPairs: data.findTcrAbPairs,
    pairingMetadataCol: data.pairingMetadataCol,
    thresholdCounts: data.thresholdCounts,
    thresholdSamples: data.thresholdSamples,
    log2FcThreshold: data.log2FcThreshold,
    pAdjThreshold: data.pAdjThreshold,
  };
}

/**
 * The block's data configured with `params`: every field the kind's params describe is written
 * from them, everything else (all view state) is kept from `data`. Params are whole, so a field
 * absent from them is unset: a column or a pick is cleared, a field with a default (title, the
 * thresholds, pairing) takes it, as a block created by hand has it.
 *
 * Writing the default for an absent field means `applyParams(d, templateParams(d))` is not `d`
 * for data with a field left empty mid-edit (a cleared threshold): it comes back with the
 * default. Such data cannot run anyway.
 */
export function applyParams(data: BlockData, params: BlockParams): BlockData {
  const d = defaultData();
  return {
    ...data,
    title: params.title ?? d.title,
    mainRef: params.mainRef,
    filterRef: params.filterRef,
    betaFilterRef: params.betaFilterRef,
    contrastFactor: params.contrastFactor,
    numerators: params.numerators ?? d.numerators,
    denominators: params.denominators ?? d.denominators,
    covariateRefs: params.covariateRefs ?? d.covariateRefs,
    cdRef: params.cdRef,
    cdSubsetCol: params.cdSubsetCol,
    findTcrAbPairs: params.findTcrAbPairs ?? d.findTcrAbPairs,
    pairingMetadataCol: params.pairingMetadataCol,
    thresholdCounts: params.thresholdCounts ?? d.thresholdCounts,
    thresholdSamples: params.thresholdSamples ?? d.thresholdSamples,
    log2FcThreshold: params.log2FcThreshold ?? d.log2FcThreshold,
    pAdjThreshold: params.pAdjThreshold ?? d.pAdjThreshold,
  };
}
