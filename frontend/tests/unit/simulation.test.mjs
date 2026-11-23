import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(
  new URL("../../src/simulation.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
});
const { formatSimulationClock } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

for (const [seconds, expected] of [
  [0, "00:00"],
  [59, "00:59"],
  [60, "01:00"],
  [3599, "59:59"],
  [3600, "01:00:00"],
  [3661, "01:01:01"],
  [90061, "25:01:01"],
]) {
  test(`clock displays ${seconds} seconds as ${expected}`, () =>
    assert.equal(formatSimulationClock(seconds), expected));
}
test("fractional speed ticks do not prematurely display the next hour", () => {
  assert.equal(formatSimulationClock(3599.5), "59:59");
  assert.equal(formatSimulationClock(3600.5), "01:00:00");
});
test("invalid or negative clock input has a safe initial display", () => {
  assert.equal(formatSimulationClock(-1), "00:00");
  assert.equal(formatSimulationClock(Number.NaN), "00:00");
});
