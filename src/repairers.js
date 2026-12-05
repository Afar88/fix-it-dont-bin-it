import { cacheGet, cacheSet } from "./db.js";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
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
  const ua = { "User-Agent": "fix-it-dont-bin-it/1.0 (hackathon project)" };
  // Photon first: OSM-based, tolerant of datacenter IPs. Nominatim as fallback.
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
  } catch { /* fall through to nominatim */ }
  const res = await fetch(`${NOMINATIM_URL}?q=${encodeURIComponent(city)}&format=json&limit=1`, {
    headers: ua, signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error("geocoding failed");
  const arr = await res.json();
  if (!arr.length) return null;
  return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon), label: arr[0].display_name };
}

export async function fetchOsmRepairers(lat, lon) {
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  const cached = cacheGet(key, CACHE_TTL);
  if (cached) return { list: cached, cached: true };
  let data = null;
  let lastErr = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "fix-it-dont-bin-it/1.0 (https://github.com/Afar88/fix-it-dont-bin-it)",
        },
        body: "data=" + encodeURIComponent(buildQuery(lat, lon)),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const text = await res.text();
      if (!text.trimStart().startsWith("{")) throw new Error("Overpass returned non-JSON");
      data = JSON.parse(text);
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!data) throw lastErr || new Error("all Overpass endpoints failed");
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
  cacheSet(key, list);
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
