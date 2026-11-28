#!/usr/bin/env python3
"""Split the two oversize data files into preview-sized chunks.

Why: Cloudflare's direct-upload limit is 25 MB per file, so the
preview (itm-compact-basemap-preview, direct-upload only) skips
site/data/wetlands-nwi-minnesota.geojson (50,468,829 B) and
site/data/motorized-snow.geojson (36,135,915 B) at deploy and serves
the index.html fallback for those URLs — the viewer fetches HTML,
JSON.parse fails, and the toggle errors. The live site (GitHub
Pages) serves the single files fine.

What this does: plain JSON feature partition only. Features are
copied in file order into chunks whose compact-serialized size
stays under TARGET_MAX; no geometry is read, changed, or repaired
(the wetlands file has ~3,064 invalid geometries out of 91,479 —
that is a separate future job, untouched here). Each chunk is a
valid FeatureCollection carrying the original's `metadata` member.
The originals are left in place (they are the pull outputs and the
live-site fallback).

Chunk names: <stem>-1.geojson, <stem>-2.geojson, ... in site/data/.
Re-runnable: re-running with the same inputs reproduces the same
chunks byte-for-byte (features in file order, greedy cut).

Usage: python3 scripts/split_oversize_layers.py [--check]
  --check  verify existing chunks against the originals without
           rewriting them.
"""
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(REPO, "site", "data")
TARGET_MAX = 19 * 1024 * 1024          # aim ~20 MB max per chunk, margin
HARD_MAX = 25 * 1024 * 1024            # Cloudflare direct-upload limit
OVERHEAD = 64 * 1024                   # wrapper (metadata + structure)

JOBS = [
    ("wetlands-nwi-minnesota.geojson", "wetlands-nwi-minnesota"),
    ("motorized-snow.geojson", "motorized-snow"),
]


def feature_size(feat):
    return len(json.dumps(feat, separators=(",", ":"),
                          ensure_ascii=True).encode("utf-8"))


def partition(features, target_max):
    """Greedy cut in file order. Returns a list of feature lists."""
    chunks, cur, cur_size = [], [], 0
    for f in features:
        s = feature_size(f)
        if cur and cur_size + s + 1 > target_max - OVERHEAD:
            chunks.append(cur)
            cur, cur_size = [], 0
        cur.append(f)
        cur_size += s + 1
    if cur:
        chunks.append(cur)
    return chunks


def chunk_path(stem, i):
    return os.path.join(DATA, "%s-%d.geojson" % (stem, i + 1))


def write_chunks(source, stem):
    with open(os.path.join(DATA, source), encoding="utf-8") as fh:
        doc = json.load(fh)
    assert doc["type"] == "FeatureCollection"
    features = doc["features"]
    metadata = doc.get("metadata")
    chunks = partition(features, TARGET_MAX)
    written = []
    for i, feats in enumerate(chunks):
        out = {"type": "FeatureCollection", "features": feats}
        if metadata is not None:
            out["metadata"] = metadata
        path = chunk_path(stem, i)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(out, fh, separators=(",", ":"), ensure_ascii=True)
            fh.write("\n")
        written.append((path, len(feats)))
    return len(features), written


def verify(source, stem, expect_total):
    with open(os.path.join(DATA, source), encoding="utf-8") as fh:
        total = len(json.load(fh)["features"])
    assert total == expect_total, "%s: %d != %d" % (source, total,
                                                    expect_total)
    n = 0
    sizes = []
    i = 0
    while os.path.exists(chunk_path(stem, i)):
        path = chunk_path(stem, i)
        size = os.path.getsize(path)
        assert size < HARD_MAX, "%s: %d bytes over limit" % (path, size)
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
        assert doc["type"] == "FeatureCollection"
        assert isinstance(doc["features"], list)
        n += len(doc["features"])
        sizes.append((os.path.basename(path), len(doc["features"]), size))
        i += 1
    assert n == total, "%s: chunks total %d != %d" % (stem, n, total)
    assert i > 0, "%s: no chunks found" % stem
    return total, sizes


def main():
    check_only = "--check" in sys.argv
    for source, stem in JOBS:
        if check_only:
            with open(os.path.join(DATA, source),
                      encoding="utf-8") as fh:
                expect = len(json.load(fh)["features"])
            total, sizes = verify(source, stem, expect)
        else:
            total, written = write_chunks(source, stem)
            _, sizes = verify(source, stem, total)
        print("%s: %d features -> %d chunk(s)" % (source, total,
                                                  len(sizes)))
        for name, count, size in sizes:
            print("  %s: %d features, %d bytes (%.1f MB)"
                  % (name, count, size, size / 1024 / 1024))
    print("OK — all chunks valid GeoJSON, all under 25 MB, "
          "feature totals match the originals.")


if __name__ == "__main__":
    main()
