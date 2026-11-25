/* ITM Draw — Phase 1 (Nov 25, 2026): draw lines and polygons on the
   map, stored in this browser only.
   Strategy: docs/drawing-layers-strategy-2026-11-25.md §6 Phase 1.
   - Leaflet-Geoman Free 2.20.6 (vendored site/leaflet-geoman.js) for
     the toolbar: Line, Polygon, Edit, Delete only.
   - L.PM.optIn = true: Geoman's global edit/remove modes touch ONLY
     layers with pmIgnore === false — i.e. drawn features. The trail,
     parcels and every other layer are protected from accidental
     edits (they carry no pmIgnore flag, so opt-in mode skips them).
   - Snapping: Geoman's snap list is built from top-level map layers,
     and the trail lives inside LayerGroups, so out of the box it
     would never snap to the trail. While a draw is active we add
     invisible top-level polylines copying the visible trail geometry
     (snapIgnore: false, pmIgnore: true, interactive: false,
     opacity: 0) and remove them when the draw ends. The "Snap to
     trail" checkbox turns that off.
   - Persistence: IndexedDB (db "itm-draw", store "collections", key
     "local"), one FeatureCollection. Nothing leaves the browser.
   - Export: GeoJSON / GPX / KML, generated in-browser from the
     stored GeoJSON. Polygons export to GPX as closed tracks (first
     point repeated at the end) with a warning in the panel and a
     note in the GPX description.
   - Drawn colour #d946ef (bright magenta). The OHM dirt-bike layer
     already uses magenta #c51b8a, so this is a different magenta.
   - Coordinates are rounded to 6 decimals (~11 cm) on save and in
     every export — more precision is false precision for a
     hand-drawn line.
   Phase 2 (NOT built here): named shared layers via the itm-save
   Worker (/draw endpoint). No Worker calls, no GitHub writes, no
   access control in this file. */
(function () {
  "use strict";

  var DRAW_COLOR = "#d946ef";
  var DRAW_WEIGHT = 3.5;
  var DRAW_FILL_OPACITY = 0.15;
  var DB_NAME = "itm-draw";
  var DB_VERSION = 1;
  var STORE = "collections";
  var LOCAL_KEY = "local";
  var LOCAL_LAYER_ID = "drawn-local";
  /* Defs whose visible geometry is a snap target while drawing:
     the chapter trail, the statewide line, the inventoried GPS
     tracks, and the Arrowhead corridor boundary. Parcels and
     everything else are deliberately excluded — 141k parcel
     vertices would swamp the snap list. */
  var SNAP_SOURCE_IDS = ["trail", "trail-minnesota",
    "inventoried-trail", "reroute-arrowhead", "drawn-local"];
  var SNAP_MAX_VERTICES = 60000;

  var localGroup = null;      /* the LayerGroup for "My drawings" */
  var localDef = null;        /* the LAYERS def for it */
  var snapOn = true;          /* "Snap to trail" checkbox state */
  var snapHelpers = [];       /* invisible top-level snap polylines */
  var drawingActive = false;  /* a Geoman draw is in progress */
  var editingLayer = null;    /* layer currently in per-feature edit */
  var tempLayers = [];        /* imported files: {id, name, group, count} */
  var tempSeq = 0;
  var saveTimer = null;

  /* ---------- small helpers ---------- */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function xmlEsc(s) {
    return esc(s).replace(/'/g, "&apos;");
  }
  function round6(n) {
    return Math.round(n * 1e6) / 1e6;
  }
  function roundCoords(coords) {
    if (typeof coords[0] === "number") {
      return [round6(coords[0]), round6(coords[1])];
    }
    var out = [];
    for (var i = 0; i < coords.length; i++) out.push(roundCoords(coords[i]));
    return out;
  }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "draw-" + Date.now().toString(36) + "-" +
      Math.floor(Math.random() * 1e9).toString(36);
  }
  function isoDate(d) {
    return new Date(d).toISOString().slice(0, 10);
  }
  function $(id) { return document.getElementById(id); }

  /* ---------- IndexedDB ---------- */

  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbGet(key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readonly");
        var req = tx.objectStore(STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }
  function idbPut(key, value) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readwrite");
        var req = tx.objectStore(STORE).put(value, key);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  /* ---------- GeoJSON: group <-> FeatureCollection ---------- */

  function featureProps(layer) {
    return layer.drawProps || null;
  }
  function layerToFeature(layer) {
    var gj = layer.toGeoJSON();
    gj.geometry.coordinates = roundCoords(gj.geometry.coordinates);
    var p = featureProps(layer) || {};
    gj.properties = {
      name: p.name || "Untitled " +
        (gj.geometry.type === "Polygon" ? "area" : "line"),
      author: p.author || "",
      layer: "local",
      created: p.created || isoDate(Date.now()),
      updated: isoDate(Date.now()),
      source: "drawn",
      notes: p.notes || "",
    };
    return gj;
  }
  function groupToCollection(group) {
    var feats = [];
    group.eachLayer(function (l) {
      if (l instanceof L.Polyline) feats.push(layerToFeature(l));
    });
    return { type: "FeatureCollection", features: feats };
  }
  function collectionToLayers(fc) {
    var layers = [];
    (fc.features || []).forEach(function (f) {
      if (!f || !f.geometry) return;
      if (f.geometry.type !== "LineString" &&
          f.geometry.type !== "Polygon") return;
      var p = f.properties || {};
      /* Construct directly with pmIgnore: false — with optIn on,
         Geoman's init hook only attaches the pm handler when the
         layer is constructed with pmIgnore === false (setting it
         afterwards is too late). L.geoJSON(f) builds the layer
         without it, so loaded/imported features would be
         uneditable. */
      var latlngs = L.GeoJSON.coordsToLatLngs(
        f.geometry.coordinates,
        /* levelsDeep: LineString 0, Polygon 1 (the leaf call
           happens when levelsDeep hits 0 — 1/2 is off by one and
           feeds bare numbers to coordsToLatLng). */
        f.geometry.type === "Polygon" ? 1 : 0);
      var layer = f.geometry.type === "Polygon"
        ? L.polygon(latlngs, { pmIgnore: false })
        : L.polyline(latlngs, { pmIgnore: false });
      layer.setStyle(drawnStyle());
      layer.drawProps = {
        id: p.id || newId(),
        name: p.name || "",
        author: p.author || "",
        created: p.created || isoDate(Date.now()),
        updated: p.updated || p.created || isoDate(Date.now()),
        notes: p.notes || "",
      };
      bindDrawnPopup(layer);
      wireLayerEditSave(layer);
      layers.push(layer);
    });
    return layers;
  }

  function drawnStyle() {
    return {
      color: DRAW_COLOR, weight: DRAW_WEIGHT, opacity: 0.9,
      fillColor: DRAW_COLOR, fillOpacity: DRAW_FILL_OPACITY,
      lineCap: "round", lineJoin: "round",
    };
  }

  /* ---------- persistence ---------- */

  function saveAll() {
    if (!localGroup) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      var fc = groupToCollection(localGroup);
      idbPut(LOCAL_KEY, fc).then(updateCount).catch(function (e) {
        if (window.console) console.warn("ITM Draw: save failed", e);
      });
    }, 150);
  }
  function loadLocal() {
    return idbGet(LOCAL_KEY).then(function (fc) {
      if (!fc || !fc.features) return 0;
      var layers = collectionToLayers(fc);
      layers.forEach(function (l) { localGroup.addLayer(l); });
      updateCount();
      return layers.length;
    }).catch(function (e) {
      if (window.console) console.warn("ITM Draw: load failed", e);
      return 0;
    });
  }

  /* ---------- export builders (in-browser, from stored GeoJSON) ---------- */

  function downloadFile(filename, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }
  function exportGeoJSON(group, filename) {
    var fc = groupToCollection(group);
    downloadFile(filename, JSON.stringify(fc, null, 2),
      "application/geo+json");
    return fc.features.length;
  }
  function exportGPX(group, filename) {
    var fc = groupToCollection(group);
    var hasPolygon = false;
    var out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<gpx version="1.1" creator="Itasca Moraine Trail Map" ' +
      'xmlns="http://www.topografix.com/GPX/1/1">');
    out.push("  <metadata><name>" + xmlEsc(filename.replace(/\.gpx$/, "")) +
      "</name><desc>Lines and polygons drawn on the Itasca Moraine " +
      "chapter trail map. Polygons are exported as closed tracks " +
      "(first point repeated at the end), because GPX has no polygon " +
      "type.</desc></metadata>");
    fc.features.forEach(function (f) {
      var p = f.properties || {};
      var name = p.name || "Untitled";
      var desc = "Drawn by " + (p.author || "unknown") +
        (p.created ? ", " + p.created : "") +
        (p.notes ? ". " + p.notes : "");
      var coords = f.geometry.coordinates;
      var pts = [];
      if (f.geometry.type === "LineString") {
        pts = coords;
      } else if (f.geometry.type === "Polygon") {
        hasPolygon = true;
        pts = coords[0].slice();
        pts.push(coords[0][0]); /* close the track */
        desc += " [Polygon exported as a closed track.]";
      } else {
        return;
      }
      out.push("  <trk><name>" + xmlEsc(name) + "</name><desc>" +
        xmlEsc(desc) + "</desc><trkseg>");
      pts.forEach(function (c) {
        out.push('    <trkpt lat="' + round6(c[1]) + '" lon="' +
          round6(c[0]) + '"/>');
      });
      out.push("  </trkseg></trk>");
    });
    out.push("</gpx>");
    downloadFile(filename, out.join("\n"), "application/gpx+xml");
    return { count: fc.features.length, hasPolygon: hasPolygon };
  }
  function exportKML(group, filename) {
    var fc = groupToCollection(group);
    var out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<kml xmlns="http://www.opengis.net/kml/2.2"><Document>');
    out.push("<name>" + xmlEsc(filename.replace(/\.kml$/, "")) + "</name>");
    out.push("<desc>Lines and polygons drawn on the Itasca Moraine " +
      "chapter trail map. User-drawn, unverified, not chapter data." +
      "</desc>");
    /* KML colour is aabbggrr; #d946ef -> ff ef 46 d9, fill at ~15%. */
    out.push('<Style id="drawn"><LineStyle><color>ffef46d9</color>' +
      "<width>3</width></LineStyle><PolyStyle><color>26ef46d9</color>" +
      "</PolyStyle></Style>");
    fc.features.forEach(function (f) {
      var p = f.properties || {};
      var name = p.name || "Untitled";
      var desc = "Drawn by " + (p.author || "unknown") +
        (p.created ? ", " + p.created : "") +
        (p.updated && p.updated !== p.created ? ", updated " + p.updated : "") +
        (p.notes ? ". " + p.notes : "") +
        " User-drawn, unverified, not chapter data.";
      out.push("<Placemark><name>" + xmlEsc(name) + "</name>" +
        "<description>" + xmlEsc(desc) + "</description>" +
        '<styleUrl>#drawn</styleUrl>');
      var coords = f.geometry.coordinates;
      if (f.geometry.type === "LineString") {
        out.push("<LineString><coordinates>" +
          coords.map(function (c) {
            return round6(c[0]) + "," + round6(c[1]) + ",0";
          }).join(" ") + "</coordinates></LineString>");
      } else if (f.geometry.type === "Polygon") {
        out.push("<Polygon><outerBoundaryIs><LinearRing><coordinates>" +
          coords[0].map(function (c) {
            return round6(c[0]) + "," + round6(c[1]) + ",0";
          }).join(" ") + "</coordinates></LinearRing>" +
          "</outerBoundaryIs></Polygon>");
      }
      out.push("</Placemark>");
    });
    out.push("</Document></kml>");
    downloadFile(filename, out.join("\n"),
      "application/vnd.google-earth.kml+xml");
    return fc.features.length;
  }

  /* ---------- popup + edit / delete ---------- */

  function drawnPopupHtml(layer) {
    var p = featureProps(layer) || {};
    var kind = layer instanceof L.Polygon ? "Drawn area" : "Drawn line";
    var html = "<div class='pop-drawn'>" +
      "<p class='pop-kicker'>" + kind + " &mdash; user-drawn, unverified</p>" +
      "<h3 class='pop-title'>" + esc(p.name || "Untitled") + "</h3>" +
      "<table class='pop-rows'><tbody>";
    if (p.author) {
      html += "<tr><th>Drawn by</th><td>" + esc(p.author) + "</td></tr>";
    }
    if (p.created) {
      html += "<tr><th>Drawn</th><td>" + esc(p.created) + "</td></tr>";
    }
    if (p.updated && p.updated !== p.created) {
      html += "<tr><th>Updated</th><td>" + esc(p.updated) + "</td></tr>";
    }
    if (p.notes) {
      html += "<tr><th>Notes</th><td>" + esc(p.notes) + "</td></tr>";
    }
    html += "</tbody></table>" +
      "<p class='pop-note'>Not chapter data — a hiker's sketch, " +
      "stored in this browser only.</p>" +
      "<div class='pop-actions'>" +
      "<button type='button' class='draw-pop-btn' " +
      "data-draw-action='edit' data-draw-id='" + esc(p.id || "") + "'>" +
      "Edit</button> " +
      "<button type='button' class='draw-pop-btn' " +
      "data-draw-action='delete' data-draw-id='" + esc(p.id || "") + "'>" +
      "Delete</button></div></div>";
    return html;
  }
  function bindDrawnPopup(layer) {
    layer.bindPopup(function () { return drawnPopupHtml(layer); },
      { maxWidth: 340, maxHeight: Math.round(window.innerHeight * 0.7),
        autoPanPadding: [24, 24] });
  }
  function findDrawnLayer(id) {
    var found = null;
    if (localGroup) localGroup.eachLayer(function (l) {
      if (!found && featureProps(l) && featureProps(l).id === id) found = l;
    });
    if (found) return { layer: found, group: localGroup, local: true };
    for (var i = 0; i < tempLayers.length; i++) {
      var t = tempLayers[i];
      t.group.eachLayer(function (l) {
        if (!found && featureProps(l) && featureProps(l).id === id) {
          found = l;
        }
      });
      if (found) return { layer: found, group: t.group, local: false,
        temp: t };
    }
    return null;
  }
  function deleteDrawnLayer(id) {
    var hit = findDrawnLayer(id);
    if (!hit) return;
    var p = featureProps(hit.layer) || {};
    if (!window.confirm("Delete \"" + (p.name || "Untitled") + "\"?")) return;
    hit.group.removeLayer(hit.layer);
    map.closePopup();
    if (hit.local) { saveAll(); updateCount(); }
    else { updateTempCount(hit.temp); }
  }
  function startEditLayer(id) {
    var hit = findDrawnLayer(id);
    if (!hit || !hit.layer.pm) return;
    map.closePopup();
    editingLayer = hit.layer;
    hit.layer.pm.enable({ allowSelfIntersection: true });
    showEditBanner(hit.layer);
  }
  function endEditLayer() {
    if (editingLayer && editingLayer.pm) {
      try { editingLayer.pm.disable(); } catch (e) {}
    }
    editingLayer = null;
    hideEditBanner();
    saveAll();
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.classList) return;
    if (t.classList.contains("draw-pop-btn")) {
      var action = t.getAttribute("data-draw-action");
      var id = t.getAttribute("data-draw-id");
      if (action === "edit") startEditLayer(id);
      else if (action === "delete") deleteDrawnLayer(id);
    } else if (t.id === "draw-edit-done") {
      endEditLayer();
    }
  });

  /* ---------- name / author prompt on finish ---------- */

  var pendingLayer = null;
  function openNamePrompt(layer) {
    pendingLayer = layer;
    var p = featureProps(layer) || {};
    var isPoly = layer instanceof L.Polygon;
    $("draw-modal-title").textContent =
      isPoly ? "Name this area" : "Name this line";
    $("draw-modal-name").value = p.name || "";
    $("draw-modal-name").placeholder =
      isPoly ? "Untitled area" : "Untitled line";
    $("draw-modal-author").value = p.author || "";
    $("draw-modal-notes").value = p.notes || "";
    $("draw-modal").hidden = false;
    $("draw-modal-name").focus();
  }
  function closeNamePrompt(save) {
    var layer = pendingLayer;
    pendingLayer = null;
    $("draw-modal").hidden = true;
    if (!layer) return;
    if (!save) {
      /* Cancelled: drop the just-drawn feature rather than
         keeping an unnamed line the user never meant to keep. */
      if (localGroup.hasLayer(layer)) localGroup.removeLayer(layer);
      else map.removeLayer(layer);
      updateCount();
      return;
    }
    var isPoly = layer instanceof L.Polygon;
    var name = $("draw-modal-name").value.trim() ||
      (isPoly ? "Untitled area" : "Untitled line");
    var author = $("draw-modal-author").value.trim().slice(0, 8);
    var notes = $("draw-modal-notes").value.trim();
    var p = featureProps(layer) || {};
    p.name = name;
    p.author = author;
    p.notes = notes;
    p.updated = isoDate(Date.now());
    layer.drawProps = p;
    bindDrawnPopup(layer);
    saveAll();
    updateCount();
  }
  function buildModal() {
    var m = document.createElement("div");
    m.id = "draw-modal";
    m.className = "draw-modal";
    m.hidden = true;
    m.innerHTML =
      "<div class='draw-modal-card' role='dialog' aria-modal='true' " +
      "aria-labelledby='draw-modal-title'>" +
      "<h2 id='draw-modal-title'>Name this line</h2>" +
      "<label>Name <input id='draw-modal-name' type='text' " +
      "maxlength='80' autocomplete='off'></label>" +
      "<label>Your initials <span class='draw-modal-hint'>(not your " +
      "full name)</span> <input id='draw-modal-author' type='text' " +
      "maxlength='8' autocomplete='off' placeholder='e.g. PM'></label>" +
      "<label>Notes <textarea id='draw-modal-notes' rows='2' " +
      "maxlength='500'></textarea></label>" +
      "<div class='draw-modal-actions'>" +
      "<button type='button' id='draw-modal-save' " +
      "class='draw-modal-save'>Save</button> " +
      "<button type='button' id='draw-modal-delete'>Delete it</button>" +
      "</div>" +
      "<p class='draw-modal-note'>Stored in this browser only. " +
      "Nothing is shared or uploaded.</p></div>";
    document.body.appendChild(m);
    $("draw-modal-save").addEventListener("click", function () {
      closeNamePrompt(true);
    });
    $("draw-modal-delete").addEventListener("click", function () {
      closeNamePrompt(false);
    });
    $("draw-modal-name").addEventListener("keydown", function (e) {
      if (e.key === "Enter") closeNamePrompt(true);
    });
    /* No backdrop-click close: the double-click that finishes a
       draw would land on the just-opened modal and close it at
       once. Save / Delete are the only ways out. */
  }

  /* ---------- snap helpers ---------- */

  function collectSnapLatLngs() {
    var bounds = map.getBounds().pad(0.1);
    var out = [];
    var total = 0;
    SNAP_SOURCE_IDS.forEach(function (id) {
      var def = null;
      if (typeof layerById === "function") def = layerById(id);
      if (!def || !def.layer || !map.hasLayer(def.layer)) return;
      def.layer.eachLayer(function (child) {
        if (total >= SNAP_MAX_VERTICES) return;
        if (!(child instanceof L.Polyline)) return;
        var rings = child.getLatLngs();
        var flat = [];
        (function walk(a) {
          a.forEach(function (x) {
            if (Array.isArray(x)) walk(x);
            else if (x && typeof x.lat === "number") flat.push(x);
          });
        })(rings);
        if (!flat.length) return;
        if (!flat.some(function (ll) { return bounds.contains(ll); })) return;
        total += flat.length;
        out.push(flat);
      });
    });
    return out;
  }
  function buildSnapHelpers() {
    clearSnapHelpers();
    if (!snapOn) return;
    collectSnapLatLngs().forEach(function (lls) {
      var h = L.polyline(lls, {
        interactive: false, opacity: 0, weight: 1,
        pmIgnore: true, snapIgnore: false,
      });
      h._drawSnapHelper = true;
      h.addTo(map);
      snapHelpers.push(h);
    });
  }
  function clearSnapHelpers() {
    snapHelpers.forEach(function (h) { map.removeLayer(h); });
    snapHelpers = [];
  }

  /* ---------- Geoman wiring ---------- */

  function wireGeoman() {
    if (!map.pm) return false;
    /* Opt-in: only layers flagged pmIgnore === false (drawn
       features) are touched by global edit / remove modes. */
    L.PM.optIn = true;
    /* pathOptions: { pmIgnore: false } is load-bearing. With optIn
       on, Geoman only gives a layer a pm handler when it is
       CONSTRUCTED with pmIgnore === false — and Draw._finishShape
       builds the finished layer from this.options.pathOptions.
       Without it, a freshly drawn line/polygon has no layer.pm and
       can never be edited (Geoman 2.20.6). */
    map.pm.setGlobalOptions({
      snapping: true, snapDistance: 20,
      allowSelfIntersection: true,
      pathOptions: { pmIgnore: false },
    });
    map.pm.addControls({
      position: "topleft",
      drawMarker: false, drawCircleMarker: false,
      drawPolyline: true, drawRectangle: false,
      drawPolygon: true, drawCircle: false,
      drawText: false, cutPolygon: false,
      editMode: true, dragMode: false, removalMode: true,
    });
    map.on("pm:drawstart", function () {
      drawingActive = true;
      buildSnapHelpers();
    });
    map.on("pm:drawend", function () {
      drawingActive = false;
      clearSnapHelpers();
    });
    map.on("pm:create", function (e) {
      drawingActive = false;
      clearSnapHelpers();
      var layer = e.layer;
      if (!localGroup) return;
      /* Geoman adds the new layer straight to the map; move it
         into the drawings group and give it drawn properties. */
      localGroup.addLayer(layer);
      layer.setStyle(drawnStyle());
      layer.options.pmIgnore = false;
      layer.drawProps = {
        id: newId(), name: "", author: "",
        created: isoDate(Date.now()), updated: isoDate(Date.now()),
        notes: "",
      };
      bindDrawnPopup(layer);
      wireLayerEditSave(layer);
      ensureLocalVisible();
      openNamePrompt(layer);
    });
    map.on("pm:remove", function (e) {
      var layer = e.layer;
      if (localGroup && localGroup.hasLayer(layer)) {
        localGroup.removeLayer(layer);
        saveAll(); updateCount();
      } else {
        for (var i = 0; i < tempLayers.length; i++) {
          if (tempLayers[i].group.hasLayer(layer)) {
            tempLayers[i].group.removeLayer(layer);
            updateTempCount(tempLayers[i]);
            break;
          }
        }
      }
    });
    map.on("pm:globaleditmodetoggled", function (e) {
      /* Save when the toolbar edit mode is switched off. */
      if (!e.enabled) saveAll();
    });
    map.on("moveend", function () {
      if (drawingActive) buildSnapHelpers();
    });
    return true;
  }
  function wireLayerEditSave(layer) {
    /* Save after any vertex change on a drawn layer. */
    layer.on("pm:edit", function () { saveAll(); updateCount(); });
    layer.on("pm:update", function () { saveAll(); updateCount(); });
    layer.on("pm:disable", function () {
      if (editingLayer === layer) {
        editingLayer = null;
        hideEditBanner();
      }
      saveAll();
    });
  }
  function ensureLocalVisible() {
    if (localDef && localDef.box && !localDef.box.checked) {
      localDef.box.checked = true;
      if (typeof ensureLayer === "function") ensureLayer(localDef, false);
    }
  }

  /* ---------- panel controls ---------- */

  function updateCount() {
    var n = 0, hasPoly = false;
    if (localGroup) localGroup.eachLayer(function (l) {
      if (l instanceof L.Polyline) {
        n++;
        if (l instanceof L.Polygon) hasPoly = true;
      }
    });
    var c = $("draw-count");
    if (c) c.textContent = n === 1 ? "1 feature" : n + " features";
    var w = $("draw-poly-warn");
    if (w) w.hidden = !hasPoly;
    ["draw-export-geojson", "draw-export-gpx", "draw-export-kml"]
      .forEach(function (id) {
        var b = $(id);
        if (b) b.disabled = n === 0;
      });
  }
  function showEditBanner(layer) {
    var b = $("draw-edit-banner");
    var p = featureProps(layer) || {};
    if (!b) return;
    $("draw-edit-name").textContent = p.name || "Untitled";
    b.hidden = false;
    /* The banner lives inside the "Your layers" pull-down, which
       starts collapsed — expand it so Done is actually visible. */
    var wrap = b.closest(".draw-extra");
    var body = wrap ? wrap.closest(".tog-group-body") : null;
    if (body && body.classList.contains("collapsed")) {
      body.classList.remove("collapsed");
      var head = body.previousElementSibling;
      var btn = head ? head.querySelector(".tog-expand") : null;
      if (btn) {
        btn.textContent = "▾";
        btn.setAttribute("aria-expanded", "true");
        btn.title = "Hide Your layers";
      }
    }
  }
  function hideEditBanner() {
    var b = $("draw-edit-banner");
    if (b) b.hidden = true;
  }
  function buildPanelControls() {
    if (!localDef || !localDef._label || !localDef._label.parentElement) {
      return false;
    }
    var parent = localDef._label.parentElement;
    var wrap = document.createElement("div");
    wrap.className = "draw-extra";
    wrap.innerHTML =
      "<p class='draw-hint'>Draw with the toolbar at the top left " +
      "of the map: click to add points, then click the first point " +
      "to close a polygon (or the last point to finish a line). " +
      "Lines and polygons are magenta.</p>" +
      "<label class='draw-snap'><input type='checkbox' " +
      "id='draw-snap' checked> Snap to trail</label>" +
      "<div class='draw-count-row'><span id='draw-count'>" +
      "0 features</span>" +
      "<span id='draw-poly-warn' class='draw-warn' hidden>" +
      "Polygons export to GPX as closed tracks.</span></div>" +
      "<div class='draw-edit-banner' id='draw-edit-banner' hidden>" +
      "Editing <span id='draw-edit-name'></span> &mdash; " +
      "<button type='button' id='draw-edit-done'>Done</button></div>" +
      "<div class='draw-btn-row'>" +
      "<span class='draw-btn-label'>Export My drawings:</span> " +
      "<button type='button' id='draw-export-geojson' disabled>" +
      "GeoJSON</button> " +
      "<button type='button' id='draw-export-gpx' disabled>GPX</button> " +
      "<button type='button' id='draw-export-kml' disabled>KML</button>" +
      "</div>" +
      "<div class='draw-btn-row'>" +
      "<button type='button' id='draw-import-btn'>Import .geojson" +
      "</button> " +
      "<input type='file' id='draw-import-file' accept='.geojson," +
      "application/geo+json,application/json' hidden>" +
      "<span class='draw-note'>Imports show as a temporary layer; " +
      "save it to keep it.</span></div>" +
      "<div id='draw-temp-list'></div>";
    /* Place the controls right after this layer's toggle row. */
    if (localDef.errEl && localDef.errEl.parentElement === parent) {
      parent.insertBefore(wrap, localDef.errEl.nextSibling);
    } else {
      parent.appendChild(wrap);
    }
    $("draw-snap").addEventListener("change", function (e) {
      snapOn = e.target.checked;
      if (drawingActive) buildSnapHelpers();
    });
    $("draw-export-geojson").addEventListener("click", function () {
      if (localGroup) exportGeoJSON(localGroup, "my-drawings.geojson");
    });
    $("draw-export-gpx").addEventListener("click", function () {
      if (!localGroup) return;
      var r = exportGPX(localGroup, "my-drawings.gpx");
      if (r.hasPolygon) {
        var w = $("draw-poly-warn");
        if (w) {
          w.hidden = false;
          w.textContent = "Exported to GPX: polygons became closed " +
            "tracks (first point repeated at the end).";
        }
      }
    });
    $("draw-export-kml").addEventListener("click", function () {
      if (localGroup) exportKML(localGroup, "my-drawings.kml");
    });
    $("draw-import-btn").addEventListener("click", function () {
      $("draw-import-file").click();
    });
    $("draw-import-file").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) importGeoJSONFile(file);
      e.target.value = "";
    });
    return true;
  }

  /* ---------- import ---------- */

  function importGeoJSONFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try {
        data = JSON.parse(reader.result);
      } catch (e) {
        window.alert("Could not read " + file.name +
          " — it is not valid JSON.");
        return;
      }
      var fc = null;
      if (data && data.type === "FeatureCollection") fc = data;
      else if (data && data.type === "Feature") {
        fc = { type: "FeatureCollection", features: [data] };
      }
      if (!fc) {
        window.alert(file.name +
          " is not a GeoJSON FeatureCollection or Feature.");
        return;
      }
      var layers = collectionToLayers(fc);
      if (!layers.length) {
        window.alert(file.name +
          " has no lines or polygons to show.");
        return;
      }
      /* Imported features keep their names/authors but are marked
         as a separate temporary layer until saved. */
      var group = L.layerGroup();
      layers.forEach(function (l) {
        l.drawProps = Object.assign({}, featureProps(l), {
          layer: "imported",
        });
        wireLayerEditSave(l);
        group.addLayer(l);
      });
      group.addTo(map);
      var temp = {
        id: "temp-" + (++tempSeq),
        name: file.name.replace(/\.geojson$/i, ""),
        group: group,
        count: layers.length,
      };
      tempLayers.push(temp);
      addTempRow(temp);
      updateTempCount(temp);
    };
    reader.readAsText(file);
  }
  function addTempRow(temp) {
    var list = $("draw-temp-list");
    if (!list) return;
    var row = document.createElement("div");
    row.className = "draw-temp-row";
    row.id = "draw-temp-" + temp.id;
    row.innerHTML =
      "<label class='draw-temp-label'><input type='checkbox' checked> " +
      "<span class='draw-temp-name'></span> " +
      "<span class='draw-temp-count'></span></label> " +
      "<button type='button' class='draw-temp-save'>Save to " +
      "My drawings</button> " +
      "<button type='button' class='draw-temp-export'>GeoJSON</button> " +
      "<button type='button' class='draw-temp-close' title='Remove " +
      "this temporary layer'>&times;</button>";
    row.querySelector(".draw-temp-name").textContent =
      "Imported: " + temp.name;
    list.appendChild(row);
    row.querySelector("input").addEventListener("change", function (e) {
      if (e.target.checked) temp.group.addTo(map);
      else map.removeLayer(temp.group);
    });
    row.querySelector(".draw-temp-save").addEventListener("click",
      function () { saveTempLayer(temp); });
    row.querySelector(".draw-temp-export").addEventListener("click",
      function () {
        exportGeoJSON(temp.group,
          temp.name.replace(/[^\w\-]+/g, "-") + ".geojson");
      });
    row.querySelector(".draw-temp-close").addEventListener("click",
      function () { removeTempLayer(temp); });
  }
  function updateTempCount(temp) {
    var n = 0;
    temp.group.eachLayer(function (l) {
      if (l instanceof L.Polyline) n++;
    });
    var row = $("draw-temp-" + temp.id);
    if (row) {
      var c = row.querySelector(".draw-temp-count");
      if (c) c.textContent = n === 1 ? "1 feature" : n + " features";
    }
  }
  function saveTempLayer(temp) {
    var moved = 0;
    var copy = [];
    temp.group.eachLayer(function (l) { copy.push(l); });
    copy.forEach(function (l) {
      if (!(l instanceof L.Polyline)) return;
      temp.group.removeLayer(l);
      var p = Object.assign({}, featureProps(l), {
        layer: "local",
        updated: isoDate(Date.now()),
      });
      l.drawProps = p;
      localGroup.addLayer(l);
      bindDrawnPopup(l);
      moved++;
    });
    removeTempLayer(temp, true);
    ensureLocalVisible();
    saveAll();
    updateCount();
    return moved;
  }
  function removeTempLayer(temp, silent) {
    map.removeLayer(temp.group);
    var row = $("draw-temp-" + temp.id);
    if (row && row.parentElement) row.parentElement.removeChild(row);
    var idx = tempLayers.indexOf(temp);
    if (idx >= 0) tempLayers.splice(idx, 1);
    if (!silent) updateCount();
  }

  /* ---------- init ---------- */

  function localLayerGroup() {
    /* The def's build() may have run before this file loaded (a
       share link with the layer on). Adopt that group instead of
       making a second one. */
    if (localDef && localDef.layer) return localDef.layer;
    if (!localGroup) localGroup = L.layerGroup();
    return localGroup;
  }
  function init() {
    if (typeof L === "undefined" || typeof map === "undefined") return;
    if (typeof layerById === "function") {
      localDef = layerById(LOCAL_LAYER_ID);
    }
    if (!localDef) {
      if (window.console) {
        console.warn("ITM Draw: no '" + LOCAL_LAYER_ID + "' layer def.");
      }
      return;
    }
    localGroup = localLayerGroup();
    if (!map.pm) {
      if (window.console) {
        console.warn("ITM Draw: Leaflet-Geoman did not load.");
      }
      return;
    }
    buildModal();
    buildPanelControls();
    wireGeoman();
    loadLocal();
  }

  /* Public surface for app.js (the def build) and for tests. */
  window.ITMDraw = {
    localLayerGroup: localLayerGroup,
    group: function () { return localGroup; },
    saveAll: saveAll,
    exportGeoJSON: exportGeoJSON,
    exportGPX: exportGPX,
    exportKML: exportKML,
    collection: function () {
      return localGroup ? groupToCollection(localGroup) : null;
    },
    init: init,
  };

  /* app.js runs first; this file loads after it, so the map and
     the panel already exist. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
