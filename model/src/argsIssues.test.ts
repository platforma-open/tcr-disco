import {
  BlockStorageFacadeCallbacks,
  createBlockStorage,
  createColumnValueId,
  createGlobalPObjectId,
  stringifyJson,
} from "@platforma-sdk/model";
import { beforeAll, describe, expect, test } from "vitest";

const callbackRegistry: Record<string, (storageJson: string) => unknown> = {};

beforeAll(async () => {
  Object.assign(globalThis, { cfgRenderCtx: { callbackRegistry } });
  await import("./index");
});

const main = createGlobalPObjectId("mixcr", "abundance.alpha");
const cdDataset = createGlobalPObjectId("mixcr-cd", "abundance.alpha");
const cdSubsetCol = createGlobalPObjectId("samples", "metadata.subset");
const condition = createGlobalPObjectId("samples", "metadata.condition");
const day7 = createColumnValueId({ column: condition, value: "day 7" });
const day0 = createColumnValueId({ column: condition, value: "day 0" });
const donor = createGlobalPObjectId("samples", "metadata.donor");
const donorA = createColumnValueId({ column: donor, value: "A" });

const configured = {
  mainRef: main,
  covariateRefs: [condition],
  contrastFactor: condition,
  numerators: [day7],
  denominators: [day0],
  findTcrAbPairs: false,
  thresholdCounts: 10,
  thresholdSamples: 3,
  log2FcThreshold: 3,
  pAdjThreshold: 0.05,
};

describe("args issues", () => {
  test("a configured comparison derives runnable args", () => {
    expect(deriveArgs(configured)).toMatchObject({
      value: { mainRef: main, contrastFactor: condition, numerators: [day7], denominators: [day0] },
      issues: [],
    });
  });

  test("a CD4/CD8 dataset with its subset column is runnable, its values checked by the run", () => {
    const data = { ...configured, cdRef: cdDataset, cdSubsetCol };
    expect(deriveArgs(data)).toMatchObject({
      value: { cdRef: cdDataset, cdSubsetCol },
      issues: [],
    });
  });

  test.for([
    {
      why: "no main dataset",
      data: { ...configured, mainRef: undefined },
      message: "Main dataset is required",
    },
    {
      why: "no contrast factor",
      data: { ...configured, contrastFactor: undefined },
      message: "Contrast factor is required",
    },
    {
      why: "no numerator",
      data: { ...configured, numerators: [] },
      message: "Select at least one numerator",
    },
    {
      why: "no denominator",
      data: { ...configured, denominators: [] },
      message: "Select at least one denominator",
    },
    {
      why: "a CD4/CD8 dataset without a subset column",
      data: { ...configured, cdRef: cdDataset },
      message: "Select the CD4/CD8 subset column",
    },
    {
      why: "a contrast factor that is not a Design column",
      data: { ...configured, covariateRefs: [donor] },
      message: "Contrast factor must be one of the Design columns",
    },
    {
      why: "a numerator of another column",
      data: { ...configured, covariateRefs: [condition, donor], numerators: [donorA] },
      message: "Numerators must be values of the contrast factor",
    },
    {
      why: "a denominator of another column",
      data: { ...configured, covariateRefs: [condition, donor], denominators: [day0, donorA] },
      message: "Denominators must be values of the contrast factor",
    },
    {
      why: "a CD4/CD8 dataset that is the main dataset",
      data: { ...configured, cdRef: main, cdSubsetCol },
      message: "CD4/8 dataset must differ from the main dataset",
    },
    {
      why: "a subset column the settings found without CD4 or CD8 values",
      data: {
        ...configured,
        cdRef: cdDataset,
        cdSubsetCol,
        cdSubsetColWithoutSubsets: cdSubsetCol,
      },
      message: "The CD4/CD8 subset column has no CD4 or CD8 values",
    },
    {
      why: "no min UMI counts",
      data: { ...configured, thresholdCounts: undefined },
      message: "Min UMI counts is required",
    },
    {
      why: "no min replicates",
      data: { ...configured, thresholdSamples: undefined },
      message: "Min replicates is required",
    },
    {
      why: "no log2(FC) threshold",
      data: { ...configured, log2FcThreshold: undefined },
      message: "Log2(FC) threshold is required",
    },
    {
      why: "no adjusted p-value threshold",
      data: { ...configured, pAdjThreshold: undefined },
      message: "Adjusted p-value threshold is required",
    },
  ])("$why: the args still derive, and Run is blocked with its message", ({ data, message }) => {
    expect(deriveArgs(data)).toMatchObject({
      error: message,
      args: { findTcrAbPairs: false },
      issues: [{ severity: "error", message }],
    });
  });

  test("a subset column left picked after the CD4/CD8 dataset is removed does not block Run", () => {
    const data = { ...configured, cdSubsetCol };
    expect(deriveArgs(data)).toMatchObject({ issues: [] });
  });

  test("a column found without CD4 or CD8 values blocks Run no more once another is picked", () => {
    const data = {
      ...configured,
      cdRef: cdDataset,
      cdSubsetCol,
      cdSubsetColWithoutSubsets: condition,
    };
    expect(deriveArgs(data)).toMatchObject({ issues: [] });
  });

  test("a column found without CD4 or CD8 values does not block Run without a CD4/CD8 dataset", () => {
    const data = { ...configured, cdSubsetCol, cdSubsetColWithoutSubsets: cdSubsetCol };
    expect(deriveArgs(data)).toMatchObject({ issues: [] });
  });

  test("without a pairing metadata column the block is runnable", () => {
    const data = { ...configured, findTcrAbPairs: true };
    expect(deriveArgs(data)).toMatchObject({ value: { findTcrAbPairs: true }, issues: [] });
  });
});

// Internals

function deriveArgs(data: unknown): unknown {
  const derive = callbackRegistry[BlockStorageFacadeCallbacks.ArgsDerive];
  if (derive === undefined) throw new Error("The args derive callback is not registered");
  return derive(stringifyJson(createBlockStorage(data)));
}
