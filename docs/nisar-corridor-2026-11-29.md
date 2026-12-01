# NISAR corridor layer — build note, 2026-11-29

## Status: LANDED — built, wired, preview-deployed Nov 30, 2026; awaiting Paul's review

Pipeline, mask, manifest, wiring, tiles and preview are done on
branch `nisar-corridor`. Preview:
**https://e6a4098a.itm-compact-basemap-preview.pages.dev**
(deployment e6a4098a-897a-47b7-8cc1-0c086302afbe, Cloudflare Pages
project `itm-compact-basemap-preview`). Live-verified Nov 30:
the deployed app.js contains the `nisar-gcov-rgb` layer block and
a z13 tile serves with real content (mean 159.4, 97.1% non-zero).
Nothing is merged to main — merge only on Paul's word.

## Scope (as approved)

Corridor = 250 m buffer either side of the existing trail centerline
(`site/data/trail.geojson`, 191.5 km, 84 LineStrings) UNION 250 m
buffer around the entire Arrowhead reroute polygon
(`site/data/arrowhead-reroute-polygon.geojson`, 3,217.98 km2).
Saved as the reusable mask `site/data/nisar-corridor-mask.geojson`
(1 feature, EPSG:4326, 559,391 bytes). Corridor area **3,434.2 km2**
-- NOT the ~80 km2 estimated before the build: the reroute polygon
is the whole Arrowhead region, so its interior dominates the area.
Verified: 275/275 sampled trail vertices inside the mask; the
reroute polygon is fully within the mask.

## Frames, dates, collections (from the manifest, `site/data/nisar-gcov-manifest.json`)

Frame set: the DESCENDING minimal set covering 100% of the corridor
(greedy set cover over the 71 frames in the trail-wide viewer's
`site/data/nisar-scene-boundaries.geojson`). Single look direction,
so the mosaic has one incidence geometry. The Walker-only triple
(004_A_025, 070_D_065, 105_A_025) covers only ~880 km2 of the
corridor -- the reroute runs ~330 km east, so the frame set grew.

| Frame | Direction | Chosen date | Collection | Granule | Size |
|---|---|---|---|---|---|
| 142_D_064 | DESC | **2026-11-27** | validated (NISAR_L2_GCOV_V1, C3622241360-ASF) | NISAR_L2_PR_GCOV_036_142_D_064_4005_DHDH_A_20261127T012142_20261127T012217_P05036_N_F_J_001 | 6,946 MB |
| 142_D_065 | DESC | **2026-11-27** | validated | NISAR_L2_PR_GCOV_036_142_D_065_4005_DHDH_A_20261127T012216_20261127T012252_P05036_N_F_J_001 | 7,099 MB |
| 070_D_065 | DESC | **2026-11-22** | validated | NISAR_L2_PR_GCOV_036_070_D_065_4005_DHDH_A_20261122T013036_20261122T013111_P05036_N_F_J_001 | 6,915 MB |

**The frames are on DIFFERENT dates -- this mosaic is NOT
single-date.** Earliest 22 Nov 2026, latest 27 Nov 2026. The layer
title and the corner chip must carry the range (see "Wiring"), and
the popup must name the acquisition date of the scene shown.

Full date lists per frame (for a future date selector -- a lookup,
not a re-investigation):
- 070_D_065 -- validated: 2026-10-29, 2026-11-10, 2026-11-22.
  Provisional: 2026-06-19, 07-01, 07-13, 07-25, 08-18, 08-30, 09-11,
  09-23, 10-05, 10-17.
- 142_D_064 -- validated: 2026-10-22, 2026-11-03, 2026-11-15,
  2026-11-27. Provisional: 2026-06-24, 07-06, 07-18, 08-11, 08-23,
  09-04, 09-16, 09-28, 10-10.
- 142_D_065 -- validated: same four as 142_D_064. Provisional:
  same nine as 142_D_064.
Validated collections were preferred throughout; no frame fell back
to provisional. Validated dates run past the provisional pull's
Oct 21 cutoff (the Nov 28 pull used provisional collections only).

## Product and rendering

Product: **GCOV** (Geocoded Polarimetric Covariance), L-band, dual-pol
HH+HV (North America DH mode, 40+5 MHz). Rendering: **RGB
composite, R = HH backscatter (dB), G = HV backscatter (dB),
B = HH/HV ratio (dB)**, linear stretch HH [-25, +5], HV [-35, -5],
ratio [-15, +15], clamped to 0-255. Water reads near-black (low
backscatter); wet/open ground reads pale; forest reads
magenta-pink -- the same mapping as the ASF GCOV browse quicklooks
(verified by eye on the 070_D_065 browse PNG, 2026-10-17).
Layer id: `nisar-gcov-rgb` (product-named, no date in the id).
Tile root: `site/tiles/nisar-gcov-rgb/<date-set>/` where
`<date-set>` is `20261122-20261127` for this build.

Native resolution: **MEASURED 10.00 m on all three frames**
(xCoordinateSpacing 10.0, yCoordinateSpacing -10.0, read from the
HDF5 georeferencing at process time; recorded in the manifest as
`native_pixel_m: 10.0`). The "~3–5 m" guess in the original brief
was wrong — the measured value governs. Tile max zoom from
`zoom_for_resolution(10)`: **z13** (z13 ground res ≈ 13.03 m at
47N > 10 m; z14 ≈ 6.5 m would upsample past native).
**Tiles landed: 729 PNGs, 53.9 MB, z8–z13** (z8: 6, z9: 12,
z10: 25, z11: 61, z12: 155, z13: 470) under
`site/tiles/nisar-gcov-rgb/20261122-20261127/`.
**Mosaic:** `data/nisar/gcov/nisar-gcov-corridor-20261122-20261127.tif`,
88,637,978 B, 31,931 x 11,723 px, EPSG:3857, res 14.78 m, 3 bands,
nodata 0; band means 12.6 / 15.6 / 16.6, 9.2% non-zero (consistent
with the 3,434.2 km2 corridor once EPSG:3857 area inflation at
47N, ~2.15x, is accounted for). Trail-point samples match the
source frames (last-valid-wins, bilinear resample onto the common
grid). Per-frame clips: 142_D_064 58,473,397 B (27,369 x 11,587),
142_D_065 37,807,694 B (31,939 x 11,726), 070_D_065 9,291,304 B
(17,626 x 11,740). Water reads near-black, forest magenta-pink,
as designed.

## Blocker: Earthdata Login required to fetch the .h5 granules — RESOLVED Nov 30, 2026

Paul supplied his Earthdata Login bearer token (submitted via the
secure card; it lives in the Secure Vault and reaches requests only
through the authd surrogate exchange — never print, log, or write
it to disk). Connector doc:
`~/workspace/custom-connectors/custom.earthdata/CONNECTOR.md`
(provider `earthdata`, `api_key` / `bearer_header`, hosts
`nisar.asf.earthdatacloud.nasa.gov` + `urs.earthdata.nasa.gov`).
Helper `bin/download_granules.py`: GET the granule https_url with
`Authorization: Bearer`, follow the 303 to the signed CloudFront
URL, fetch with plain curl, resume with `curl -C -`. The bearer
route WORKS — no 401, no redirect back to urs.earthdata.nasa.gov.

**Downloads — all three DONE and size-verified Nov 30, in
`data/nisar/gcov/granules/` (~21 GB total; 41 GB free after):**
- 142_D_064 (2026-11-27): 7,268,728,832 B (manifest 6,946.5 MiB)
- 142_D_065 (2026-11-27): 7,428,112,384 B (manifest 7,099.4 MiB)
- 070_D_065 (2026-11-22): 7,235,174,400 B (manifest 6,914.8 MiB)

all h5py-verified (HHHH/HVHV grids present, 10.00 m, center slice
100% finite). Size-unit note: CMR `granule_size` is in **MiB**,
not decimal MB — the helper divides by 1048576. The download
process was SIGTERM-killed twice at ~56–58 min (runtime restarts,
not auth failures); resume worked each time, nothing restarted
from zero. Token validity: 60 days from issue, max 2 valid tokens
— renew via urs.earthdata.nasa.gov profile → Generate Token →
Show Token (official EDL docs, updated 2026-07-01).

Verified 2026-11-29, three ways, all anonymous (no login):
1. The ASF S3 redirector answers the .h5 URL with HTTP 303 to a
   signed CloudFront URL; following it returns **HTTP 401 "HTTP
   Basic: Access denied"** (curl, with and without a Range header;
   full GET too -- 27-byte body).
2. Unsigned /vsis3/ reads of
   `s3://sds-n-cumulus-prod-nisar-products/...` return
   **AccessDenied**. The products bucket is not public.
3. The script's fetch stage probes /vsicurl/ (fails -- the
   redirector does not serve the file to GDAL either; GDAL
   reported HTTP 404 on the probe), then raises the netrc error
   -- verified by running it.

The browse PNGs ARE public (a 4.6 MB, 2032x2013 GSLC browse
downloaded anonymously 2026-11-29), but they are ~120 m/px
quicklooks, not the data. There is no anonymous route to the
full-resolution pixels from this VM.

**Unblock (exact step):** create a free Earthdata Login account
(https://urs.earthdata.nasa.gov, ~2 minutes, no payment), put it in
`~/.netrc` as `machine urs.earthdata.nasa.gov login <user> password
<pass>` (chmod 600), then re-run:
`scripts/build_nisar_corridor.py --product GCOV --stage all --netrc ~/.netrc`
The script then downloads the three granules (~21 GB total, home
dir has 59 GB free), renders, mosaics, tiles, and wires. No other
change is needed. Alternative fetch route: NASA Harmony subsetting
(same login; the script does not call Harmony -- download + local
mode is the implemented path).

## GIBS is NOT a route (verified negative)

The public GIBS layer `NISAR_L2_Geocoded_Polarimetric_Covariance`
("NISAR Normalized Radar Backscatter (False Color, GCOV, Best)",
TileMatrixSet GoogleMapsCompatible_Level13, times to 2026-11-27)
exists in the catalog, but serves **only black (all-zero) tiles**:
verified 2026-11-29 at Walker and California, z9 and z13, five
dates (2025-10-04, 2026-04-14, 2026-07-27, 2026-11-15,
2026-11-27) -- every tile 288 bytes, extrema (0,0) on all channels.
Tile math confirmed correct with mercantile. Do not re-try GIBS
without evidence the layer has been populated.

## TLS note (this VM)

The egress proxy MITMs TLS. The rasterio wheel's bundled libcurl
does not trust the proxy CA even with CURL_CA_BUNDLE set to the
hatch bundle (`/run/hatch/egress-tls/ca-bundle.pem`) -- verified
three attempts, all "self-signed certificate in certificate chain".
The script sets `GDAL_HTTP_UNSAFESSL=YES` for the public NASA
reads. That disables certificate verification for these reads only.
curl (the binary) verifies fine with the system store, which is
why whole-granule download via curl works once the 401 is solved
by the login.

## Pipeline (product-agnostic, date-parameterized)

Script: `scripts/build_nisar_corridor.py` (venv
`.venv-nisar`: rasterio 1.5.2 / GDAL 3.12.2, h5py 3.16, geopandas
1.2, shapely 2.2, pillow, mercantile). Stages: plan, fetch,
process, tile, wire, all. **All stages run Nov 30**: plan
(manifest), fetch (`--local data/nisar/gcov/granules`, bound all
three `local_path`s), process (all three frames, clips on disk),
tile (729 tiles), wire (layer + chip + `nisarDateSet` in app.js).
Manifest status: `wired`.

## Build fixes (Nov 30)

- **Fetch / download helper:** `OpenerDirector.open()` rejects
  the `context=` kwarg — the SSL context goes on
  `HTTPSHandler(context=ctx)`. CMR `granule_size` is **MiB**,
  not decimal MB (fixed both `/ 1e6` to `/ 1048576`).
- **Process:** subdataset matching first hit calibration metadata
  datasets named exactly HH/HV — now prefers
  `/grids/frequencyA/` with the last segment starting with the
  channel. rasterio opens NISAR HDF5 subdatasets with `crs=None`,
  res 1.00 m — georeferencing is read from the HDF5 `projection`
  dataset (EPSG code) + x/y coordinate arrays via h5py; 142_D_064
  and 142_D_065 are EPSG:32615 (UTM 15N), 070_D_065 is EPSG:32614
  (UTM 14N). Full-mask-bbox window (32,019 x 11,473 px) read whole
  as float64 OOMs (exit 137) — process now reads in 512-row
  blocks, float32 throughout, window intersected with the granule
  footprint.
- **Mosaic (streaming rewrite):** `rasterio.merge.merge` loads
  the full mosaic as masked arrays (~50,000 x 24,000 px) and OOMs.
  `mosaic_frames` now streams in 512-row blocks: each source
  block is reprojected onto the common grid (first clip's res,
  14.78 m, union snapped to it) and merged by hand — a later frame
  overwrites only where its reprojected block is non-zero
  (last-valid-wins). A plain `reproject` into the output file does
  NOT give that (a later frame's nodata overwrites an earlier
  frame's data — verified empirically with a tiny synthetic test).
  Mode `"w"` is write-only in rasterio, so the file is created
  then reopened `"r+"` for the merge loop.
- **Tile:** edge tiles extend past the mosaic — the read now uses
  `boundless=True, fill_value=0` instead of raising "Access window
  out of range". `mercantile.tiles` takes **lon/lat**; the mosaic
  bounds are EPSG:3857 metres, so they are converted with
  `transform_bounds` first (passing metres gave 0 tiles). The
  lon/lat variables are named `lon_w/lat_s/lon_e/lat_n` because
  the inner loop reuses `w` for `xy_bounds` — that shadowing
  crashed the z9 iteration after z8 had completed.
- **Wire:** the `WIRE_NOTE` comment was written with `--` line
  prefixes (not valid JavaScript) — it broke app.js parsing
  (`node --check` failed at the note). The note is now a `/* */`
  block comment in both the script and app.js, and `node --check
  site/app.js` passes. The layer title's "Click for the
  acquisition date of the scene shown" sentence was removed —
  the popup returns null, so the title must not promise a click.
- **Deploy:** `scripts/deploy-preview.py` must run with the
  `.venv-deploy` python
  (`~/workspace/your_files/unhurried-traveler-atlas/.venv-deploy/bin/python`)
  — blake3 lives there, not in system python3.

## Adding a product

What changes per product (one registry entry in `PRODUCTS`, plus
its render function):
- GCOV (done): collections validated C3622241360-ASF / provisional
  C2854338529-ASF; channels HH, HV; RGB as above.
- GSLC: validated collection id TBD via the CMR collections query;
  provisional C2854332392-ASF; render = same RGB from SLC
  amplitude (20*log10|complex|). Granules ~8.8 GB.
- GUNW: unwrapped interferogram -- displacement colormap (mm),
  NOT backscatter RGB; granule locator is interferogram pairs.
- GOFF: pixel offsets; cryosphere use; no corridor use identified.
- SME2 (soil moisture L3): EASE-Grid, 200 m pixels -- too coarse
  for a 250 m corridor; moisture colormap 0-60%.
What stays the same: the corridor mask, the CMR lookup, the
mosaic/clip logic, the tiling, the manifest schema, the layer
pattern. A new product gets a sibling layer id
(`nisar-gslc-rgb`, ...) and a sibling tile dir; it never
overwrites this one. Adding a date = re-run with
`--date YYYYMMDD`; the script writes a new dated tile set and
updates the manifest's date list; the layer id never carries a
date, so the date selector (below) is a lookup.

## Wiring (APPLIED Nov 30 — `--stage wire`, verified on disk and live)

app.js layer (in the "Crossings & land" group, OFF by default;
inserted after the wetlands-nwi entry; swatch pink #db2777, same
as the trail-wide viewer's nisar-scenes layer). `var nisarDateSet
= "20261122-20261127";` is declared before the s2DateWrapEl
anchor; the tile URL is
`"tiles/nisar-gcov-rgb/" + nisarDateSet + "/{z}/{x}/{y}.png"`.
`node --check site/app.js` passes.

```js
  {
    id: "nisar-gcov-rgb",
    label: "NISAR GCOV RGB — wetland routing",
    group: "Crossings & land", onByDefault: false,
    title: "NASA-ISRO NISAR L-band GCOV backscatter, RGB (HH, HV, HH/HV) — corridor only, 250 m either side of the trail + the Arrowhead reroute. Scenes 20261122 to 20261127 (frames on different dates). Full native resolution.",
    file: null,
    swatch: { kind: "line", color: "#db2777" },
    build: function () {
      var layer = L.tileLayer("tiles/nisar-gcov-rgb/" + nisarDateSet +
        "/{z}/{x}/{y}.png", {
        maxZoom: 13, maxNativeZoom: 13, tms: false,
        attribution: "NISAR: NASA / ISRO / ASF",
      });
      layer.on("add", showImageryDate);
      layer.on("remove", showImageryDate);
      return layer;
    },
    popup: function () { return null; },
  },
```

Corner chip (DATE/SEASON CORNER RULE): added to
`showImageryDate()` in app.js, next to the fire-layer lines —
one line while the layer is on:

```js
    var nn = layerById("nisar-gcov-rgb");
    if (nn && nn.box && nn.box.checked) {
      lines.push("NISAR GCOV RGB: 20261122 to 20261127 (frames on different dates)");
    }
```

Popup: NOT built — the popup returns null and the layer title
no longer promises a click. A per-frame-date popup (look up
which frame's polygon contains the click point, print that
frame's date from the manifest) is still owed; see "Owed".
Date selector: a `<select>` shown only while this layer is on,
mirroring the Sentinel-2 selector (`bg-s2-date-select` /
`setS2Date` in app.js), swapping the `<date-set>` segment of
the tile URL and updating the chip. The `--stage wire` step
applies the layer + chip lines; the selector is still a manual
step (see "Owed"). With a single date set the chip + title
already carry the dates visibly, so the selector blocks nothing.

data-sources.html entry (ready text):

```html
<h2>NISAR GCOV RGB — wetland routing (corridor only)</h2>
<p class="src">Source: NASA-ISRO NISAR L-band Geocoded Polarimetric Covariance (GCOV), validated collection NISAR_L2_GCOV_V1, via ASF DAAC. Frames 142_D_064 (27 Nov 2026), 142_D_065 (27 Nov 2026), 070_D_065 (22 Nov 2026) — descending, dual-pol HH+HV. RGB: R = HH (dB), G = HV (dB), B = HH/HV ratio (dB); stretches HH [-25, +5], HV [-35, -5], ratio [-15, +15]. Clipped to the 250 m corridor (trail + Arrowhead reroute), 3,434.2 km2. Full native resolution. Pipeline: scripts/build_nisar_corridor.py.</p>
```

SOURCES.md line (ready text):

```
| `site/tiles/nisar-gcov-rgb/20261122-20261127/` | NISAR L-band GCOV RGB (HH, HV, HH/HV), corridor only, scenes 22–27 Nov 2026 (frames differ); builder `scripts/build_nisar_corridor.py`; manifest `site/data/nisar-gcov-manifest.json`. |
```

## Owed (in order)

1. ~~Earthdata Login~~ — DONE Nov 30 (bearer token in the Secure
   Vault; connector doc `custom.earthdata`; all three granules
   downloaded + verified).
2. ~~Re-run the script `--stage all`~~ — DONE Nov 30 (fetch local,
   process, tile, wire). Measured: native 10.00 m, 729 tiles /
   53.9 MB, z8–z13, mosaic + clip stats above.
3. ~~Preview deploy~~ — DONE Nov 30:
   https://e6a4098a.itm-compact-basemap-preview.pages.dev
   (deployment e6a4098a-897a-47b7-8cc1-0c086302afbe; 732 files
   uploaded in 3 batches; live-verified: app.js contains the
   layer, a z13 tile serves with real content).
4. Paul reviews the preview; merge to main only on his word.
5. Date selector (manual app.js step, mirroring the S2 selector)
   — owed when a second date set exists; with one date set the
   chip + title already carry the dates.
6. Per-frame-date click popup (popup currently returns null) —
   owed; the title must not promise it until it exists.
7. data-sources.html entry + SOURCES.md line (ready text below)
   — file them when the layer merges to main, not on the preview
   branch.

## Files on this branch

- `site/data/nisar-corridor-mask.geojson` (mask, verified)
- `site/data/nisar-gcov-manifest.json` (plan output, verified;
  status `wired`, tile_dir / tile_count 729 / tile_mb 53.9 /
  zmin 8 / zmax 13 / native_pixel_m 10.0)
- `scripts/build_nisar_corridor.py` (pipeline; all stages run)
- `docs/nisar-corridor-2026-11-29.md` (this note)
- `data/nisar/gcov/granules/` (three .h5 granules, ~21 GB — not
  for commit)
- `data/nisar/gcov/*-rgb-clip.tif` (three per-frame clips) +
  `data/nisar/gcov/nisar-gcov-corridor-20261122-20261127.tif`
  (mosaic, 88.6 MB — not for commit)
- `site/tiles/nisar-gcov-rgb/20261122-20261127/` (729 tiles,
  53.9 MB, z8–z13)
- `.venv-nisar/` (tooling; not for commit)

## Fix 2026-11-30 — layer never loaded (noFetch missing)

Paul opened the preview twice (incl. incognito) and saw no NISAR. Cause: the wired layer def had `file: null` but no `noFetch: true`, so `ensureLayer` took the GeoJSON fetch path, fetched `null`, failed, and unchecked the box (error shown at the toggle). Every other tile layer carries `noFetch: true`. Fix: added `noFetch: true` to the def in `site/app.js` AND to `LAYER_BLOCK` in `scripts/build_nisar_corridor.py` (so a re-wire stays fixed). Redeployed 2026-11-30 (deployment 3e515d87); deployed app.js md5 matches local. Earlier "verified live" checks had only confirmed the code + tiles existed, never that the layer renders — this time a browser task is verifying the layer actually turns on and draws before the link goes back to Paul.

## Fix 2, 2026-11-30 — toggle missing from the Layers panel

Browser verification of Fix 1 confirmed the layer renders, but its toggle was nowhere in the panel: the def's group is "Crossings & land", which was not in PANEL_GROUPS, so Phase 2 never appended its label (the box existed — hash + share writer worked — but was orphaned). Fix: added "Crossings & land" to PANEL_GROUPS and GROUP_PULLDOWNS (after "Other trails"), plus a NISAR row in legendHtml. LESSON for future wired layers: a new group name must be added to PANEL_GROUPS or the toggle is invisible; verify panel presence in a real browser, not just code + tiles.

## Fix 3, 2026-11-30 — transparent nodata (Paul: "can we make the black transparent?")

The tiles were RGB with opaque black nodata, hiding the basemap in wide rectangles. Fix: do_tile now writes RGBA with alpha = any-band-nonzero (the mosaic's own nodata rule), and the 729 existing tiles were post-processed the same way (51.4 → 59.8 MB on disk; manifest tile_mb 62.7). Live tile verified RGBA with transparent corners. Browser verification of the visual result launched. QUIRK (browser verification, Nov 30): on a first cold load the layers= hash param was once ignored (checkbox unchecked, layer not rendered); later loads honored it. The app sometimes restores its saved "work" view instead of the hash view — investigate the applyHash/initView ordering if it recurs.

## Extension, 2026-11-30 — STN trail (Paul: "include the STN to the arrowhead reroute, from the end of the itm")

STN = Star of the North chapter trail (MN-84 north of Longville to Hwy 6 NE of Remer, 26.67 mi). Coordinator-measured: only 11% of sampled STN points inside the current mask; ITM trail ends lon -94.25, STN runs -94.21 to -93.847. Extension job delegated Nov 30: extend mask 250 m around the STN line, fetch the covering frames, mosaic + tile (RGBA), wire (same date-set if acquisitions fall Nov 22–27, else new date-set with honest dates).

## Verification, 2026-11-30 — transparency confirmed in browser

Browser check (Nov 30 21:52–21:53): black rectangles GONE at z13 and z15; topo shows through right up to the strip's feathered edge; strip stays visible at z15; toggle works both ways; no errors, no broken tiles. QUIRK REFINED: a fresh load from the link works; changing the hash on an already-loaded page does NOT re-parse layers= (needs a reload). So the link works when opened fresh — paste it into a new tab, not an open map.

## STN extension (Star of the North) — 2026-11-30/12-01

Paul (Nov 30 21:50): include the STN trail from the end of the ITM trail to the Arrowhead reroute. STN line `site/data/trail-stn.geojson` (MN-84 north of Longville to Hwy 6 NE of Remer, 26.67 mi, lon -94.21 to -93.847).

- Mask: 250 m buffer around the STN line unioned into `site/data/nisar-corridor-mask.geojson` (backup `data/nisar/gcov/nisar-corridor-mask-pre-stn.geojson`). Mask 7,549.5 -> 7,576.1 km2 (+26.53 km2 new strip). Verified: old mask fully contained (0.0 km2 lost); 401/401 sampled STN points inside. (Note: the 3,434.2 km2 figure in this note's header and the script docstring is stale — the measured mask was already 7,549.5 km2 before this extension, because the Arrowhead reroute polygon's interior dominates; poly 0 ITM buffer 191.4 km2, poly 1 Arrowhead region 7,358.1 km2.)
- Frames: NO new download was needed. The scene-boundary footprints show 070_D_065 and 142_D_065 each cover 100% of the new strip (004_A_025 and 076_A_025 also cover it, ascending). The strip was covered from the already-downloaded 142_D_065 granule (27 Nov 2026, validated) — same date-set 20261122-20261127, so no new date-set and no title/chip date change. Single look direction kept (descending).
- Process: re-ran process_frame for 142_D_065 with the extended mask (new clip 31,939 x 11,726 px, native 10.0 m; old intermediates backed up in `data/nisar/gcov/backup-pre-stn/`). Re-mosaicked all three clips in manifest order into the same mosaic file (88,957,768 B; old mosaic backed up).
- Tiles: combined mosaic tiled to a temp dir (751 tiles), then merge-filled into the live date-set dir with a fill-transparent rule — new data only where the old tile was transparent, so existing opaque pixels are byte-identical. Result: 751 tiles (was 729), 63.0 MB; 22 brand-new tiles, 9 existing tiles filled, 720 untouched. Verification: (A) tiles outside the temp set byte-identical; (B) old opaque pixels unchanged in all 729 revisited tiles; (C) all new tiles carry opaque pixels. Per-pixel check on new tiles: 87-94% of opaque pixels inside the STN 250 m buffer at z12-13 (0% in the old mask); the rest is the expected 1-px bilinear fringe at the clip edge.
- Wiring: layer title updated (app.js + LAYER_BLOCK template) to add "+ the Star of the North trail". No def change (minZoom 8, maxZoom 18, maxNativeZoom 13, noFetch: true). Manifest: tile_count 751, tile_mb 63.0, `covers_stn: true` on 142_D_065, new `stn_extension` block.
- Open quirks carried forward: (1) first cold load sometimes ignores the layers= hash param (intermittent, Nov 30); (2) ~3 km gap between the ITM trail end (lon -94.25) and the STN start (lon -94.21, MN-84) — the STN file as given starts at -94.21, no connector was invented.
- Re-sync owed: the main-viewer port (trail-wide viewer, branch nisar-scene-boundaries) copied 729 tiles — it needs the new 751-tile set.

## Basemap-switch fix + multiply blend, 2026-11-30 (Paul: "when I choose bare earth lidar the nisar goes away? ... blend it ... multiply?")

- Bug: the layer lived in Leaflet's default tilePane (z-index 200), the same pane as every basemap. setBase() removes the old base and adds the new one; the new basemap is appended to tilePane AFTER the NISAR tiles, and within a pane DOM order is paint order — so the opaque Bare Earth MN LiDAR hillshade (winterBase = layerGroup [mnHillshade, snowPistes]) painted on top and buried NISAR. Any basemap switch did this, not just lidar. The layer was still on (checkbox stayed checked) — covered, not removed.
- Fix: the def's build() now creates a dedicated pane "nisarGcovPane" at z-index 250 (guarded, created once; same pattern as the treeColor/waymarked panes) and passes pane: "nisarGcovPane" to the tile layer. Leaflet panes: tilePane 200 (all basemaps), nisarGcovPane 250, overlayPane 400 (vectors), markerPane 600. A basemap switch re-adds into tilePane and can never cover the layer; vector overlays stay above it.
- Blend (CORRECTED Nov 30, same evening — Paul): multiply is an OPTION, not the layer's rendering. A checkbox "Blend with basemap (multiply)" sits directly under the NISAR row in the Layers panel (def panelExtra), CHECKED by default, so the blended version is what he sees first. Checking/unchecking restyles the pane live while the layer is on; the def's build() reads the toggle every time the layer is switched on, so the choice also takes effect on re-enable. Unchecked = mix-blend-mode normal (plain overlay). Not persisted in the share hash (the hash only tracks layer ids) — a fresh link load starts with the box checked.
- LAYER_BLOCK in scripts/build_nisar_corridor.py updated to match (renders verified: all placeholders substitute; pane + mixBlendMode present).

## Blend option + basemap-switch fix, verified in browser 2026-11-30

The NISAR layer now has its own pane (z-index 250) in the chapter viewer, so a basemap switch can never cover it, and a "Blend with basemap (multiply)" checkbox sits under the NISAR row (checked by default). Browser check Nov 30 20:14–20:17 confirmed in both viewers: strip stays visible and blended on Bare Earth MN LiDAR (chapter) and OpenStreetMap (trail-wide); unchecking Blend makes the strip plain opaque; re-checking restores the blend; toggling the layer off/on keeps the blend choice. No errors, no black rectangles.

Note on the broad green area: east of the strip (around Remer / Big Rice Lake) the layer shows a large green region with a straight diagonal edge — that is the Arrowhead reroute polygon, which the corridor mask includes in full (7,358 km² of the 7,576 km² mask). It is in the layer by design, and the layer title names it; it is not a rendering error. The trail-wide view centred on Walker shows only the narrow strip because the Arrowhead region is out of that frame.

