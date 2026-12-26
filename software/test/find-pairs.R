# Run from the repository root with the block's R environment:
# Rscript software/test/find-pairs.R
script <- normalizePath("software/src/tcr-disco/find-pairs.R")
dir <- tempfile()
dir.create(dir)
setwd(dir)

run_case <- function(x, y, barcode = TRUE, shared = FALSE) {
  ids <- paste0("S", seq_along(x))
  metadata <- data.frame(internalSampleId = ids, group = "test")
  if (barcode) metadata$barcode <- paste0("B", seq_along(x))
  write.table(metadata, "metadata.tsv", sep = "\t", row.names = FALSE)
  for (chain in c("Alpha", "Beta")) {
    key <- if (shared) "same" else chain
    main <- data.frame(internalSampleId = ids, clonotypeKey = key,
                       fraction = if (chain == "Alpha") x else y,
                       CDR3aa = "seq", VGene = "gene")
    write.table(main, paste0("main", chain, ".tsv"), sep = "\t", row.names = FALSE)
    write.csv(data.frame(clonotypeKey = key, Numerator = "test"),
              paste0("da", chain, ".csv"), row.names = FALSE)
  }
  status <- system2(file.path(R.home("bin"), "Rscript"),
                    c(shQuote(script), "-t", "group", "--sample_id_col", "barcode"),
                    stdout = FALSE)
  stopifnot(status == 0)
  result <- read.delim("ab_pairs.tsv")
  stopifnot(ncol(result) == 11)
  result
}

x <- c(1, 2, 3, 4)
y <- c(2, 1, 3, 4)
expected <- cor.test(x, y)
for (barcode in c(TRUE, FALSE)) {
  result <- run_case(x, y, barcode, shared = TRUE)
  stopifnot(nrow(result) == 1,
            isTRUE(all.equal(result$estimate, unname(expected$estimate))),
            isTRUE(all.equal(result$p.adj, expected$p.value)))
}
stopifnot(nrow(run_case(x, c(0, 1, 2, 3))) == 0,
          nrow(run_case(x[1:2], y[1:2])) == 0,
          nrow(run_case(x, rep(1, 4))) == 0)
