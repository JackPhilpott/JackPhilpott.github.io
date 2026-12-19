"""Build the data file for work/methane-s5p.qmd ("Is it real?").

Reads the committed outputs of a checkout of methane-s5p-explorer and writes one compact
JSON file:

    work/methane/methane-data.json

It holds the 0.05° grid of the anomaly maps (60 x 60 cells, north-west first, row by row,
as in xch4_cells.csv), the monthly series, the Natural Earth coastline and borders that
the explorer's own interactive map uses, and an elevation for each cell from an open DEM.

Inputs (read only):
    <explorer>/outputs/xch4_cells.csv     per-cell values; contains modified Copernicus
                                          Sentinel data 2023-2025
    <explorer>/outputs/xch4_monthly.csv   the monthly regional mean
    <explorer>/docs/map.html              its inlined Natural Earth 10 m coastline and
                                          borders (v5.1.2, public domain)

<explorer> is the METHANE_EXPLORER_DIR environment variable, or by default a sibling
checkout next to this repo (../methane-s5p-explorer).

Elevation: the explorer's elevation check used SRTM in Earth Engine, and its per-cell
elevations are not among its committed outputs. So that the page can draw the elevation
scatter, this script averages the open AWS Terrain Tiles (Terrarium PNG tiles at zoom 9,
SRTM over land at that zoom, ETOPO1 under water) over each cell. The page labels these
as a different DEM and quotes only the explorer's own statistics. The tiles are cached in
METHANE_TERRAIN_CACHE (default: a folder in the system temp directory) and decoded here
with a small PNG reader, so the script needs nothing outside the standard library:

    python _scripts/build_methane_data.py
"""

import csv
import json
import math
import os
import re
import statistics
import struct
import tempfile
import urllib.request
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
EXPLORER = Path(os.environ.get("METHANE_EXPLORER_DIR", REPO.parent / "methane-s5p-explorer"))
CACHE = Path(os.environ.get("METHANE_TERRAIN_CACHE", Path(tempfile.gettempdir()) / "jp-site-terrarium"))
OUT = REPO / "work" / "methane" / "methane-data.json"

BBOX = (52.5, 37.5, 55.5, 40.5)  # west, south, east, north: the explorer's box (src/explore_xch4.py)
STEP = 0.05  # degrees, the explorer's grid
NX = NY = 60
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ZOOM = 9  # about 240 m pixels here; SRTM over land from zoom 7 up
# Basemap lines are kept within this box (wider than the grid, for the 3D view)
VIEW = (49.5, 35.0, 58.5, 43.0)  # as the explorer's own map (src/build_map.py)
SIMPLIFY = 0.003  # degrees (about 300 m), Douglas-Peucker tolerance for the basemap lines
# The explorer's sensitivity checks (src/sensitivity_checks.py)
MIN_LAND = 0.9
LOWLAND_M = 100
COAST_KM = 50


# ---------------------------------------------------------------- explorer outputs
def num(v, digits=None):
    if v in ("", None):
        return None
    x = float(v)
    return round(x, digits) if digits is not None else x


def read_cells():
    with open(EXPLORER / "outputs" / "xch4_cells.csv", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != NX * NY:
        raise ValueError(f"expected {NX * NY} cells, found {len(rows)}")
    # Check the row order against the grid: north-west first, row by row
    for k in (0, NX - 1, NX, len(rows) - 1):
        r, c = divmod(k, NX)
        lon, lat = BBOX[0] + (c + 0.5) * STEP, BBOX[3] - (r + 0.5) * STEP
        if abs(float(rows[k]["lon"]) - lon) > 1e-6 or abs(float(rows[k]["lat"]) - lat) > 1e-6:
            raise ValueError(f"cell {k} is not at {lon:.3f}, {lat:.3f}")
    for row in rows:  # a cell is on a map exactly when it has an anomaly there
        if (row["kept"] == "True") != (row["anomaly_ppb"] != ""):
            raise ValueError("kept and anomaly_ppb disagree")
        if (row["kept_land"] == "True") != (row["anomaly_land_ppb"] != ""):
            raise ValueError("kept_land and anomaly_land_ppb disagree")
    return rows


def read_monthly():
    with open(EXPLORER / "outputs" / "xch4_monthly.csv", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return {
        "months": [r["month"] for r in rows],
        "xch4": [num(r["xch4_ppb"], 2) for r in rows],
        "obs": [num(r["obs_per_cell"], 2) for r in rows],
    }


def read_basemap():
    """The DATA object inlined in docs/map.html: its water polygon, borders and place names."""
    html = (EXPLORER / "docs" / "map.html").read_text(encoding="utf-8")
    m = re.search(r"const DATA = (\{.*?\});\s*</script>", html, re.S)
    if not m:
        raise ValueError("no DATA object in docs/map.html")
    return json.loads(m.group(1).replace("<\\/", "</"))


# ---------------------------------------------------------------- geometry
def clip_polyline(line, box):
    """Split a line into the runs of points inside box (lines here are dense, so no interpolation)."""
    w, s, e, n = box
    runs, run = [], []
    for x, y in line:
        if w <= x <= e and s <= y <= n:
            run.append([x, y])
        elif run:
            runs.append(run)
            run = []
    if run:
        runs.append(run)
    return [r for r in runs if len(r) > 1]


def clip_ring(ring, box):
    """Sutherland-Hodgman clip of a closed ring to box."""
    w, s, e, n = box
    edges = [
        (lambda p: p[0] >= w, lambda a, b: (w, a[1] + (b[1] - a[1]) * (w - a[0]) / (b[0] - a[0]))),
        (lambda p: p[0] <= e, lambda a, b: (e, a[1] + (b[1] - a[1]) * (e - a[0]) / (b[0] - a[0]))),
        (lambda p: p[1] >= s, lambda a, b: (a[0] + (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]), s)),
        (lambda p: p[1] <= n, lambda a, b: (a[0] + (b[0] - a[0]) * (n - a[1]) / (b[1] - a[1]), n)),
    ]
    pts = [tuple(p) for p in ring[:-1]] if ring[0] == ring[-1] else [tuple(p) for p in ring]
    for inside, cross in edges:
        if not pts:
            break
        out = []
        for i, cur in enumerate(pts):
            prev = pts[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cross(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cross(prev, cur))
        pts = out
    if len(pts) < 3:
        return None
    return [list(p) for p in pts] + [list(pts[0])]


def simplify(line, tol):
    """Douglas-Peucker, iterative."""
    if len(line) < 3:
        return line
    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        a, b = stack.pop()
        (x0, y0), (x1, y1) = line[a], line[b]
        dx, dy = x1 - x0, y1 - y0
        norm = math.hypot(dx, dy)
        best, idx = -1.0, None
        for i in range(a + 1, b):
            x, y = line[i]
            # distance to the segment's line, or to its point if it is closed (a ring)
            d = abs(dy * (x - x0) - dx * (y - y0)) / norm if norm else math.hypot(x - x0, y - y0)
            if d > best:
                best, idx = d, i
        if idx is not None and best > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(line, keep) if k]


def rounded(line, digits=3):
    return [[round(x, digits), round(y, digits)] for x, y in line]


def basemap(data):
    water = []
    for geom in (f["geometry"] for f in data["water"]["features"] if f["geometry"]):
        for ring in geom["coordinates"]:
            clipped = clip_ring(ring, VIEW)
            if clipped:
                water.append(rounded(simplify(clipped, SIMPLIFY)))
    coast = []
    for geom in (f["geometry"] for f in data["water"]["features"] if f["geometry"]):
        for ring in geom["coordinates"]:
            coast += [rounded(simplify(r, SIMPLIFY)) for r in clip_polyline(ring, VIEW)]
    borders = []
    for f in data["borders"]["features"]:
        g = f["geometry"]
        lines = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for line in lines:
            borders += [rounded(simplify(r, SIMPLIFY)) for r in clip_polyline(line, VIEW)]
    return {"water": water, "coast": coast, "borders": borders, "places": data["places"], "labels": data["labels"]}


# ---------------------------------------------------------------- terrain tiles
def png_rgb(data):
    """Decode an 8-bit, non-interlaced RGB or RGBA PNG into (width, height, rows of RGB tuples)."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos, idat, width = 8, b"", None
    while pos < len(data):
        length, kind = struct.unpack(">I4s", data[pos : pos + 8])
        body = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, depth, colour, _, _, interlace = struct.unpack(">IIBBBBB", body)
            if depth != 8 or colour not in (2, 6) or interlace:
                raise ValueError(f"unsupported PNG: depth {depth}, colour type {colour}, interlace {interlace}")
            bpp = 3 if colour == 2 else 4
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            break
    raw = zlib.decompress(idat)
    stride = width * bpp
    prev = bytearray(stride)
    out = []
    for r in range(height):
        f = raw[r * (stride + 1)]
        line = bytearray(raw[r * (stride + 1) + 1 : (r + 1) * (stride + 1)])
        if f == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 255
        elif f != 0:
            raise ValueError(f"bad PNG filter {f}")
        out.append(line)
        prev = line
    return width, height, bpp, out


def tile_xy(lon, lat, z):
    n = 2**z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def fetch_tile(z, x, y):
    path = CACHE / str(z) / str(x) / f"{y}.png"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        url = TILE_URL.format(z=z, x=x, y=y)
        req = urllib.request.Request(url, headers={"User-Agent": "site-data-build/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:  # fixed https host
            path.write_bytes(r.read())
    return path.read_bytes()


def cell_elevations():
    """Mean Terrarium elevation (m) of the tile pixels whose centres fall in each cell."""
    w, s, e, n = BBOX
    x0, y0 = tile_xy(w, n, ZOOM)
    x1, y1 = tile_xy(e, s, ZOOM)
    total = [0.0] * (NX * NY)
    count = [0] * (NX * NY)
    size = 2**ZOOM
    for tx in range(int(x0), int(x1) + 1):
        for ty in range(int(y0), int(y1) + 1):
            width, height, bpp, rows = png_rgb(fetch_tile(ZOOM, tx, ty))
            for j in range(height):
                lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + (j + 0.5) / height) / size))))
                r = int((n - lat) / STEP)
                if not 0 <= r < NY or lat > n:
                    continue
                line = rows[j]
                for i in range(width):
                    lon = (tx + (i + 0.5) / width) / size * 360 - 180
                    c = int((lon - w) / STEP)
                    if not 0 <= c < NX or lon < w:
                        continue
                    k = i * bpp
                    total[r * NX + c] += line[k] * 256 + line[k + 1] + line[k + 2] / 256 - 32768
                    count[r * NX + c] += 1
    if min(count) == 0:
        raise ValueError("a cell has no terrain pixels")
    return [t / c for t, c in zip(total, count)]


# ---------------------------------------------------------------- the explorer's checks, re-run
def distance_to_water_km(water_fraction):
    """As in the explorer's sensitivity_checks.distance_to_water_km (flat earth, mostly-water cells)."""
    lon = [BBOX[0] + (k % NX + 0.5) * STEP for k in range(NX * NY)]
    lat = [BBOX[3] - (k // NX + 0.5) * STEP for k in range(NX * NY)]
    km_lon = 111.0 * math.cos(math.radians(statistics.fmean(lat)))
    wet = [k for k, f in enumerate(water_fraction) if f > 0.5]
    return [
        min(math.hypot((lon[k] - lon[w]) * km_lon, (lat[k] - lat[w]) * 111.0) for w in wet) for k in range(NX * NY)
    ]


def ranks(values):
    order = sorted(range(len(values)), key=lambda i: values[i])
    r = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            r[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return r


def pearson(a, b):
    ma, mb = statistics.fmean(a), statistics.fmean(b)
    cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    return cov / math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))


# ---------------------------------------------------------------- main
def main():
    cells = read_cells()
    elev = cell_elevations()
    land = [float(r["land_fraction"]) for r in cells]
    is_land = [round(f, 9) >= MIN_LAND for f in land]
    dist = distance_to_water_km([1 - f for f in land])
    anom = [num(r["anomaly_ppb"]) for r in cells]

    # How close is this DEM to the explorer's SRTM result? Printed for the build log only:
    # the page quotes the explorer's own numbers, never these.
    kept = [k for k, a in enumerate(anom) if a is not None]
    kl = [k for k in kept if is_land[k]]
    for name, sel in (("all kept cells", kept), ("kept land cells", kl)):
        a, e = [anom[k] for k in sel], [elev[k] for k in sel]
        print(f"{name} (n={len(sel)}): Pearson r = {pearson(a, e):.2f}, Spearman rho = {pearson(ranks(a), ranks(e)):.2f}")
    low = [k for k in kl if elev[k] < LOWLAND_M]
    for name, sel in (
        ("coastal", [k for k in low if dist[k] <= COAST_KM]),
        ("inland", [k for k in low if dist[k] > COAST_KM]),
    ):
        print(
            f"low land, {name}: {len(sel)} cells, median elevation {statistics.median(elev[k] for k in sel):.0f} m, "
            f"median anomaly {statistics.median(anom[k] for k in sel):+.1f} ppb"
        )

    out = {
        "source": "methane-s5p-explorer outputs/xch4_cells.csv, outputs/xch4_monthly.csv, docs/map.html",
        "bbox": list(BBOX),
        "step": STEP,
        "nx": NX,
        "ny": NY,
        "anom": [num(r["anomaly_ppb"], 1) for r in cells],
        "anomLand": [num(r["anomaly_land_ppb"], 1) for r in cells],
        "xch4": [num(r["xch4_ppb"], 1) for r in cells],
        "n": [int(r["retrievals"]) for r in cells],
        "land": land,
        "elev": [round(e) for e in elev],
        "coastal": [1 if d <= COAST_KM else 0 for d in dist],
        "monthly": read_monthly(),
        "basemap": basemap(read_basemap()),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="\n")
    print(f"Wrote {OUT.relative_to(REPO)} ({OUT.stat().st_size / 1e3:.0f} kB)")


if __name__ == "__main__":
    main()
