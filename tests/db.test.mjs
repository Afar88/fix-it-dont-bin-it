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

test("removes old demo listings and never returns them", async () => {
  // Simulate a database left over from the old demo-seeding version.
  const { createClient } = await import("@libsql/client");
  const raw = createClient({ url: "file:" + process.env.DATA_DIR + "/fixit.db" });
  await db.listSelfRepairers(); // ensures schema
  await raw.execute("INSERT INTO repairers (name, skills, area, lat, lon, source) VALUES ('Demo — Old', 'phones', 'Lagos', 6.5, 3.4, 'demo')");
  assert.equal(typeof db.seedDemoRepairers, "undefined");
  assert.equal((await db.listSelfRepairers()).filter((r) => r.source === "demo").length, 0);
  assert.equal(await db.removeDemoRepairers(), 1);
  const left = await raw.execute("SELECT COUNT(*) c FROM repairers WHERE source = 'demo'");
  assert.equal(Number(left.rows[0].c), 0);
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
