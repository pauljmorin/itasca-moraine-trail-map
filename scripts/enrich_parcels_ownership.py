#!/usr/bin/env python3
"""Enrich parcels-ownership.geojson with complete parcel attributes
(Paul, Dec 29 2026: taxpayer of record AND owner, complete, nothing
dropped). Geometry/status/ownership_class untouched; attributes joined
by (county, parcel_id) from MnGeo compilation + Hubbard fallback.
Attributes-only pull (returnGeometry=false) over the layer bbox."""
import json, collections
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "site/data/parcels-ownership.geojson"
MNGEO = "https://enterprise.gisdata.mn.gov/aghost/rest/services/us_mn_state_mngeo/plan_parcels_open/FeatureServer/0"
HUB = "https://gis.co.hubbard.mn.us/arcgis/rest/services/OpenData/Hubbard_County_Tax_Parcels/FeatureServer/0"
FIELDS = ("county_pin,state_pin,co_name,owner_name,own_add_l1,own_add_l2,own_add_l3,own_add_l4,"
          "tax_name,tax_add_l1,tax_add_l2,tax_add_l3,tax_add_l4,ownership,useclass1,useclass2,useclass3,"
          "emv_total,emv_land,emv_bldg,total_tax,tax_year,sale_date,sale_value,abb_legal,homestead,"
          "green_acre,ctu_name,plat_name,lot,block,section,township,range,school_dst,year_built,"
          "dwell_type,fin_sq_ft,acres_poly,acres_deed")

def clean(v):
    if v is None: return None
    s = str(v).strip()
    return s or None

def join(vals, sep=", "):
    parts = [clean(v) for v in vals]
    return sep.join([x for x in parts if x]) or None

def num(v):
    return v if isinstance(v, (int, float)) and v else None

def pull_by_pins(url, fields, pins, pin_fields):
    pins=sorted(set(p for p in pins if p))
    chunks=[pins[i:i+200] for i in range(0,len(pins),200)]
    def one(chunk):
        vals=",".join("'"+p.replace("'","''")+"'" for p in chunk)
        where=" OR ".join(f"{f} IN ({vals})" for f in pin_fields)
        out=[]; offset=0
        while True:
            r=requests.post(url+"/query",data={"where":where,"outFields":fields,
                "returnGeometry":"false","resultOffset":offset,"resultRecordCount":2000,"f":"json"},timeout=120)
            r.raise_for_status(); d=r.json(); feats=d.get("features",[])
            out+=[f["attributes"] for f in feats]
            if not d.get("exceededTransferLimit") or not feats: return out
            offset+=len(feats)
    with ThreadPoolExecutor(max_workers=8) as ex:
        parts=list(ex.map(one,chunks))
    out=[x for p in parts for x in p]
    print("pulled",len(out),flush=True)
    return out

def map_mngeo(p):
    return {
        "owner": clean(p.get("owner_name")),
        "owner_address": join([p.get(k) for k in ("own_add_l1","own_add_l2","own_add_l3","own_add_l4")]),
        "taxpayer": clean(p.get("tax_name")),
        "taxpayer_address": join([p.get(k) for k in ("tax_add_l1","tax_add_l2","tax_add_l3","tax_add_l4")]),
        "ownership": clean(p.get("ownership")),
        "land_class": clean(p.get("useclass1")), "land_class2": clean(p.get("useclass2")),
        "land_class3": clean(p.get("useclass3")),
        "emv_total": num(p.get("emv_total")), "emv_land": num(p.get("emv_land")),
        "emv_bldg": num(p.get("emv_bldg")), "total_tax": num(p.get("total_tax")),
        "tax_year": num(p.get("tax_year")), "sale_date": clean(p.get("sale_date")),
        "sale_value": num(p.get("sale_value")), "legal": clean(p.get("abb_legal")),
        "homestead": clean(p.get("homestead")), "green_acres": clean(p.get("green_acre")),
        "city_township": clean(p.get("ctu_name")), "plat": clean(p.get("plat_name")),
        "lot": clean(p.get("lot")), "block": clean(p.get("block")),
        "plss": join([("S"+str(p["section"])) if p.get("section") else None,
                      ("T"+str(p["township"])) if p.get("township") else None,
                      ("R"+str(p["range"])) if p.get("range") else None], " "),
        "school_district": clean(p.get("school_dst")),
        "year_built": num(p.get("year_built")), "dwelling_type": clean(p.get("dwell_type")),
        "finished_sq_ft": num(p.get("fin_sq_ft")),
        "source_dataset": "MnGeo Parcels, Compiled from Opt-In Open Data Counties",
    }

def map_hubbard(p):
    city = join([clean(p.get("PICITY")), join([p.get("PISTATE"), p.get("PIZIPCD6") or p.get("PIZIPCD4")], " ")])
    return {
        "owner": join([p.get("PINAME1"), p.get("PINAME2")], " "),
        "owner_address": join([p.get("PIADRLN1"), p.get("PIADRLN2"), city]),
        "taxpayer": join([p.get("PINAME1"), p.get("PINAME2")], " "),
        "taxpayer_address": join([p.get("PIADRLN1"), p.get("PIADRLN2"), city]),
        "land_class": clean(p.get("Class1")), "land_class2": clean(p.get("Class2")),
        "land_class3": clean(p.get("Class3")),
        "emv_total": num(p.get("EMVTOT")), "emv_land": num(p.get("AVEVLA")),
        "emv_bldg": num(p.get("AVEVBL")), "tax_year": clean(p.get("PYPYEAR")),
        "sale_date": p.get("SALE_DATE"), "sale_value": num(p.get("SALE_PRICE")),
        "legal": clean(p.get("LGDSC")), "exemption_class": clean(p.get("EXCLS1_DSC")),
        "delinquent": clean(p.get("DELINQUENT")),
        "plss": join([("S"+p["PLSECTN"]) if p.get("PLSECTN") else None,
                      ("T"+p["PLTWNSHP"]) if p.get("PLTWNSHP") else None,
                      ("R"+p["PLRANGE"]) if p.get("PLRANGE") else None], " "),
        "source_dataset": "Hubbard County Tax Parcels (Hubbard County open data)",
    }

def main():
    d = json.load(open(GEO))
    feats = d["features"]
    print("features", len(feats))
    index = {}
    for p in pull_by_pins(MNGEO, FIELDS, [f["properties"].get("parcel_id") for f in feats if f["properties"].get("county")!="Hubbard"], ("county_pin","state_pin")):
        for pin in (clean(p.get("county_pin")), clean(p.get("state_pin"))):
            if pin: index[(clean(p.get("co_name")), pin)] = map_mngeo(p)
    print("mngeo index", len(index))
    hub = {}
    for p in pull_by_pins(HUB, "*", [f["properties"].get("parcel_id") for f in feats if f["properties"].get("county")=="Hubbard"], ("hubbgis_GIS_Parcels_PIN","DOTPIN")):
        pin = clean(p.get("hubbgis_GIS_Parcels_PIN")) or clean(p.get("DOTPIN"))
        if pin: hub[pin] = map_hubbard(p)
        if clean(p.get("DOTPIN")): hub[clean(p.get("DOTPIN"))] = map_hubbard(p)
    print("hubbard index", len(hub))
    matched = collections.Counter(); total = collections.Counter()
    for f in feats:
        pr = f["properties"]; total[pr.get("county")] += 1
        rec = hub.get(pr.get("parcel_id")) if pr.get("county") == "Hubbard" \
            else index.get((pr.get("county"), pr.get("parcel_id")))
        if rec:
            matched[pr.get("county")] += 1
            for k, v in rec.items():
                if v is not None: pr[k] = v
            if pr.get("taxpayer_address") and pr.get("taxpayer_address") == pr.get("owner_address"):
                pr["taxpayer_address"] = "Same as owner address"
    for c in sorted(total): print(c, matched[c], "/", total[c])
    print("owner null", sum(not f["properties"].get("owner") for f in feats),
          "taxpayer null", sum(not f["properties"].get("taxpayer") for f in feats))
    for f in feats:
        if f["properties"].get("parcel_id") == "88-031-3301":
            print("Mount Itasca", f["properties"])
    GEO.write_text(json.dumps(d, separators=(",", ":")))
    print("written", GEO.stat().st_size)

if __name__ == "__main__":
    main()
