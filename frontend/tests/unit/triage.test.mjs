import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(
  new URL("../../src/triage.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const { getTriageAction } = await import(
  "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
);

for (const [status, next] of [
  ["NEW", "VALIDATING"],
  ["VALIDATING", "TRIAGED"],
  ["TRIAGED", "PENDING"],
]) {
  test(`${status} can advance to ${next}`, () => {
    const action = getTriageAction(status);
    assert.equal(action.label, "Advance validation");
    assert.equal(action.nextStatus, next);
    assert.equal(action.disabled, false);
  });
  test(`read-only users receive a reason for disabled ${status} validation`, () => {
    const action = getTriageAction(status, false, false);
    assert.equal(action.disabled, true);
    assert.match(action.description, /administrator or dispatcher/);
  });
}

test("pending incidents offer enabled dispatch navigation instead of disabled validation", () => {
  const action = getTriageAction("PENDING");
  assert.equal(action.label, "Continue to dispatch");
  assert.equal(action.tab, "Dispatch");
  assert.equal(action.nextStatus, undefined);
  assert.notEqual(action.disabled, true);
  assert.match(action.description, /Validation is complete/);
});

for (const status of ["ASSIGNED", "EN_ROUTE", "ON_SITE"]) {
  test(`${status} offers response progress without restarting validation`, () => {
    const action = getTriageAction(status, true);
    assert.equal(action.label, "View response progress");
    assert.equal(action.tab, "Dispatch");
    assert.equal(action.nextStatus, undefined);
    assert.notEqual(action.disabled, true);
  });
}

for (const status of ["COMPLETED", "CANCELLED"]) {
  test(`${status} remains closed and links to its history`, () => {
    const action = getTriageAction(status);
    assert.equal(action.label, "View incident history");
    assert.equal(action.tab, "History");
    assert.equal(action.nextStatus, undefined);
    assert.notEqual(action.disabled, true);
  });
}

test("blocked incidents explain how to resume through dispatch", () => {
  const action = getTriageAction("BLOCKED");
  assert.equal(action.tab, "Dispatch");
  assert.match(action.description, /return it to Pending/);
  assert.equal(action.nextStatus, undefined);
});
test("unassigned escalated incidents can restart validation", () => {
  const action = getTriageAction("ESCALATED");
  assert.equal(action.label, "Restart validation");
  assert.equal(action.nextStatus, "VALIDATING");
});
test("escalation with an existing team requires an explicit release confirmation", () => {
  const action = getTriageAction("ESCALATED", true);
  assert.equal(action.label, "Restart validation");
  assert.equal(action.nextStatus, "VALIDATING");
  assert.equal(action.disabled, false);
  assert.equal(action.requiresReleaseConfirmation, true);
  assert.match(
    action.description,
    /releases its current team and reserved resources/,
  );
});
test("unassigned escalations do not request a resource release confirmation", () => {
  assert.equal(getTriageAction("ESCALATED").requiresReleaseConfirmation, false);
});
test("read-only users cannot restart an assigned escalation", () => {
  const action = getTriageAction("ESCALATED", true, false);
  assert.equal(action.disabled, true);
  assert.match(action.description, /administrator or dispatcher/);
});
test("analysts can inspect a validated response without write permission", () => {
  assert.notEqual(getTriageAction("PENDING", false, false).disabled, true);
  assert.notEqual(getTriageAction("ON_SITE", true, false).disabled, true);
});
