# jackphilpott.github.io

Source for my portfolio website, built with [Quarto](https://quarto.org) and published to GitHub Pages.

- `index.qmd`: home page (digital CV with selected work)
- `work/`: the Work gallery (`index.qmd` reads `items.yml`) and the case studies
- `about.qmd`: about, education, languages and contact
- `styles/`: light and dark themes; `styles/viz/` holds the house style for charts and maps (CSS, JavaScript and R, see its README)
- `images/`: images; `images/thumbs/` holds the 800 × 418 WebP thumbnails for the Work gallery, and `images/og/` the 1200 × 627 link-preview cards (Open Graph, LinkedIn), one per page
- `files/`: the downloadable CV (web version, no email address)
- `_extensions/`: the [closeread](https://closeread.dev) extension for scroll-driven pages
- `_includes/`: HTML added to every page; `a11y-fixes.html` hides a decorative navbar icon from screen readers if one is still a font glyph (a fallback: `inline_icons.py` already does this at build time)
- `_scripts/`: data preparation; `build_ssd_review_data.py` rebuilds `work/ssd-review/ssd-review-data.json` from the flood monitor's tables, `build_methane_data.py` rebuilds `work/methane/methane-data.json` from methane-s5p-explorer's committed outputs (standard library only; it downloads AWS Terrain Tiles for the per-cell elevations), and `make_og_cards.py` draws each page's link-preview card and sets `image:` and `image-alt:` in its front matter (needs Pillow; `--page <file>` for one page, `--check` fails if a page has no card; CI runs it before publishing), and `inline_icons.py`, run by Quarto after every render, swaps the Bootstrap Icons font glyphs for inline SVG so the 180 KB icon font never loads (standard library only)

To add a page, give it a card with `python _scripts/make_og_cards.py --page <file>.qmd`.

To add an item to the Work gallery, add an entry to `work/items.yml` (title, description, categories, path, image) and a thumbnail to `images/thumbs/`. Its categories are a type (Case study, Map, Report, Dashboard or Code) and at least one topic (IM & displacement, EO & climate, Surveys & statistics or Evaluation); the Work page's filter buttons combine the two.

To preview locally: `quarto preview`. Pushing to `main` renders the site and publishes it to the `gh-pages` branch.

## Licence

The code in this repository (Quarto configuration, styles and scripts) is released under the MIT licence; see LICENSE. The site's text, CV and photos are not covered by that licence and may not be reused without permission. Thumbnails of REACH and FAO publications belong to their publishers and link to the originals. `work/ssd-review/ssd-review-data.json` is derived from the south-sudan-flood-drought-monitor tables (ODbL 1.0) and OCHA COD-AB county boundaries via HDX (CC BY-IGO). The radar images in `images/valencia/` are WebP copies of the web map layers of valencia-2024-flood-mapping and contain modified Copernicus Sentinel data (2023-2024). `work/methane/methane-data.json` contains modified Copernicus Sentinel data 2023-2025 (from methane-s5p-explorer's outputs), Natural Earth lines (public domain) and per-cell elevations averaged from AWS Terrain Tiles (SRTM and GMTED2010 courtesy of the U.S. Geological Survey; ETOPO1 from NOAA); the methane page's 3D map loads MapLibre GL JS (BSD-3-Clause) and the same terrain tiles when a reader opens it. `work/gleam/gleam-data.json` holds figures quoted from FAO's news release on *Pathways towards lower emissions* (FAO, 2023, [doi:10.4060/cc9029en](https://doi.org/10.4060/cc9029en)); the GLEAM page redraws them and copies no FAO images. `work/food-security-early-warning/data/map.json` and `rows.json` are derived from south-sudan-food-security-early-warning's backtest outputs: FEWS NET classifications and projections (source: Famine Early Warning Systems Network, under its attribution policy) and OCHA COD-AB county boundaries via HDX (CC BY-IGO), simplified. The closeread extension is MIT-licensed by its contributors (`_extensions/qmd-lab/closeread/LICENSE.md`). The icon paths in `_scripts/inline_icons.py` are from Bootstrap Icons v1.13.1 (MIT, The Bootstrap Authors).

Built with AI-assisted development, reviewed and tested by me. Images of maps and dashboards from the MSNA repositories use synthetic data.
