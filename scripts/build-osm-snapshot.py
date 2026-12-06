import osmium, json, math, re, sys, os, subprocess

CITIES = {
  "nigeria": [("Lagos",6.5244,3.3792,25),("Abuja",9.0765,7.3986,20),("Port Harcourt",4.8156,7.0498,15),("Benin City",6.335,5.6037,15),("Auchi",7.0667,6.2667,10)],
  "kenya": [("Nairobi",-1.2864,36.8172,20)],
  "greater-london": [("London",51.5074,-0.1278,20)],
  "new-york": [("New York",40.7128,-74.0060,20)],
}
SHOP = re.compile(r"^(mobile_phone|electronics|computer|shoe_repair|bicycle)$")
CRAFT = re.compile(r"^(electronics_repair|shoemaker|tailor)$")

def hav(a,b,c,d):
    R=6371; dl=math.radians(c-a); dn=math.radians(d-b)
    x=math.sin(dl/2)**2+math.cos(math.radians(a))*math.cos(math.radians(c))*math.sin(dn/2)**2
    return 2*R*math.asin(math.sqrt(x))

def match(tags):
    return SHOP.match(tags.get("shop","")) or CRAFT.match(tags.get("craft","")) or ("repair" in tags)

def rec(tags, lat, lon):
    return {"name": tags.get("name") or tags.get("brand") or "Repair shop",
            "skills": tags.get("craft") or tags.get("shop") or tags.get("repair") or "repair",
            "phone": tags.get("phone") or tags.get("contact:phone") or "",
            "website": tags.get("website") or tags.get("contact:website") or "",
            "lat": round(lat,6), "lon": round(lon,6), "source": "osm"}

def city_of(cities, lat, lon):
    for name,clat,clon,r in cities:
        if hav(clat,clon,lat,lon) <= r: return name
    return None

class P1(osmium.SimpleHandler):
    def __init__(s, cities):
        super().__init__(); s.c=cities; s.out=[]; s.ways={}
    def node(s,n):
        if not n.tags or not match(n.tags): return
        if not n.location.valid(): return
        city=city_of(s.c,n.location.lat,n.location.lon)
        if city:
            r=rec(dict(n.tags),n.location.lat,n.location.lon); r["city"]=city; s.out.append(r)
    def way(s,w):
        if w.tags and match(w.tags):
            s.ways[w.id]=(dict(w.tags),[nd.ref for nd in w.nodes])

class P2(osmium.SimpleHandler):
    def __init__(s, need):
        super().__init__(); s.need=need; s.loc={}
    def node(s,n):
        if n.id in s.need and n.location.valid(): s.loc[n.id]=(n.location.lat,n.location.lon)

def run(region, path):
    cities=CITIES[region]
    p=P1(cities); p.apply_file(path)
    need=set(); [need.update(refs) for _,refs in p.ways.values()]
    q=P2(need); q.apply_file(path)
    for tags,refs in p.ways.values():
        pts=[q.loc[r] for r in refs if r in q.loc]
        if not pts: continue
        lat=sum(a for a,_ in pts)/len(pts); lon=sum(b for _,b in pts)/len(pts)
        city=city_of(cities,lat,lon)
        if city:
            r=rec(tags,lat,lon); r["city"]=city; p.out.append(r)
    return p.out

if __name__=="__main__":
    urls={"nigeria":"africa/nigeria","kenya":"africa/kenya","greater-london":"europe/united-kingdom/england/greater-london","new-york":"north-america/us/new-york"}
    allrec=[]
    for region,u in urls.items():
        path=f"/tmp/{region}.pbf"
        if not os.path.exists(path):
            subprocess.run(["curl","-sL","-o",path,f"https://download.geofabrik.de/{u}-latest.osm.pbf"],check=True)
        out=run(region,path); print(region,len(out),flush=True); allrec+=out
        os.remove(path)
    json.dump({"source":"OpenStreetMap contributors (ODbL), Geofabrik extract 2026-12-05","repairers":allrec},open("data/osm-snapshot.json","w"),ensure_ascii=False)
    print("total",len(allrec))
