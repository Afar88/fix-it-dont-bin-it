// Eval: run the diagnosis model over the labelled test photos and print
// verdict accuracy. Usage: OTARI_API_KEY=... node scripts/eval/eval.js
//
// The labelled set lives in scripts/eval/labelled/<expected-verdict>/*.jpg
// Verdicts: easy_fix, needs_part, needs_pro, not_fixable.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseImage } from "../../src/diagnose.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LABELS = ["easy_fix", "needs_part", "needs_pro", "not_fixable"];
const PROBLEMS = {
  "shoe.jpg": "the sole is peeling off at the front",
  "fan.jpg": "it hums but the blades do not spin",
  "screen.jpg": "the screen is cracked but the phone still works",
  "charger.jpg": "the cable near the plug is frayed and it only charges at an angle",
};

const apiKey = process.env.OTARI_API_KEY;
if (!apiKey) {
  console.error("OTARI_API_KEY is required");
  process.exit(1);
}

const rows = [];
let correct = 0;
let total = 0;
for (const label of LABELS) {
  const dir = path.join(__dirname, "labelled", label);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".jpg"))) {
    total += 1;
    const buf = fs.readFileSync(path.join(dir, file));
    try {
      const r = await diagnoseImage(buf, "image/jpeg", PROBLEMS[file] || "", apiKey);
      const got = r.refused ? "refused" : r.diagnosis.verdict;
      const ok = got === label;
      if (ok) correct += 1;
      rows.push({ file, expected: label, got, correct: ok, confidence: r.diagnosis?.confidence || null });
      console.log(`${ok ? "✓" : "✗"} ${file}: expected ${label}, got ${got}`);
    } catch (e) {
      rows.push({ file, expected: label, got: "error", correct: false, error: e.message });
      console.log(`✗ ${file}: error ${e.message}`);
    }
  }
}
const accuracy = total ? correct / total : 0;
const out = {
  model: process.env.VISION_MODEL || "alibaba/qwen3-vl-30b-a3b-instruct",
  date: new Date().toISOString().slice(0, 10),
  total, correct, accuracy: Math.round(accuracy * 1000) / 1000, rows,
};
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out, null, 2));
console.log(`\nVerdict accuracy: ${correct}/${total} = ${(accuracy * 100).toFixed(0)}%`);
console.log("Results written to scripts/eval/results.json");
