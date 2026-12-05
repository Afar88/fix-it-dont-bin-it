import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "fixit.db"));
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS repairers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  skills TEXT NOT NULL,
  area TEXT NOT NULL,
  whatsapp TEXT,
  phone TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  source TEXT NOT NULL DEFAULT 'self',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS overpass_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS impact_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  verdict TEXT,
  item TEXT,
  kg REAL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

export function addRepairer(r) {
  const stmt = db.prepare(
    "INSERT INTO repairers (name, skills, area, whatsapp, phone, lat, lon, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'self')"
  );
  const info = stmt.run(r.name, r.skills, r.area, r.whatsapp || "", r.phone || "", r.lat, r.lon);
  return info.lastInsertRowid;
}

export function listSelfRepairers() {
  return db.prepare("SELECT * FROM repairers").all();
}

export function seedDemoRepairers() {
  const count = db.prepare("SELECT COUNT(*) c FROM repairers WHERE source = 'demo'").get().c;
  if (count > 0) return;
  const demo = [
    { name: "Demo — Emeka Phone Clinic", skills: "phones, screens, charging ports", area: "Ikeja, Lagos", whatsapp: "+2348000000001", lat: 6.6018, lon: 3.3515 },
    { name: "Demo — Auchi Fix-it Corner", skills: "fans, irons, small appliances", area: "Auchi, Edo", whatsapp: "+2348000000002", lat: 7.0667, lon: 6.2667 },
    { name: "Demo — Sole Revival Cobbler", skills: "shoes, bags, leather", area: "Yaba, Lagos", whatsapp: "+2348000000003", lat: 6.5158, lon: 3.3898 },
  ];
  const stmt = db.prepare(
    "INSERT INTO repairers (name, skills, area, whatsapp, phone, lat, lon, source) VALUES (?, ?, ?, ?, '', ?, ?, 'demo')"
  );
  for (const d of demo) stmt.run(d.name, d.skills, d.area, d.whatsapp, d.lat, d.lon);
}

export function cacheGet(key, ttlMs) {
  const row = db.prepare("SELECT payload, fetched_at FROM overpass_cache WHERE cache_key = ?").get(key);
  if (!row) return null;
  if (Date.now() - row.fetched_at > ttlMs) return null;
  return JSON.parse(row.payload);
}

export function cacheSet(key, payload) {
  db.prepare("INSERT OR REPLACE INTO overpass_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)").run(
    key, JSON.stringify(payload), Date.now()
  );
}

export function recordEvent(kind, verdict = null, item = null, kg = 0) {
  db.prepare("INSERT INTO impact_events (kind, verdict, item, kg) VALUES (?, ?, ?, ?)").run(kind, verdict, item, kg);
}

export function impactStats() {
  const total = db.prepare("SELECT COUNT(*) c FROM impact_events WHERE kind = 'diagnosis'").get().c;
  const verdicts = {};
  for (const row of db.prepare("SELECT verdict, COUNT(*) c FROM impact_events WHERE kind = 'diagnosis' GROUP BY verdict").all()) {
    verdicts[row.verdict || "unknown"] = row.c;
  }
  const fixedRow = db.prepare("SELECT COUNT(*) c, COALESCE(SUM(kg), 0) kg FROM impact_events WHERE kind = 'fixed'").get();
  return { diagnoses: total, verdicts, fixed: fixedRow.c, kgSaved: Math.round(fixedRow.kg * 100) / 100 };
}

export default db;
