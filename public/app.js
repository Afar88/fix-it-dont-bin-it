/* Fix It, Don't Bin It — phone-first frontend */
const $ = (id) => document.getElementById(id);

const SAMPLES = [
  { file: "samples/charger.jpg", label: "Frayed charger", problem: "the cable near the plug is frayed and it only charges at an angle" },
  { file: "samples/fan.jpg", label: "Fan won't spin", problem: "it hums but the blades do not spin" },
  { file: "samples/shoe.jpg", label: "Detached sole", problem: "the sole is peeling off at the front" },
  { file: "samples/screen.jpg", label: "Cracked screen", problem: "the screen is cracked but the phone still works" },
];

// ---------- tabs ----------
document.querySelectorAll("nav.tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav.tabs button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    for (const tab of ["fix", "repairers", "impact"]) {
      $("tab-" + tab).classList.toggle("hidden", tab !== btn.dataset.tab);
    }
    if (btn.dataset.tab === "impact") loadImpact();
    if (btn.dataset.tab === "repairers" && !repairersLoadedOnce) {
      // do not auto-request location; wait for the user
    }
  });
});

// ---------- photo capture ----------
let photoBlob = null;
let photoName = "photo.jpg";

$("snap-btn").addEventListener("click", () => $("photo-input").click());
$("photo-input").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (f) usePhotoFile(f);
});

async function usePhotoFile(file) {
  photoBlob = await compressImage(file);
  photoName = file.name || "photo.jpg";
  const url = URL.createObjectURL(photoBlob);
  const img = $("preview");
  img.src = url;
  img.classList.remove("hidden");
  $("diagnose-btn").disabled = false;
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
SAMPLES.forEach((s, i) => {
  const b = document.createElement("button");
  b.className = "sample-btn";
  b.innerHTML = `<img src="${s.file}" alt="${s.label}" loading="lazy"><span>${s.label}</span>`;
  b.addEventListener("click", async () => {
    document.querySelectorAll(".sample-btn").forEach((x) => x.classList.remove("selected"));
    b.classList.add("selected");
    const res = await fetch(s.file);
    const blob = await res.blob();
    photoBlob = blob;
    photoName = s.file.split("/").pop();
    $("problem").value = s.problem;
    const img = $("preview");
    img.src = s.file;
    img.classList.remove("hidden");
    $("diagnose-btn").disabled = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  samplesBox.appendChild(b);
});

// ---------- diagnosis ----------
let lastResult = null;

$("diagnose-btn").addEventListener("click", async () => {
  if (!photoBlob) return;
  $("fix-home").classList.add("hidden");
  $("fix-result").classList.add("hidden");
  $("fix-loading").classList.remove("hidden");
  try {
    const fd = new FormData();
    fd.append("photo", photoBlob, photoName);
    fd.append("problem", $("problem").value);
    const res = await fetch("/api/diagnose", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "something went wrong");
    lastResult = data;
    renderResult(data);
  } catch (e) {
    renderError(e.message);
  } finally {
    $("fix-loading").classList.add("hidden");
  }
});

const VERDICT_LABEL = {
  easy_fix: "🟢 Easy fix",
  needs_part: "🟡 Needs a part",
  needs_pro: "🟠 Needs a pro",
  not_fixable: "🔴 Not fixable",
};

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

function renderError(msg) {
  $("fix-result").innerHTML = `
    <div class="card center">
      <p>😕 ${esc(msg)}</p>
      <div style="margin-top:12px"><button class="big-btn" onclick="restart()">Try again</button></div>
    </div>`;
  $("fix-result").classList.remove("hidden");
}

function renderResult(data) {
  const box = $("fix-result");
  if (data.refused) {
    box.innerHTML = `
      <div class="card center">
        <p style="font-size:2rem">🤔</p>
        <p><strong>That doesn't look like a broken item I can help with.</strong></p>
        <p class="muted small" style="margin-top:6px">${esc(data.reason || "")}</p>
        <div style="margin-top:12px"><button class="big-btn" onclick="restart()">Try another photo</button></div>
      </div>`;
    box.classList.remove("hidden");
    return;
  }
  const d = data.diagnosis;
  let html = `
    <div class="card">
      <h2 style="font-size:1.2rem">${esc(d.item)}</h2>
      <p class="muted small" style="margin:4px 0 10px">Likely fault: ${esc(d.fault)}</p>
      <span class="badge ${d.verdict}">${VERDICT_LABEL[d.verdict] || d.verdict}</span>
      <p class="confidence">Confidence: ${d.confidence}</p>
    </div>`;

  if (d.safety) {
    html += `<div class="safety-box">⚠️ <span>${esc(d.safety)}</span></div>`;
  }

  if ((d.verdict === "easy_fix" || d.verdict === "needs_part") && d.steps.length) {
    html += `<div class="card steps">
      <strong>How to fix it</strong>
      <ol>${d.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
      ${d.tools.length ? `<strong class="small">You'll need</strong><div class="tools-list">${d.tools.map((t) => `<span class="tool-chip">${esc(t)}</span>`).join("")}</div>` : ""}
    </div>`;
  }

  if (d.verdict === "needs_pro") {
    html += `<div class="card">
      <strong>This one needs a professional</strong>
      <p class="small muted" style="margin:6px 0 12px">A repairer has the tools and parts to do this safely. It's usually much cheaper than replacing the item.</p>
      <button class="big-btn" onclick="gotoRepairers()">📍 Find repairers near me</button>
    </div>`;
  }

  if (d.verdict === "not_fixable") {
    html += `<div class="card">
      <strong>It can't be saved — but parts of it can</strong>
      ${d.reusable_parts.length ? `<p class="small" style="margin-top:6px">Still useful or sellable:</p><ul style="padding-left:20px;margin-top:4px">${d.reusable_parts.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
      ${d.disposal ? `<p class="small" style="margin-top:10px"><strong>Safe disposal:</strong> ${esc(d.disposal)}</p>` : ""}
    </div>`;
  }

  html += `<div class="card center">
    <p class="small muted">Fixed it yourself or with a repairer?</p>
    <div style="margin-top:8px"><button class="big-btn" id="fixed-btn">🎉 I fixed it!</button></div>
    <div style="margin-top:10px"><button class="big-btn secondary" onclick="restart()">Fix something else</button></div>
  </div>`;

  box.innerHTML = html;
  box.classList.remove("hidden");
  $("fixed-btn").addEventListener("click", markFixed);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function markFixed() {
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
      <div class="card fixed-hero">
        <div class="big">🎉</div>
        <h2>One more item saved from the dump!</h2>
        <p class="muted" style="margin-top:6px">Your personal tally: <strong>${saved.count} item${saved.count === 1 ? "" : "s"}</strong>, about <strong>${saved.kg} kg</strong> of waste avoided.</p>
        <div style="margin-top:14px"><button class="big-btn" onclick="restart()">Fix something else</button></div>
      </div>`;
  } catch {
    $("fix-result").innerHTML = `<div class="card center"><p>Saved locally — the server counter is offline.</p>
    <div style="margin-top:12px"><button class="big-btn" onclick="restart()">Fix something else</button></div></div>`;
  }
}

window.restart = function () {
  photoBlob = null;
  $("preview").classList.add("hidden");
  $("problem").value = "";
  $("diagnose-btn").disabled = true;
  document.querySelectorAll(".sample-btn").forEach((x) => x.classList.remove("selected"));
  $("fix-result").classList.add("hidden");
  $("fix-home").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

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
  $("repairer-status").innerHTML = `<div class="notice">Getting your location…</div>`;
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

async function loadRepairers(q) {
  repairersLoadedOnce = true;
  $("repairer-status").innerHTML = `<div class="notice">Looking for repairers… the map database can be slow, give it a moment.</div>`;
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
    if (!res.ok) throw new Error(data.error || "could not load");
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

function renderRepairers(data) {
  const { repairers, overpassSlow } = data;
  if (!repairers.length) {
    $("repairer-status").innerHTML = `<div class="notice">No repairers found within 10 km yet. Know one? Add them below!</div>`;
    return;
  }
  $("repairer-status").innerHTML = overpassSlow
    ? `<div class="notice">⚠️ The public map database is slow right now — showing community-listed repairers only.</div>`
    : "";
  $("repairer-list").innerHTML = repairers.map((r) => {
    const phone = (r.phone || "").replace(/[^+\d]/g, "");
    const wa = (r.whatsapp || r.phone || "").replace(/[^+\d]/g, "").replace(/^\+/, "");
    const srcTag = r.source === "osm" ? (r.snapshot ? "OpenStreetMap (saved copy)" : "OpenStreetMap") : r.source === "demo" ? "Demo listing" : "Community listing";
    return `<div class="repairer">
      <h3>${esc(r.name)}</h3>
      <p class="meta">${esc(r.skills)}${r.area ? " · " + esc(r.area) : ""} · ${r.distanceKm} km · <span class="src-tag">${srcTag}</span></p>
      <div class="actions">
        ${phone ? `<a class="action-btn primary" href="tel:${phone}">📞 Call</a>` : ""}
        ${wa ? `<a class="action-btn" href="https://wa.me/${wa}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ""}
        <a class="action-btn" href="https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lon}" target="_blank" rel="noopener">🧭 Directions</a>
      </div>
    </div>`;
  }).join("");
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
async function loadImpact() {
  try {
    const res = await fetch("/api/impact");
    const data = await res.json();
    const v = data.verdicts || {};
    $("impact-grid").innerHTML = `
      <div class="stat"><div class="num">${data.diagnoses}</div><div class="lbl">items diagnosed</div></div>
      <div class="stat"><div class="num">${data.fixed}</div><div class="lbl">marked fixed</div></div>
      <div class="stat"><div class="num">${data.kgSaved}</div><div class="lbl">kg saved from the dump</div></div>
      <div class="stat"><div class="num">${(v.easy_fix || 0) + (v.needs_part || 0)}</div><div class="lbl">fixable at home</div></div>
      <div class="stat"><div class="num">${v.needs_pro || 0}</div><div class="lbl">sent to a pro</div></div>
      <div class="stat"><div class="num">${v.not_fixable || 0}</div><div class="lbl">safely disposed</div></div>`;
  } catch {
    $("impact-grid").innerHTML = `<div class="notice">Couldn't load impact stats right now.</div>`;
  }
}
