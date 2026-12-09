import express from "express";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseImage } from "./src/diagnose.js";
import { fetchOsmRepairers, mergeRepairers, geocodeCity, snapshotRepairers } from "./src/repairers.js";
import { addRepairer, listSelfRepairers, removeDemoRepairers, recordEvent, impactStats } from "./src/db.js";
import { weightFor } from "./src/weights.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h", index: "index.html" }));

try {
  const removed = await removeDemoRepairers();
  if (removed) console.log(`db: removed ${removed} old demo listing(s)`);
} catch (e) { console.error("demo cleanup:", e.message); }

app.post("/api/diagnose", upload.single("photo"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: "a photo is required" });
    }
    const apiKey = process.env.OTARI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "AI key not configured on the server" });
    const timeout = new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), 75000));
    const result = await Promise.race([
      diagnoseImage(req.file.buffer, req.file.mimetype, req.body.problem || "", apiKey),
      timeout,
    ]);
    if (result.refused) {
      return res.json({ refused: true, reason: result.reason });
    }
    await recordEvent("diagnosis", result.diagnosis.verdict, result.diagnosis.item, 0);
    const w = weightFor(result.diagnosis.item);
    res.json({ refused: false, diagnosis: result.diagnosis, weightKg: w.kg });
  } catch (err) {
    console.error("diagnose error:", err.message);
    if (err.code === "TIMEOUT" || err.name === "TimeoutError" || /timed? ?out/i.test(err.message)) {
      return res.status(504).json({ error: "The AI is taking too long right now. Wait a moment and try again." });
    }
    if (/validation|no readable JSON/i.test(err.message)) {
      return res.status(502).json({ error: "The AI gave a confusing answer. Please try again — rephrasing what's wrong usually helps." });
    }
    res.status(502).json({ error: "The diagnosis service had a problem. Please try again." });
  }
});

app.get("/api/repairers", async (req, res) => {
  try {
    let lat = parseFloat(req.query.lat);
    let lon = parseFloat(req.query.lon);
    let placeLabel = null;
    if ((Number.isNaN(lat) || Number.isNaN(lon)) && req.query.city) {
      const geo = await geocodeCity(String(req.query.city));
      if (!geo) return res.status(404).json({ error: "place not found" });
      lat = geo.lat; lon = geo.lon; placeLabel = geo.label;
    }
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      return res.status(400).json({ error: "lat/lon or city required" });
    }
    let osm = { list: [], cached: false };
    let overpassSlow = false;
    let liveFailed = false;
    try {
      const cap = new Promise((_, rej) => setTimeout(() => rej(new Error("overpass overall timeout")), 45000));
      osm = await Promise.race([fetchOsmRepairers(lat, lon), cap]);
    } catch (e) {
      console.error("overpass:", e.message);
      liveFailed = true;
    }
    let maxKm = 10.5;
    let snapshotCity = null;
    if (liveFailed || !osm.list.length) {
      // Live map lookup failed or found nothing: use the saved OpenStreetMap shops for the
      // nearest snapshot city (within 50 km).
      const snap = snapshotRepairers(lat, lon);
      if (snap.list.length) {
        osm = { list: snap.list, cached: true, snapshot: true };
        snapshotCity = snap.city.name;
        maxKm = snap.city.distanceKm + 25;
      } else if (liveFailed) {
        overpassSlow = true;
      }
    }
    const merged = mergeRepairers(osm.list, await listSelfRepairers(), lat, lon, maxKm);
    res.json({ repairers: merged, overpassSlow, snapshot: !!osm.snapshot, snapshotCity, radiusKm: Math.round(maxKm), placeLabel, lat, lon });
  } catch (err) {
    console.error("repairers error:", err.message);
    res.status(500).json({ error: "could not load repairers" });
  }
});

app.post("/api/repairers", async (req, res) => {
  const { name, skills, area, whatsapp, phone, lat, lon } = req.body || {};
  if (!name || !skills || !area || typeof lat !== "number" || typeof lon !== "number") {
    return res.status(400).json({ error: "name, skills, area and a location pin are required" });
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: "location looks wrong" });
  }
  const id = await addRepairer({
    name: String(name).slice(0, 120), skills: String(skills).slice(0, 200), area: String(area).slice(0, 160),
    whatsapp: String(whatsapp || "").slice(0, 30), phone: String(phone || "").slice(0, 30), lat, lon,
  });
  res.json({ ok: true, id });
});

app.post("/api/fixed", async (req, res) => {
  const item = String(req.body?.item || "other").slice(0, 120);
  const w = weightFor(item);
  await recordEvent("fixed", null, item, w.kg);
  res.json({ ok: true, kg: w.kg });
});

app.get("/api/impact", async (_req, res) => {
  res.json(await impactStats());
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// JSON error handler — keeps API errors machine-readable instead of HTML pages
app.use((err, _req, res, _next) => {
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "That photo is too large. Try one under 8 MB." });
  }
  console.error("unhandled error:", err?.message);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Fix It, Don't Bin It listening on :${port}`));
