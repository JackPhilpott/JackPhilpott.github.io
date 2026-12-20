// What the arcs hide: new internal displacements in a year (IDMC) beside the change in the
// country's people abroad (UNHCR) over the same year. Two modes: the 2024 floods in Niger, Chad
// and Nigeria; then Sudan's 2023 war year added on the same scale. Shown as a unit chart (one dot
// per 20,000: displacements for IDMC, people for UNHCR, re-dealt between modes); the paired bars and the table are the text
// alternative, behind the Table button. Decisions B13 (licence line), D7 (association only).
import { V, el, html, button, num, signed, dec, load, idmcLine, unhcrLine, source, table, params } from "./common.js";
import { createUnits, UNIT } from "./units.js";

const MODES = {
  floods: { picks: [["NER", 2024, "disaster_new"], ["TCD", 2024, "disaster_new"], ["NGA", 2024, "disaster_new"]], title: "The 2024 floods" },
  sudan: {
    picks: [["SDN", 2023, "conflict_new"], ["NER", 2024, "disaster_new"], ["TCD", 2024, "disaster_new"], ["NGA", 2024, "disaster_new"]],
    title: "Sudan's war year, on the same scale",
  },
};
const WHAT = { disaster_new: "new disaster displacements inside", conflict_new: "new conflict displacements inside" };
const SHORT = { disaster_new: "new displacements inside, floods", conflict_new: "new displacements inside, conflict" };
const COLOR = { disaster_new: V.cat[4], conflict_new: V.highlight };
const CLS = { disaster_new: "disaster", conflict_new: "conflict" };

export async function mountHidden(root, opts = {}) {
  const o = { base: "./", mode: "floods", controls: true, view: params.get("view") === "bars" ? "bars" : "units", ...opts };
  const D = await load(`${o.base}data/hidden.json`);
  let mode = o.mode;
  let view = o.view;
  root.classList.add("jpv", "viz-hidden");
  const controls = el("div", "controls");
  const btns = {};
  if (o.controls) {
    for (const [k, m] of Object.entries(MODES)) {
      btns[k] = button(m.title, k === mode);
      btns[k].addEventListener("click", () => setMode(k));
      controls.append(btns[k]);
    }
  }
  const tableBtn = button("Table", view === "bars");
  controls.append(tableBtn);
  root.append(controls);
  const stat = el("p", "stat");
  root.append(stat);

  // the unit chart
  const unitsHost = el("div");
  root.append(unitsHost);
  const units = createUnits(unitsHost, { unit: UNIT });
  const unitKey = html(
    "div",
    "legendrow",
    `<span class="viz-key">each dot ${num(UNIT)}</span>` +
      `<span class="viz-key"><i class="udot in disaster key"></i> new displacements inside the country, floods (IDMC)</span>` +
      `<span class="viz-key"><i class="udot in conflict key"></i> new displacements inside the country, conflict (IDMC)</span>` +
      `<span class="viz-key"><i class="udot out key"></i> one more person abroad at the year's end (UNHCR)</span>`
  );
  root.append(unitKey);

  // the bars: the text alternative, with the table
  const alt = el("div", "altwrap");
  const pairs = el("div", "pairs");
  pairs.setAttribute("role", "img");
  alt.append(pairs);
  const barKey = html(
    "div",
    "legendrow",
    `<span class="viz-key"><span class="key-box" style="background:${V.cat[4]}"></span> new disaster displacements inside (IDMC)</span>` +
      `<span class="viz-key"><span class="key-box" style="background:${V.highlight}"></span> new conflict displacements inside (IDMC)</span>` +
      `<span class="viz-key"><span class="key-box" style="background:${V.cat[0]}"></span> change in people abroad over the year (UNHCR)</span>`
  );
  alt.append(barKey);
  const tableWrap = el("div", "tablewrap");
  alt.append(tableWrap);
  root.append(alt);
  const summary = el("p", "vh");
  root.append(summary);

  const ratios = D.idps_per_person_abroad_median;
  const order = Object.entries(ratios).sort((a, b) => b[1] - a[1]);
  const chips = el("ul", "chips");
  chips.setAttribute("aria-label", "Internally displaced people for every one abroad, median of 2010 to 2025 (IDMC conflict stock over UNHCR stock abroad)");
  for (const [iso, m] of order) chips.append(el("li", `chip${iso === "MLI" ? " hi" : ""}`, `${D.countries[iso].name} ${dec(m)}`));
  const chipLabel = el("p", "stat", "Inside for every one abroad, median 2010 to 2025: ");
  chipLabel.append(chips);
  root.append(chipLabel);
  source(root, [idmcLine(D.meta.sources.idmc), unhcrLine(D.meta.sources.unhcr), "A description of two series side by side, not a cause."]);

  const picks = (k) =>
    MODES[k].picks.map(([iso, y, col]) => {
      const r = D.countries[iso].rows.find((x) => x.year === y);
      return { key: iso, iso, name: D.countries[iso].name, year: y, col, cls: CLS[col], inside: r[col], abroad: r.abroad_change, abroadStock: r.abroad, insideLabel: SHORT[col] };
    });
  const buildTable = () =>
    table(
      "New internal displacements in the year (IDMC, CC BY-NC-SA 3.0 IGO) and the change in people abroad over the same year (UNHCR, refugees and asylum-seekers).",
      ["Country", { label: "Year" }, { label: "Measure" }, { label: "New displacements inside", n: true }, { label: "Change in people abroad", n: true }, { label: "People abroad at year end", n: true }],
      picks(mode).map((p) => [p.name, String(p.year), WHAT[p.col], num(p.inside), signed(p.abroad), num(p.abroadStock)])
    );

  function bar(label, v, max, color, signedLabel) {
    const b = el("div", "bar");
    b.style.setProperty("--c", color);
    const track = el("div", "track");
    const fill = el("div", `fill${v < 0 ? " neg" : ""}`);
    fill.style.width = `${Math.max(0.3, (100 * Math.abs(v)) / max)}%`;
    track.append(fill);
    b.append(track, html("div", "lab", `<span>${label}</span><b>${signedLabel ? signed(v) : num(v)}</b>`));
    return b;
  }
  function renderBars(rows) {
    const max = Math.max(...rows.map((r) => Math.max(Math.abs(r.inside), Math.abs(r.abroad))));
    pairs.replaceChildren();
    for (const r of rows) {
      const pair = el("div", "pair");
      const bars = el("div", "bars");
      bars.append(bar(WHAT[r.col], r.inside, max, COLOR[r.col], false), bar("change in people abroad", r.abroad, max, V.cat[0], true));
      pair.append(html("div", "who", `${r.name}<small>${r.year}</small>`), bars);
      pairs.append(pair);
    }
    pairs.setAttribute("aria-label", `Paired bars. ${rows.map((r) => `${r.name} ${r.year}: ${num(r.inside)} ${WHAT[r.col]}, ${signed(r.abroad)} abroad`).join("; ")}.`);
    tableWrap.replaceChildren(buildTable());
  }
  function applyView() {
    const bars = view === "bars";
    alt.hidden = !bars;
    unitsHost.hidden = bars;
    unitKey.hidden = bars;
    tableBtn.setAttribute("aria-pressed", String(bars));
    root.classList.toggle("view-bars", bars);
  }
  function render({ animate = true } = {}) {
    const rows = picks(mode);
    const f = D.meta.floods_2024;
    stat.innerHTML =
      mode === "floods"
        ? `2024: <b>${num(f.inside)}</b> new disaster displacements inside Niger, Chad and Nigeria; their people abroad rose by <b>${signed(f.abroad_change)}</b> in all, one for every ${dec(f.inside_per_one_abroad, 1)} displacements at home.`
        : `Sudan, 2023: <b>${num(rows[0].inside)}</b> new conflict displacements inside and <b>${signed(rows[0].abroad)}</b> abroad in one year.`;
    summary.textContent = rows.map((r) => `${r.name} ${r.year}: ${num(r.inside)} ${WHAT[r.col]}, ${signed(r.abroad)} people abroad over the year`).join("; ") + ".";
    units.show(rows, { animate });
    renderBars(rows);
    for (const [k, b] of Object.entries(btns)) b.setAttribute("aria-pressed", String(k === mode));
  }
  function setMode(k) {
    if (!MODES[k] || k === mode) return;
    mode = k;
    render();
  }
  function setView(v) {
    view = v;
    applyView();
    if (!unitsHost.hidden) units.show(picks(mode), { animate: false });
  }
  tableBtn.addEventListener("click", () => setView(view === "bars" ? "units" : "bars"));
  applyView();
  render({ animate: false });
  return { setMode, setView, get mode() { return mode; } };
}
