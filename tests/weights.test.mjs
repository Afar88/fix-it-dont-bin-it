import { test } from "node:test";
import assert from "node:assert/strict";
import { weightFor, ITEM_WEIGHTS } from "../src/weights.js";

test("matches common items", () => {
  assert.equal(weightFor("desk fan").kg, ITEM_WEIGHTS.fan);
  assert.equal(weightFor("smartphone").kg, ITEM_WEIGHTS.phone);
  assert.equal(weightFor("running shoe").kg, ITEM_WEIGHTS.shoe);
});

test("falls back to other", () => {
  assert.equal(weightFor("mystery object").kg, ITEM_WEIGHTS.other);
  assert.equal(weightFor("").kg, ITEM_WEIGHTS.other);
});
