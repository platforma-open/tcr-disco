import type { BlockParams } from "@platforma-open/milaboratories.tcrdisco-enrichment.kind";
import { kind } from "@platforma-open/milaboratories.tcrdisco-enrichment.kind";
import {
  createColumnValueId,
  createGlobalPObjectId,
  createLocalPObjectId,
  createPlDataTableStateV2,
  parseColumnValueId,
} from "@platforma-sdk/model";
import { describe, expect, test } from "vitest";
import { applyParams, blockDataModel, templateParams } from "./dataModel";

const ref = (blockId: string, name: string) => ({ __isRef: true, blockId, name });

const contrastColumn = createGlobalPObjectId("samples", "metadata.condition");

const storedAtV4 = {
  mainRef: ref("mixcr", "abundance"),
  cdRef: ref("annotation", "cd.score"),
  cdSubsetCol: ref("annotation", "cd.subset"),
  covariateRefs: [ref("samples", "metadata.donor")],
  contrastFactor: ref("samples", "metadata.condition"),
  pairingMetadataCol: "Pairing",
  numerators: ["day 7", "day 14", "day 7"],
  denominators: ["day 0", "1"],
  findTcrAbPairs: false,
  thresholdCounts: 10,
  thresholdSamples: 3,
  log2FcThreshold: 3,
  pAdjThreshold: 0.05,
  title: "Day 7 vs day 0",
  selectedChain: "beta",
  cdSubsetColValid: true,
  tableState: createPlDataTableStateV2(),
  graphState: { title: "Volcano plot", template: "dots" },
  graphStateBeta: { title: "Volcano plot", template: "dots" },
  alignmentModel: { widgets: ["consensus"] },
};

describe("v5 migration", () => {
  const { data } = blockDataModel.migrate({ version: "v4", data: storedAtV4 });

  test("refs to upstream outputs become their result-pool ids", () => {
    expect(data.mainRef).toBe(createGlobalPObjectId("mixcr", "abundance"));
    expect(data.covariateRefs).toEqual([createGlobalPObjectId("samples", "metadata.donor")]);
    expect(data.contrastFactor).toBe(contrastColumn);
    expect(data.cdRef).toBe(createGlobalPObjectId("annotation", "cd.score"));
    expect(data.cdSubsetCol).toBe(createGlobalPObjectId("annotation", "cd.subset"));
  });

  test("thresholds and view state are carried over unchanged", () => {
    const {
      mainRef: _mainRef,
      cdRef: _cdRef,
      cdSubsetCol: _cdSubsetCol,
      covariateRefs: _covariateRefs,
      contrastFactor: _contrastFactor,
      pairingMetadataCol: _pairingMetadataCol,
      numerators: _numerators,
      denominators: _denominators,
      cdSubsetColValid: _cdSubsetColValid,
      ...unchanged
    } = storedAtV4;
    expect(data).toMatchObject(unchanged);
  });

  test("plain picks become value ids of the converted contrast factor, in order, repeats kept", () => {
    expect(data.numerators.map(parseColumnValueId)).toEqual([
      { __isColumnValue: true, column: contrastColumn, value: "day 7" },
      { __isColumnValue: true, column: contrastColumn, value: "day 14" },
      { __isColumnValue: true, column: contrastColumn, value: "day 7" },
    ]);
  });

  test("a number in text stays text", () => {
    expect(data.denominators.map((id) => parseColumnValueId(id).value)).toEqual(["day 0", "1"]);
  });

  test("a pick stored as a number becomes its decimal text", () => {
    const migrated = blockDataModel.migrate({
      version: "v4",
      data: { ...storedAtV4, numerators: [7, 0.5], denominators: [0] },
    }).data;
    expect(migrated.numerators.map((id) => parseColumnValueId(id).value)).toEqual(["7", "0.5"]);
    expect(migrated.denominators.map((id) => parseColumnValueId(id).value)).toEqual(["0"]);
  });

  test("the pairing column, a label, is dropped", () => {
    expect(data.pairingMetadataCol).toBeUndefined();
  });

  test("the migrated picks are what the kind accepts", () => {
    const { mainRef, contrastFactor, numerators, denominators, covariateRefs, cdRef, cdSubsetCol } =
      data;
    expect(() =>
      kind.parseInitializationParams({
        mainRef,
        contrastFactor,
        numerators,
        denominators,
        covariateRefs,
        cdRef,
        cdSubsetCol,
      }),
    ).not.toThrow();
  });

  test("a pick already stored as a value id is kept as is", () => {
    const picked = createColumnValueId({ column: contrastColumn, value: "day 7" });
    const migrated = blockDataModel.migrate({
      version: "v4",
      data: { ...storedAtV4, numerators: [picked, "day 14"] },
    }).data;
    expect(migrated.numerators).toEqual([
      picked,
      createColumnValueId({ column: contrastColumn, value: "day 14" }),
    ]);
  });

  test("without a contrast factor the plain picks are dropped", () => {
    const { contrastFactor: _, ...withoutColumn } = storedAtV4;
    const migrated = blockDataModel.migrate({ version: "v4", data: withoutColumn }).data;
    expect(migrated.contrastFactor).toBeUndefined();
    expect(migrated.numerators).toEqual([]);
    expect(migrated.denominators).toEqual([]);
  });
});

describe("v5 migration of the alignment settings", () => {
  // A sequence column next to the results, picked relative to the main dataset.
  const anchored = '{"axes":[{"anchor":"main","idx":1}],"name":"pl7.app/vdj/sequence"}';
  const result = createLocalPObjectId(["topDegPFAlpha"], "log2foldchange");
  const sampleAxis = { type: "axis", id: { type: "String", name: "pl7.app/sampleId" } };
  const migrateAlignment = (alignmentModel: Record<string, unknown>) =>
    blockDataModel.migrate({ version: "v4", data: { ...storedAtV4, alignmentModel } }).data
      .alignmentModel;

  test("lists naming an upstream column by an anchored id are reset", () => {
    expect(
      migrateAlignment({
        widgets: ["consensus"],
        sequenceColumnIds: [result, anchored],
        labelColumnIds: [sampleAxis, { type: "column", id: anchored }],
        colorScheme: { type: "markup", columnIds: [anchored] },
      }),
    ).toStrictEqual({ widgets: ["consensus"] });
  });

  test("result columns, axes and color schemes without columns are kept", () => {
    const alignmentModel = {
      widgets: ["consensus"],
      sequenceColumnIds: [result],
      labelColumnIds: [sampleAxis, { type: "column", id: result }],
      colorScheme: { type: "markup", columnIds: [result] },
    };
    expect(migrateAlignment(alignmentModel)).toStrictEqual(alignmentModel);
    const plain = { colorScheme: { type: "chemical-properties" } };
    expect(migrateAlignment(plain)).toStrictEqual(plain);
  });
});

describe("kind params", () => {
  const notAnOutput = createLocalPObjectId(["main"], "pf/abundance");

  test.each(["mainRef", "contrastFactor", "cdRef", "cdSubsetCol", "pairingMetadataCol"])(
    "%s rejects a column id that is not another block's output",
    (field) => {
      expect(() => kind.parseInitializationParams({ [field]: notAnOutput })).toThrow(
        `'${field}' must be`,
      );
    },
  );

  test("covariateRefs rejects a column id that is not another block's output", () => {
    expect(() =>
      kind.parseInitializationParams({ covariateRefs: [contrastColumn, notAnOutput] }),
    ).toThrow("'covariateRefs' must be");
  });
});

describe("v6 migration", () => {
  test("the UI's check of the CD4/CD8 subset column is dropped, the pair is kept", () => {
    const { data } = blockDataModel.migrate({ version: "v4", data: storedAtV4 });
    expect(data).not.toHaveProperty("cdSubsetColValid");
    expect(data.cdRef).toBe(createGlobalPObjectId("annotation", "cd.score"));
    expect(data.cdSubsetCol).toBe(createGlobalPObjectId("annotation", "cd.subset"));
  });
});

describe("data saved before v4", () => {
  test("reaches the column ids through the v5 migration", () => {
    const { data } = blockDataModel.migrate({ version: "v3", data: storedAtV4 });
    expect(data.mainRef).toBe(createGlobalPObjectId("mixcr", "abundance"));
    expect(data.contrastFactor).toBe(contrastColumn);
    expect(data.numerators.map((id) => parseColumnValueId(id).value)).toEqual([
      "day 7",
      "day 14",
      "day 7",
    ]);
    expect(data.pairingMetadataCol).toBeUndefined();
  });
});

describe("params", () => {
  const defaults = blockDataModel.initialData();
  const configured = blockDataModel.migrate({ version: "v4", data: storedAtV4 }).data;
  const donor = createGlobalPObjectId("samples", "metadata.donor");
  const params: BlockParams = {
    title: "Day 14 vs day 0",
    mainRef: createGlobalPObjectId("mixcr", "abundance"),
    contrastFactor: contrastColumn,
    numerators: [createColumnValueId({ column: contrastColumn, value: "day 14" })],
    denominators: [createColumnValueId({ column: contrastColumn, value: "day 0" })],
    covariateRefs: [contrastColumn, donor],
    cdRef: createGlobalPObjectId("annotation", "cd.score"),
    cdSubsetCol: createGlobalPObjectId("samples", "metadata.subset"),
    findTcrAbPairs: true,
    thresholdCounts: 5,
    thresholdSamples: 2,
    log2FcThreshold: 1,
    pAdjThreshold: 0.01,
  };

  test("what params describe comes from them, whatever the block held", () => {
    expect(templateParams(applyParams(configured, params))).toEqual(
      templateParams(applyParams(defaults, params)),
    );
  });

  test("params taken from a block and put back leave it as it was", () => {
    expect(applyParams(configured, templateParams(configured))).toEqual(configured);
  });

  test("view state is kept", () => {
    const applied = applyParams(configured, params);
    expect(applied.selectedChain).toBe("beta");
    expect(applied.alignmentModel).toEqual(configured.alignmentModel);
  });

  test("a block from params starts without the settings' finding on its subset column", () => {
    const found = { ...configured, cdSubsetColWithoutSubsets: params.cdSubsetCol };
    expect(templateParams(found)).not.toHaveProperty("cdSubsetColWithoutSubsets");
    expect(blockDataModel.getDataFromParams(params).data.cdSubsetColWithoutSubsets).toBeUndefined();
  });

  test("an absent field is unset: a column is cleared, a field with a default takes it", () => {
    const applied = applyParams(configured, { mainRef: params.mainRef });
    expect(applied.cdRef).toBeUndefined();
    expect(applied.contrastFactor).toBeUndefined();
    expect(applied.numerators).toEqual([]);
    expect(applied.thresholdCounts).toBe(defaults.thresholdCounts);
    expect(applied.title).toBe(defaults.title);
  });

  test("a block made from params where applyParams is not known gets the same data", () => {
    expect(blockDataModel.getDataFromParams(params).data).toEqual(applyParams(defaults, params));
  });
});
