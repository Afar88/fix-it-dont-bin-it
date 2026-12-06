import { cacheGet, cacheSet } from "./db.js";
import { readFileSync, existsSync } from "node:fs";

// Offline backup: OpenStreetMap repair shops for key cities, built from a Geofabrik
// extract (scripts/build-osm-snapshot.py). Used when every Overpass mirror is down.
const SNAPSHOT_PATH = new URL("../data/osm-snapshot.json", import.meta.url);
let SNAPSHOT = [];
try {
  if (existsSync(SNAPSHOT_PATH)) SNAPSHOT = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")).repairers || [];
} catch { SNAPSHOT = []; }

export function snapshotRepairers(lat, lon, radiusKm = 10.5) {
  return SNAPSHOT.filter((r) => haversineKm(lat, lon, r.lat, r.lon) <= radiusKm)
    .map((r) => ({ ...r, snapshot: true }));
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 h
const RADIUS_M = 10000;

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function buildQuery(lat, lon) {
  return `[out:json][timeout:25];
(
  node["shop"~"^(mobile_phone|electronics|computer|shoe_repair|bicycle)$"](around:${RADIUS_M},${lat},${lon});
  node["craft"~"^(electronics_repair|shoemaker|tailor)$"](around:${RADIUS_M},${lat},${lon});
  node["repair"](around:${RADIUS_M},${lat},${lon});
  way["shop"~"^(mobile_phone|electronics|computer|shoe_repair|bicycle)$"](around:${RADIUS_M},${lat},${lon});
  way["craft"~"^(electronics_repair|shoemaker|tailor)$"](around:${RADIUS_M},${lat},${lon});
);
out center tags 60;`;
}

export async function geocodeCity(city) {
  const safe = String(city).replace(/["\\\]]/g, "").slice(0, 80);
  // Primary: Overpass place-node lookup — works from datacenter IPs, no key.
  const q = `[out:json][timeout:10];(node["place"~"^(city|town|village)$"]["name"~"^${safe}$",i];way["place"~"^(city|town|village)$"]["name"~"^${safe}$",i];relation["place"~"^(city|town)$"]["name"~"^${safe}$",i];);out center 1;`;
  try {
    const data = await overpassPost(q, 12000);
    const el = data?.elements?.[0];
    if (el) {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (typeof lat === "number") return { lat, lon, label: el.tags?.name || city };
    }
  } catch { /* fall through to web geocoders */ }
  const ua = { "User-Agent": "fix-it-dont-bin-it/1.0 (hackathon project)" };
  try {
    const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(city)}&limit=1`, {
      headers: ua, signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = await res.json();
      const f = data.features?.[0];
      if (f) {
        const [lon, lat] = f.geometry.coordinates;
        const p = f.properties || {};
        return { lat, lon, label: [p.name, p.state, p.country].filter(Boolean).join(", ") };
      }
    }
  } catch { /* ignore */ }
  try {
    const res = await fetch(`${NOMINATIM_URL}?q=${encodeURIComponent(city)}&format=json&limit=1`, {
      headers: ua, signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const arr = await res.json();
      if (arr.length) return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon), label: arr[0].display_name };
    }
  } catch { /* ignore */ }
  return null;
}

async function overpassPost(query, timeoutMs) {
  let lastErr = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "fix-it-dont-bin-it/1.0 (https://github.com/Afar88/fix-it-dont-bin-it)",
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const text = await res.text();
      if (!text.trimStart().startsWith("{")) throw new Error("Overpass returned non-JSON");
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("all Overpass endpoints failed");
}

export async function fetchOsmRepairers(lat, lon) {
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  const cached = await cacheGet(key, CACHE_TTL);
  if (cached) return { list: cached, cached: true };
  const data = await overpassPost(buildQuery(lat, lon), 25000);
  const list = (data.elements || []).map((el) => {
    const tags = el.tags || {};
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    return {
      name: tags.name || tags["brand"] || "Repair shop",
      skills: tags.craft || tags.shop || tags.repair || "repair",
      phone: tags.phone || tags["contact:phone"] || "",
      lat: elLat,
      lon: elLon,
      source: "osm",
    };
  }).filter((r) => typeof r.lat === "number" && typeof r.lon === "number");
  await cacheSet(key, list);
  return { list, cached: false };
}

export function mergeRepairers(osmList, selfList, lat, lon) {
  const all = [...selfList, ...osmList];
  for (const r of all) {
    r.distanceKm = Math.round(haversineKm(lat, lon, r.lat, r.lon) * 10) / 10;
  }
  all.sort((a, b) => a.distanceKm - b.distanceKm);
  return all.filter((r) => r.distanceKm <= 10.5).slice(0, 40);
}
