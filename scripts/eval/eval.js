// Eval: run the diagnosis model over the labelled test photos and print
// verdict accuracy. Usage: OTARI_API_KEY=... node scripts/eval/eval.js
//
// The model is nondeterministic in practice (even at temperature 0), so each
// photo is diagnosed PASSES times. We report:
//   - pass accuracy: fraction of individual runs matching the label
//   - majority accuracy: fraction of photos whose majority verdict matches
// The labelled set lives in scripts/eval/labelled/<expected-verdict>/*.jpg
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseImage } from "../../src/diagnose.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LABELS = ["easy_fix", "needs_part", "needs_pro", "not_fixable"];
const PASSES = Number(process.env.EVAL_PASSES || 3);
const PROBLEMS = {
  "shoe.jpg": "the sole is peeling off at the front",
  "fan.jpg": "it hums but the blades do not spin",
  "screen.jpg": "the screen is cracked but the phone still works",
  "charger.jpg": "the cable near the plug is frayed and it only charges at an angle",
  "chair.jpg": "the chair leg is wobbly and the screws at the joint are loose",
  "earpad.jpg": "the ear pad came off and I cannot get it back on properly",
  "keycap.jpg": "one keycap is missing from the keyboard",
  "blenderjar.jpg": "the jar has a crack and it leaks when I blend",
  "swollen.jpg": "the back cover is bulging open and the phone gets hot",
  "bentwheel.jpg": "the wheel wobbles side to side after I hit a pothole",
  "powerstrip.jpg": "the sockets are burnt and it smells of burning",
  "microwave.jpg": "the inside walls are rusted through",
};

const apiKey = process.env.OTARI_API_KEY;
if (!apiKey) {
  console.error("OTARI_API_KEY is required");
  process.exit(1);
}

const cases = [];
for (const label of LABELS) {
  const dir = path.join(__dirname, "labelled", label);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".jpg"))) {
    cases.push({ label, file, buf: fs.readFileSync(path.join(dir, file)) });
  }
}

// limited concurrency, 4 at a time
async function runCase(c) {
  const verdicts = [];
  for (let i = 0; i < PASSES; i++) {
    try {
      const r = await diagnoseImage(c.buf, "image/jpeg", PROBLEMS[c.file] || "", apiKey);
      verdicts.push(r.refused ? "refused" : r.diagnosis.verdict);
    } catch (e) {
      verdicts.push("error");
    }
  }
  const hits = verdicts.filter((v) => v === c.label).length;
  const counts = {};
  for (const v of verdicts) counts[v] = (counts[v] || 0) + 1;
  const majority = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  return { file: c.file, expected: c.label, verdicts, hits, majority, majorityCorrect: majority === c.label };
}

const rows = [];
for (let i = 0; i < cases.length; i += 4) {
  rows.push(...await Promise.all(cases.slice(i, i + 4).map(runCase)));
}

let passHits = 0, passTotal = 0, majCorrect = 0;
for (const r of rows) {
  passHits += r.hits; passTotal += PASSES;
  if (r.majorityCorrect) majCorrect += 1;
  const mark = r.majorityCorrect ? "✓" : "✗";
  console.log(`${mark} ${r.file}: expected ${r.expected}, got [${r.verdicts.join(", ")}]`);
}
const out = {
  model: process.env.VISION_MODEL || "alibaba/qwen3-vl-30b-a3b-instruct",
  date: new Date().toISOString().slice(0, 10),
  passes: PASSES,
  photos: rows.length,
  passAccuracy: Math.round((passHits / passTotal) * 1000) / 1000,
  majorityAccuracy: Math.round((majCorrect / rows.length) * 1000) / 1000,
  rows,
};
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out, null, 2));
console.log(`\nPass accuracy: ${passHits}/${passTotal} = ${(out.passAccuracy * 100).toFixed(0)}%`);
console.log(`Majority accuracy: ${majCorrect}/${rows.length} = ${(out.majorityAccuracy * 100).toFixed(0)}%`);
console.log("Results written to scripts/eval/results.json");
