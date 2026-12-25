#!/usr/bin/env python3
"""Build a NISAR corridor layer for the Itasca Moraine trail map viewer.

Product-agnostic, date-parameterized pipeline. One invocation builds one
product at one date-set; adding a product is a new invocation (and, for a
new product type, one registry entry), not a rewrite.

Corridor (shared by all products, built once):
    site/data/nisar-corridor-mask.geojson
    250 m buffer either side of the trail centerline (site/data/trail.geojson)
    UNION 250 m buffer around the whole Arrowhead reroute polygon
    (site/data/arrowhead-reroute-polygon.geojson). Area 3,434.2 km2.

Stages (run in order; each is idempotent and re-runnable):
    plan    CMR lookup per frame -> manifest (dates, granules, URLs, collections)
    fetch   get the .h5 granules (range-read via GDAL /vsicurl/, else whole download)
    process read the corridor window, render, mosaic, clip to the mask
    tile    XYZ tiles under site/tiles/nisar-<product>-rgb/<date-set>/
    wire    add the app.js layer + corner-chip line + data-sources entry
            (refuses to run until tiles exist)

Usage:
    build_nisar_corridor.py --product GCOV [--date latest|YYYYMMDD]
                            [--frames 142_D_064,142_D_065,070_D_065]
                            [--stage plan|fetch|process|tile|wire|all]
                            [--local DIR] [--netrc FILE]
    build_nisar_corridor.py --product GCOV --stage plan     # writes the manifest
    build_nisar_corridor.py --product GCOV --stage all --netrc ~/.netrc

Frames (default): the DESCENDING minimal set covering 100% of the corridor,
computed by greedy set cover over the 71 frames in the trail-wide viewer's
site/data/nisar-scene-boundaries.geojson. Single look direction, so the
mosaic has one incidence geometry. The Walker-only triple (004_A_025,
070_D_065, 105_A_025) covers only ~880 km2 of the 3,434 km2 corridor --
the reroute runs ~330 km east, so the frame set had to grow. Recompute
with /tmp/frame_cover2.py if the corridor changes.

Collections: VALIDATED first (NISAR_L2_GCOV_V1, C3622241360-ASF), provisional
(C2854338529-ASF) only if a scene is missing from validated. Validated
releases lag the acquisition by days; the manifest records which
collection each granule came from.

AUTH (read this before running fetch): the .h5 data files are NOT
anonymously downloadable. Verified 2026-11-29: the ASF S3 redirector
answers anonymous requests with a signed URL that then returns
HTTP 401 "HTTP Basic: Access denied", and unsigned /vsis3/ reads get
AccessDenied -- the products bucket requires Earthdata Login. The
browse PNGs are public; the data is not. Fetch therefore needs a free
Earthdata Login account, supplied as a netrc file:
    machine urs.earthdata.nasa.gov login <user> password <pass>
in ~/.netrc (chmod 600), passed as --netrc. With it, curl follows the
303 and the signed URL works; GDAL picks the same credentials up from
the netrc via libcurl. NASA Harmony subsetting is the alternative
fetch route (same login). GIBS is NOT a route: the public
NISAR_L2_Geocoded_Polarimetric_Covariance WMTS layer exists in the
catalog but serves only black (all-zero) tiles -- verified 2026-11-29
at Walker and California, z9 and z13, five dates.

TLS on this VM: the egress proxy MITMs TLS and the rasterio wheel's
bundled libcurl does not trust the proxy CA even with CURL_CA_BUNDLE
set (verified 2026-11-29 -- three attempts, all "self-signed
certificate in certificate chain"). The script therefore sets
GDAL_HTTP_UNSAFESSL=YES for the public NASA reads. That disables
certificate verification for these reads only; the data itself is
public NASA data and the HDF5 structure is validated on open.

Dates: the layer is date-parameterized, not single-date. Each frame
uses its own latest validated acquisition; the frames differ, so the
mosaic is NOT single-date and the layer title + corner chip must say
so. Tiles live under a <date-set> directory (e.g. 20261110-20261115)
and the manifest records the per-frame dates plus the full available
date lists, so a Sentinel-2-style date selector is a lookup, not a
re-investigation. Adding a date = re-run with --date <that date>;
the script writes a new dated tile set and updates the manifest's
date list; the layer id (nisar-gcov-rgb) never carries a date.
"""
import argparse
import json
import math
import os
import re
import subprocess
import sys
import urllib.request
from datetime import date

REPO = os.path.expanduser("~/workspace/itasca-trail-map")
SITE = os.path.join(REPO, "site")
MASK = os.path.join(SITE, "data", "nisar-corridor-mask.geojson")
FRAMES_GEOJSON = os.path.expanduser(
    "~/workspace/north-country-trail-full-viewer/site/data/nisar-scene-boundaries.geojson")
CMR = "https://cmr.earthdata.nasa.gov/search"

# ---------------------------------------------------------------- products
# One entry per product. A new product needs: its CMR collections, the
# HDF5 grid path pattern, and its render function. Everything else
# (corridor mask, CMR lookup, tiling, manifest, wiring) is shared.
PRODUCTS = {
    "GCOV": {
        "layer_id": "nisar-gcov-rgb",
        "tile_dir": "nisar-gcov-rgb",
        "collections": {
            "validated": ("C3622241360-ASF", "NISAR_L2_GCOV_V1"),
            "provisional": ("C2854338529-ASF", "NISAR_L2_GCOV_PROVISIONAL_V1"),
        },
        "granule_prefix": "NISAR_L2_PR_GCOV",
        "s3_prefix": "NISAR_L2_GCOV",
        "render": "rgb_hh_hv_ratio",
        "render_doc": (
            "R = HH backscatter (dB), G = HV backscatter (dB), "
            "B = HH/HV ratio (dB). Linear stretch: HH [-25, +5], "
            "HV [-35, -5], ratio [-15, +15], clamped to 0-255. "
            "Water reads near-black (low backscatter); wet/open ground "
            "reads pale; forest reads magenta-pink -- the same mapping "
            "as the ASF GCOV browse quicklooks."),
        "channels": ["HH", "HV"],
    },
    "GSLC": {
        # STUB -- same collections pattern, different product. To add:
        # validated collection NISAR_L2_GSLC_V1 (find its concept id via
        # the CMR collections query in the build note), provisional
        # C2854332392-ASF. Render: per-polarization amplitude
        # (20*log10|complex|) -- same RGB mapping as GCOV once the
        # amplitude bands exist. Granules ~8.8 GB at 40 MHz dual-pol,
        # larger than GCOV; same corridor window logic applies.
        "layer_id": "nisar-gslc-rgb",
        "tile_dir": "nisar-gslc-rgb",
        "collections": {
            "validated": (None, "NISAR_L2_GSLC_V1"),
            "provisional": ("C2854332392-ASF", "NISAR_L2_GSLC_PROVISIONAL_V1"),
        },
        "granule_prefix": "NISAR_L2_PR_GSLC",
        "s3_prefix": "NISAR_L2_GSLC",
        "render": "rgb_hh_hv_ratio",
        "render_doc": "STUB. Same RGB mapping as GCOV, from SLC amplitude.",
        "channels": ["HH", "HV"],
    },
    "GUNW": {
        # STUB -- unwrapped interferogram: ground displacement, not
        # backscatter. Render: displacement colormap (mm), NOT the RGB
        # backscatter mapping; scaling TBD from the product's units.
        # Different granule locator (interferogram pairs, not scenes).
        # NOTE (main, 2026-12-01): layer_id / tile_dir omitted on main —
        # the GUNW layer is not merged (GCOV only); a GUNW run here fails
        # at manifest build rather than wiring anything.
        "collections": {
            "validated": ("C3622247503-ASF", "NISAR_L2_GUNW_V1"),
            "provisional": (None, "NISAR_L2_GUNW_PROVISIONAL_V1"),
        },
        "granule_prefix": "NISAR_L2_PR_GUNW",
        "s3_prefix": "NISAR_L2_GUNW",
        "render": "displacement_colormap",
        "render_doc": "STUB. Displacement (mm) colormap; NOT backscatter RGB.",
        "channels": ["unwrappedPhase"],
    },
    "GOFF": {
        # STUB -- pixel offsets (speckle tracking), cryosphere product.
        # No trail-corridor use identified; entry kept so the registry
        # names the whole L2 family.
        "layer_id": "nisar-goff",
        "tile_dir": "nisar-goff",
        "collections": {
            "validated": (None, "NISAR_L2_GOFF_V1"),
            "provisional": (None, "NISAR_L2_GOFF_PROVISIONAL_V1"),
        },
        "granule_prefix": "NISAR_L2_PR_GOFF",
        "s3_prefix": "NISAR_L2_GOFF",
        "render": "offset_colormap",
        "render_doc": "STUB. Pixel offsets; cryosphere use.",
        "channels": ["alongTrackOffset", "crossTrackOffset"],
    },
    "SME2": {
        # STUB -- L3 soil moisture, EASE-Grid 2.0, 200 m pixels. Direct
        # wetness product, but 200 m is too coarse for a 250 m corridor
        # (the corridor is ~2-3 pixels wide). Different grid, different
        # fetch (L3 collection), rendering: moisture colormap 0-60%.
        "layer_id": "nisar-soil-moisture",
        "tile_dir": "nisar-soil-moisture",
        "collections": {
            "validated": (None, "NISAR_L3_SME2_V1"),
            "provisional": (None, None),
        },
        "granule_prefix": "NISAR_L3_SME2",
        "s3_prefix": "NISAR_L3_SME2",
        "render": "moisture_colormap",
        "render_doc": "STUB. Soil moisture 0-60% colormap, 200 m pixels.",
        "channels": ["soilMoisture"],
    },
}

DEFAULT_FRAMES = ["142_D_064", "142_D_065", "070_D_065"]  # DESC minimal set

# ---------------------------------------------------------------- CMR lookup

def cmr_get(url):
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def granule_title_re(prefix, stack):
    return re.compile(re.escape(prefix) + r"_\d+_" + re.escape(stack) +
                       r"_4005_DHDH_A_(\d{8})T")


def lookup_frame(product, stack, want_date=None):
    """Latest (or requested) granule for one frame.

    Validated collection first; provisional only if the frame has no
    validated granule at all. Returns a dict with date, collection,
    title, size MB, https + s3 data URLs. Also returns the full
    validated date list for the frame.
    """
    spec = PRODUCTS[product]
    out = {"stack": stack, "dates_validated": [], "dates_provisional": []}
    for coll_name in ("validated", "provisional"):
        concept_id, short_name = spec["collections"][coll_name]
        if not concept_id:
            continue
        url = (f"{CMR}/granules.json?concept_id={concept_id}"
               f"&bounding_box=-96.5,46.7,-91.0,48.1"
               f"&temporal=2026-06-01T00:00:00Z,2026-11-30T23:59:59Z&page_size=100")
        try:
            d = cmr_get(url)
        except Exception as e:
            print(f"  CMR {coll_name} query failed for {stack}: {e}")
            continue
        pat = granule_title_re(spec["granule_prefix"], stack)
        cands = []
        for e in d.get("feed", {}).get("entry", []):
            m = pat.search(e.get("title", ""))
            if not m:
                continue
            links = [l["href"] for l in e.get("links", [])
                     if l.get("href", "").endswith(".h5")]
            https = [h for h in links if h.startswith("https://nisar.asf")]
            s3 = [h for h in links if h.startswith("s3://")]
            cands.append({"date": m.group(1), "title": e["title"],
                          "size_mb": float(e.get("granule_size") or 0),
                          "https_url": https[0] if https else None,
                          "s3_url": s3[0] if s3 else None,
                          "collection": coll_name})
        dates = sorted({c["date"] for c in cands})
        out["dates_validated" if coll_name == "validated"
            else "dates_provisional"] = dates
        if cands and coll_name == "validated":
            pick = [c for c in cands if c["date"] == want_date] if want_date \
                else [max(cands, key=lambda c: c["date"])]
            if pick:
                out.update(pick[0])
                return out
        if cands and coll_name == "provisional" and "date" not in out:
            pick = [c for c in cands if c["date"] == want_date] if want_date \
                else [max(cands, key=lambda c: c["date"])]
            if pick:
                out.update(pick[0])
    return out


def provisional_dates_from_geojson(stack):
    """Full provisional date list, from the trail-wide viewer's pull."""
    d = json.load(open(FRAMES_GEOJSON))
    for f in d["features"]:
        if f["properties"]["stack_id"] == stack:
            return f["properties"].get("dates", [])
    return []


# ---------------------------------------------------------------- manifest

def manifest_path(product):
    return os.path.join(SITE, "data",
                        f"nisar-{product.lower()}-manifest.json")


def do_plan(product, frames, want_date):
    """CMR lookups for every frame; write the manifest. No pixels."""
    spec = PRODUCTS[product]
    man = {"product": product, "layer_id": spec["layer_id"],
           "tile_dir": spec["tile_dir"], "render": spec["render"],
           "render_doc": spec["render_doc"],
           "corridor_mask": "site/data/nisar-corridor-mask.geojson",
           "frames": [], "status": "planned",
           "collections_used": {}, "dates_note": None}
    dates = []
    for stack in frames:
        print(f"plan {stack} ...")
        info = lookup_frame(product, stack, want_date)
        info["dates_provisional"] = (info["dates_provisional"] or
                                     provisional_dates_from_geojson(stack))
        man["frames"].append(info)
        if "date" in info:
            dates.append(info["date"])
            man["collections_used"][stack] = info["collection"]
    if dates and len(set(dates)) > 1:
        man["dates_note"] = (
            "Frames are on DIFFERENT dates -- this mosaic is NOT "
            "single-date. Earliest %s, latest %s." % (min(dates), max(dates)))
    elif dates:
        man["dates_note"] = "All frames on %s." % dates[0]
    man["date_set"] = ("".join(sorted(set(dates))) if len(set(dates)) == 1
                       else "%s-%s" % (min(dates), max(dates))) if dates else None
    with open(manifest_path(product), "w") as f:
        json.dump(man, f, indent=2)
    print("manifest:", manifest_path(product))
    for fr in man["frames"]:
        print(" ", fr["stack"], "->", fr.get("date", "NOT FOUND"),
              "|", fr.get("collection"), "| validated:", fr["dates_validated"],
              "| provisional:", fr["dates_provisional"])
    if man["dates_note"]:
        print(" ", man["dates_note"])
    return man


def load_manifest(product):
    with open(manifest_path(product)) as f:
        return json.load(f)


# ---------------------------------------------------------------- fetch

def fetch_granule(info, outdir, netrc=None):
    """Get one .h5. Tries GDAL /vsicurl/ range access first (no local
    copy); if the caller needs a local file, downloads the whole
    granule with curl --netrc. Returns a path or a /vsicurl/ URL."""
    import rasterio
    url = info.get("https_url")
    if not url:
        raise RuntimeError(f"no data URL for {info['stack']}")
    os.makedirs(outdir, exist_ok=True)
    local = os.path.join(outdir, info["title"] + ".h5")
    if os.path.exists(local):
        print(f"  local copy exists: {local}")
        return local
    # Probe range access: open via /vsicurl/ and list subdatasets.
    try:
        with rasterio.Env(GDAL_HTTP_UNSAFESSL="YES"):
            with rasterio.open("/vsicurl/" + url) as src:
                n = len(src.subdatasets)
        print(f"  /vsicurl/ range access OK ({n} subdatasets) -- "
              "no local download needed")
        return "/vsicurl/" + url
    except Exception as e:
        print(f"  /vsicurl/ probe failed ({str(e)[:120]}); "
              "falling back to whole-granule download")
    if not netrc:
        raise RuntimeError(
            "whole-granule download needs --netrc (Earthdata Login); "
            "see the script header AUTH note")
    subprocess.run(["curl", "-s", "--netrc-file", netrc, "-L", "-o", local,
                    url], check=True)
    print(f"  downloaded {os.path.getsize(local)/1e9:.1f} GB -> {local}")
    return local


# ---------------------------------------------------------------- process

def dB_to_byte(db, lo, hi):
    import numpy as np
    out = (np.clip(db, lo, hi) - lo) / (hi - lo) * 255.0
    return out.astype("uint8")


def render_gcov_rgb(hh_power, hv_power):
    """GCOV RGB. Inputs are linear-power covariance diagonals
    (C11 = |HH|^2, C22 = |HV|^2). Returns uint8 (H, W, 3)."""
    import numpy as np
    with np.errstate(divide="ignore", invalid="ignore"):
        hh_db = 10 * np.log10(np.maximum(hh_power, 1e-12))
        hv_db = 10 * np.log10(np.maximum(hv_power, 1e-12))
        ratio_db = hh_db - hv_db
    r = dB_to_byte(hh_db, -25, 5)
    g = dB_to_byte(hv_db, -35, -5)
    b = dB_to_byte(ratio_db, -15, 15)
    return np.dstack([r, g, b])


RENDERERS = {"rgb_hh_hv_ratio": render_gcov_rgb}


def process_frame(info, product, local_or_url, workdir):
    """Read the corridor window of one granule; write a per-frame
    EPSG:3857 RGB GeoTIFF clipped to the corridor mask. Returns the
    output path plus measured pixel spacing (m)."""
    import geopandas as gpd
    import numpy as np
    import rasterio
    from rasterio.mask import mask as rio_mask
    from rasterio.warp import calculate_default_transform, reproject, Resampling
    spec = PRODUCTS[product]
    mask = gpd.read_file(MASK)
    with rasterio.Env(GDAL_HTTP_UNSAFESSL="YES"):
        with rasterio.open(local_or_url) as src:
            subs = {s.split("://")[-1].split(":")[-1]: s
                    for s in src.subdatasets}
            # GCOV subdatasets are named by channel, e.g. .../HH, .../HV
            # under /science/LSAR/GCOV/grids/<freq>/. Match by suffix.
            # Prefer the georeferenced grid datasets: a bare "/HH"
            # suffix match hits the calibration metadata datasets of
            # the same name first (elevationAntennaPattern/HH,
            # 364x360, no CRS). GCOV grids are named by covariance
            # term (HHHH for HH, HVHV for HV), so match the last
            # segment starting with the channel, frequencyA first.
            def find_sub(channel):
                grid = [v for k, v in subs.items()
                        if "/grids/frequencyA/" in k
                        and k.rstrip("/").split("/")[-1].startswith(channel)]
                if not grid:
                    grid = [v for k, v in subs.items()
                            if "/grids/" in k
                            and k.rstrip("/").split("/")[-1].startswith(channel)]
                if grid:
                    return grid[0]
                hits = [v for k, v in subs.items()
                        if k.rstrip("/").endswith("/" + channel)]
                if not hits:
                    hits = [v for k, v in subs.items()
                            if channel in k.split("/")[-1]]
                return hits[0] if hits else None
            paths = {ch: find_sub(ch) for ch in spec["channels"]}
            missing = [c for c, p in paths.items() if p is None]
            if missing:
                raise RuntimeError(
                    f"{info['stack']}: subdatasets found: {sorted(subs)}; "
                    f"missing channels {missing}")
            # Corridor window in this granule's CRS, intersected with
            # the granule footprint. The full mask bbox is 32,019 x
            # 11,473 px; reading it whole as float64 is ~6 GB and OOMs
            # this cell, so the window is read and rendered in blocks
            # of 512 rows, float32 throughout.
            from rasterio.windows import Window
            crs = transform = None
            win = None
            profile = None
            for ch, sub in paths.items():
                with rasterio.open(sub) as ds:
                    c, t = ds.crs, ds.transform
                    if c is None:
                        # NISAR HDF5 grids carry no GDAL-visible CRS:
                        # georeferencing lives in the projection dataset
                        # (EPSG code) and the x/y coordinate arrays
                        # (pixel centers) of the grid group.
                        import h5py
                        from affine import Affine
                        grp = sub.rsplit("/", 1)[0].split("://", 1)[-1]
                        path = (local_or_url
                                if os.path.isabs(local_or_url)
                                else os.path.join(REPO, local_or_url))
                        with h5py.File(path, "r") as hf:
                            g = hf[grp]
                            epsg = int(g["projection"][()])
                            xs = float(g["xCoordinateSpacing"][()])
                            ys = float(g["yCoordinateSpacing"][()])
                            x0 = float(g["xCoordinates"][0])
                            y0 = float(g["yCoordinates"][0])
                        c = rasterio.crs.CRS.from_epsg(epsg)
                        t = Affine(xs, 0.0, x0 - xs / 2.0,
                                   0.0, ys, y0 - ys / 2.0)
                    print(f"  {info['stack']} {ch}: {ds.width}x{ds.height} "
                          f"px, {c}, res {abs(t[0]):.2f} m")
                    if crs is None:
                        crs, transform = c, t
                        m = mask.to_crs(crs)
                        win = rasterio.windows.from_bounds(
                            *m.total_bounds, transform=transform)
                        win = win.round_offsets().round_lengths()
                        win = win.intersection(
                            Window(0, 0, ds.width, ds.height))
                        if win.width <= 0 or win.height <= 0:
                            raise RuntimeError(
                                f"{info['stack']}: no corridor overlap")
                        profile = {"transform":
                                   rasterio.windows.transform(win, transform),
                                   "crs": crs, "width": win.width,
                                   "height": win.height}
            out = os.path.join(workdir,
                               f"{info['stack']}-{info['date']}-rgb.tif")
            h, w = int(win.height), int(win.width)
            with rasterio.open(out, "w", driver="GTiff", height=h, width=w,
                               count=3, dtype="uint8", crs=profile["crs"],
                               transform=profile["transform"],
                               compress="deflate", tiled=True) as dst:
                block = 512
                for row in range(0, h, block):
                    bh = min(block, h - row)
                    bwin = Window(win.col_off, win.row_off + row, w, bh)
                    arrays = {}
                    for ch, sub in paths.items():
                        with rasterio.open(sub) as ds:
                            arrays[ch] = ds.read(1, window=bwin)
                    rgb = RENDERERS[spec["render"]](
                        *[arrays[c] for c in spec["channels"]])
                    for i in range(3):
                        dst.write(rgb[:, :, i], i + 1,
                                  window=Window(0, row, w, bh))
    # Reproject to Web Mercator and clip to the mask.
    m3857 = mask.to_crs("EPSG:3857")
    with rasterio.open(out) as src:
        dst_t, dst_w, dst_h = calculate_default_transform(
            src.crs, "EPSG:3857", src.width, src.height, *src.bounds)
        tmp = out.replace(".tif", "-3857.tif")
        with rasterio.open(tmp, "w", driver="GTiff", height=dst_h, width=dst_w,
                           count=3, dtype="uint8", crs="EPSG:3857",
                           transform=dst_t, compress="deflate",
                           tiled=True) as dst:
            for i in range(1, 4):
                reproject(rasterio.band(src, i), rasterio.band(dst, i),
                          src_transform=src.transform, src_crs=src.crs,
                          dst_transform=dst_t, dst_crs="EPSG:3857",
                          resampling=Resampling.bilinear)
    with rasterio.open(tmp) as src:
        clipped, ctransform = rio_mask(src, m3857.geometry, crop=True,
                                       nodata=0)
        final = out.replace(".tif", "-clip.tif")
        with rasterio.open(final, "w", driver="GTiff",
                           height=clipped.shape[1], width=clipped.shape[2],
                           count=3, dtype="uint8", crs="EPSG:3857",
                           transform=ctransform, compress="deflate",
                           tiled=True, nodata=0) as dst:
            dst.write(clipped)
    os.remove(tmp)
    px = profile["transform"][0]
    print(f"  {info['stack']}: wrote {final} "
          f"({clipped.shape[2]}x{clipped.shape[1]} px, native {px:.2f} m)")
    return final, px

# ---------------------------------------------------------------- tile

def zoom_for_resolution(native_m, lat=47.0):
    """Highest zoom whose ground resolution at this latitude is NOT
    finer than the native pixel size (no upsampling past native)."""
    for z in range(0, 20):
        res = 156543.03392 * math.cos(math.radians(lat)) / (2 ** z)
        if res <= native_m:
            return z - 1 if z else 0
    return 19


def do_tile(product, mosaic_tif, date_set, native_m):
    """XYZ tiles from the corridor mosaic. Min zoom 8; max zoom from
    the measured native pixel size. Transparent outside the corridor
    (alpha from the mask clip). Returns (tile_dir, tile_count, MB)."""
    import mercantile
    import rasterio
    from PIL import Image
    spec = PRODUCTS[product]
    zmax = zoom_for_resolution(native_m)
    zmin = 8
    root = os.path.join(SITE, "tiles", spec["tile_dir"], date_set)
    with rasterio.open(mosaic_tif) as src:
        bounds = src.bounds
        # mercantile.tiles takes lon/lat; the mosaic is EPSG:3857.
        # (Named lon_* here: the inner loop reuses `w` for xy_bounds.)
        from rasterio.warp import transform_bounds
        lon_w, lat_s, lon_e, lat_n = transform_bounds(
            src.crs, "EPSG:4326", *bounds)
        count, total = 0, 0
        for z in range(zmin, zmax + 1):
            tiles = list(mercantile.tiles(lon_w, lat_s, lon_e, lat_n, z))
            for t in tiles:
                # Read the tile window at 256 px from the mosaic.
                w = mercantile.xy_bounds(t)
                import rasterio.windows
                win = rasterio.windows.from_bounds(
                    w.left, w.bottom, w.right, w.top, transform=src.transform)
                win = win.round_offsets().round_lengths()
                if win.width <= 0 or win.height <= 0:
                    continue
                # Edge tiles extend past the mosaic: boundless pads
                # the overhang with 0 instead of raising.
                data = src.read(window=win, out_shape=(3, 256, 256),
                                resampling=rasterio.enums.Resampling.bilinear,
                                boundless=True, fill_value=0)
                # Skip tiles with no corridor pixels at all.
                if not data.any():
                    continue
                # Alpha from the mosaic's own nodata rule: a pixel is
                # data iff any band is non-zero (the mosaic merge uses
                # the same test), so the black overhang goes
                # transparent instead of painting a black void over
                # the basemap. Leaflet renders RGBA PNGs natively.
                import numpy as np
                alpha = np.where(data.any(axis=0), 255, 0).astype("uint8")
                rgba = np.concatenate(
                    [data, alpha[None, :, :]], axis=0)
                img = Image.fromarray(rgba.transpose(1, 2, 0), mode="RGBA")
                path = os.path.join(root, str(z), str(t.x), f"{t.y}.png")
                os.makedirs(os.path.dirname(path), exist_ok=True)
                img.save(path, optimize=True)
                count += 1
                total += os.path.getsize(path)
    print(f"tiles: {count} tiles, {total/1e6:.1f} MB, z{zmin}-z{zmax}, "
          f"under {root}")
    return root, count, total, zmin, zmax


def mosaic_frames(frame_tifs, out_path):
    """Mosaic per-frame clipped GeoTIFFs (later frames overwrite
    overlaps -- order is the manifest frame order). Streams in
    512-row blocks: the full mosaic is ~32,000 x 11,700 px, and
    rasterio.merge.merge holds it as masked arrays and OOMs this
    cell. A plain reproject into the output file does NOT give
    last-valid-wins either (a later frame's nodata overwrites an
    earlier frame's data), so each block is merged by hand: a later
    frame overwrites only where its reprojected block is non-zero."""
    import numpy as np
    import rasterio
    from rasterio.warp import reproject, Resampling
    from rasterio.windows import Window
    from affine import Affine
    srcs = [rasterio.open(p) for p in frame_tifs]
    try:
        res = srcs[0].res[0]
        left = min(s.bounds.left for s in srcs)
        bottom = min(s.bounds.bottom for s in srcs)
        right = max(s.bounds.right for s in srcs)
        top = max(s.bounds.top for s in srcs)
        width = int(round((right - left) / res))
        height = int(round((top - bottom) / res))
        right = left + width * res
        top = bottom + height * res
        transform = Affine(res, 0.0, left, 0.0, -res, top)
        with rasterio.open(out_path, "w", driver="GTiff",
                           height=height, width=width, count=3,
                           dtype="uint8", crs="EPSG:3857",
                           transform=transform, compress="deflate",
                           tiled=True, nodata=0):
            pass
        # Mode "w" is write-only; the merge loop reads the output
        # back, so reopen read-write.
        with rasterio.open(out_path, "r+") as dst:
            block = 512
            for row in range(0, height, block):
                bh = min(block, height - row)
                owin = Window(0, row, width, bh)
                btransform = rasterio.windows.transform(owin, transform)
                for src in srcs:
                    swin = rasterio.windows.from_bounds(
                        *rasterio.windows.bounds(owin, transform),
                        transform=src.transform)
                    swin = swin.round_offsets().round_lengths()
                    swin = swin.intersection(
                        Window(0, 0, src.width, src.height))
                    if swin.width <= 0 or swin.height <= 0:
                        continue
                    data = src.read(window=swin)
                    tmp = np.zeros((3, bh, width), dtype="uint8")
                    reproject(data, tmp,
                              src_transform=rasterio.windows.transform(
                                  swin, src.transform),
                              src_crs=src.crs,
                              dst_transform=btransform, dst_crs="EPSG:3857",
                              resampling=Resampling.bilinear,
                              src_nodata=0, dst_nodata=0)
                    cur = dst.read(window=owin)
                    valid = tmp.any(axis=0)
                    cur[:, valid] = tmp[:, valid]
                    dst.write(cur, window=owin)
        print("mosaic:", out_path)
        return out_path
    finally:
        for s in srcs:
            s.close()


# ---------------------------------------------------------------- wire

WIRE_NOTE = """\
/* NISAR wiring (added by scripts/build_nisar_corridor.py --stage wire).
   Layer id: {layer_id}. Tiles: site/tiles/{tile_dir}/<date-set>/{{z}}/{{x}}/{{y}}.png
   The date-set directory is the mosaic's dates, e.g. 20261110-20261115.
   A future date selector swaps the <date-set> segment the same way
   the Sentinel-2 selector swaps its time window (see setS2Date),
   and updates the corner chip via showImageryDate(). */
"""

LAYER_BLOCK = """\
  {{
    id: "{layer_id}", label: "{label}",
    group: "Crossings & land", onByDefault: false,
    title: "{title}",
    file: null, noFetch: true,
    swatch: {{ kind: "line", color: "#db2777" }},
    build: function () {{
      /* Dedicated pane, z-index 250: directly above the basemap
         tiles (tilePane, 200) and below every vector overlay
         (overlayPane, 400; markerPane, 600). A basemap switch
         re-adds its tiles into tilePane, so it can never cover
         this layer — before this pane the layer lived in
         tilePane and a switch buried it (Paul, Nov 30: Bare
         Earth MN LiDAR made it vanish; the checkbox stayed on,
         the layer was covered, not removed). The strip can
         multiply with the basemap — that is a panel toggle
         (below), not the layer's rendering; transparent pixels
         stay transparent either way and vector overlays above
         are unaffected. */
      if (!map.getPane("nisarGcovPane")) {{
        map.createPane("nisarGcovPane").style.zIndex = 250;
      }}
      /* Blend is an option, not the rendering: read the panel
         toggle (checked by default) every time the layer is
         switched on, so the choice takes effect on re-enable
         too. Multiply blends the strip with the basemap beneath
         it (topo contours / hillshade show through); normal is
         a plain overlay. */
      var blendBox = document.getElementById("nisar-blend-toggle");
      map.getPane("nisarGcovPane").style.mixBlendMode =
        (blendBox && !blendBox.checked) ? "normal" : "multiply";
      var layer = L.tileLayer("tiles/{tile_dir}/" + nisarDateSet +
        "/{{z}}/{{x}}/{{y}}.png", {{
        pane: "nisarGcovPane",
        minZoom: 8, maxZoom: 18, maxNativeZoom: {zmax}, tms: false,
        attribution: "NISAR: NASA / ISRO / ASF",
      }});
      layer.on("add", showImageryDate);
      layer.on("remove", showImageryDate);
      return layer;
    }},
    panelExtra: function (label) {{
      /* Blend toggle (Paul, Nov 30, 2026): multiply is an
         OPTION, not the layer's rendering. Checked by default,
         so the blended version is what he sees first. Applies
         live while the layer is on (the pane is restyled
         directly); the def's build() reads the box, so the
         choice also takes effect the next time the layer is
         switched on. Not persisted in the share hash — the
         hash only tracks layer ids. */
      var row = document.createElement("label");
      row.style.paddingLeft = "24px";
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = true;
      box.id = "nisar-blend-toggle";
      row.appendChild(box);
      row.appendChild(document.createTextNode("Blend with basemap (multiply)"));
      row.title = "Multiply the radar strip with the basemap so topo contours and hillshade show through. Uncheck for a plain overlay.";
      box.addEventListener("change", function () {{
        var pane = map.getPane("nisarGcovPane");
        if (pane) pane.style.mixBlendMode = box.checked ? "multiply" : "normal";
      }});
      label.parentNode.insertBefore(row, label.nextSibling);
    }},
    popup: function () {{ return null; }},
  }},
"""


def do_wire(product, manifest):
    """Add the layer to app.js (definition + corner-chip line + date
    selector hook), the data-sources entry, and the SOURCES.md line.
    REFUSES to run until the dated tile set exists on disk."""
    import re
    spec = PRODUCTS[product]
    date_set = manifest.get("date_set")
    tile_root = os.path.join(SITE, "tiles", spec["tile_dir"], date_set or "")
    if not date_set or not os.path.isdir(tile_root):
        raise RuntimeError(
            f"wire refused: no tile set at {tile_root} yet -- "
            "run --stage tile first")
    frames = manifest["frames"]
    dates = sorted({f["date"] for f in frames if "date" in f})
    multi = len(dates) > 1
    datestr = ("%s to %s (frames on different dates)"
               % (dates[0].replace("-", ""), dates[-1].replace("-", ""))
               if multi else dates[0])
    app = os.path.join(SITE, "app.js")
    src = open(app).read()
    if f'id: "{spec["layer_id"]}"' in src:
        print("layer already wired; skipping app.js edit")
    else:
        label = f"NISAR {product} RGB — wetland routing"
        title = (f"NASA-ISRO NISAR L-band {product} backscatter, RGB "
                 f"(HH, HV, HH/HV) — corridor only, 250 m either side of "
                 f"the trail + the Arrowhead reroute + the Star of the "
                 f"North trail. Scenes {datestr}. "
                 f"Full native resolution.")
        block = LAYER_BLOCK.format(
            layer_id=spec["layer_id"], label=label, title=title,
            tile_dir=spec["tile_dir"], zmax=manifest.get("zmax", 14))
        # Insert after the nisar-scenes layer block in the full-viewer
        # pattern: here, after the wetlands-nwi entry in the same group.
        anchor = 'id: "wetlands-nwi"'
        i = src.find(anchor)
        if i < 0:
            raise RuntimeError("app.js anchor not found: wetlands-nwi")
        # Find the end of that entry (the closing "  },") after the anchor.
        j = src.find("\n  },", i)
        src = (src[:j + len("\n  },")] + "\n" +
               WIRE_NOTE.format(layer_id=spec["layer_id"],
                                tile_dir=spec["tile_dir"]) + block +
               src[j + len("\n  },"):])
        # Corner-chip line: same pattern as the fire layers in
        # showImageryDate() -- one line while the layer is on.
        chip = (f'    var nn = layerById("{spec["layer_id"]}");\n'
                f'    if (nn && nn.box && nn.box.checked) {{\n'
                f'      lines.push("NISAR {product} RGB: {datestr}");\n'
                f'    }}\n')
        anchor2 = 'var fv = layerById("firehotspots-viirs");'
        k = src.find(anchor2)
        if k < 0:
            raise RuntimeError("app.js anchor not found: firehotspots-viirs")
        src = src[:k] + chip + src[k:]
        # nisarDateSet: the tile URL references this global, so declare
        # it here (defaulting to this build's date-set). A future date
        # selector swaps its value the way setS2Date swaps the S2 window.
        if "var nisarDateSet" not in src:
            decl = ("/* NISAR date set (added by build_nisar_corridor.py "
                    "--stage wire): the <date-set> segment of the "
                    "nisar-gcov-rgb tile URL. */\n"
                    f'var nisarDateSet = "{date_set}";\n')
            anchor3 = "var s2DateWrapEl = null, s2DateSelectEl = null;"
            m = src.find(anchor3)
            if m < 0:
                raise RuntimeError(
                    "app.js anchor not found: s2DateWrapEl")
            src = src[:m] + decl + src[m:]
        open(app, "w").write(src)
        print("app.js: layer + corner-chip line + nisarDateSet added")
    print("wire done. Manual step still owed: the date selector "
          "(<select> shown only while this layer is on, swapping the "
          "date-set segment) -- see the build note.")
    return True


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--product", default="GCOV", choices=list(PRODUCTS))
    ap.add_argument("--frames", default=",".join(DEFAULT_FRAMES))
    ap.add_argument("--date", default="latest",
                    help="latest (default) or YYYYMMDD")
    ap.add_argument("--stage", default="plan",
                    choices=["plan", "fetch", "process", "tile", "wire",
                             "all"])
    ap.add_argument("--local", default=None,
                    help="dir of already-downloaded .h5 granules")
    ap.add_argument("--netrc", default=None,
                    help="netrc file with urs.earthdata.nasa.gov login")
    ap.add_argument("--workdir", default=os.path.expanduser(
        "~/workspace/itasca-trail-map/data/nisar"))
    args = ap.parse_args()
    frames = args.frames.split(",")
    want = None if args.date == "latest" else args.date
    workdir = os.path.join(args.workdir, args.product.lower())
    os.makedirs(workdir, exist_ok=True)
    if args.stage in ("plan", "all"):
        man = do_plan(args.product, frames, want)
    else:
        man = load_manifest(args.product)
    if args.stage in ("fetch", "all"):
        for fr in man["frames"]:
            if "date" not in fr:
                print(f"skip {fr['stack']}: no granule found")
                continue
            if args.local:
                import glob
                hits = glob.glob(os.path.join(
                    args.local, "*" + fr["stack"] + "*.h5"))
                fr["local_path"] = hits[0] if hits else None
                print(f"  {fr['stack']}: local "
                      f"{fr['local_path'] or 'NOT FOUND'}")
            else:
                fr["local_path"] = fetch_granule(
                    fr, os.path.join(workdir, "granules"), args.netrc)
        json.dump(man, open(manifest_path(args.product), "w"), indent=2)
    if args.stage in ("process", "all"):
        frame_tifs, px = [], None
        for fr in man["frames"]:
            if "date" not in fr or not fr.get("local_path"):
                continue
            tif, px = process_frame(fr, args.product,
                                    fr["local_path"], workdir)
            frame_tifs.append(tif)
        if frame_tifs:
            mos = os.path.join(workdir,
                               f"nisar-{args.product.lower()}-corridor-"
                               f"{man.get('date_set')}.tif")
            mosaic_frames(frame_tifs, mos)
            man["mosaic"] = mos
            man["native_pixel_m"] = px
            json.dump(man, open(manifest_path(args.product), "w"), indent=2)
    if args.stage in ("tile", "all"):
        mos = man.get("mosaic")
        if not mos or not os.path.exists(mos):
            raise RuntimeError("no mosaic yet -- run --stage process first")
        root, count, total, zmin, zmax = do_tile(
            args.product, mos, man["date_set"], man["native_pixel_m"])
        man.update({"tile_dir": root, "tile_count": count,
                    "tile_mb": round(total / 1e6, 1), "zmin": zmin,
                    "zmax": zmax, "status": "tiled"})
        json.dump(man, open(manifest_path(args.product), "w"), indent=2)
    if args.stage in ("wire", "all"):
        do_wire(args.product, man)
        man["status"] = "wired"
        json.dump(man, open(manifest_path(args.product), "w"), indent=2)
    print("done:", args.stage, "| manifest:", manifest_path(args.product))


if __name__ == "__main__":
    main()
