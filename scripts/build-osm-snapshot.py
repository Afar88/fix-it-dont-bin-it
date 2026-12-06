#!/usr/bin/env python3
"""Build data/osm-snapshot.json: real OpenStreetMap repair shops for a broad city list.

The server falls back to this file when every live Overpass mirror is down, picking the
nearest snapshot city (within ~50 km) to the searched point. No shop has to register.

Usage:
  python3 scripts/build-osm-snapshot.py            # fetch every city not yet cached, then write
  python3 scripts/build-osm-snapshot.py Lagos Paris  # (re)fetch only these cities, then write
Per-city raw results are cached in /tmp/osm-snap/ so the run can be resumed in chunks.
Data © OpenStreetMap contributors, ODbL.
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from datetime import date

# (name, country, lat, lon, radius_km)
CITIES = [
    ("Lagos", "Nigeria", 6.5244, 3.3792, 35), ("Abuja", "Nigeria", 9.0765, 7.3986, 15),
    ("Port Harcourt", "Nigeria", 4.8156, 7.0498, 15), ("Ibadan", "Nigeria", 7.3775, 3.9470, 15),
    ("Kano", "Nigeria", 12.0022, 8.5920, 15), ("Benin City", "Nigeria", 6.3350, 5.6037, 15),
    ("Auchi", "Nigeria", 7.0667, 6.2667, 15), ("Asaba", "Nigeria", 6.1980, 6.7300, 15),
    ("Enugu", "Nigeria", 6.4584, 7.5464, 15),
    ("London", "United Kingdom", 51.5074, -0.1278, 10), ("New York", "United States", 40.7128, -74.0060, 10),
    ("Nairobi", "Kenya", -1.2864, 36.8172, 15), ("Accra", "Ghana", 5.6037, -0.1870, 15),
    ("Johannesburg", "South Africa", -26.2041, 28.0473, 15), ("Cairo", "Egypt", 30.0444, 31.2357, 12),
    ("Mumbai", "India", 19.0760, 72.8777, 12), ("Delhi", "India", 28.6139, 77.2090, 12),
    ("Jakarta", "Indonesia", -6.2088, 106.8456, 12), ("Manila", "Philippines", 14.5995, 120.9842, 12),
    ("São Paulo", "Brazil", -23.5505, -46.6333, 12), ("Mexico City", "Mexico", 19.4326, -99.1332, 12),
    ("Bogotá", "Colombia", 4.7110, -74.0721, 12), ("Buenos Aires", "Argentina", -34.6037, -58.3816, 12),
    ("Paris", "France", 48.8566, 2.3522, 8), ("Berlin", "Germany", 52.5200, 13.4050, 10),
    ("Madrid", "Spain", 40.4168, -3.7038, 10), ("Toronto", "Canada", 43.6532, -79.3832, 12),
    ("Los Angeles", "United States", 34.0522, -118.2437, 12), ("Sydney", "Australia", -33.8688, 151.2093, 12),
    ("Tokyo", "Japan", 35.6762, 139.6503, 10), ("Istanbul", "Türkiye", 41.0082, 28.9784, 10),
    ("Dubai", "United Arab Emirates", 25.2048, 55.2708, 15), ("Karachi", "Pakistan", 24.8607, 67.0011, 12),
    ("Dhaka", "Bangladesh", 23.8103, 90.4125, 12),
]
CAP = 60
MIRRORS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
CACHE = "/tmp/osm-snap"
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "osm-snapshot.json")

# Same tags as src/repairers.js, plus generic repair shops and appliance repair.
SHOP = "mobile_phone|electronics|computer|shoe_repair|bicycle|repair|electronics_repair|appliance"
CRAFT = "electronics_repair|shoemaker|tailor|appliance_repair|watchmaker|computer_repair"


def query(lat, lon, r_km):
    r = int(r_km * 1000)
    a = f"(around:{r},{lat},{lon})"
    return f"""[out:json][timeout:90];
(
  nwr["craft"~"^({CRAFT})$"]{a};
  nwr["shop"~"^({SHOP})$"]{a};
  nwr["repair"]{a};
  nwr["service:electronics:repair"="yes"]{a};
);
out center tags;"""


def fetch(city):
    name, _c, lat, lon, r = city
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r"\W+", "_", name) + ".json")
    if os.path.exists(path) and name not in sys.argv[1:]:
        return json.load(open(path))
    body = urllib.parse.urlencode({"data": query(lat, lon, r)}).encode()
    last = None
    for m in MIRRORS * 2:
        try:
            req = urllib.request.Request(m, data=body, headers={"User-Agent": "fix-it-dont-bin-it/1.0 (https://github.com/Afar88/fix-it-dont-bin-it)"})
            txt = urllib.request.urlopen(req, timeout=110).read().decode("utf8")
            if not txt.lstrip().startswith("{"):
                raise RuntimeError("non-JSON from " + m)
            data = json.loads(txt)
            json.dump(data, open(path, "w"))
            return data
        except Exception as e:  # try next mirror (mail.ru allows ~2 concurrent queries)
            last = e
            time.sleep(3)
    raise RuntimeError(f"{name}: {last}")


def score(tags):
    """Prefer places that clearly repair things and have a real name."""
    s = 0
    craft, shop = tags.get("craft", ""), tags.get("shop", "")
    if craft or shop in ("repair", "shoe_repair", "electronics_repair") or tags.get("repair") or tags.get("service:electronics:repair") == "yes":
        s += 4
    if shop in ("mobile_phone", "electronics", "computer") and (tags.get("repair") or "repair" in tags.get("name", "").lower()):
        s += 2
    if tags.get("name"):
        s += 3
    if tags.get("phone") or tags.get("contact:phone"):
        s += 1
    return s


def rec(tags, lat, lon, city):
    out = {
        "name": tags.get("name") or tags.get("brand") or "Repair shop",
        "skills": tags.get("craft") or tags.get("shop") or tags.get("repair") or "repair",
        "lat": round(lat, 5), "lon": round(lon, 5), "city": city, "source": "osm",
    }
    phone = tags.get("phone") or tags.get("contact:phone")
    if phone:
        out["phone"] = phone
    return out


def build(city, data):
    name = city[0]
    seen, rows = set(), []
    for el in data.get("elements", []):
        t = el.get("tags") or {}
        lat = el.get("lat", (el.get("center") or {}).get("lat"))
        lon = el.get("lon", (el.get("center") or {}).get("lon"))
        if lat is None or lon is None:
            continue
        key = (t.get("name"), round(lat, 4), round(lon, 4))
        if key in seen:
            continue
        seen.add(key)
        rows.append((score(t), rec(t, lat, lon, name)))
    rows.sort(key=lambda x: -x[0])
    return [r for _, r in rows[:CAP]]


if __name__ == "__main__":
    only = set(sys.argv[1:])
    budget = float(os.environ.get("BUDGET_S", "1e9"))
    t0 = time.time()
    for c in CITIES:
        if only and c[0] not in only:
            continue
        if time.time() - t0 > budget:
            break
        try:
            d = fetch(c)
            print(c[0], len(d.get("elements", [])), flush=True)
        except Exception as e:
            print("FAIL", e, flush=True)
    cities, repairers = [], []
    for c in CITIES:
        path = os.path.join(CACHE, re.sub(r"\W+", "_", c[0]) + ".json")
        if not os.path.exists(path):
            continue
        rows = build(c, json.load(open(path)))
        if rows:
            cities.append({"name": c[0], "country": c[1], "lat": c[2], "lon": c[3]})
            repairers += rows
    json.dump({
        "source": f"OpenStreetMap contributors (ODbL), Overpass API {date.today().isoformat()}",
        "cities": cities, "repairers": repairers,
    }, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("cities", len(cities), "shops", len(repairers))
