import { test } from "node:test";
import assert from "node:assert/strict";
import { haversineKm, mergeRepairers } from "../src/repairers.js";

test("haversine gives sane distances", () => {
  // Lagos to Auchi is roughly 250-300 km
  const d = haversineKm(6.5244, 3.3792, 7.0667, 6.2667);
  assert.ok(d > 200 && d < 350, `got ${d}`);
  assert.ok(haversineKm(6.5, 3.3, 6.5, 3.3) < 0.01);
});

test("merge sorts by distance and caps the list", () => {
  const osm = [
    { name: "far", lat: 7.5, lon: 4.5, source: "osm" },
    { name: "near", lat: 6.53, lon: 3.38, source: "osm" },
  ];
  const self = [{ name: "closest", lat: 6.525, lon: 3.379, source: "self" }];
  const merged = mergeRepairers(osm, self, 6.5244, 3.3792);
  assert.equal(merged[0].name, "closest");
  assert.equal(merged[1].name, "near");
  assert.equal(merged.length, 2); // "far" is outside the 10 km radius
});
