# Fix It, Don't Bin It 🔧

## How to test in 2 minutes

1. Open the live app: **https://fix-it-dont-bin-it.deployxa.online** *(hosted on Deployxa — no wake-up wait; backup mirror: https://fix-it-dont-bin-it.onrender.com, free tier, 30–60 s to wake)*
2. On the **Fix** tab, under **No broken item handy? Try a sample**, tap one of the four photos (frayed charger, dead fan, detached shoe sole, cracked phone screen) — no broken item of your own needed.
3. Tap **Diagnose it** and read the AI verdict: colour-coded verdict card, likely fault, confidence, tick-off repair steps, tools, and the safety warning. Your photo stays on screen next to the result; if anything fails, tap **Try again**.
4. Tap **Repairers** (bottom bar on phones, top bar on desktop), type **Lagos**, **Nairobi**, **London** or **Tokyo** and tap **Go** — real repair shops from OpenStreetMap (no shop has to sign up) plus community listings, sorted by distance, with Call / WhatsApp / Directions buttons.
5. Back on a diagnosis, tap **🎉 I fixed it!** then open the **Impact** tab — your fix just moved the global counters.

## Screenshots

| Diagnose a broken item | Repair steps, tools & safety warning |
|---|---|
| ![Home and diagnosis](docs/screens/home.jpg) | ![Repair plan](docs/screens/diagnosis.jpg) |

| Repairers near you | One more item saved |
|---|---|
| ![Repairer search](docs/screens/repairers.jpg) | ![Impact after fixing](docs/screens/fixed.jpg) |

## What it does

Fix It, Don't Bin It stops broken items becoming waste. Snap a photo of a broken item, say what's wrong, and the app:

- **Diagnoses it** with a vision AI model: item, likely fault, and a verdict — *Easy fix*, *Needs a part*, *Needs a pro*, or *Not fixable* — with a confidence level.
- **Teaches the fix** for home-repairable items: numbered beginner-friendly steps, the tools you need, and a safety warning (always present for mains power, batteries or gas).
- **Finds help** when it needs a pro: repairers within ~10 km from OpenStreetMap (phone repair, electronics, computers, shoe repair, tailors, bicycles…) plus community self-listings, sorted by distance, one-tap Call / WhatsApp / Directions.
- **Handles the end honestly** when it's not fixable: which parts are still useful or sellable, and how to dispose of the rest safely (e-waste, batteries).
- **Counts what we save**: every "I fixed it" adds to a personal tally and a global impact counter, with estimated kilograms of waste avoided.

## Built with sponsor tech

- **Deployxa** (Arbiter Hacks sponsor): production hosting at https://fix-it-dont-bin-it.deployxa.online, auto-deployed from `main` — every push ships live.

## How it's built

- **Frontend**: dependency-free HTML/CSS/JS single-page app with a warm workshop look (Fraunces + DM Sans, CSS/SVG pegboard illustration, no external images). Phone-first with a bottom tab bar, and a two-column workbench on desktop (photo and problem on the left, repair plan on the right). Light and dark mode, large tap targets, visible focus rings, labelled buttons. Photos are downscaled in the browser before upload so it works on slow connections.
- **Backend**: Node.js + Express. SQLite (better-sqlite3) stores community repairer listings, the impact counters, and the Overpass cache.
- **AI**: a vision-capable chat model (`alibaba/qwen3-vl-30b-a3b-instruct` by default) behind an OpenAI-compatible router. The API key is a server-side env var and never reaches the browser. The model is asked for strict JSON; the server validates every field before trusting it, and the prompt refuses politely when the photo is not a broken item.
- **Repairers**: the free Overpass API (no key) querying OpenStreetMap for `shop=mobile_phone|electronics|computer|shoe_repair|bicycle`, `craft=electronics_repair|shoemaker|tailor` and `repair=*` within 10 km, cached for 6 hours with graceful fallback across multiple Overpass mirrors. City search runs in the browser (Photon, then Nominatim). When the public Overpass mirrors turn away the server's datacenter IP, the app queries OpenStreetMap straight from the user's phone and merges those shops with the community listings, so real repair shops still show. If live Overpass fails or finds nothing, the server uses a saved OpenStreetMap snapshot (`data/osm-snapshot.json`, built from Overpass on 2026-12-06 by `scripts/build-osm-snapshot.py`): up to 60 real repair shops each for 32 cities — Lagos, Abuja, Port Harcourt, Ibadan, Kano, Benin City, Enugu, plus London, New York, Nairobi, Accra, Johannesburg, Cairo, Mumbai, Delhi, Jakarta, Manila, São Paulo, Mexico City, Bogotá, Buenos Aires, Paris, Berlin, Madrid, Toronto, Los Angeles, Sydney, Tokyo, Istanbul, Dubai, Karachi and Dhaka — picking the nearest city within 50 km of the search; those shops are tagged "OpenStreetMap (saved copy)". Where nothing is mapped at all, the app shows one-tap Google Maps and OpenStreetMap searches for repair shops in that place, plus the "Add a repairer" form. Map data © OpenStreetMap contributors, ODbL. Self-listed repairers are stored in SQLite/libSQL and clearly marked as community listings.

## The waste problem — and how we measure success

E-waste is the fastest-growing domestic waste stream in the world, and most of it was never really broken: a 50-cent capacitor, a frayed cable, a loose sole. Every successful repair keeps materials in use, avoids the emissions of manufacturing a replacement, and keeps toxic batteries and electronics out of soil and water. This matters most where repair culture already exists but information and discoverability don't — which is why the app is global, phone-first, and built on open map data anyone can contribute to.

Measurement:

- **`/impact` (in-app Impact tab)**: total diagnoses, the verdict split, items marked fixed, and estimated kilograms of waste avoided — the direct measure of bins avoided.
- **Verdict accuracy eval**: `scripts/eval/eval.js` runs the production prompt over a labelled set of test photos (`scripts/eval/labelled/<verdict>/`) and writes `scripts/eval/results.json`. The committed results file records the latest accuracy run.

## For developers: up and running in 2 minutes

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

### Environment variables

| Variable | Required | What it does |
|---|---|---|
| `OTARI_API_KEY` | yes (production) | key for the vision AI router — server-side only, never in the browser |
| `TURSO_DATABASE_URL` | no | hosted libSQL/Turso database URL for persistent impact counts and repairer listings |
| `TURSO_AUTH_TOKEN` | with the above | auth token for the Turso database |
| `DATA_DIR` | no | where the local SQLite file lives when Turso is not configured |
| `OTARI_ROUTER` / `VISION_MODEL` | no | override the AI endpoint/model |

Without `TURSO_DATABASE_URL` the app falls back to a local SQLite file — fine for development, but it resets when the host restarts. To persist on Deployxa or Render: create a free [Turso](https://turso.tech) database (`turso db create fixit`, then `turso db show`/`tokens create` for the URL and token) and set both variables in the host's project env.

## What's next

- Verified repairer profiles and reviews, so trust grows with the community.
- Spare-part price hints linked from the diagnosis.
- Offline-first caching of the last diagnosis for very low-connectivity areas.
- Partnerships with repair cafés and e-waste collectors for the disposal paths.

## Changelog

- 2026-12-06 — Eval expanded to 12 labelled photos across all four verdicts with multi-pass scoring (the model is nondeterministic even at temperature 0): **97% per-pass, 100% majority**. Prompt gained verdict boundary rules (parts vs tools-only, batteries, power cables) and a repair-consideration field so the model reasons before labelling.
- 2026-12-06: No more demo listings: removed the seeded "Demo —" repairers (and deleted any left in the database on startup); real OpenStreetMap shops now cover 32 cities worldwide via a wider saved snapshot with nearest-city fallback; friendly empty state with Google Maps / OpenStreetMap search links when an area has no mapped repairers.
- 2026-12-06: Security: upgraded the photo-upload library multer from 1.4.5-lts.2 to 2.5.0, which fixes known advisories. Uploads, the "photo required" check and the 8 MB limit were retested.
- 2026-12-06: Cache-busting on styles.css and app.js so phones load the new design instead of an hour-old cached copy.

- **2026-12-06 — Frontend redesign**: new workshop-style visual design and hero with a live impact strip; two-column desktop layout; uploaded photo stays visible during and after diagnosis; scanning loading state; colour-coded verdict cards, tick-off steps and a hazard-striped safety box; **Try again** on errors and **Diagnose another item** after results; repairers as tidy cards with distance; drag-and-drop upload; accessibility pass (contrast, focus states, alt text, aria labels). Frontend only: API calls and data contracts unchanged.
||||||| parent of 0a7adba (Eval: 12 labelled photos, multi-pass scoring, verdict boundary rules — 97% pass / 100% majority)
- 2026-12-06 — Persistent storage: impact counts and community repairer listings move to hosted libSQL (Turso) when `TURSO_DATABASE_URL` is set, with automatic local-SQLite fallback; also dropped the native `better-sqlite3` dependency.
- 2026-12-06 — Robustness: hard timeouts on the diagnose and repairers endpoints plus JSON error responses everywhere (incl. oversized photos), so the retry button always gets a useful message.
- 2026-12-06 — Diagnosis prompt: power-carrying cables with frayed insulation are replace-don't-repair; verdict accuracy on the labelled eval set improved to 4/4 (100%).

---

Built for **Arbiter Hacks V1** — Theme: *Rethinking Waste*. Hosted on [Deployxa](https://deployxa.online) (Arbiter Hacks sponsor). MIT licensed.
