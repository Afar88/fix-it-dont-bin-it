import express from "express";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseImage } from "./src/diagnose.js";
import { fetchOsmRepairers, mergeRepairers, geocodeCity, snapshotRepairers } from "./src/repairers.js";
import { addRepairer, listSelfRepairers, seedDemoRepairers, recordEvent, impactStats } from "./src/db.js";
import { weightFor } from "./src/weights.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h", index: "index.html" }));

seedDemoRepairers();

app.post("/api/diagnose", upload.single("photo"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: "a photo is required" });
    }
    const apiKey = process.env.OTARI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "AI key not configured on the server" });
    const result = await diagnoseImage(req.file.buffer, req.file.mimetype, req.body.problem || "", apiKey);
    if (result.refused) {
      return res.json({ refused: true, reason: result.reason });
    }
    recordEvent("diagnosis", result.diagnosis.verdict, result.diagnosis.item, 0);
    const w = weightFor(result.diagnosis.item);
    res.json({ refused: false, diagnosis: result.diagnosis, weightKg: w.kg });
  } catch (err) {
    console.error("diagnose error:", err.message);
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
    try {
      osm = await fetchOsmRepairers(lat, lon);
    } catch (e) {
      console.error("overpass:", e.message);
      const snap = snapshotRepairers(lat, lon);
      if (snap.length) osm = { list: snap, cached: true, snapshot: true };
      else overpassSlow = true;
    }
    const merged = mergeRepairers(osm.list, listSelfRepairers(), lat, lon);
    res.json({ repairers: merged, overpassSlow, snapshot: !!osm.snapshot, placeLabel, lat, lon });
  } catch (err) {
    console.error("repairers error:", err.message);
    res.status(500).json({ error: "could not load repairers" });
  }
});

app.post("/api/repairers", (req, res) => {
  const { name, skills, area, whatsapp, phone, lat, lon } = req.body || {};
  if (!name || !skills || !area || typeof lat !== "number" || typeof lon !== "number") {
    return res.status(400).json({ error: "name, skills, area and a location pin are required" });
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: "location looks wrong" });
  }
  const id = addRepairer({
    name: String(name).slice(0, 120), skills: String(skills).slice(0, 200), area: String(area).slice(0, 160),
    whatsapp: String(whatsapp || "").slice(0, 30), phone: String(phone || "").slice(0, 30), lat, lon,
  });
  res.json({ ok: true, id });
});

app.post("/api/fixed", (req, res) => {
  const item = String(req.body?.item || "other").slice(0, 120);
  const w = weightFor(item);
  recordEvent("fixed", null, item, w.kg);
  res.json({ ok: true, kg: w.kg });
});

app.get("/api/impact", (_req, res) => {
  res.json(impactStats());
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Fix It, Don't Bin It listening on :${port}`));
