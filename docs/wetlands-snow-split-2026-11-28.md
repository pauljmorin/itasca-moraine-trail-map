# Wetlands + snowmobile files split for the preview — 2026-11-28

## The failure (preview only)

On the preview (`itm-compact-basemap-preview.pages.dev`) the
Wetlands (NWI) — trail routing toggle errored:

> Could not load Wetlands (NWI) — trail routing (Unexpected token
> '<', '<!DOCTYPE' ... is not valid JSON).

The live site was fine. Cause: Cloudflare's direct-upload limit is
25 MB per file. `site/data/wetlands-nwi-minnesota.geojson`
(50,468,829 B) and `site/data/motorized-snow.geojson`
(36,135,915 B) are skipped at deploy, and the preview serves the
index.html fallback for those URLs — the viewer fetches HTML and
`JSON.parse` fails. Same skip hits the book PDF (25.5 MB), but that
is a download link, not a layer — left alone.

## The split

`scripts/split_oversize_layers.py` (re-runnable; `--check`
verifies without rewriting). Plain JSON feature partition only:
features copied in file order into chunks under 19 MB target
(~20 MB max for margin). No geometry read, changed, or repaired —
the wetlands file's ~3,064 invalid geometries out of 91,479 are a
separate future job, untouched here. Each chunk is a valid
FeatureCollection carrying the original's `metadata`. The
originals stay in place (pull outputs, live-site fallback).

| file | features | chunks |
|---|---|---|
| `wetlands-nwi-minnesota.geojson` (50,468,829 B) | 91,479 | `-1`: 39,992 feats, 19,860,188 B; `-2`: 40,039 feats, 19,860,066 B; `-3`: 11,448 feats, 6,167,596 B |
| `motorized-snow.geojson` (36,135,915 B) | 276 | `-1`: 179 feats, 19,800,438 B; `-2`: 97 feats, 14,574,916 B |

Verification (independent re-check, not just the script's own):
concatenated chunk features are identical objects to the
originals' feature lists (`merged == orig['features']` True for
both files), metadata preserved in every chunk, every chunk parses
as GeoJSON and is under 25 MB.

## The wiring

`site/app.js`, `ensureLayer`: a def with `files: [...]` loads all
of them with `Promise.all` and merges the features into one
FeatureCollection before `build` — one layer entry each, same
styling and behavior. The two defs (`snow`, `wetlands-nwi`) now
carry `files:` instead of `file:`. No other code reads `def.file`
for these defs (the only other reader is the `emptyUntilData`
probe, which neither def uses).

Also in the same `ensureLayer` change: a fetch that returns HTML
instead of JSON (the preview's fallback for a missing or oversize
asset) now throws "not available on this preview — try the live
site", so the toggle shows that plain message instead of the raw
parse error. Applies to every file-backed layer, not just these
two.

## Preview verification (done Nov 28, 2026)

- Deploy: `scripts/deploy-preview.py`, deployment
  `bba652ae-1007-46eb-9ec3-63d4480942e3`, stage success. 6 assets
  uploaded (app.js + the 5 chunks); 3 skipped as before (the two
  original single files + the book PDF).
- Preview `app.js` md5 `8d09e5f8488d94b5cc0e04385458ba77` = local
  `site/app.js`.
- Each chunk on the preview: HTTP 200, `application/geo+json`,
  md5 identical to local, parses as GeoJSON:
  - `wetlands-nwi-minnesota-1.geojson` 39,992 feats,
    `e092a97b5528e01a3fd8f062aa718151`
  - `wetlands-nwi-minnesota-2.geojson` 40,039 feats,
    `671b6924c8bc0b55503e85c4fe776c09`
  - `wetlands-nwi-minnesota-3.geojson` 11,448 feats,
    `7d3a7489585292d9aae2d0b1e90a5530`
  - `motorized-snow-1.geojson` 179 feats,
    `241de56427151925f87178ada4af1db4`
  - `motorized-snow-2.geojson` 97 feats,
    `89c24ad0d06cef53f2e0b3af19727829`
- Merged totals fetched from the preview: wetlands 91,479,
  snow 276 — exact.
- The old single-file URLs still return the index.html fallback
  (HTTP 200, text/html) — expected; the viewer no longer fetches
  them.
- NOT verified: a live browser click on the two toggles. The
  fetch path is fully verified (new app.js on the preview, every
  chunk real JSON with matching md5s and exact merged totals),
  but the in-browser draw + the guard message path still want a
  click-check by whoever has a browser.
