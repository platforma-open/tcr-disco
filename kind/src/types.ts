import type { ColumnUniversalId, ColumnValueId } from "@milaboratories/pl-model-common";

/**
 * This block's init-params contract — the shape a block of this kind receives at
 * creation, and exactly what a project template serializes for it.
 *
 * Every field is optional: a block created by hand receives no params at all, so
 * each one falls back to the block's own default (see the model's `init`). A
 * template therefore sets only what it wants to fix and inherits the rest.
 *
 * Scope is the analysis, not the view. The contract carries what the workflow
 * consumes — the projection the model's `args` lambda builds — and nothing that
 * exists for the UI alone (table state, plot configuration, selected chain,
 * sequence-alignment model): re-running a template must reproduce an analysis,
 * not someone's scroll position.
 *
 * Columns are result-pool column ids, each naming the block that produced the
 * column. Picked values are column value ids of the contrast factor column: each
 * names the column it was picked from, and through it the block that produced
 * the value.
 *
 * Adding fields later is additive; removing them is not.
 */
export type BlockParams = {
  /** Block label in the project tree. Falls back to "Miltenyi TCRdisco". */
  title?: string;

  /** Main clonotype dataset — the abundance column the analysis runs on. */
  mainRef?: ColumnUniversalId;

  /** Subset of the main dataset (a `pl7.app/isSubset` column) restricting the alpha analysis. */
  filterRef?: ColumnUniversalId;

  /** Subset of the paired beta dataset restricting the beta analysis. Read only with `filterRef`. */
  betaFilterRef?: ColumnUniversalId;

  /** Metadata column whose values name the groups being compared. */
  contrastFactor?: ColumnUniversalId;

  /** Values of `contrastFactor` treated as target groups (enrichment is measured in these). */
  numerators?: ColumnValueId[];

  /** Values of `contrastFactor` treated as baseline groups (each numerator is compared against all of these). */
  denominators?: ColumnValueId[];

  /** Further metadata columns entered into the differential-abundance design as covariates. */
  covariateRefs?: ColumnUniversalId[];

  /**
   * Clonotype dataset of sorted CD4 and CD8 samples, to assign the main dataset's
   * clonotypes to a T cell subset. No subset assignment when absent.
   */
  cdRef?: ColumnUniversalId;

  /**
   * Metadata column naming each sample of `cdRef` as CD4 or CD8 (any letter case).
   * Required when `cdRef` is set. Its values are checked when the block runs: a
   * column with neither CD4 nor CD8 fails the run with a message saying so.
   */
  cdSubsetCol?: ColumnUniversalId;

  /** Correlate alpha/beta clonotype frequencies across target samples to predict chain pairs. */
  findTcrAbPairs?: boolean;

  /**
   * Metadata column that collapses paired alpha/beta samples onto one sample id for
   * the pairing correlation. Read only when `findTcrAbPairs` is set.
   */
  pairingMetadataCol?: ColumnUniversalId;

  /** Minimum count for a clonotype to be kept, per target sample. */
  thresholdCounts?: number;

  /** How many target samples must reach `thresholdCounts`. */
  thresholdSamples?: number;

  /** Minimum log2 fold change for a clonotype to be called enriched (the negative bounds the depleted side). */
  log2FcThreshold?: number;

  /** Maximum adjusted p-value for a clonotype to be called enriched. */
  pAdjThreshold?: number;
};
