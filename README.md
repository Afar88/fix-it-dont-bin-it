# Fix It, Don't Bin It 🔧

## How to test in 2 minutes

1. Open the live app: **https://fix-it-dont-bin-it.onrender.com** *(free tier — give it 30–60 s to wake on the first visit)*
2. On the **Fix** tab, scroll to **Try a sample** and tap one of the four photos (frayed charger, dead fan, detached shoe sole, cracked phone screen) — no broken item of your own needed.
3. Tap **Diagnose it** and read the AI verdict: fault, fixability badge, repair steps, tools, and the safety warning.
4. Tap **📍 Repairers** in the bottom bar, type **Lagos**, **Abuja** or **London** and tap **Go** — real repair shops from OpenStreetMap plus community listings, sorted by distance, with Call / WhatsApp / Directions buttons.
5. Back on a diagnosis, tap **🎉 I fixed it!** then open the **🌍 Impact** tab — your fix just moved the global counters.

## What it does

Fix It, Don't Bin It stops broken items becoming waste. Snap a photo of a broken item, say what's wrong, and the app:

- **Diagnoses it** with a vision AI model: item, likely fault, and a verdict — *Easy fix*, *Needs a part*, *Needs a pro*, or *Not fixable* — with a confidence level.
- **Teaches the fix** for home-repairable items: numbered beginner-friendly steps, the tools you need, and a safety warning (always present for mains power, batteries or gas).
- **Finds help** when it needs a pro: repairers within ~10 km from OpenStreetMap (phone repair, electronics, computers, shoe repair, tailors, bicycles…) plus community self-listings, sorted by distance, one-tap Call / WhatsApp / Directions.
- **Handles the end honestly** when it's not fixable: which parts are still useful or sellable, and how to dispose of the rest safely (e-waste, batteries).
- **Counts what we save**: every "I fixed it" adds to a personal tally and a global impact counter, with estimated kilograms of waste avoided.

## How it's built

- **Frontend**: dependency-free HTML/CSS/JS single-page app, phone-first, large tap targets, light and dark mode, bottom tab bar (Fix / Repairers / Impact). Photos are downscaled in the browser before upload so it works on slow connections.
- **Backend**: Node.js + Express. SQLite (better-sqlite3) stores community repairer listings, the impact counters, and the Overpass cache.
- **AI**: a vision-capable chat model (`alibaba/qwen3-vl-30b-a3b-instruct` by default) behind an OpenAI-compatible router. The API key is a server-side env var and never reaches the browser. The model is asked for strict JSON; the server validates every field before trusting it, and the prompt refuses politely when the photo is not a broken item.
- **Repairers**: the free Overpass API (no key) querying OpenStreetMap for `shop=mobile_phone|electronics|computer|shoe_repair|bicycle`, `craft=electronics_repair|shoemaker|tailor` and `repair=*` within 10 km, cached for 6 hours with graceful fallback across multiple Overpass mirrors. City search runs in the browser (Photon, then Nominatim). When the public Overpass mirrors turn away the server's datacenter IP, the app queries OpenStreetMap straight from the user's phone and merges those shops with the community listings, so real repair shops still show. If every Overpass mirror is down, the server falls back to a saved OpenStreetMap snapshot (`data/osm-snapshot.json`, built from Geofabrik extracts dated 2026-12-05 by `scripts/build-osm-snapshot.py`) covering Lagos, Abuja, Port Harcourt, Benin City, Nairobi, London and New York; those shops are tagged "OpenStreetMap (saved copy)". Map data © OpenStreetMap contributors, ODbL. Self-listed repairers are stored in SQLite and clearly marked, as are the seeded "Demo" listings.

## The waste problem — and how we measure success

E-waste is the fastest-growing domestic waste stream in the world, and most of it was never really broken: a 50-cent capacitor, a frayed cable, a loose sole. Every successful repair keeps materials in use, avoids the emissions of manufacturing a replacement, and keeps toxic batteries and electronics out of soil and water. This matters most where repair culture already exists but information and discoverability don't — which is why the app is global, phone-first, and built on open map data anyone can contribute to.

Measurement:

- **`/impact` (in-app Impact tab)**: total diagnoses, the verdict split, items marked fixed, and estimated kilograms of waste avoided — the direct measure of bins avoided.
- **Verdict accuracy eval**: `scripts/eval/eval.js` runs the production prompt over a labelled set of test photos (`scripts/eval/labelled/<verdict>/`) and writes `scripts/eval/results.json`. The committed results file records the latest accuracy run.

## Running it locally

```bash
git clone https://github.com/Afar88/fix-it-dont-bin-it.git
cd fix-it-dont-bin-it
npm install
OTARI_API_KEY=your-key npm start
# open http://localhost:3000
```

```
npm test          # unit tests (validation, weights, repairer merging)
npm run eval      # verdict-accuracy eval over the labelled photo set
```

Any OpenAI-compatible vision endpoint works: set `OTARI_ROUTER` and `VISION_MODEL` to change them.

## What's next

- Verified repairer profiles and reviews, so trust grows with the community.
- Spare-part price hints linked from the diagnosis.
- Offline-first caching of the last diagnosis for very low-connectivity areas.
- Partnerships with repair cafés and e-waste collectors for the disposal paths.

## Changelog

- 2026-12-06 — Diagnosis prompt: power-carrying cables with frayed insulation are replace-don't-repair; verdict accuracy on the labelled eval set improved to 4/4 (100%).

---

Built for **Arbiter Hacks V1** — Theme: *Rethinking Waste*. MIT licensed.
