"""Build the data file for work/south-sudan-monitoring-review.qmd ("Did it work?").

Reads the open rebuild's committed tables and county boundaries from a checkout of
south-sudan-flood-drought-monitor (tag v1.0) and writes one compact JSON file:

    work/ssd-review/ssd-review-data.json

It holds a TopoJSON topology of the 79 counties (shared borders stored once), the
monthly new-water area of every county for 2019-2025, the few county values the
story steps show, and the national monthly series for the chart.

Inputs (read only):
    <monitor>/data/ssd_admin2_simplified.geojson   OCHA COD-AB via HDX, CC BY-IGO
    <monitor>/outputs/county_monthly.csv           ODbL 1.0
    <monitor>/outputs/national_monthly.csv         ODbL 1.0

<monitor> is the SSD_MONITOR_DIR environment variable, or by default a sibling
checkout next to this repo (../south-sudan-flood-drought-monitor).

Standard library only:  python _scripts/build_ssd_review_data.py
"""

import csv
import json
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
MONITOR = Path(os.environ.get("SSD_MONITOR_DIR", REPO.parent / "south-sudan-flood-drought-monitor"))
OUT = REPO / "work" / "ssd-review" / "ssd-review-data.json"

QUANT = 30000  # grid steps across the bounding box (about 40 m here)
FIRST, LAST = "2019-01", "2025-12"
# Months the story steps use (see the page for what each step shows)
RAIN_MONTH = "2019-10"  # step 2: rainfall as % of normal, a wet-season month
PANEL_MONTH = "2025-06"  # step 9: the rebuild's three indicators and their flags
PERSIST_FROM, PERSIST_TO = "2019-01", "2022-12"  # step 6: persistent open water, the original system's years
# Display spellings (the data keeps COD-AB's)
DISPLAY_NAMES = {"Canal/Pigi": "Canal-Pigi"}


def num(v):
    return None if v in ("", None) else float(v)


def flag(v):
    return None if v in ("", None) else v == "True"


def signed_area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def build_topology(features):
    """Encode single-ring polygons as TopoJSON with shared arcs (quantized, delta-encoded)."""
    xs = [x for f in features for x, _ in f["ring"]]
    ys = [y for f in features for _, y in f["ring"]]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    kx, ky = (x1 - x0) / (QUANT - 1), (y1 - y0) / (QUANT - 1)

    rings = []
    for f in features:
        q = []
        for x, y in f["ring"]:
            p = (round((x - x0) / kx), round((y - y0) / ky))
            if not q or q[-1] != p:
                q.append(p)
        if q[0] == q[-1]:
            q.pop()
        rings.append(q)

    # A point is a junction where the lines through it differ between rings.
    neighbours = {}
    for q in rings:
        n = len(q)
        for i, p in enumerate(q):
            pair = tuple(sorted((q[i - 1], q[(i + 1) % n])))
            neighbours.setdefault(p, set()).add(pair)
    junction = {p for p, s in neighbours.items() if len(s) > 1}

    arcs, index = [], {}

    def arc_id(pts):
        key = tuple(pts)
        if key in index:
            return index[key]
        rkey = key[::-1]
        if rkey in index:
            return ~index[rkey]
        index[key] = len(arcs)
        arcs.append(list(pts))
        return index[key]

    geometries = []
    for f, q in zip(features, rings):
        starts = [i for i, p in enumerate(q) if p in junction]
        if not starts:  # no shared border: one closed arc, started at its smallest point
            i = q.index(min(q))
            r = q[i:] + q[:i]
            ids = [arc_id(r + [r[0]])]
        else:
            r = q[starts[0]:] + q[: starts[0]]
            cuts = [i for i, p in enumerate(r) if p in junction] + [len(r)]
            r = r + [r[0]]
            ids = [arc_id(r[a : b + 1]) for a, b in zip(cuts, cuts[1:])]
        geometries.append({"type": "Polygon", "arcs": [ids], "properties": f["properties"]})

    encoded = []
    for a in arcs:
        px, py, e = 0, 0, []
        for x, y in a:
            e.append([x - px, y - py])
            px, py = x, y
        encoded.append(e)

    return {
        "type": "Topology",
        "transform": {"scale": [kx, ky], "translate": [x0, y0]},
        "objects": {"counties": {"type": "GeometryCollection", "geometries": geometries}},
        "arcs": encoded,
    }


def check_topology(topo, rings):
    """Decode the arcs again and check every ring comes back point for point."""
    kx, ky = topo["transform"]["scale"]
    x0, y0 = topo["transform"]["translate"]
    decoded = []
    for a in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in a:
            x, y = x + dx, y + dy
            pts.append((x, y))
        decoded.append(pts)
    for g, ring in zip(topo["objects"]["counties"]["geometries"], rings):
        out = []
        for i in g["arcs"][0]:
            pts = decoded[i] if i >= 0 else decoded[~i][::-1]
            out.extend(pts if not out else pts[1:])
        want = [(round((x - x0) / kx), round((y - y0) / ky)) for x, y in ring]
        want = [p for i, p in enumerate(want) if i == 0 or p != want[i - 1]]
        if set(out) != set(want):
            sys.exit(f"topology check failed for {g['properties']['code']}")


def main():
    geo = json.loads((MONITOR / "data" / "ssd_admin2_simplified.geojson").read_text(encoding="utf-8"))
    features = []
    for f in geo["features"]:
        assert f["geometry"]["type"] == "Polygon" and len(f["geometry"]["coordinates"]) == 1
        ring = [tuple(p) for p in f["geometry"]["coordinates"][0]]
        if ring[0] == ring[-1]:
            ring = ring[:-1]
        if signed_area(ring) > 0:  # d3-geo wants exterior rings clockwise
            ring = ring[::-1]
        p = f["properties"]
        features.append(
            {
                "ring": ring,
                "properties": {
                    "code": p["county_code"],
                    "name": DISPLAY_NAMES.get(p["county_name"], p["county_name"]),
                    "state": p["state_name"],
                    "area": p["area_km2"],
                },
            }
        )
    features.sort(key=lambda f: f["properties"]["code"])
    codes = [f["properties"]["code"] for f in features]
    topo = build_topology(features)
    check_topology(topo, [f["ring"] for f in features])

    with open(MONITOR / "outputs" / "county_monthly.csv", newline="", encoding="utf-8") as fh:
        rows = [r for r in csv.DictReader(fh) if FIRST <= r["month"] <= LAST]
    months = sorted({r["month"] for r in rows})
    by = {(r["county_code"], r["month"]): r for r in rows}
    assert len(months) == 84 and len(by) == 79 * 84 and set(codes) == {r["county_code"] for r in rows}

    def col(month, name, digits):
        out = []
        for c in codes:
            v = num(by[(c, month)][name])
            out.append(None if v is None else round(v, digits))
        return out

    def flags(month):
        # bit 1 rainfall below 75% of normal, 2 NDVI anomaly below -1, 4 flood flag;
        # 8 means the rainfall flag is blank (normal below 20 mm)
        out = []
        for c in codes:
            r = by[(c, month)]
            b = 0
            fr = flag(r["flag_rain_low"])
            b |= 8 if fr is None else (1 if fr else 0)
            b |= 2 if flag(r["flag_ndvi_low"]) else 0
            b |= 4 if flag(r["flag_flood"]) else 0
            out.append(b)
        return out

    def col_all(c, name, digits):
        return [None if num(by[(c, m)][name]) is None else round(num(by[(c, m)][name]), digits) for m in months]

    persist = []
    span = [m for m in months if PERSIST_FROM <= m <= PERSIST_TO]
    for c in codes:
        vals = [num(by[(c, m)]["persistent_km2"]) for m in span]
        vals = [v for v in vals if v is not None]
        area = num(by[(c, span[0])]["area_km2"])
        persist.append(round(sum(vals) / len(vals) / area * 100, 3))

    with open(MONITOR / "outputs" / "national_monthly.csv", newline="", encoding="utf-8") as fh:
        nat = [r for r in csv.DictReader(fh) if FIRST <= r["month"] <= LAST]
    assert [r["month"] for r in nat] == months

    data = {
        "about": (
            "Built by _scripts/build_ssd_review_data.py from south-sudan-flood-drought-monitor v1.0. "
            "Tables: ODbL 1.0 (see that repo's Data and licences). Boundaries: OCHA COD-AB via HDX, CC BY-IGO."
        ),
        "months": months,
        "topology": topo,
        "newKm2": [col_all(c, "new_km2", 1) for c in codes],
        "steps": {
            "rainMonth": RAIN_MONTH,
            "rainPct": col(RAIN_MONTH, "rain_pct_normal", 1),
            "panelMonth": PANEL_MONTH,
            "panelRainPct": col(PANEL_MONTH, "rain_pct_normal", 1),
            "panelNdvi": col(PANEL_MONTH, "ndvi_anomaly", 2),
            "panelFlags": flags(PANEL_MONTH),
            "persistFrom": PERSIST_FROM,
            "persistTo": PERSIST_TO,
            "persistPct": persist,
        },
        "national": {
            k: [num(r[k]) for r in nat]
            for k in ("rain_mm", "rain_normal_mm", "rain_pct_normal", "flooded_km2", "persistent_km2", "new_km2")
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"{OUT.relative_to(REPO)}: {len(text):,} bytes, {len(topo['arcs'])} arcs, {len(codes)} counties, {len(months)} months")


if __name__ == "__main__":
    main()
