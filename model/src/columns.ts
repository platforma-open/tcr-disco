import type {
  ColumnUniversalId,
  PColumn,
  PColumnDataUniversal,
  PColumnIdAndSpec,
  PColumnSpec,
  PlRef,
  PObjectSpec,
  RelaxedColumnSelector,
  StringMatcher,
  TreeNodeAccessor,
} from "@platforma-sdk/model";
import {
  ColumnRecipe,
  ColumnsCollection,
  createGlobalPObjectId,
  deriveColumnOptions,
  isDataColumn,
  isPColumnSpec,
} from "@platforma-sdk/model";

/** A column offered in a column picker, by its result-pool id. */
export type ColumnPickerOption = {
  value: ColumnUniversalId;
  label: string;
};

/**
 * TCR alpha abundance columns of upstream blocks the analysis can take: raw counts per sample
 * (the first of exactly two axes) and alpha-chain clonotype. The beta chain of the same
 * clonotyping run is found by the workflow.
 */
export function getInputOptions(): ColumnPickerOption[] {
  const columns = resultPool().filter({ include: TCR_ALPHA_ABUNDANCE });
  return toPickerOptions(
    deriveColumnOptions(columns, {
      includeNativeLabel: false,
      addLabelAsSuffix: true,
      forceTraceElements: [],
    }),
  );
}

/** The result-pool id of the upstream column a ref names. */
export function toColumnId(ref: PlRef): ColumnUniversalId {
  return createGlobalPObjectId(ref.blockId, ref.name);
}

/** The TCR alpha abundance columns {@link getInputOptions} offers. */
export function isAlphaDataset(spec: PObjectSpec): boolean {
  return isRawCounts(spec) && spec.axesSpec[1].domain?.["pl7.app/vdj/chain"] === "TCRAlpha";
}

/**
 * The TCR beta abundance column the workflow pairs with an alpha one: same key axis, same
 * clonotyping run and clonotype structure.
 */
export function isPairedBetaDataset(alpha: PColumnSpec): (spec: PObjectSpec) => boolean {
  const alphaKey = alpha.axesSpec[1];
  return (spec) => {
    if (!isRawCounts(spec)) return false;
    const key = spec.axesSpec[1];
    return (
      key.name === alphaKey.name &&
      key.domain?.["pl7.app/vdj/chain"] === "TCRBeta" &&
      key.domain?.[RUN_ID] === alphaKey.domain?.[RUN_ID] &&
      key.domain?.[STRUCTURE] === alphaKey.domain?.[STRUCTURE]
    );
  };
}

// Only subsets keyed by the clonotype axis alone
export function isClonotypeSubset(spec: PObjectSpec): boolean {
  return (
    isPColumnSpec(spec) && spec.axesSpec.length === 1 && DATASET_KEY_AXES.has(spec.axesSpec[0].name)
  );
}

/** Sample metadata columns of upstream blocks. */
export function getMetadataOptions(): ColumnPickerOption[] {
  return toPickerOptions(deriveColumnOptions(getMetadataCollection()));
}

/** Sample metadata columns of upstream blocks, as recipes. */
export function getMetadataColumns(): ColumnRecipe[] {
  return getMetadataCollection().getColumns();
}

/**
 * Columns of one of this block's outputs. `undefined` until the output is there and every column
 * of it has arrived.
 */
export function getOutputColumns(
  accessor: TreeNodeAccessor | undefined,
): ColumnsCollection | undefined {
  if (accessor === undefined) return undefined;
  const collection = ColumnsCollection([accessor]);
  return collection.isFinal() ? collection : undefined;
}

/** Upstream CDR3 amino-acid sequence columns keyed by a clonotype of the given chain at their first axis. */
export function getChainCdr3Columns(chain: "TCRAlpha" | "TCRBeta"): ColumnRecipe[] {
  return getAminoAcidSequenceColumns("CDR3").filter(
    (column) => column.getSpec().axesSpec[0]?.domain?.["pl7.app/vdj/chain"] === chain,
  );
}

/** Upstream V gene hit columns keyed by a clonotype of the given chain at their first axis. */
export function getChainVGeneColumns(chain: "TCRAlpha" | "TCRBeta"): ColumnRecipe[] {
  return resultPool()
    .filter({
      include: {
        name: [exact("pl7.app/vdj/geneHit")],
        domain: { "pl7.app/vdj/reference": [exact("VGene")] },
      },
    })
    .getColumns()
    .filter((column) => column.getSpec().axesSpec[0]?.domain?.["pl7.app/vdj/chain"] === chain);
}

/**
 * Upstream amino-acid sequence columns of one feature whose first axis belongs to one of the
 * given clonotyping runs; of every run when none is given.
 */
export function getRunSequenceColumns(
  feature: "CDR3" | "VGene",
  runIds: ReadonlySet<string>,
): ColumnRecipe[] {
  const columns = getAminoAcidSequenceColumns(feature);
  if (runIds.size === 0) return columns;
  return columns.filter((column) =>
    runIds.has(column.getSpec().axesSpec[0]?.domain?.["pl7.app/vdj/clonotypingRunId"] ?? ""),
  );
}

/** Upstream label columns of bulk or single-cell clonotypes. */
export function getClonotypeLabelColumns(): ColumnRecipe[] {
  return resultPool()
    .filter({
      include: {
        name: [exact("pl7.app/label")],
        axes: [{ name: [exact(CLONOTYPE_KEY), exact(SC_CLONOTYPE_KEY)] }],
        partialAxesMatch: true,
      },
    })
    .getColumns();
}

/**
 * Whether a legacy "Barcode ID" metadata column relates the samples of different chains, or
 * the first multiplexing rules column carries a single barcode tag the workflow can build one
 * from.
 */
export function hasBarcodeSource(): boolean {
  const legacyBarcodeColumns = resultPool().filter({
    include: {
      name: [exact(METADATA_COLUMN_NAME)],
      annotations: { "pl7.app/label": [exact("Barcode ID")] },
    },
  });
  if (!legacyBarcodeColumns.isEmpty()) return true;

  const firstRulesColumn = resultPool()
    .filter({ include: { name: [exact("pl7.app/sequencing/multiplexingRules")] } })
    .getColumns()[0];
  if (firstRulesColumn === undefined) return false;
  const tagsJson = firstRulesColumn.getSpec().annotations?.["pl7.app/sequencing/barcodeTags"];
  if (typeof tagsJson !== "string") return false;
  try {
    const tags: unknown = JSON.parse(tagsJson);
    return Array.isArray(tags) && tags.length === 1;
  } catch {
    return false;
  }
}

/**
 * Columns as the `PColumn`s graph frames are built from. Only plain stored columns have that
 * form; data still on its way stays `undefined`.
 */
export function toPColumns(columns: ColumnRecipe[]): PColumn<undefined | PColumnDataUniversal>[] {
  return columns
    .filter(isDataColumn)
    .map((column) => ({ id: column.id, spec: column.getSpec(), data: column.getData() }));
}

/** Ids and specs of plain stored columns, as the graph default options are picked from. */
export function toIdsAndSpecs(columns: ColumnRecipe[]): PColumnIdAndSpec[] {
  return columns
    .filter(isDataColumn)
    .map((column) => ({ columnId: column.id, spec: column.getSpec() }));
}

/** An exact string matcher for a selector. */
export function exact(value: string): StringMatcher {
  return { type: "exact", value };
}

// Internals

const METADATA_COLUMN_NAME = "pl7.app/metadata";

const CLONOTYPE_KEY = "pl7.app/vdj/clonotypeKey";

const SC_CLONOTYPE_KEY = "pl7.app/vdj/scClonotypeKey";

const TCR_ALPHA_ABUNDANCE: RelaxedColumnSelector = {
  axes: [
    { name: [exact("pl7.app/sampleId")] },
    { domain: { "pl7.app/vdj/chain": [exact("TCRAlpha")] } },
  ],
  partialAxesMatch: false,
  annotations: {
    "pl7.app/isAbundance": [exact("true")],
    "pl7.app/abundance/normalized": [exact("false")],
    "pl7.app/abundance/isPrimary": [exact("true")],
  },
};

// Key axes of the datasets whose subsets this block accepts.
const DATASET_KEY_AXES: ReadonlySet<string> = new Set([CLONOTYPE_KEY, SC_CLONOTYPE_KEY]);

const RUN_ID = "pl7.app/vdj/clonotypingRunId";

const STRUCTURE = "pl7.app/vdj/clonotypeKey/structure";

// Raw primary counts keyed by sample and one entity axis, as TCR_ALPHA_ABUNDANCE matches.
function isRawCounts(spec: PObjectSpec): spec is PColumnSpec {
  if (!isPColumnSpec(spec)) return false;
  if (spec.axesSpec.length !== 2 || spec.axesSpec[0].name !== "pl7.app/sampleId") return false;
  const a = spec.annotations ?? {};
  return (
    a["pl7.app/isAbundance"] === "true" &&
    a["pl7.app/abundance/normalized"] === "false" &&
    a["pl7.app/abundance/isPrimary"] === "true"
  );
}

function resultPool(): ColumnsCollection {
  return ColumnsCollection(["result_pool"]);
}

function getMetadataCollection(): ColumnsCollection {
  return resultPool().filter({ include: { name: [exact(METADATA_COLUMN_NAME)] } });
}

function getAminoAcidSequenceColumns(feature: "CDR3" | "VGene"): ColumnRecipe[] {
  return resultPool()
    .filter({
      include: {
        name: [exact("pl7.app/vdj/sequence")],
        domain: {
          "pl7.app/alphabet": [exact("aminoacid")],
          "pl7.app/vdj/feature": [exact(feature)],
        },
      },
    })
    .getColumns();
}

function toPickerOptions(
  options: { id: ColumnUniversalId; label: string }[],
): ColumnPickerOption[] {
  return options.map(({ id, label }) => ({ value: id, label }));
}
