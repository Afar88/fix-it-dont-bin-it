// Storage layer. Uses a hosted libSQL database (Turso) when TURSO_DATABASE_URL
// is set, so impact counts and community repairer listings survive restarts.
// Falls back to a local SQLite file otherwise (development, eval, demos).
import { createClient } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

const url = process.env.TURSO_DATABASE_URL;
let client;
if (url) {
  client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log("db: using hosted libSQL database");
} else {
  const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  client = createClient({ url: "file:" + path.join(DATA_DIR, "fixit.db") });
  console.log("db: using local SQLite file (set TURSO_DATABASE_URL for persistence)");
}

export const usingHostedDb = Boolean(url);

const SCHEMA = `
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
`;

let schemaReady = null;
function ensureSchema() {
  if (!schemaReady) schemaReady = client.executeMultiple(SCHEMA);
  return schemaReady;
}

export async function addRepairer(r) {
  await ensureSchema();
  const rs = await client.execute({
    sql: "INSERT INTO repairers (name, skills, area, whatsapp, phone, lat, lon, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'self')",
    args: [r.name, r.skills, r.area, r.whatsapp || "", r.phone || "", r.lat, r.lon],
  });
  return Number(rs.lastInsertRowid);
}

export async function listSelfRepairers() {
  await ensureSchema();
  const rs = await client.execute("SELECT * FROM repairers");
  return rs.rows;
}

export async function seedDemoRepairers() {
  await ensureSchema();
  const rs = await client.execute("SELECT COUNT(*) c FROM repairers WHERE source = 'demo'");
  if (Number(rs.rows[0].c) > 0) return;
  const demo = [
    { name: "Demo — Emeka Phone Clinic", skills: "phones, screens, charging ports", area: "Ikeja, Lagos", whatsapp: "+2348000000001", lat: 6.6018, lon: 3.3515 },
    { name: "Demo — Auchi Fix-it Corner", skills: "fans, irons, small appliances", area: "Auchi, Edo", whatsapp: "+2348000000002", lat: 7.0667, lon: 6.2667 },
    { name: "Demo — Sole Revival Cobbler", skills: "shoes, bags, leather", area: "Yaba, Lagos", whatsapp: "+2348000000003", lat: 6.5158, lon: 3.3898 },
  ];
  for (const d of demo) {
    await client.execute({
      sql: "INSERT INTO repairers (name, skills, area, whatsapp, phone, lat, lon, source) VALUES (?, ?, ?, ?, '', ?, ?, 'demo')",
      args: [d.name, d.skills, d.area, d.whatsapp, d.lat, d.lon],
    });
  }
}

export async function cacheGet(key, ttlMs) {
  await ensureSchema();
  const rs = await client.execute({ sql: "SELECT payload, fetched_at FROM overpass_cache WHERE cache_key = ?", args: [key] });
  if (!rs.rows.length) return null;
  const row = rs.rows[0];
  if (Date.now() - Number(row.fetched_at) > ttlMs) return null;
  return JSON.parse(row.payload);
}

export async function cacheSet(key, payload) {
  await ensureSchema();
  await client.execute({
    sql: "INSERT OR REPLACE INTO overpass_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)",
    args: [key, JSON.stringify(payload), Date.now()],
  });
}

export async function recordEvent(kind, verdict = null, item = null, kg = 0) {
  await ensureSchema();
  await client.execute({
    sql: "INSERT INTO impact_events (kind, verdict, item, kg) VALUES (?, ?, ?, ?)",
    args: [kind, verdict, item, kg],
  });
}

export async function impactStats() {
  await ensureSchema();
  const total = await client.execute("SELECT COUNT(*) c FROM impact_events WHERE kind = 'diagnosis'");
  const verdictRows = await client.execute("SELECT verdict, COUNT(*) c FROM impact_events WHERE kind = 'diagnosis' GROUP BY verdict");
  const verdicts = {};
  for (const row of verdictRows.rows) verdicts[row.verdict || "unknown"] = Number(row.c);
  const fixedRow = await client.execute("SELECT COUNT(*) c, COALESCE(SUM(kg), 0) kg FROM impact_events WHERE kind = 'fixed'");
  return {
    diagnoses: Number(total.rows[0].c),
    verdicts,
    fixed: Number(fixedRow.rows[0].c),
    kgSaved: Math.round(Number(fixedRow.rows[0].kg) * 100) / 100,
  };
}
