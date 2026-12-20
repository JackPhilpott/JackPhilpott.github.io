"""Make the link-preview cards (Open Graph, LinkedIn) for the pages of this site.

Every page gets its own 1200 x 627 JPEG under images/og/, at the page's own path
(about.qmd -> images/og/about.jpg, work/x.qmd -> images/og/work/x.jpg): the page title,
a short line from the page and a visual from the page, in the dark share-card style of
images/og_card.jpg with the colours and fonts of styles/viz. The script also writes the
card into the page's front matter (image: and image-alt:), so Quarto puts it in og:image
and twitter:image as an absolute URL, with its width and height.

    python _scripts/make_og_cards.py                              # every page
    python _scripts/make_og_cards.py --page work/methane-s5p.qmd  # one page (repeatable)
    python _scripts/make_og_cards.py --check                      # fail if a page has no card

A new page gets a card when the script is run: it uses the first image in the page, or
else the page's thumbnail in work/items.yml, unless PAGES below gives it a visual. Words on
the cards come from the pages and work/items.yml.

Drawing needs Pillow (pip install pillow). The fonts (Archivo, Source Sans 3, IBM Plex
Mono; SIL Open Font Licence) are downloaded once from the Google Fonts repository into a
cache folder outside the repository: OG_FONT_DIR, or ~/.cache/jp-og-fonts by default.
--check uses the standard library only.
"""

import argparse
import json
import math
import os
import re
import struct
import sys
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
OG_DIR = REPO / "images" / "og"
W, H = 1200, 627
MAX_BYTES = 150 * 1024

# Colours: the dark share card (images/og_card.jpg) and the site's dark theme (styles/theme-dark.scss)
BG_TOP_LEFT, BG_BOTTOM_RIGHT = (0x1E, 0x4A, 0x57), (0x0F, 0x25, 0x30)
FG, MUTED, ACCENT = (0xDC, 0xE6, 0xE8), (0x93, 0xA8, 0xAE), (0x7C, 0xC3, 0xD2)
# Light chart colours from styles/viz/jp-viz.css, for the map drawn on a light panel
VIZ = {
    "surface": (0xF6, 0xF8, 0xF8), "ink": (0x16, 0x25, 0x2B), "ink2": (0x50, 0x63, 0x6A), "nodata": (0xED, 0xF1, 0xF2),
    "water": ["#daeef3", "#a4d3e2", "#70b6d0", "#4198bb", "#1c7ea4", "#036389", "#01496b"],
}

FONT_URL = "https://github.com/google/fonts/raw/main/ofl/"
FONTS = {
    "head": "archivo/Archivo%5Bwdth,wght%5D.ttf",
    "body": "sourcesans3/SourceSans3%5Bwght%5D.ttf",
    "mono": "ibmplexmono/IBMPlexMono-Medium.ttf",
}

HOME_THUMBS = ["ssd-review", "flood-monitor", "methane", "valencia-flood", "nigeria-msna", "south-sudan-climate"]
WORK_THUMBS = ["ssd-review", "flood-monitor", "methane", "valencia-flood", "nigeria-msna", "msna-dashboard",
               "msna-sampling", "south-sudan-climate", "fao-pathways"]

# Per page: eyebrow, line (else the item's description in work/items.yml, then the page's
# subtitle or description), visual, caption under the visual, and words for the alt text.
PAGES = {
    "index.qmd": {
        "eyebrow": "GIS and data specialist · Humanitarian research",
        "visual": {"kind": "montage", "thumbs": HOME_THUMBS, "cols": 2},
        "alt": "thumbnails of six projects on the home page",
    },
    "about.qmd": {
        "eyebrow": "Jack Philpott",
        "line": "I'm a humanitarian researcher and GIS and data specialist.",
        "visual": {"kind": "image", "src": "images/jack_wff.webp"},
        "caption": "FAO World Food Forum, Rome, 2023",
        "alt": "a photo of Jack Philpott presenting the GLEAM dashboard at FAO's World Food Forum",
    },
    "work/index.qmd": {
        "eyebrow": "Jack Philpott",
        "line": "Case studies, maps, reports, dashboards and code.",
        "visual": {"kind": "montage", "thumbs": WORK_THUMBS, "cols": 3},
        "alt": "thumbnails of nine items from the Work gallery",
    },
    "work/nigeria-msna.qmd": {
        "eyebrow": "Household survey · Nigeria · 2026",
        "visual": {"kind": "image", "src": "images/map_sample_light.webp"},
        "caption": "Synthetic data, not real findings",
        "alt": "a map of sampled, replacement and inaccessible clusters (synthetic data)",
    },
    "work/south-sudan-climate.qmd": {
        "eyebrow": "Remote sensing · South Sudan · late 2019 – 2022",
        # the diagram only: its header carries older dates than the page
        "visual": {"kind": "image", "src": "images/ssd_monitoring.webp", "crop": (800, 170, 1360, 600)},
        "alt": "a diagram of rainfall, vegetation and flood extent feeding monthly processing in Earth Engine",
    },
    "work/south-sudan-monitoring-review.qmd": {
        "eyebrow": "Self-review · South Sudan · 2026",
        "visual": {"kind": "ssd-map", "month": "2022-09"},
        "caption": "Open rebuild data · boundaries OCHA COD-AB, CC BY-IGO",
        "alt": "a map of new open water by county in South Sudan, September 2022",
    },
    "work/flood-drought-monitor.qmd": {
        "eyebrow": "Earth Engine · South Sudan · 2026",
        "visual": {"kind": "image", "src": "images/thumbs/flood-monitor.webp"},
        "caption": "Contains modified Copernicus Sentinel data 2019-2025",
        "alt": "a map of open water across South Sudan from the open rebuild",
    },
    "work/methane-s5p.qmd": {
        "eyebrow": "Earth Engine · Turkmenistan · 2026",
        "visual": {"kind": "image", "src": "images/thumbs/methane.webp"},
        "caption": "Contains modified Copernicus Sentinel data 2023-2025",
        "alt": "a map of the methane column over western Turkmenistan relative to the regional median",
    },
    "work/gleam-livestock-emissions.qmd": {
        "eyebrow": "Emissions modelling · FAO · 2023–24",
        "line": "FAO's 2023 findings on livestock emissions in 100 squares, and my part in the work.",
        "visual": {"kind": "image", "src": "images/thumbs/gleam-emissions.webp"},
        "caption": "Redrawn from FAO figures, 2023",
        "alt": "a chart of 100 squares splitting livestock's 6.2 billion tonnes of emissions a year by animal",
    },
    "work/valencia-2024-flood-mapping.qmd": {
        "eyebrow": "Earth Engine · Spain · 2026",
        "visual": {"kind": "image", "src": "images/thumbs/valencia-flood.webp"},
        "caption": "Contains modified Copernicus Sentinel data (2023-2024)",
        "alt": "Sentinel-1 radar of the Valencia area before and after the floods, with the detected flood extent",
    },
    "work/food-security-early-warning.qmd": {
        "eyebrow": "Early warning · South Sudan · 2026",
        "visual": {"kind": "image", "src": "images/thumbs/food-security-early-warning.webp"},
        "caption": "Historical backtest, not a current forecast",
        "alt": "a map of South Sudan's counties shaded by the model's chance of entering phase 4+, June 2024 round (historical backtest)",
    },
    "work/displacement-corridors.qmd": {
        "eyebrow": "Displacement · Sahel, Lake Chad and Darfur · 2026",
        "visual": {"kind": "image", "src": "images/thumbs/displacement-corridors.webp"},
        "caption": "Year-end stocks, no routes",
        "alt": "a map of arcs from Sudan to the countries where people from Sudan were living at the end of 2025, Chad in orange",
    },
}


# ---------------------------------------------------------------- pages and front matter (standard library)
def pages():
    out = []
    for p in sorted(REPO.rglob("*.qmd")):
        rel = p.relative_to(REPO)
        if any(part.startswith(("_", ".")) for part in rel.parts):
            continue
        out.append(rel.as_posix())
    return out


def split_front_matter(text):
    """Return (lines, start, end): the front matter is lines[start + 1:end]."""
    lines = text.splitlines(keepends=True)
    if not lines or lines[0].strip() != "---":
        return lines, None, None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            return lines, 0, i
    return lines, None, None


def unquote(v):
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        inner = v[1:-1]
        return inner.replace("''", "'") if v[0] == "'" else inner.replace('\\"', '"')
    return v


def front_matter(rel):
    text = (REPO / rel).read_text(encoding="utf-8")
    lines, s, e = split_front_matter(text)
    meta = {}
    if s is not None:
        for line in lines[s + 1:e]:
            m = re.match(r"^([A-Za-z][\w-]*):\s*(.*?)\s*$", line)
            if m and m.group(2):
                meta[m.group(1)] = unquote(m.group(2))
    return meta, text


def work_items():
    """Title, subtitle, description and image of each work/items.yml entry, keyed by its path."""
    text = (REPO / "work" / "items.yml").read_text(encoding="utf-8")
    items = {}
    for block in re.split(r"(?m)^(?=- title:)", text):
        fields = {k: unquote(v) for k, v in re.findall(r"(?m)^(?:- |  )(title|subtitle|description|path|image):\s*(.+)$", block)}
        if "path" in fields:
            items[fields["path"]] = fields
    return items


def card_path(rel):
    return OG_DIR / Path(rel).with_suffix(".jpg")


def image_size(path):
    """(width, height) of a JPEG or WebP file, read from its header."""
    data = path.read_bytes()
    if data[:2] == b"\xff\xd8":
        i = 2
        while i < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            seg = struct.unpack(">H", data[i + 2:i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + seg
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8X":
            return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
        if kind == b"VP8 ":
            w, h = struct.unpack("<HH", data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if kind == b"VP8L":
            b = int.from_bytes(data[21:25], "little")
            return (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
    return None


def check():
    problems, notes = [], []
    for rel in pages():
        meta, _ = front_matter(rel)
        img = meta.get("image")
        if not img:
            problems.append(f"{rel}: no image: in the front matter (run python _scripts/make_og_cards.py --page {rel})")
            continue
        path = (REPO / rel).parent / img
        try:
            path = path.resolve()
            inside = path.relative_to(OG_DIR.resolve())
        except ValueError:
            problems.append(f"{rel}: image: {img} is not a card under images/og/")
            continue
        if not path.is_file():
            problems.append(f"{rel}: card {img} does not exist")
            continue
        size = image_size(path)
        if size != (W, H):
            problems.append(f"{rel}: card {inside.as_posix()} is {size}, not {W} x {H}")
        if path.stat().st_size > MAX_BYTES:
            notes.append(f"{rel}: card {inside.as_posix()} is {path.stat().st_size // 1024} KB (over {MAX_BYTES // 1024} KB)")
        if not meta.get("image-alt"):
            problems.append(f"{rel}: no image-alt: for its card")
        if not problems or not problems[-1].startswith(rel):
            print(f"ok    {rel} -> images/og/{inside.as_posix()} {size[0]}x{size[1]}, {path.stat().st_size // 1024} KB")
    for n in notes:
        print("note  " + n)
    for p in problems:
        print("FAIL  " + p)
    print(f"{len(pages())} pages, {len(problems)} problems")
    return 1 if problems else 0


def write_front_matter(rel, card_rel, alt):
    """Set image: and image-alt: in the page's front matter, keeping its line endings."""
    path = REPO / rel
    raw = path.read_bytes().decode("utf-8")
    nl = "\r\n" if "\r\n" in raw else "\n"
    lines, s, e = split_front_matter(raw)
    if s is None:
        raise SystemExit(f"{rel}: no front matter")
    alt_q = '"' + alt.replace('"', '\\"') + '"'
    new = {"image": f"image: {card_rel}{nl}", "image-alt": f"image-alt: {alt_q}{nl}"}
    body = lines[s + 1:e]
    for key in ("image", "image-alt"):
        idx = next((i for i, l in enumerate(body) if re.match(rf"^{key}:", l)), None)
        if idx is not None:
            body[idx] = new.pop(key)
    if new:
        # after the title lines, or at the top if none
        anchor = -1
        for i, l in enumerate(body):
            if re.match(r"^(title|subtitle|pagetitle|description|image|image-alt):", l):
                if i + 1 < len(body) and body[i + 1][:1] in (" ", "\t"):
                    continue  # a value that runs on: don't split it
                anchor = i
        for k, line in enumerate(new.values()):
            body.insert(anchor + 1 + k, line)
    out = "".join(lines[:s + 1] + body + lines[e:])
    if out != raw:
        path.write_bytes(out.encode("utf-8"))
        return True
    return False


# ---------------------------------------------------------------- drawing (Pillow)
def font_dir():
    d = Path(os.environ.get("OG_FONT_DIR", Path.home() / ".cache" / "jp-og-fonts"))
    d.mkdir(parents=True, exist_ok=True)
    return d


def load_fonts():
    paths = {}
    for k, rel in FONTS.items():
        p = font_dir() / urllib.request.unquote(rel.split("/")[-1])
        if not p.exists():
            print(f"downloading {p.name} (SIL OFL) from the Google Fonts repository")
            with urllib.request.urlopen(FONT_URL + rel, timeout=60) as r:
                p.write_bytes(r.read())
        paths[k] = p
    return paths


class Fonts:
    def __init__(self):
        self.paths = load_fonts()
        self.cache = {}

    def get(self, role, size, weight=None, width=None):
        from PIL import ImageFont
        key = (role, size, weight, width)
        if key not in self.cache:
            f = ImageFont.truetype(str(self.paths[role]), size)
            axes = f.get_variation_axes() if role != "mono" else []
            if axes:
                vals = []
                for a in axes:
                    name = a["name"].decode() if isinstance(a["name"], bytes) else str(a["name"])
                    if name.lower().startswith("w") and "ght" in name.lower():
                        vals.append(weight or a["default"])
                    elif name.lower().startswith("w"):
                        vals.append(width or a["default"])
                    else:
                        vals.append(a["default"])
                f.set_variation_by_axes(vals)
            self.cache[key] = f
        return self.cache[key]


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def wrap(text, font, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if font.getlength(t) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def background():
    from PIL import Image, ImageChops, ImageDraw
    # diagonal gradient, lighter at the top left
    down = Image.linear_gradient("L").resize((W, H))
    across = Image.linear_gradient("L").rotate(90).transpose(Image.FLIP_LEFT_RIGHT).resize((W, H))
    grad = ImageChops.add(down, across, scale=2.0)
    a, b = Image.new("RGB", (W, H), BG_BOTTOM_RIGHT), Image.new("RGB", (W, H), BG_TOP_LEFT)
    g = Image.composite(a, b, grad)
    # the hexagon grid of the site's hero, faint, fading out from the left
    lines = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(lines)
    s = 34.64  # tile 34.64 x 60, as in styles/theme.scss
    for row in range(-1, int(H / 60) + 2):
        for col in range(-1, int(W / s) + 2):
            x0, y0 = col * s, row * 60
            pts = [(x0 + 17.32, y0), (x0 + 34.64, y0 + 10), (x0 + 34.64, y0 + 30), (x0 + 17.32, y0 + 40), (x0, y0 + 30), (x0, y0 + 10)]
            d.line(pts + [pts[0]], fill=255, width=1)
            d.line([(x0 + 17.32, y0 + 40), (x0 + 17.32, y0 + 60)], fill=255, width=1)
    mask = Image.radial_gradient("L").resize((int(W * 1.3), int(H * 1.6)))
    m = Image.new("L", (W, H), 255)
    m.paste(mask, (int(-W * 0.4), int(-H * 0.35)))
    m = m.point(lambda v: int((255 - v) * 0.10))
    alpha = Image.composite(m, Image.new("L", (W, H), 0), lines)
    g.paste(Image.new("RGB", (W, H), ACCENT), (0, 0), alpha)
    return g


def rounded(img, r):
    from PIL import Image, ImageDraw
    m = Image.new("L", (img.width * 3, img.height * 3), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, m.width - 1, m.height - 1], r * 3, fill=255)
    return m.resize(img.size, Image.LANCZOS)


def cover(img, w, h):
    from PIL import Image
    s = max(w / img.width, h / img.height)
    img = img.resize((max(w, round(img.width * s)), max(h, round(img.height * s))), Image.LANCZOS)
    return img.crop((0, 0, w, h))


def montage(spec, box_w):
    from PIL import Image
    cols, gap = spec["cols"], 10
    thumbs = [Image.open(REPO / "images" / "thumbs" / f"{t}.webp").convert("RGB") for t in spec["thumbs"]]
    rows = math.ceil(len(thumbs) / cols)
    cw = (box_w - gap * (cols - 1)) // cols
    ch = round(cw * 627 / 1200)
    out = Image.new("RGBA", (cols * cw + gap * (cols - 1), rows * ch + gap * (rows - 1)), (0, 0, 0, 0))
    for k, t in enumerate(thumbs):
        tile = cover(t, cw, ch)
        out.paste(tile, ((k % cols) * (cw + gap), (k // cols) * (ch + gap)), rounded(tile, 5))
    return out


def topo_rings(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(idx):
        pts = []
        for a in idx:
            seg = arcs[a] if a >= 0 else arcs[~a][::-1]
            pts.extend(seg if not pts else seg[1:])
        return pts

    return arcs, ring


def ssd_map(spec, fonts, box_w, box_h):
    """The review's hero map for one month (light colours), drawn from work/ssd-review/ssd-review-data.json."""
    from PIL import Image, ImageDraw
    data = json.loads((REPO / "work" / "ssd-review" / "ssd-review-data.json").read_text(encoding="utf-8"))
    topo = data["topology"]
    geoms = topo["objects"]["counties"]["geometries"]
    m = data["months"].index(spec["month"])
    arcs, ring = topo_rings(topo)
    # azimuthal equal-area, centred on South Sudan as on the page (rotate [-30.05, -7.86])
    lam0, phi1 = math.radians(30.05), math.radians(7.86)

    def proj(lon, lat):
        lam, phi = math.radians(lon) - lam0, math.radians(lat)
        k = math.sqrt(2 / (1 + math.sin(phi1) * math.sin(phi) + math.cos(phi1) * math.cos(phi) * math.cos(lam)))
        return k * math.cos(phi) * math.sin(lam), -k * (math.cos(phi1) * math.sin(phi) - math.sin(phi1) * math.cos(phi) * math.cos(lam))

    S = 3  # supersampling
    pw, ph = box_w * S, box_h * S
    pad = 22 * S
    label_h = 64 * S
    legend_h = 58 * S
    allp = [proj(*p) for a in arcs for p in a]
    x0, x1 = min(p[0] for p in allp), max(p[0] for p in allp)
    y0, y1 = min(p[1] for p in allp), max(p[1] for p in allp)
    mw, mh = pw - 2 * pad, ph - 2 * pad - legend_h - label_h
    k = min(mw / (x1 - x0), mh / (y1 - y0))
    ox = pad + (mw - k * (x1 - x0)) / 2 - k * x0
    oy = pad + label_h + (mh - k * (y1 - y0)) / 2 - k * y0
    xy = lambda p: (ox + k * proj(*p)[0], oy + k * proj(*p)[1])

    img = Image.new("RGB", (pw, ph), VIZ["surface"])
    d = ImageDraw.Draw(img)
    breaks = [0.1, 0.25, 0.5, 1, 2, 5]
    ramp = [hexrgb(c) for c in VIZ["water"]]
    use = {}
    for gi, g in enumerate(geoms):
        for a in g["arcs"][0]:
            use.setdefault(a if a >= 0 else ~a, []).append(gi)
    for gi, g in enumerate(geoms):
        km = data["newKm2"][gi][m]
        if km is None:
            col = VIZ["nodata"]
        else:
            v = km / g["properties"]["area"] * 100
            c = 0
            while c < len(breaks) and v >= breaks[c]:
                c += 1
            col = ramp[c]
        d.polygon([xy(p) for p in ring(g["arcs"][0])], fill=col, outline=VIZ["surface"], width=2)
    state_col = tuple(round((a + b) / 2) for a, b in zip(VIZ["ink2"], VIZ["surface"]))
    for a, gs in use.items():
        pts = [xy(p) for p in arcs[a]]
        if len(gs) == 1:
            d.line(pts, fill=VIZ["ink2"], width=3, joint="curve")
        elif geoms[gs[0]]["properties"]["state"] != geoms[gs[1]]["properties"]["state"]:
            d.line(pts, fill=state_col, width=3, joint="curve")
    # legend: seven steps with the page's ticks
    lx, ly = pad, ph - pad - legend_h + 18 * S
    lw = min(pw - 2 * pad, 330 * S)
    sw = lw / 7
    f_t = fonts.get("body", 15 * S, weight=600)
    f_k = fonts.get("body", 13 * S, weight=400)
    d.text((lx, ly - 2 * S), "New open water, % of each county", font=f_t, fill=VIZ["ink"], anchor="ls")
    for i, c in enumerate(ramp):
        d.rectangle([lx + i * sw + S, ly + 6 * S, lx + (i + 1) * sw - S, ly + 18 * S], fill=c)
    for i, t in enumerate(["0.1", "0.25", "0.5", "1", "2", "5"]):
        d.text((lx + (i + 1) * sw, ly + 34 * S), t, font=f_k, fill=VIZ["ink2"], anchor="ms")
    # the month and the national total, as in the hero
    months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    y, mo = spec["month"].split("-")
    f_m = fonts.get("head", 30 * S, weight=700, width=87.5)
    f_y = fonts.get("head", 30 * S, weight=500, width=87.5)
    f_n = fonts.get("mono", 14 * S)
    name = months[int(mo) - 1]
    d.text((pad, pad + 26 * S), name, font=f_m, fill=VIZ["ink"], anchor="ls")
    d.text((pad + f_m.getlength(name) + 9 * S, pad + 26 * S), y, font=f_y, fill=VIZ["ink2"], anchor="ls")
    total = data["national"]["new_km2"][m]
    d.text((pad, pad + 50 * S), f"{total:,.0f} km² of new water", font=f_n, fill=VIZ["ink2"], anchor="ls")
    return img.resize((box_w, box_h), Image.LANCZOS)


def first_image(rel, text):
    for m in re.finditer(r'!\[[^\]]*\]\(([^)\s]+)|<img[^>]+src="([^"]+)"', text):
        src = m.group(1) or m.group(2)
        if src.startswith(("http:", "https:", "data:")) or src.endswith(".svg"):
            continue
        p = ((REPO / rel).parent / src).resolve()
        if p.is_file():
            return p.relative_to(REPO).as_posix()
    return None


def visual_for(rel, cfg, text, items):
    if "visual" in cfg:
        return cfg["visual"]
    src = first_image(rel, text)
    if not src:
        item = items.get(Path(rel).name) if rel.startswith("work/") else None
        if item and item.get("image"):
            src = ((REPO / "work") / item["image"]).resolve().relative_to(REPO).as_posix()
    return {"kind": "image", "src": src} if src else None


def draw_card(rel, fonts, items):
    from PIL import Image, ImageDraw
    meta, text = front_matter(rel)
    cfg = PAGES.get(rel, {})
    item = items.get(Path(rel).name) if rel.startswith("work/") else None
    title = meta.get("title") or meta.get("pagetitle") or Path(rel).stem
    line = cfg.get("line") or (item or {}).get("description") or meta.get("subtitle") or meta.get("description") or ""
    eyebrow = cfg.get("eyebrow") or (item or {}).get("subtitle") or ""
    caption = cfg.get("caption", "")
    vis = visual_for(rel, cfg, text, items)

    card = background()
    d = ImageDraw.Draw(card)
    margin = 60
    cap_h = 30 if caption else 0
    max_h = H - 2 * margin - cap_h

    # visual, right-aligned
    vimg = None
    if vis:
        if vis["kind"] == "image":
            vimg = Image.open(REPO / vis["src"]).convert("RGB")
            if "crop" in vis:
                vimg = vimg.crop(vis["crop"])
            aspect = vimg.width / vimg.height
        elif vis["kind"] == "montage":
            aspect = None
        elif vis["kind"] == "ssd-map":
            aspect = 1.25
        max_w = 590 if (aspect or 1.5) >= 1.2 else 470
        if vis["kind"] == "montage":
            vimg = montage(vis, max_w if vis["cols"] > 2 else 470)
            if vimg.height > max_h:
                vimg = vimg.resize((round(vimg.width * max_h / vimg.height), max_h), Image.LANCZOS)
        else:
            vw = min(max_w, round(max_h * aspect))
            vh = round(vw / aspect)
            if vis["kind"] == "ssd-map":
                vimg = ssd_map(vis, fonts, vw, vh)
            else:
                vimg = vimg.resize((vw, vh), Image.LANCZOS)
        vx = W - margin - vimg.width
        vy = (H - vimg.height - cap_h) // 2
        if vimg.mode == "RGBA":
            card.paste(vimg, (vx, vy), vimg)
        else:
            card.paste(vimg, (vx, vy), rounded(vimg, 8))
            d.rounded_rectangle([vx - 1, vy - 1, vx + vimg.width, vy + vimg.height], 9, outline=(0x2E, 0x4C, 0x55), width=1)
        if caption:
            d.text((W - margin, vy + vimg.height + 22), caption.upper(), font=fonts.get("mono", 13), fill=MUTED, anchor="rs")
        text_right = vx - 52
    else:
        text_right = W - margin

    # text column
    tx, tw = margin, text_right - margin
    y = margin + 8
    if eyebrow:
        e = eyebrow.upper()
        spaced = lambda f: sum(f.getlength(ch) + f.size * 0.12 for ch in e)
        f_e = fonts.get("mono", 16)
        while spaced(f_e) > tw and f_e.size > 11:
            f_e = fonts.get("mono", f_e.size - 1)
        # letter-spaced, like the site's eyebrows
        x = tx
        for ch in e:
            d.text((x, y + 14), ch, font=f_e, fill=ACCENT, anchor="ls")
            x += f_e.getlength(ch) + f_e.size * 0.12
        y += 44
    size = 64
    while True:
        f_t = fonts.get("head", size, weight=700, width=87.5)
        tl = wrap(title, f_t, tw)
        if len(tl) <= 4 or size <= 34:
            break
        size -= 4
    lh = round(size * 1.08)
    for t in tl:
        d.text((tx, y + size * 0.82), t, font=f_t, fill=(0xFF, 0xFF, 0xFF), anchor="ls")
        y += lh
    y += 14
    if line:
        ls = 25
        while True:
            f_l = fonts.get("body", ls, weight=400)
            ll = wrap(line, f_l, tw)
            if len(ll) <= 4 or ls <= 18:
                break
            ls -= 1
        bottom_limit = H - margin - 44
        for t in ll:
            if y + ls * 1.35 > bottom_limit:
                break
            d.text((tx, y + ls * 0.95), t, font=f_l, fill=(0xB9, 0xCB, 0xD0), anchor="ls")
            y += round(ls * 1.35)
    # site address, as on images/og_card.jpg
    by = H - margin + 2
    d.ellipse([tx, by - 13, tx + 10, by - 3], fill=ACCENT)
    d.text((tx + 22, by), "jackphilpott.github.io", font=fonts.get("body", 22, weight=500), fill=FG, anchor="ls")

    alt = f"Preview card for “{title}”: {cfg.get('alt', 'an image from the page')}." if vis else f"Preview card for “{title}”."
    return card, alt


def save(card, path):
    import io
    path.parent.mkdir(parents=True, exist_ok=True)
    for q in (88, 84, 80, 76, 72):
        buf = io.BytesIO()
        card.save(buf, "JPEG", quality=q, optimize=True, progressive=True, subsampling=0 if q >= 80 else 2)
        if buf.tell() <= MAX_BYTES:
            break
    path.write_bytes(buf.getvalue())
    return q, buf.tell()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="check that every page has a card; draws nothing")
    ap.add_argument("--page", action="append", help="a page to (re)make, e.g. work/methane-s5p.qmd; repeatable")
    ap.add_argument("--no-front-matter", action="store_true", help="draw the cards but leave the pages unchanged")
    a = ap.parse_args()
    if a.check:
        return check()
    todo = pages()
    if a.page:
        want = [Path(p).as_posix().lstrip("./") for p in a.page]
        unknown = [p for p in want if p not in todo]
        if unknown:
            raise SystemExit(f"not a page of the site: {', '.join(unknown)}")
        todo = want
    fonts, items = Fonts(), work_items()
    for rel in todo:
        card, alt = draw_card(rel, fonts, items)
        out = card_path(rel)
        q, n = save(card, out)
        changed = False
        if not a.no_front_matter:
            changed = write_front_matter(rel, os.path.relpath(out, (REPO / rel).parent).replace(os.sep, "/"), alt)
        print(f"{rel} -> {out.relative_to(REPO).as_posix()} ({n // 1024} KB, quality {q}){' + front matter' if changed else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
