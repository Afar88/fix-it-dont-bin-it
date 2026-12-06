/* Fix It, Don't Bin It — frontend (phone-first, wide desktop workbench) */
const $ = (id) => document.getElementById(id);

const SAMPLES = [
  { file: "samples/charger.jpg", label: "Frayed charger", problem: "the cable near the plug is frayed and it only charges at an angle" },
  { file: "samples/fan.jpg", label: "Fan won't spin", problem: "it hums but the blades do not spin" },
  { file: "samples/shoe.jpg", label: "Detached sole", problem: "the sole is peeling off at the front" },
  { file: "samples/screen.jpg", label: "Cracked screen", problem: "the screen is cracked but the phone still works" },
];

const isDesktop = () => window.matchMedia("(min-width: 960px)").matches;
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s == null ? "" : String(s);
  return d.innerHTML;
}

// ---------- tabs ----------
document.querySelectorAll("nav.tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav.tabs button").forEach((b) => {
      b.classList.remove("active");
      b.removeAttribute("aria-current");
    });
    btn.classList.add("active");
    btn.setAttribute("aria-current", "page");
    for (const tab of ["fix", "repairers", "impact"]) {
      $("tab-" + tab).classList.toggle("hidden", tab !== btn.dataset.tab);
    }
    if (btn.dataset.tab === "impact") loadImpact();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});
document.querySelector(".brand").addEventListener("click", (e) => {
  e.preventDefault();
  document.querySelector('nav.tabs button[data-tab="fix"]').click();
});

// ---------- photo capture ----------
let photoBlob = null;
let photoName = "photo.jpg";
let photoURL = "";

$("snap-btn").addEventListener("click", () => $("photo-input").click());
$("photo-input").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (f) usePhotoFile(f);
  e.target.value = "";
});

// drag & drop onto the photo area (desktop)
const dz = $("snap-btn");
["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
dz.addEventListener("drop", (e) => {
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/"));
  if (f) usePhotoFile(f);
});

function showPhoto(url, altText) {
  photoURL = url;
  const img = $("preview");
  img.src = url;
  img.alt = altText || "Your broken item";
  img.classList.remove("hidden");
  dz.classList.add("has-photo");
  dz.setAttribute("aria-label", "Change photo");
  $("diagnose-btn").disabled = false;
  $("diag-hint").classList.add("hidden");
}

async function usePhotoFile(file) {
  photoBlob = await compressImage(file);
  photoName = file.name || "photo.jpg";
  document.querySelectorAll(".sample-btn").forEach((x) => { x.classList.remove("selected"); x.setAttribute("aria-pressed", "false"); });
  showPhoto(URL.createObjectURL(photoBlob), "Your photo of the broken item");
}

// Downscale to max 1024px JPEG ~ quality 0.8 for slow connections
function compressImage(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const max = 1024;
      let { width, height } = img;
      const scale = Math.min(1, max / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      canvas.toBlob((b) => resolve(b || file), "image/jpeg", 0.8);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

// ---------- samples ----------
const samplesBox = $("samples");
SAMPLES.forEach((s) => {
  const b = document.createElement("button");
  b.className = "sample-btn";
  b.type = "button";
  b.setAttribute("aria-pressed", "false");
  b.setAttribute("aria-label", `Use sample photo: ${s.label}`);
  b.innerHTML = `<img src="${s.file}" alt="" loading="lazy"><span>${esc(s.label)}</span>`;
  b.addEventListener("click", async () => {
    document.querySelectorAll(".sample-btn").forEach((x) => { x.classList.remove("selected"); x.setAttribute("aria-pressed", "false"); });
    b.classList.add("selected");
    b.setAttribute("aria-pressed", "true");
    const res = await fetch(s.file);
    const blob = await res.blob();
    photoBlob = blob;
    photoName = s.file.split("/").pop();
    $("problem").value = s.problem;
    showPhoto(s.file, `Sample photo: ${s.label}`);
    if (!isDesktop()) $("snap-btn").scrollIntoView({ behavior: "smooth", block: "center" });
    else $("diagnose-btn").focus({ preventScroll: true });
  });
  samplesBox.appendChild(b);
});

// ---------- diagnosis ----------
let lastResult = null;
let loadingTimer = null;
const LOADING_MSGS = [
  "Looking closely at your item…",
  "Spotting the likely fault…",
  "Checking for safety hazards…",
  "Weighing repair vs. replace…",
  "Writing your repair steps…",
];

function setFixState(state) {
  // state: idle | loading | result
  $("fix-empty").classList.toggle("hidden", state !== "idle");
  $("fix-loading").classList.toggle("hidden", state !== "loading");
  $("fix-result").classList.toggle("hidden", state !== "result");
  $("tab-fix").classList.toggle("busy", state !== "idle");
  clearInterval(loadingTimer);
  if (state === "loading") {
    let i = 0;
    $("loading-msg").textContent = LOADING_MSGS[0];
    loadingTimer = setInterval(() => {
      i = (i + 1) % LOADING_MSGS.length;
      $("loading-msg").textContent = LOADING_MSGS[i];
    }, 2600);
  }
}

function bringResultIntoView() {
  if (isDesktop()) {
    const top = $("result-panel").getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top || $("result-panel").getBoundingClientRect().top > window.innerHeight * 0.6) {
      window.scrollTo({ top, behavior: "smooth" });
    }
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

async function runDiagnosis() {
  if (!photoBlob) return;
  $("loading-photo").src = photoURL;
  setFixState("loading");
  $("diagnose-btn").disabled = true;
  bringResultIntoView();
  try {
    const fd = new FormData();
    fd.append("photo", photoBlob, photoName);
    fd.append("problem", $("problem").value);
    const res = await fetch("/api/diagnose", { method: "POST", body: fd });
    let data;
    try { data = await res.json(); } catch { data = {}; }
    if (!res.ok) throw new Error(data.error || "Something went wrong on our side.");
    lastResult = data;
    renderResult(data);
    loadHeroImpact();
  } catch (e) {
    const msg = e instanceof TypeError ? "We couldn't reach the server. Check your connection." : e.message;
    renderError(msg);
  } finally {
    $("diagnose-btn").disabled = !photoBlob;
  }
}
$("diagnose-btn").addEventListener("click", runDiagnosis);

const VERDICT = {
  easy_fix: { label: "Easy fix", kicker: "Good news", glyph: "check", blurb: "A careful beginner can do this at home." },
  needs_part: { label: "Needs a part", kicker: "Fixable", glyph: "wrench", blurb: "One spare part and it's back in business." },
  needs_pro: { label: "Needs a pro", kicker: "Get help", glyph: "pin", blurb: "A repairer can do this safely, usually far cheaper than replacing it." },
  not_fixable: { label: "Not fixable", kicker: "Honest answer", glyph: "alert", blurb: "Some parts can still live on." },
};
const CONF_LEVEL = { low: 1, medium: 2, high: 3 };

function photoThumb() {
  return photoURL ? `<img class="result-photo" src="${esc(photoURL)}" alt="The photo you uploaded">` : "";
}

function renderError(msg) {
  $("fix-result").innerHTML = `
    <div class="state-card error">
      ${photoURL ? `<img class="result-photo" style="margin:0 auto 14px" src="${esc(photoURL)}" alt="The photo you uploaded">` : `<div class="state-emoji" aria-hidden="true">${icon("alert")}</div>`}
      <h2>That didn't work</h2>
      <p class="muted">${esc(msg)}</p>
      <div class="btn-row two">
        <button class="big-btn" id="retry-btn">${icon("retry")} Try again</button>
        <button class="big-btn ghost" id="reset-btn-err">Choose another photo</button>
      </div>
    </div>`;
  setFixState("result");
  $("retry-btn").addEventListener("click", runDiagnosis);
  $("reset-btn-err").addEventListener("click", restart);
  $("retry-btn").focus({ preventScroll: true });
}

function renderResult(data) {
  const box = $("fix-result");
  if (data.refused) {
    box.innerHTML = `
      <div class="state-card">
        ${photoURL ? `<img class="result-photo" style="margin:0 auto 14px" src="${esc(photoURL)}" alt="The photo you uploaded">` : `<div class="state-emoji" aria-hidden="true">🤔</div>`}
        <h2>That doesn't look like a broken item I can help with</h2>
        <p class="muted">${esc(data.reason || "")}</p>
        <div class="btn-row"><button class="big-btn" id="reset-btn">${icon("camera")} Try another photo</button></div>
      </div>`;
    setFixState("result");
    $("reset-btn").addEventListener("click", restart);
    bringResultIntoView();
    return;
  }
  const d = data.diagnosis;
  const v = VERDICT[d.verdict] || { label: d.verdict, kicker: "Verdict", glyph: "wrench", blurb: "" };
  const lvl = CONF_LEVEL[d.confidence] || 0;
  const steps = d.steps || [], tools = d.tools || [], parts = d.reusable_parts || [];

  let html = `
    <article class="verdict-card ${esc(d.verdict)}" aria-labelledby="verdict-title">
      <div class="verdict-band">
        <span class="verdict-icon" aria-hidden="true">${icon(v.glyph)}</span>
        <div>
          <div class="verdict-kicker">${esc(v.kicker)}</div>
          <div class="verdict-title" id="verdict-title">${esc(v.label)}</div>
          ${v.blurb ? `<p class="verdict-blurb">${esc(v.blurb)}</p>` : ""}
        </div>
      </div>
      <div class="verdict-body">
        <div class="result-photo-row">
          ${photoThumb()}
          <div>
            <h2 class="item-name">${esc(d.item)}</h2>
            <p class="fault"><strong>Likely fault:</strong> ${esc(d.fault)}</p>
          </div>
        </div>
        <div class="conf"><span class="conf-bars" aria-hidden="true"><i class="${lvl >= 1 ? "on" : ""}"></i><i class="${lvl >= 2 ? "on" : ""}"></i><i class="${lvl >= 3 ? "on" : ""}"></i></span>
          <span>${esc(d.confidence)} confidence</span></div>
      </div>
    </article>`;

  if (d.safety) {
    html += `<div class="safety-box" role="note"><span class="s-ico" aria-hidden="true">${icon("alert")}</span>
      <div><strong>Safety first</strong>${esc(d.safety)}</div></div>`;
  }

  if ((d.verdict === "easy_fix" || d.verdict === "needs_part") && steps.length) {
    html += `<div class="block">
      <div class="block-title"><h3>How to fix it</h3><span class="step-count" id="step-count">0 of ${steps.length} done</span></div>
      <ol class="steps-list">${steps.map((s, i) => `
        <li><button class="step-btn" type="button" aria-pressed="false" aria-label="Mark step ${i + 1} as done"><span>${i + 1}</span>${icon("check")}</button>
        <div class="step-text">${esc(s)}</div></li>`).join("")}
      </ol>
    </div>`;
  }
  if (tools.length && d.verdict !== "not_fixable") {
    html += `<div class="block"><div class="block-title"><h3>You'll need</h3></div>
      <div class="tools-list">${tools.map((t) => `<span class="tool-chip">${icon("wrench")}${esc(t)}</span>`).join("")}</div></div>`;
  }

  if (d.verdict === "needs_pro") {
    html += `<div class="block callout">
      <h3>This one needs a professional</h3>
      <p class="small muted">A repairer has the tools and parts to do this safely. It's usually much cheaper than replacing the item.</p>
      <button class="big-btn olive" onclick="gotoRepairers()">${icon("pin")} Find repairers near me</button>
    </div>`;
  }

  if (d.verdict === "not_fixable") {
    html += `<div class="block callout">
      <h3>It can't be saved, but parts of it can</h3>
      ${parts.length ? `<p class="small">Still useful or sellable:</p><ul class="plain-list" style="margin-top:6px">${parts.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
      ${d.disposal ? `<div class="note-box small" style="margin-top:12px"><strong>Safe disposal:</strong> ${esc(d.disposal)}</div>` : ""}
    </div>`;
  }

  html += `<div class="result-actions">
    <p class="small muted">Fixed it yourself or with a repairer? Count it.</p>
    <button class="big-btn" id="fixed-btn">🎉 I fixed it!</button>
    <div class="btn-row two">
      ${d.verdict !== "needs_pro" ? `<button class="big-btn ghost" onclick="gotoRepairers()">${icon("pin")} Find a repairer</button>` : ""}
      <button class="big-btn secondary" id="reset-btn">${icon("camera")} Diagnose another item</button>
    </div>
  </div>`;

  box.innerHTML = html;
  setFixState("result");
  $("fixed-btn").addEventListener("click", markFixed);
  $("reset-btn").addEventListener("click", restart);
  box.querySelectorAll(".steps-list li").forEach((li) => {
    li.querySelector(".step-btn").addEventListener("click", (e) => {
      const done = li.classList.toggle("done");
      e.currentTarget.setAttribute("aria-pressed", String(done));
      const n = box.querySelectorAll(".steps-list li.done").length;
      $("step-count").textContent = `${n} of ${steps.length} done`;
    });
  });
  bringResultIntoView();
}

async function markFixed() {
  const btn = $("fixed-btn");
  if (btn) btn.disabled = true;
  try {
    const res = await fetch("/api/fixed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: lastResult?.diagnosis?.item || "other" }),
    });
    const data = await res.json();
    const saved = JSON.parse(localStorage.getItem("fixit-saved") || '{"count":0,"kg":0}');
    saved.count += 1;
    saved.kg = Math.round((saved.kg + (data.kg || 0)) * 100) / 100;
    localStorage.setItem("fixit-saved", JSON.stringify(saved));
    $("fix-result").innerHTML = `
      <div class="state-card fixed-hero">
        <div class="state-emoji" aria-hidden="true">🎉</div>
        <h2>One more item saved from the dump!</h2>
        <p class="muted">Thanks for keeping repair culture alive.</p>
        <div class="tally" aria-label="Your personal tally">
          <span><b>${saved.count}</b><span class="small muted">item${saved.count === 1 ? "" : "s"} fixed</span></span>
          <span><b>${saved.kg} kg</b><span class="small muted">waste avoided</span></span>
        </div>
        <div class="btn-row"><button class="big-btn" id="reset-btn">${icon("camera")} Diagnose another item</button></div>
      </div>`;
    loadHeroImpact();
  } catch {
    $("fix-result").innerHTML = `<div class="state-card"><div class="state-emoji" aria-hidden="true">💾</div>
      <h2>Saved on this phone</h2><p class="muted">The server counter is offline right now.</p>
      <div class="btn-row"><button class="big-btn" id="reset-btn">${icon("camera")} Diagnose another item</button></div></div>`;
  }
  $("reset-btn").addEventListener("click", restart);
}

function restart() {
  photoBlob = null;
  photoURL = "";
  $("preview").classList.add("hidden");
  $("preview").removeAttribute("src");
  dz.classList.remove("has-photo");
  dz.removeAttribute("aria-label");
  $("problem").value = "";
  $("diagnose-btn").disabled = true;
  $("diag-hint").classList.remove("hidden");
  document.querySelectorAll(".sample-btn").forEach((x) => { x.classList.remove("selected"); x.setAttribute("aria-pressed", "false"); });
  $("fix-result").innerHTML = "";
  setFixState("idle");
  window.scrollTo({ top: 0, behavior: "smooth" });
  $("snap-btn").focus({ preventScroll: true });
}
window.restart = restart;

window.gotoRepairers = function () {
  document.querySelector('nav.tabs button[data-tab="repairers"]').click();
};

// ---------- repairers ----------
let repairersLoadedOnce = false;

$("geo-btn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("repairer-status").innerHTML = `<div class="notice">Your browser doesn't share location — type a city instead.</div>`;
    return;
  }
  $("repairer-status").innerHTML = `<div class="notice"><span class="mini-spin" aria-hidden="true"></span>Getting your location…</div>`;
  navigator.geolocation.getCurrentPosition(
    (pos) => loadRepairers({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => { $("repairer-status").innerHTML = `<div class="notice">Couldn't get your location — type a city instead.</div>`; },
    { timeout: 10000 }
  );
});

$("city-btn").addEventListener("click", () => {
  const city = $("city").value.trim();
  if (city) loadRepairers({ city });
});
$("city").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("city-btn").click();
});

async function geocodeInBrowser(city) {
  // OSM geocoders welcome browser traffic; server-side datacenter IPs often get blocked.
  for (const url of [
    `https://photon.komoot.io/api/?q=${encodeURIComponent(city)}&limit=1`,
  ]) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      const f = data.features?.[0];
      if (f) {
        const [lon, lat] = f.geometry.coordinates;
        return { lat, lon };
      }
    } catch { /* try next */ }
  }
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`);
    const arr = await res.json();
    if (arr.length) return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon) };
  } catch { /* fall through */ }
  return null;
}

const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const RADIUS_M = 10000;

function overpassQuery(lat, lon) {
  const a = `(around:${RADIUS_M},${lat},${lon})`;
  return `[out:json][timeout:25];(
node["shop"~"^(mobile_phone|electronics|computer|shoe_repair|bicycle)$"]${a};
node["craft"~"^(electronics_repair|shoemaker|tailor)$"]${a};
node["repair"]${a};
way["shop"~"^(mobile_phone|electronics|computer|shoe_repair|bicycle)$"]${a};
way["craft"~"^(electronics_repair|shoemaker|tailor)$"]${a};
);out center tags 60;`;
}

async function overpassInBrowser(lat, lon) {
  const body = "data=" + encodeURIComponent(overpassQuery(lat, lon));
  for (const url of OVERPASS_MIRRORS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20000);
      const res = await fetch(url, { method: "POST", body, signal: ctrl.signal,
        headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      clearTimeout(t);
      const text = await res.text();
      if (!res.ok || !text.trimStart().startsWith("{")) continue;
      const els = JSON.parse(text).elements || [];
      return els.map((el) => {
        const tags = el.tags || {};
        return {
          name: tags.name || tags.brand || "Repair shop",
          skills: tags.craft || tags.shop || tags.repair || "repair",
          phone: tags.phone || tags["contact:phone"] || "",
          lat: el.lat ?? el.center?.lat,
          lon: el.lon ?? el.center?.lon,
          source: "osm",
        };
      }).filter((r) => typeof r.lat === "number" && typeof r.lon === "number");
    } catch { /* try next mirror */ }
  }
  return null;
}

function kmBetween(lat1, lon1, lat2, lon2) {
  const R = 6371, d = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * d / 2) ** 2 +
    Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin((lon2 - lon1) * d / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function mergeLists(selfList, osmList, lat, lon) {
  const all = [...selfList, ...osmList];
  for (const r of all) r.distanceKm = Math.round(kmBetween(lat, lon, r.lat, r.lon) * 10) / 10;
  all.sort((a, b) => a.distanceKm - b.distanceKm);
  return all.filter((r) => r.distanceKm <= 10.5).slice(0, 40);
}

let lastPlace = "";

async function loadRepairers(q) {
  repairersLoadedOnce = true;
  lastPlace = q.city ? String(q.city) : "";
  $("repairer-empty").classList.add("hidden");
  $("repairer-status").innerHTML = `<div class="notice"><span class="mini-spin" aria-hidden="true"></span>Looking for repairers… the map database can be slow, give it a moment.</div>`;
  $("repairer-list").innerHTML = "";
  try {
    if (q.city) {
      const geo = await geocodeInBrowser(q.city);
      if (geo) {
        q = { lat: geo.lat, lon: geo.lon };
      }
      // if browser geocoding fails we fall back to the server's own geocoding below
    }
    const params = q.city && !q.lat ? `city=${encodeURIComponent(q.city)}` : `lat=${q.lat}&lon=${q.lon}`;
    const res = await fetch("/api/repairers?" + params);
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 404) { renderNoRepairers(lastPlace); return; }
      throw new Error(data.error || "could not load");
    }
    if (!lastPlace) lastPlace = data.placeLabel || `${Number(data.lat).toFixed(4)},${Number(data.lon).toFixed(4)}`;
    if (data.overpassSlow && data.lat != null) {
      // The server's datacenter IP is often turned away by public Overpass mirrors.
      // Ask OpenStreetMap straight from the phone instead and merge the results.
      const osm = await overpassInBrowser(data.lat, data.lon);
      if (osm) {
        data.repairers = mergeLists(data.repairers, osm, data.lat, data.lon);
        data.overpassSlow = false;
      }
    }
    renderRepairers(data);
  } catch (e) {
    $("repairer-status").innerHTML = `<div class="notice">😕 ${esc(e.message)}. The free map database is sometimes slow — try again in a moment.</div>`;
  }
}

const SKILL_WORDS = {
  mobile_phone: "phone repair", electronics: "electronics", computer: "computers", shoe_repair: "shoe repair",
  bicycle: "bicycles", electronics_repair: "electronics repair", shoemaker: "shoemaker", tailor: "tailor",
};
function prettySkills(s) {
  return String(s || "").split(/[;,]/).map((x) => SKILL_WORDS[x.trim()] || x.trim().replace(/_/g, " ")).filter(Boolean).join(", ");
}

function renderNoRepairers(place) {
  const where = String(place || "").trim();
  const gq = encodeURIComponent(where ? `repair shop near ${where}` : "repair shop near me");
  const oq = encodeURIComponent(where ? `repair ${where}` : "repair shop");
  $("repairer-list").innerHTML = "";
  $("repairer-status").innerHTML = `<div class="empty-state soft">
      <span class="dz-icon" aria-hidden="true"><svg><use href="#i-pin"/></svg></span>
      <p><strong>No repair shops mapped here yet</strong></p>
      <p class="muted small">OpenStreetMap doesn't list any repairers near ${where ? esc(where) : "this spot"} yet. Try these, or add one you know below.</p>
      <div class="actions" style="justify-content:center;margin-top:10px">
        <a class="action-btn primary" href="https://www.google.com/maps/search/?api=1&query=${gq}" target="_blank" rel="noopener">🔎 Search repair shops on Google Maps</a>
        <a class="action-btn" href="https://www.openstreetmap.org/search?query=${oq}" target="_blank" rel="noopener">🗺️ Search OpenStreetMap</a>
        <button type="button" class="action-btn" id="empty-add-repairer">➕ Add a repairer</button>
      </div>
    </div>`;
  const btn = $("empty-add-repairer");
  if (btn) btn.addEventListener("click", () => {
    const d = document.querySelector("details.add-panel");
    if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
}

function renderRepairers(data) {
  const { repairers, overpassSlow } = data;
  if (!repairers.length) {
    renderNoRepairers(lastPlace);
    return;
  }
  const radius = data.radiusKm || 10;
  const where = data.snapshotCity ? ` around ${esc(data.snapshotCity)}` : "";
  $("repairer-status").innerHTML = overpassSlow
    ? `<div class="notice">⚠️ The public map database is slow right now — showing community-listed repairers only.</div>`
    : `<p class="small muted" style="margin-bottom:10px">${repairers.length} repairer${repairers.length === 1 ? "" : "s"} within ${radius} km${where}, nearest first.</p>`;
  $("repairer-list").innerHTML = repairers.map((r) => {
    const phone = (r.phone || "").replace(/[^+\d]/g, "");
    const wa = (r.whatsapp || r.phone || "").replace(/[^+\d]/g, "").replace(/^\+/, "");
    const srcTag = r.source === "osm" ? (r.snapshot ? "OpenStreetMap (saved copy)" : "OpenStreetMap") : "Community listing";
    const initial = (String(r.name || "?").trim()[0] || "?").toUpperCase();
    return `<article class="repairer">
      <div class="rep-top">
        <span class="rep-avatar ${r.source === "osm" ? "osm" : ""}" aria-hidden="true">${esc(initial)}</span>
        <div style="min-width:0">
          <h3>${esc(r.name)}</h3>
          <p class="meta">${esc(prettySkills(r.skills))}${r.area ? " · " + esc(r.area) : ""}</p>
        </div>
        <span class="rep-dist">${r.distanceKm} km<small>away</small></span>
      </div>
      <span class="src-tag">${srcTag}</span>
      <div class="actions">
        ${phone ? `<a class="action-btn primary" href="tel:${phone}" aria-label="Call ${esc(r.name)}">📞 Call</a>` : ""}
        ${wa ? `<a class="action-btn" href="https://wa.me/${wa}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(r.name)} (opens in a new tab)">💬 WhatsApp</a>` : ""}
        <a class="action-btn" href="https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lon}" target="_blank" rel="noopener" aria-label="Directions to ${esc(r.name)} (opens in a new tab)">🧭 Directions</a>
      </div>
    </article>`;
  }).join("");
  if (!isDesktop()) $("repairer-status").scrollIntoView({ behavior: "smooth", block: "start" });
}


// ---------- add repairer ----------
$("r-pin-btn").addEventListener("click", () => {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition((pos) => {
    $("r-pin").value = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
  });
});

$("r-submit").addEventListener("click", async () => {
  const parts = $("r-pin").value.split(",").map((x) => parseFloat(x.trim()));
  const body = {
    name: $("r-name").value.trim(),
    skills: $("r-skills").value.trim(),
    area: $("r-area").value.trim(),
    whatsapp: $("r-whatsapp").value.trim(),
    lat: parts[0],
    lon: parts[1],
  };
  if (!body.name || !body.skills || !body.area || Number.isNaN(body.lat) || Number.isNaN(body.lon)) {
    $("r-msg").textContent = "Please fill name, skills, area and a valid 'lat, lon' pin.";
    return;
  }
  try {
    const res = await fetch("/api/repairers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    $("r-msg").textContent = "✅ Listed! It now shows up for people nearby.";
    for (const id of ["r-name", "r-skills", "r-area", "r-whatsapp", "r-pin"]) $(id).value = "";
  } catch (e) {
    $("r-msg").textContent = "😕 " + e.message;
  }
});


// ---------- impact ----------
async function fetchImpact() {
  const res = await fetch("/api/impact");
  if (!res.ok) throw new Error("impact unavailable");
  return res.json();
}

async function loadImpact() {
  try {
    const data = await fetchImpact();
    const v = data.verdicts || {};
    const stat = (num, lbl, color, cls = "") =>
      `<div class="stat ${cls}" style="--accent-c:${color}"><div class="num">${esc(num)}</div><div class="lbl">${lbl}</div></div>`;
    $("impact-grid").innerHTML =
      stat(data.diagnoses, "items diagnosed", "var(--mustard)", "hero-stat") +
      stat(data.fixed, "marked fixed", "var(--v-easy)", "hero-stat") +
      stat(data.kgSaved, "kg saved from the dump", "var(--rust)", "hero-stat") +
      stat((v.easy_fix || 0) + (v.needs_part || 0), "fixable at home", "var(--v-easy)") +
      stat(v.needs_pro || 0, "sent to a pro", "var(--v-pro)") +
      stat(v.not_fixable || 0, "safely disposed", "var(--v-dead)");
  } catch {
    $("impact-grid").innerHTML = `<div class="notice">Couldn't load impact stats right now.</div>`;
  }
}

async function loadHeroImpact() {
  try {
    const data = await fetchImpact();
    $("hs-diag").textContent = data.diagnoses ?? "–";
    $("hs-fixed").textContent = data.fixed ?? "–";
    $("hs-kg").textContent = data.kgSaved ?? "–";
  } catch { /* strip keeps its dashes */ }
}
loadHeroImpact();
