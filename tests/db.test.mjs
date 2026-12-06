import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

process.env.DATA_DIR = fs.mkdtempSync("/tmp/fixit-dbtest-");
delete process.env.TURSO_DATABASE_URL;

let db;
before(async () => {
  db = await import("../src/db.js");
});

test("falls back to local sqlite when TURSO_DATABASE_URL is unset", () => {
  assert.equal(db.usingHostedDb, false);
});

test("seeds demo repairers exactly once", async () => {
  await db.seedDemoRepairers();
  await db.seedDemoRepairers();
  const list = await db.listSelfRepairers();
  assert.equal(list.filter((r) => r.source === "demo").length, 3);
});

test("addRepairer stores a self-sourced listing", async () => {
  const id = await db.addRepairer({ name: "Test", skills: "phones", area: "Lagos", whatsapp: "+1", lat: 6.5, lon: 3.4 });
  assert.ok(id > 0);
  const list = await db.listSelfRepairers();
  const mine = list.find((r) => r.id === id);
  assert.equal(mine.name, "Test");
  assert.equal(mine.source, "self");
});

test("cache round-trips and expires", async () => {
  await db.cacheSet("k1", { a: 1 });
  assert.deepEqual(await db.cacheGet("k1", 10000), { a: 1 });
  assert.equal(await db.cacheGet("k1", -1), null); // already expired
  assert.equal(await db.cacheGet("missing", 10000), null);
});

test("impact stats aggregate diagnoses and fixes", async () => {
  await db.recordEvent("diagnosis", "easy_fix", "fan", 0);
  await db.recordEvent("diagnosis", "not_fixable", "tv", 0);
  await db.recordEvent("fixed", null, "fan", 2.5);
  const s = await db.impactStats();
  assert.equal(s.diagnoses, 2);
  assert.equal(s.verdicts.easy_fix, 1);
  assert.equal(s.verdicts.not_fixable, 1);
  assert.equal(s.fixed, 1);
  assert.equal(s.kgSaved, 2.5);
});
