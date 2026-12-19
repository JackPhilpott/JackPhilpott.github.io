"""Swap Quarto's Bootstrap Icons font glyphs for inline SVG, after every render.

Quarto writes navbar icons as <i class="bi bi-NAME"></i>, which pulls in a 180 KB icon font
(with font-display: block, so the icons stay blank until it arrives) and its 99 KB stylesheet,
for four icons. This post-render step replaces each glyph with the icon's SVG, keeps its
accessibility attributes, and drops the icon stylesheet's link. An icon that is not in ICONS
stops the build, so the font cannot come back unnoticed.

Runs as a Quarto post-render script (see _quarto.yml); standard library only. Rendered files come
from QUARTO_PROJECT_OUTPUT_FILES; run by hand, it processes every HTML file under _site/.

Icon paths: Bootstrap Icons v1.13.1 (the version Quarto bundles), MIT licence,
Copyright (c) 2019-2024 The Bootstrap Authors, https://github.com/twbs/icons
"""

import os
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

ICONS = {
    "file-earmark-arrow-down": [
        "M8.5 6.5a.5.5 0 0 0-1 0v3.793L6.354 9.146a.5.5 0 1 0-.708.708l2 2a.5.5 0 0 0 .708 0l2-2a.5.5 0 0 0-.708-.708L8.5 10.293z",
        "M14 14V4.5L9.5 0H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2M9.5 3A1.5 1.5 0 0 0 11 4.5h2V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h5.5z",
    ],
    "github": [
        "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8",
    ],
    "grid-3x2-gap": [
        "M4 4v2H2V4zm1 7V9a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1m0-5V4a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1m5 5V9a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1m0-5V4a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1M9 4v2H7V4zm5 0h-2v2h2zM4 9v2H2V9zm5 0v2H7V9zm5 0v2h-2V9zm-3-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1zm1 4a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1z",
    ],
    "linkedin": [
        "M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zm-1.2-8.212c.837 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248S2.4 3.226 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z",
    ],
}

GLYPH = re.compile(r'<i class="bi bi-(?P<name>[a-z0-9-]+)"(?P<attrs>[^>]*)>\s*</i>')
ICON_CSS = re.compile(r'[ \t]*<link href="[^"]*site_libs/bootstrap/bootstrap-icons\.css" rel="stylesheet">\r?\n?')
LABEL = re.compile(r'aria-label="([^"]*)"')


def svg(name, attrs):
    label = LABEL.search(attrs)
    # a named icon (an icon-only link) keeps its name; one beside visible text is decorative
    a11y = f'role="img" aria-label="{label.group(1)}"' if label else 'aria-hidden="true" focusable="false"'
    paths = "".join(f'<path d="{d}"/>' for d in ICONS[name])
    return (f'<svg class="bi-svg bi-{name}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" '
            f'width="1em" height="1em" fill="currentColor" style="vertical-align:-.125em" {a11y}>{paths}</svg>')


def process(path):
    text = path.read_text(encoding="utf-8")
    unknown = sorted({m.group("name") for m in GLYPH.finditer(text) if m.group("name") not in ICONS})
    if unknown:
        return text, 0, unknown
    out, n = GLYPH.subn(lambda m: svg(m.group("name"), m.group("attrs")), text)
    if not re.search(r'class="[^"]*\bbi-[a-z]', re.sub(r'<svg class="bi-svg[^>]*>', "", out)):
        out = ICON_CSS.sub("", out)  # no font glyph left on the page: drop the icon stylesheet
    if out != text:
        path.write_text(out, encoding="utf-8", newline="")
    return out, n, []


def main():
    listed = os.environ.get("QUARTO_PROJECT_OUTPUT_FILES", "")
    files = [Path(p) for p in listed.splitlines() if p.endswith(".html")]
    if not listed:
        files = sorted((REPO / "_site").rglob("*.html"))
    total, failed = 0, []
    for f in files:
        f = f if f.is_absolute() else REPO / f
        if not f.is_file():
            continue
        _, n, unknown = process(f)
        total += n
        if unknown:
            failed.append(f"{f.relative_to(REPO).as_posix()}: no inline SVG for {', '.join(unknown)} (add it to ICONS)")
    for msg in failed:
        print("inline_icons: FAIL " + msg, file=sys.stderr)
    print(f"inline_icons: {total} icons inlined in {len(files)} files")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
