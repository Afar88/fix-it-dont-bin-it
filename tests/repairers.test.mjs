import { test } from "node:test";
import assert from "node:assert/strict";
import { haversineKm, mergeRepairers, nearestSnapshotCity, snapshotRepairers } from "../src/repairers.js";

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

test("merge drops any demo rows", () => {
  const merged = mergeRepairers([{ name: "real", lat: 6.53, lon: 3.38, source: "osm" }],
    [{ name: "Demo — Fake", lat: 6.525, lon: 3.379, source: "demo" }], 6.5244, 3.3792);
  assert.deepEqual(merged.map((r) => r.name), ["real"]);
});

test("picks the nearest snapshot city within 50 km", () => {
  const cities = [
    { name: "Lagos", lat: 6.5244, lon: 3.3792 },
    { name: "Ibadan", lat: 7.3775, lon: 3.947 },
    { name: "London", lat: 51.5074, lon: -0.1278 },
  ];
  assert.equal(nearestSnapshotCity(6.6018, 3.3515, cities).name, "Lagos"); // Ikeja
  assert.equal(nearestSnapshotCity(7.2, 3.8, cities).name, "Ibadan"); // ~25 km from Ibadan
  assert.equal(nearestSnapshotCity(51.75, -0.34, cities).name, "London"); // St Albans, ~32 km
  assert.equal(nearestSnapshotCity(7.0667, 6.2667, cities), null); // Auchi: nothing within 50 km
});

test("snapshot lookup returns only that city's real shops", () => {
  const snap = {
    cities: [{ name: "Lagos", lat: 6.5244, lon: 3.3792 }, { name: "Abuja", lat: 9.0765, lon: 7.3986 }],
    repairers: [
      { name: "Lagos Fix", city: "Lagos", lat: 6.52, lon: 3.37, source: "osm" },
      { name: "Demo — Fake", city: "Lagos", lat: 6.52, lon: 3.37, source: "demo" },
      { name: "Abuja Fix", city: "Abuja", lat: 9.07, lon: 7.4, source: "osm" },
    ],
  };
  const { city, list } = snapshotRepairers(6.45, 3.4, snap);
  assert.equal(city.name, "Lagos");
  assert.deepEqual(list.map((r) => r.name), ["Lagos Fix"]);
  assert.ok(list.every((r) => r.snapshot && r.source === "osm"));
});

test("bundled snapshot covers Nigeria and the world with no demo rows", () => {
  for (const [lat, lon, name] of [[6.5244, 3.3792, "Lagos"], [51.5, -0.12, "London"], [-1.29, 36.82, "Nairobi"], [35.68, 139.65, "Tokyo"]]) {
    const { city, list } = snapshotRepairers(lat, lon);
    assert.equal(city?.name, name);
    assert.ok(list.length > 0, name);
    assert.ok(list.every((r) => r.source === "osm"));
  }
});
