# ITM drawing layers — build note (2026-11-27)

Branch: `drawing-tools` (from main `484fbe3`). Phase 1 cherry-picked from
`draw-phase1` (`d2ff28c`); Phase 2 built on top. **Nothing merged, nothing
deployed.** The owner reviews this branch before anything goes live.

Spec: `docs/drawing-layers-strategy-2026-11-25.md` (build spec).
Context only: `docs/strategy-review-itm-anthropic-2026-11-27.md` (ITM review;
its top actions — Worker token check first — are what unlocked Phase 2).

## Phase 1 — local-only drawing (already on the branch)

Leaflet-Geoman Free v2.20.6 vendored into `site/` (no CDN, no build step):
`site/leaflet-geoman.js` + `site/leaflet-geoman.css`. `site/draw.js`
(957 → 1,523 lines) wires it:

- Toolbar: Line, Polygon, Edit, Delete only. Circle / Rectangle / Marker /
  Text / Cut / Drag are off; Rotate is off too (Geoman defaults it on —
  `rotateMode: false` added during verification, see below).
- Snapping ON (`snapDistance: 20`, invisible snap helpers built from trail
  geometry), with a "Snap to trail" checkbox to turn it off.
- "Your layers" panel group, OFF by default; "My drawings (this browser)"
  toggle; per-feature name + author-initials prompt on finish (initials
  max 8 chars).
- IndexedDB persistence (`itm-draw` db, `local` key) — not localStorage.
- Export GeoJSON / GPX / KML generated in-browser from stored GeoJSON;
  polygon → GPX is a closed track with a warning at export.
- `.geojson` import (picker; drag-drop in the panel) as a temporary layer
  that can be saved into local drawings.
- 6-decimal rounding on coordinates everywhere (`round6`).

## Phase 2 — shared layers via the save service

Worker token verified LIVE 2026-11-27 (`docs/worker-token-check-2026-11-27.md`;
read path proved, no rotation needed) — same `GITHUB_TOKEN`, no new
service or secret.

### Worker (`worker/itm-save.js`, +549 lines)

New `/draw` endpoint following `/classify` line for line (same CORS,
`json()` shape, `readRepoJson`/`writeRepoJson` helpers). Ops:

- `create-layer` — writes empty `site/data/drawn/<slug>.geojson`, then
  appends `{slug, name, created, updated}` to `site/data/drawn/index.json`
  (manifest `{version:1, layers:[...]}`), with the 2-attempt sha-conflict
  retry. 409 if the slug or the file already exists.
- `add` / `update` / `delete` — per-feature, on the layer file only
  (never a whole-file rewrite from the client). Read-modify-write with
  sha-conflict retry; `update` carries `baseRev` and returns **409
  "someone else saved — reload"** on a same-feature conflict (per-feature
  `rev`, bumped by one per accepted write; stored `id` and `created` are
  kept). No delete-layer op.
- Validation is the privacy fence: properties allowlist
  `{id, name, author, layer, created, updated, source, notes, rev}` —
  anything else is rejected; `name` 1–80 chars, `author` 0–8 (initials
  only), `layer` must equal the slug, `source` must be `"drawn"`,
  `notes` ≤ 500 chars, coordinates rounded to 6 decimals, geometry
  LineString or Polygon only, 2–5,000 coordinates per feature.

### Viewer (`site/draw.js`, +608 lines; `site/app.js` untouched)

- Manifest fetched at init (`data/drawn/index.json`); 404 / failure is
  silent — local drawing works exactly as before. An empty manifest
  ships in the repo (`site/data/drawn/index.json`, `{version:1, layers:[]}`)
  so a fresh deploy has no 404.
- Each manifest entry registers a `LAYERS` def (`drawn-<slug>`, group
  "Your layers", OFF by default, magenta `#d946ef`, popup with
  name/author/dates/Edit/Delete), mirroring the app.js panel builder, so
  shared layers get a toggle, lazy loading, and a `layers=` share-hash
  token (re-applied after registration, since app.js `applyHash` runs
  before these defs exist).
- Draw-target selector ("Draw new lines into:") — "My drawings (this
  browser)" or one shared layer; a shared target whose file hasn't loaded
  refuses the draw rather than silently keeping it local.
- Save routing: add posts `{op:"add"}` after the name prompt; edits post
  `{op:"update", baseRev}` once per edit session (debounced, coalesced,
  in-flight saves queue one follow-up); delete posts `{op:"delete"}` from
  the popup button and from toolbar removal mode (feature restored to its
  group if the save fails). A failed add removes the just-drawn feature —
  an unsaved shared feature is never silently kept. 409 → "someone else
  saved — reload" + layer re-fetch.
- "Create a shared layer" UI: name → slug (lowercase, non-alphanumerics
  to `-`, max 64, `-2`/`-3`… on collision) → `POST /draw create-layer`;
  on success the def is registered and an empty group is built locally
  so the layer works at once (GitHub Pages may not serve the Worker's
  commit yet — see caveats).
- Shared popups: "Shared layer \<name\> — user-drawn, unverified" /
  "visible to everyone. Not chapter data — a hiker's sketch."

### Docs

`SOURCES.md` (+19 lines: `/draw` endpoint, per-feature ops, `baseRev`/409,
manifest/files, same fences) and `site/data-sources.html` (new shared-layers
paragraph; the old "No data leaves the browser" line now applies to local
drawings only).

## The three open questions — defaults applied (owner to veto at review)

The strategy doc's defaults were applied as instructed ("do it"); each is
the owner's to veto before merge:

1. **Shared drawn layers are visible to everyone once shared** (OFF by
   default — tick to see). The create-layer modal and the shared popup
   both say so in plain language.
2. **Snapping is ON with an off toggle** ("Snap to trail", checked by
   default).
3. **Anyone can create a named shared layer** in Phase 2 — no login, no
   approval step; the only gate is the 8-character initials cap and the
   property allowlist on the Worker.

## Fixes made during coordinator verification

- `layerToFeature` dropped the feature `id` (known Phase 1 gap — round-trip
  minted a new one, which would have broken Phase 2 update/delete).
  Fixed: `id` is now included in exported properties, minted only if
  absent; `collectionToLayers` also preserves `rev` and the owning `layer`.
- `layerToFeature` hardcoded `layer: "local"` even for shared features.
  Fixed: uses the feature's owning layer (the slug for shared features).
- `applySharedHashTokens` regex `/layers=([a-z,\-]+)/` truncated slugs
  containing digits (e.g. `drawn-loop-2`). Fixed to `/layers=([^&]+)/`.
- Geoman defaults the Rotate tool ON; the spec's toolbar is Line/Polygon/
  Edit/Delete only. Fixed with `rotateMode: false` in `addControls`.
  (Found by the headless load test; the first re-test still showed Rotate
  because the reused Chrome profile served a cached `draw.js` — a fresh
  profile confirmed the fix.)

## Verification (coordinator, before reporting)

- `node --check site/draw.js` — passes. `node --check worker/itm-save.js`
  — passes (both as `.js` and as a `.mjs` copy).
- Worker `/draw` harness (stubbed GitHub API, run by the builder and
  **re-run by the coordinator**): **29/29 PASS** — create-layer, add,
  update happy path + stale-rev 409, delete, 404s, 400s (bad slug, extra
  property, bad geometry), sha-retry with exactly 2 PUTs, unknown op 400,
  missing token 500.
- Headless load test (real Chromium via CDP, repo served on localhost;
  scripts in `~/workspace/tmp-draw-test/`): viewer loads with **0 JS
  exceptions and 0 `console.error` calls**; Geoman toolbar present with
  exactly 4 buttons (Line, Polygon, Edit, Delete); panel controls present
  (draw-target selector, "Create a shared layer", "Your layers" heading,
  "My drawings" toggle, snap toggle); `ITMDraw` exposed; `sharedDefs`
  empty (no shared layers yet — correct). Synthetic export round-trip
  (line + polygon, 7-decimal input): GeoJSON parses (2 features, ids
  present, `-94.123457` 6dp rounding), GPX parses (2 `<trk>`, polygon
  closed track, 5 `<trkpt>`, first = last), KML parses (2 Placemarks,
  Polygon + LineString). **ALL CHECKS PASSED, exit 0.**
- The 16 `log.error` lines in the load test are failed fetches of
  opentopomap tiles (`ERR_TUNNEL_CONNECTION_FAILED`) — the VM's proxy
  blocks that host. Verified pre-existing and identical on main (same
  16 errors from a clean `git archive main` copy, back-to-back, fresh
  profiles); not caused by this branch. On a normal network the tiles
  load — this is the viewer's long-standing default basemap.
- Live probe: `POST https://itm-save.pauljmorin.workers.dev/draw` →
  HTTP 404 `{"ok":false,"error":"Unknown endpoint."}` — expected: `/draw`
  is not deployed yet, and routing is intact.
- Code read-through by the coordinator (not just the builders' reports):
  Worker validation + `handleDraw` paths; site manifest/def registration,
  draw-target routing, add/update/delete wiring, 409/reload paths, and
  the `layerToFeature`/`collectionToLayers` contract (site sends
  `layer` = slug, `rev` optional on add, `baseRev` on update — all match
  what the Worker validates). No `app.js` hook was needed.

## NOT verified — needs the owner / a live deploy

- **No live `/draw` round-trip.** The Worker is not deployed (nothing goes
  live on this branch), so no real add/update/delete/create-layer has ever
  run against GitHub. The first live save after deploy is the write proof
  (the Nov 27 token check proved the read path only). Test with a SCRATCH
  layer slug and remove the scratch file afterwards; never leave test
  layers in the repo.
- **No live-browser draw/save flow.** No real mouse draw → name prompt →
  shared save → reload-and-see-it flow has been exercised; the headless
  test covered load, toolbar, panel, and exports, not interaction.
- **No live-browser share-hash token opening a shared layer**, and no
  end-to-end create-layer flow (the creating browser works at once by
  design; a *fresh* browser only sees the layer once GitHub Pages serves
  the Worker's commit — deploy lag, by design).
- Worker edges noted by the builder, unproven live: create-layer writes
  the file before the manifest (orphan-layer edge if the manifest write
  fails — fix the manifest by hand); lost-response idempotency only in
  the narrow detectable case.

## For the owner's review before merge/deploy

1. The three defaults above — veto or keep.
2. Deploy order: merge branch → deploy the Worker (wrangler) so `/draw`
   exists → first live save with a scratch slug, watch the commit land in
   `site/data/drawn/`, then delete the scratch layer file + manifest entry.
3. After deploy, a real-browser pass: draw into a shared layer, reload,
   confirm the line is there; edit the same line from two sessions and
   confirm the 409 path.
4. Follow-up (out of scope for this build): per-layer export buttons for
   shared layers; the local export buttons cover "My drawings" only.
5. Fences held: initials only, no contact details, property allowlist on
   the Worker, every drawn feature labeled user-drawn / unverified / not
   chapter data, SOURCES.md entries written, no new secrets or services,
   no contact with any living person, 6 decimal places on coordinates.

## Files changed (branch `drawing-tools`, uncommitted until review)

- `worker/itm-save.js` (+549) — `/draw` endpoint.
- `site/draw.js` (+608) — Phase 1 Geoman wiring + Phase 2 shared layers.
- `site/leaflet-geoman.js` + `site/leaflet-geoman.css` (vendored, Phase 1).
- `site/data/drawn/index.json` (new, empty manifest).
- `SOURCES.md` (+19), `site/data-sources.html` (shared-layers paragraphs).
- `docs/drawing-layers-build-2026-11-27.md` (this note).
- `site/app.js`, `site/index.html` — untouched.
