import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDiagnosis } from "../src/diagnose.js";

const good = {
  item: "desk fan",
  fault: "capacitor failure",
  verdict: "needs_part",
  confidence: "medium",
  steps: ["unplug it", "open the cage"],
  tools: ["screwdriver"],
  safety: "Unplug from mains power first.",
  reusable_parts: [],
  disposal: "",
};

test("accepts a well-formed diagnosis", () => {
  const r = validateDiagnosis(good);
  assert.equal(r.ok, true);
  assert.equal(r.refused, false);
  assert.equal(r.diagnosis.item, "desk fan");
});

test("passes through polite refusals", () => {
  const r = validateDiagnosis({ refused: true, reason: "that is a sandwich" });
  assert.equal(r.ok, true);
  assert.equal(r.refused, true);
});

test("rejects bad verdicts", () => {
  const r = validateDiagnosis({ ...good, verdict: "maybe" });
  assert.equal(r.ok, false);
});

test("rejects missing fields", () => {
  const r = validateDiagnosis({ item: "fan" });
  assert.equal(r.ok, false);
});

test("rejects non-objects", () => {
  assert.equal(validateDiagnosis(null).ok, false);
  assert.equal(validateDiagnosis("string").ok, false);
});

test("caps overly long step lists", () => {
  const many = { ...good, steps: Array(20).fill("step") };
  const r = validateDiagnosis(many);
  assert.equal(r.diagnosis.steps.length, 8);
});

test("drops non-string entries in arrays", () => {
  const r = validateDiagnosis({ ...good, tools: ["screwdriver", 42, null] });
  assert.deepEqual(r.diagnosis.tools, ["screwdriver"]);
});
