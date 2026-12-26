#!/usr/bin/env Rscript

# Load required libraries
suppressMessages(library("DESeq2"))
suppressMessages(library("optparse"))
suppressMessages(library("jsonlite"))
#----------------------------------------

# Required functions
# 1.  *run DESeq2*
run_deseq = function(main_table, covariates_table, contrast_col,
  numerators, denominators, output_folder, fraction_for_filter, min_counts, threshold_counts,
  threshold_samples, fdr_cut, fc_cut, sample_ids = NULL) {

  # Aggregate counts by internalSampleId and clonotypeKey
  # Use clonotypeKey first to match group_by order
  aggregated <- aggregate(count ~ clonotypeKey + internalSampleId, 
                          data = main_table, FUN = sum)
  
  # The chain's sample universe. On a subset run the caller passes the samples the QC left for
  # this chain, because a sample may hold none of the selected clonotypes and has to enter the
  # model as zero counts instead of dropping out of the comparison. Otherwise the samples come
  # from the data, as before. Never the whole metadata: the QC gives each chain its own samples.
  if (is.null(sample_ids)) {
    sample_ids <- unique(aggregated$internalSampleId)
  }
  unique_samples <- intersect(sample_ids, covariates_table$Sample)
  aggregated <- aggregated[aggregated$internalSampleId %in% unique_samples, ]
  # Clonotype order still follows the data (matches group_by + summarise order)
  unique_clonotypes <- unique(aggregated$clonotypeKey)

  # Create matrix with proper dimensions and fill with 0
  count_matrix <- matrix(0, 
                        nrow = length(unique_clonotypes), 
                        ncol = length(unique_samples),
                        dimnames = list(unique_clonotypes, unique_samples))
  
  # Fill matrix with aggregated values using match for efficiency
  row_indices <- match(aggregated$clonotypeKey, unique_clonotypes)
  col_indices <- match(aggregated$internalSampleId, unique_samples)
  count_matrix[cbind(row_indices, col_indices)] <- aggregated$count
  
  # Ensure it's a numeric matrix
  count_matrix <- as.matrix(count_matrix)
  count_matrix[is.na(count_matrix)] <- 0

  # Apply filter by low counts (at least filter by values in two samples)
  # Filters prior to DE analysis to have minimum data quality
  min_samples <- max(floor(ncol(count_matrix) * fraction_for_filter), 2)
  count_matrix <- count_matrix[rowSums(count_matrix >= min_counts) >= min_samples, , drop = FALSE]
  # Without drop = FALSE above, a single surviving clonotype collapses to a vector and loses the
  # sample names. One clonotype cannot be modelled anyway, so stop here with empty results.
  if (nrow(count_matrix) < 2) {
    return(empty_deseq_results())
  }
  # For differential clonotype abundance we add 1 as minimum clonotype count (after filtering)
  count_matrix <- count_matrix + 1
  # Hence update user provided threshold
  threshold_counts <- threshold_counts + 1

  covariates_table[, "internalSampleId"] = covariates_table[, "Sample"]
  rownames(covariates_table) <- covariates_table$internalSampleId

  # Prepare DESeq2 dataset
  non_contrast_cols <- setdiff(colnames(covariates_table), 
    c("Sample", "internalSampleId",contrast_col))
  metadata_short <- covariates_table[,c(contrast_col, non_contrast_cols), drop = FALSE]
  metadata_short <- metadata_short[colnames(count_matrix),, drop = FALSE]
  metadata_short[[contrast_col]] <- as.factor(metadata_short[[contrast_col]])
  set.seed(42)
  dds <- DESeqDataSetFromMatrix(
    countData = count_matrix,
    colData = metadata_short,
    design = as.formula(paste("~", paste(colnames(metadata_short), collapse = " + ")))
  )
  dds <- DESeq(dds, fitType = "local")

  # Extract results for all numerator vs denominator combinations
  # Create all valid numerator-denominator pairs
  contrast_pairs <- expand.grid(numerator = numerators, denominator = denominators, stringsAsFactors = FALSE)
  contrast_pairs <- contrast_pairs[contrast_pairs$numerator != contrast_pairs$denominator, ]
  
  if (nrow(contrast_pairs) == 0) {
    stop("No valid numerator-denominator pairs found")
  }
  
  # Process each contrast pair using lapply (more efficient than for loops)
  res_list <- lapply(seq_len(nrow(contrast_pairs)), function(i) {
    numerator <- contrast_pairs$numerator[i]
    denom <- contrast_pairs$denominator[i]
    
    # We disable independentFiltering to avoid situations with all NA adjusted 
    # p-values due to excessive filtering
    res_df <- as.data.frame(results(dds, contrast = c(contrast_col, numerator, denom),
                                    independentFiltering = FALSE))
    res_df$clonotypeKey <- rownames(res_df)
    
    # Add contrast column indicating "numerator vs denominator"
    res_df$Contrast <- paste0(numerator, " vs ", denom)
    
    # Add Numerator column (needed for pairing script)
    res_df$Numerator <- numerator
    
    # Calculate minlog10padj
    res_df$minlog10padj <- -log10(res_df$padj)
    
    # Cap infinite values to 1.05 * max finite value
    max_finite_value <- max(res_df$minlog10padj[is.finite(res_df$minlog10padj)], na.rm = TRUE)
    res_df$minlog10padj[!is.finite(res_df$minlog10padj)] <- 1.05 * max(max_finite_value, 1)
    
    # Select relevant columns
    res_df[, c("clonotypeKey", "Contrast", "Numerator", "log2FoldChange", "padj", "pvalue", 
               "baseMean", "lfcSE", "stat", "minlog10padj")]
  })
  
  # Combine all results into long format
  res_df <- do.call(rbind, res_list)
  
  # Add CDR3 aa and VGene columns
  clonoMatch <- match(res_df$clonotypeKey, main_table$clonotypeKey)
  res_df$CDR3aa <- main_table$CDR3aa[clonoMatch]
  res_df$VGene <- main_table$VGene[clonoMatch]
  
  # Calculate Regulation direction based on log2FoldChange column
  res_df$Regulation <- "NS"
  res_df$Regulation[res_df$log2FoldChange >= fc_cut] <- "Up"
  res_df$Regulation[res_df$log2FoldChange <= -fc_cut] <- "Down"

  # Calculate Robust_Enrichment based on log2FoldChange and adjusted p-value thresholds
  # Group by clonotypeKey AND Numerator to compute robust enrichment per numerator
  lfc_agg <- aggregate(log2FoldChange ~ clonotypeKey + Numerator, data = res_df, 
                       FUN = function(x) min(x, na.rm = TRUE))
  pval_agg <- aggregate(padj ~ clonotypeKey + Numerator, data = res_df, 
                       FUN = function(x) max(x, na.rm = TRUE))
  
  ## Merge aggregations to ensure proper alignment
  robust_agg <- merge(lfc_agg, pval_agg, by = c("clonotypeKey", "Numerator"), all = TRUE)
  
  ## Robust: all contrasts have log2FoldChange >= fc_cut AND all have padj <= fdr_cut
  robust_agg$Robust_Enrichment <- "Non-robust"
  robust_mask <- (robust_agg$log2FoldChange >= fc_cut) & (robust_agg$padj <= fdr_cut)
  robust_agg$Robust_Enrichment[robust_mask] <- "Robust"
  
  ## Merge back to res_df
  res_df <- merge(res_df, robust_agg[, c("clonotypeKey", "Numerator", "Robust_Enrichment")], 
                  by = c("clonotypeKey", "Numerator"), all.x = TRUE)
  
  # Filter clonotypes per numerator: must have at least threshold_counts in at least threshold_samples numerator samples
  filtered_res_list <- lapply(numerators, function(numerator) {
    numerator_samples <- colnames(count_matrix)[metadata_short[[contrast_col]] == numerator]
    numerator_counts <- count_matrix[, numerator_samples, drop = FALSE]
    passing_clonotypes <- rownames(count_matrix)[rowSums(numerator_counts >= threshold_counts) >= threshold_samples]
    res_df[res_df$Numerator == numerator & res_df$clonotypeKey %in% passing_clonotypes, ]
  })
  res_df <- do.call(rbind, filtered_res_list)
  
  # Recalculate clonoMatch after filtering to ensure indices align
  clonoMatch <- match(res_df$clonotypeKey, main_table$clonotypeKey)
  
  # Add subset columns if available
  deg_cols <- c("clonotypeKey", "Contrast", "CDR3aa", "VGene", "Regulation", "Robust_Enrichment",
                "log2FoldChange", "padj", "pvalue", "baseMean", "lfcSE", "stat", "minlog10padj", "Numerator")
  if ("subset" %in% colnames(main_table)) {
    subset_cols <- c("umi_count_CD4", "umi_freq_CD4", "umi_count_CD8", "umi_freq_CD8", "subset", "subset_frequency")
    res_df[subset_cols] <- main_table[subset_cols][clonoMatch, ]
    deg_cols <- c(deg_cols, subset_cols)
  }

  # Filter DEGs
  deg_df <- res_df[res_df$Robust_Enrichment == "Robust", deg_cols, drop = FALSE]

  return (list(res_df = res_df, deg_df = deg_df))

}

# Returns empty res_df and deg_df with the same column structure as run_deseq output
empty_deseq_results <- function() {
  base_cols <- c("clonotypeKey", "Contrast", "CDR3aa", "VGene", "Regulation", "Robust_Enrichment",
                 "log2FoldChange", "padj", "pvalue", "baseMean", "lfcSE", "stat", "minlog10padj", "Numerator", "umi_count_CD4", "umi_freq_CD4", "umi_count_CD8", "umi_freq_CD8", "subset", "subset_frequency")
  empty_df <- as.data.frame(matrix(nrow = 0, ncol = length(base_cols)))
  colnames(empty_df) <- base_cols
  list(res_df = empty_df, deg_df = empty_df)
}

#----------------------------------------

# Main code

# Parse command line arguments
option_list <- list(
  make_option(c("--main_alpha"),
    type = "character", default = "mainAlpha.tsv",
    help = "Path to main TCR alpha clonotypes TSV file", metavar = "character"
  ),
  make_option(c("--main_beta"),
    type = "character", default = "mainBeta.tsv",
    help = "Path to main TCR beta clonotypes TSV file", metavar = "character"
  ),
  make_option(c("--covariates"),
    type = "character", default = "metadata.tsv",
    help = "Path to metadata TSV file", metavar = "character"
  ),
  make_option(c("--alpha_samples"),
    type = "character", default = NULL,
    help = "Optional TSV of the alpha samples left by the QC, used on subset runs", metavar = "character"
  ),
  make_option(c("--beta_samples"),
    type = "character", default = NULL,
    help = "Optional TSV of the beta samples left by the QC, used on subset runs", metavar = "character"
  ),
  make_option(c("-t", "--contrast_factor"),
    type = "character", default = NULL,
    help = "Column name in metadata for the contrast",
    metavar = "character"
  ),
  make_option(c("-n", "--numerator"),
    type = "character", default = "all",
    help = "Numerator for contrast", metavar = "character"
  ),
  make_option(c("-d", "--denominators"),
    type = "character", default = "Control",
    help = "Denominator for contrast", metavar = "character"
  ),
  make_option(c("-f", "--fc_threshold"),
    type = "double", default = 0.5,
    help = "Log2(FC) threshold for significance"
  ),
  make_option(c("-p", "--p_threshold"),
    type = "double", default = 0.05,
    help = "Adjusted p-value threshold for significance"
  ),
  make_option(c("--threshold_counts"),
    type = "integer", default = 10,
    help = "Minimum number of counts for a clonotype to be considered significant"
  ),
  make_option(c("-s", "--threshold_samples"),
    type = "integer", default = 3,
    help = "Minimum number of samples for a clonotype to be considered significant"
  ),
  make_option(c("-o", "--output"),
    type = "character",
    default = ".",
    help = "Output folder for TSV results", metavar = "character"
  )
)

opt_parser <- OptionParser(option_list = option_list)
opt <- parse_args(opt_parser)

# Get input data
main_alpha <- opt$main_alpha
main_beta <- opt$main_beta
covariates <- opt$covariates
# Only a subset run passes these; otherwise each chain's samples come from its own table.
read_sample_ids <- function(path) {
  if (is.null(path) || !nzchar(path)) return(NULL)
  unique(read.table(path, header = TRUE, sep = "\t", stringsAsFactors = FALSE)$internalSampleId)
}
alpha_sample_ids <- read_sample_ids(opt$alpha_samples)
beta_sample_ids <- read_sample_ids(opt$beta_samples)
contrast_col <- opt$contrast_factor
numerator <- opt$numerator
denominators <- opt$denominators
output_folder <- opt$output
fc_cut <- opt$fc_threshold
fdr_cut <- opt$p_threshold
threshold_counts <- opt$threshold_counts
threshold_samples <- opt$threshold_samples

# test
# main_alpha="mainAlpha.tsv"
# main_beta="mainBeta.tsv"
# covariates="covariates.tsv"
# contrast_col="ag"
# numerator="[\"CMV\",\"Cov\"]"
# denominators="[\"CMV\",\"Cov\",\"noAg\"]"
# fc_cut=0
# fdr_cut=0.05
# threshold_counts=10
# threshold_samples=3
# output_folder="."

# Get from platforma
# Adjustments to clean up deseq before DA
fraction_for_filter <- 0.01
min_counts <- 1
# convert denominator from json to vector
denominators <- fromJSON(denominators)
# convert numerator from json to vector
numerators <- fromJSON(numerator)

## 1.1. TCR Discovery
# Load metadata
covariates_table <- read.table(covariates, header = TRUE, sep = "\t", stringsAsFactors = FALSE)
main_alpha_table <- read.table(main_alpha, header = TRUE, sep = "\t", stringsAsFactors = FALSE)
main_beta_table <- read.table(main_beta, header = TRUE, sep = "\t", stringsAsFactors = FALSE)

# Use R-safe contrast column name internally
contrast_col <- make.names(contrast_col)

# Accumulate user-facing warnings for report.txt
report_lines <- character(0)
empty_alpha <- (nrow(main_alpha_table) == 0)
empty_beta <- (nrow(main_beta_table) == 0)
if (empty_alpha && empty_beta) {
  report_lines <- c(report_lines, "Input alpha and beta tables are empty, please review your data.")
} else {
  if (empty_alpha) report_lines <- c(report_lines, "Input alpha table is empty, please review your data.")
  if (empty_beta) report_lines <- c(report_lines, "Input beta table is empty, please review your data.")
}

# Run DESeq2 per chain (skip empty inputs)
if (empty_alpha) {
  empty_alpha_results <- empty_deseq_results()
  res_alpha <- empty_alpha_results$res_df
  deg_alpha <- empty_alpha_results$deg_df
} else {
  deseq_results_alpha <- run_deseq(main_alpha_table, covariates_table, contrast_col,
    numerators, denominators, output_folder, fraction_for_filter, min_counts,
    threshold_counts, threshold_samples, fdr_cut, fc_cut, alpha_sample_ids)
  res_alpha <- deseq_results_alpha$res_df
  deg_alpha <- deseq_results_alpha$deg_df
  if (nrow(res_alpha) == 0) {
    report_lines <- c(report_lines,
      "User defined threshold parameters (minimum UMI count or replicates) are too restrictive and filtered out all alpha clonotypes. Please consider modifying these thresholds.")
  }
}

if (empty_beta) {
  empty_beta_results <- empty_deseq_results()
  res_beta <- empty_beta_results$res_df
  deg_beta <- empty_beta_results$deg_df
} else {
  deseq_results_beta <- run_deseq(main_beta_table, covariates_table, contrast_col,
    numerators, denominators, output_folder, fraction_for_filter, min_counts,
    threshold_counts, threshold_samples, fdr_cut, fc_cut, beta_sample_ids)
  res_beta <- deseq_results_beta$res_df
  deg_beta <- deseq_results_beta$deg_df
  if (nrow(res_beta) == 0) {
    report_lines <- c(report_lines,
      "User defined threshold parameters (minimum UMI count or replicates) are too restrictive and filtered out all beta clonotypes. Please consider modifying these thresholds.")
  }
}

# Create output folder if it doesn't exist
if (!dir.exists(output_folder)) {
  dir.create(output_folder, recursive = TRUE)
}
write.csv(res_alpha, paste0(output_folder, "/topTable_alpha.csv"), row.names = FALSE)
write.csv(deg_alpha, paste0(output_folder, "/DA_alpha.csv"), row.names = FALSE)
write.csv(res_beta, paste0(output_folder, "/topTable_beta.csv"), row.names = FALSE)
write.csv(deg_beta, paste0(output_folder, "/DA_beta.csv"), row.names = FALSE)

# Store clonotypeKey to Robust_Enrichment mapping for exports per numerator
for (num in numerators) {
  robust_enrichment_mapping_alpha <- unique(res_alpha[res_alpha$Numerator == num, c("clonotypeKey", "Robust_Enrichment")])
  robust_enrichment_mapping_beta <- unique(res_beta[res_beta$Numerator == num, c("clonotypeKey", "Robust_Enrichment")])
  write.csv(robust_enrichment_mapping_alpha, paste0(output_folder, "/robust_enrichment_alpha_", num, ".csv"),
            row.names = FALSE)
  write.csv(robust_enrichment_mapping_beta, paste0(output_folder, "/robust_enrichment_beta_", num, ".csv"),
            row.names = FALSE)
}

# Write user-facing warnings to report.txt for model/UI display (always create file; empty if no warnings)
writeLines(report_lines, paste0(output_folder, "/report.txt"))