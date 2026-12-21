# Data behind the case-study page

Written by `scripts/build_visual_data.py` from `data/corridors.duckdb`; never edited by hand. Each
file's `meta` names its sources and says what the numbers are.

- `arcs.json`, `burkina.json`, `lakechad.json`, `returns.json`: UNHCR Refugee Population Statistics
  Database (CC BY 4.0 except where otherwise provided; [terms of use](https://www.unhcr.org/terms-use-datasets)),
  with World Bank population (CC BY 4.0) in `arcs.json`.
- `hidden.json`, `association.json`: derived in part from IDMC's Global Internal Displacement Database
  (GRID 2026 release), **CC BY-NC-SA 3.0 IGO**; `association.json` also uses UCDP GED 26.1 (CC BY 4.0).
- `countries.json`: Natural Earth 1:50m Admin 0 countries (public domain), simplified to 0.03°.
- `timeline.json`: the hand-made `data/timeline_events.csv`, one source per event.
