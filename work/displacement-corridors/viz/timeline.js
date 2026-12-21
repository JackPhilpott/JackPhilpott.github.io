// A short timeline lane: dated events, each with a source, as context beside the charts. Never a cause.
import { el, html, svgEl, svgText, load } from "./common.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = (d) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const frac = (d) => +d.slice(0, 4) + (+d.slice(5, 7) - 1) / 12 + (+d.slice(8, 10) - 1) / 365;

export async function mountTimeline(root, opts = {}) {
  const o = { base: "./", ...opts };
  const T = await load(`${o.base}data/timeline.json`);
  const ev = T.events.slice().sort((a, b) => a.date.localeCompare(b.date));
  root.classList.add("jpv", "viz-timeline");
  root.append(html("p", "stat", `${ev.length} dated events, each with a source. <b>Context beside the numbers, not an explanation of them.</b>`));
  const y0 = 2015;
  const y1 = 2026;
  const W = 760;
  const H = 70;
  const m = 24;
  const x = (f) => m + ((f - y0) / (y1 - y0)) * (W - 2 * m);
  const lane = el("div", "lane");
  // The lane is exposed, not hidden: its marks take focus, so a hidden lane would hide focusable content
  // from screen readers (B26). The axis and its year labels are decoration; each mark carries its label.
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "group" });
  svg.setAttribute("aria-label", `Timeline lane, ${y0} to ${y1 - 1}: ${ev.length} numbered marks, one per event; each highlights its entry in the list below.`);
  svg.append(svgEl("line", { x1: m, x2: W - m, y1: 40, y2: 40, class: "axis" }));
  for (let y = y0; y <= y1; y++) {
    svg.append(svgEl("line", { x1: x(y), x2: x(y), y1: 36, y2: 44, class: "axis" }));
    if (y % 2 === 1 && y < y1) svg.append(svgText({ x: x(y), y: 62, class: "mono", "text-anchor": "middle", "aria-hidden": "true" }, String(y)));
  }
  const marks = [];
  ev.forEach((e, i) => {
    const cx = x(frac(e.date));
    const up = i % 2 === 0;
    const g = svgEl("g", { class: "mark", tabindex: "0", role: "button" });
    g.setAttribute("aria-label", `${fmtDate(e.date)}: ${e.label}`);
    g.append(svgEl("line", { x1: cx, x2: cx, y1: 40, y2: up ? 22 : 40, stroke: "var(--viz-highlight)", "stroke-width": 1.5 }));
    g.append(svgEl("circle", { cx, cy: up ? 16 : 40, r: 9, fill: "var(--viz-surface)", stroke: "var(--viz-highlight)", "stroke-width": 2 }));
    g.append(svgText({ x: cx, y: (up ? 16 : 40) + 4, class: "mono", "text-anchor": "middle", "font-weight": 600, "aria-hidden": "true" }, String(i + 1)));
    g.style.cursor = "pointer";
    svg.append(g);
    marks.push(g);
  });
  lane.append(svg);
  root.append(lane);
  const list = el("ol", "events");
  const items = ev.map((e, i) => {
    const li = html(
      "li",
      null,
      `<time datetime="${e.date}">${i + 1} · ${fmtDate(e.date)}</time><div><b>${e.label}.</b> ${e.text} <small><a href="${e.url}">${e.source}</a></small></div>`
    );
    list.append(li);
    return li;
  });
  root.append(list);
  const hi = (i) => items.forEach((li, j) => li.classList.toggle("hi", i === j));
  marks.forEach((g, i) => {
    g.addEventListener("mouseenter", () => hi(i));
    g.addEventListener("mouseleave", () => hi(-1));
    g.addEventListener("focus", () => hi(i));
    g.addEventListener("blur", () => hi(-1));
    g.addEventListener("click", () => items[i].scrollIntoView({ block: "nearest", behavior: "smooth" }));
    g.addEventListener("keydown", (k) => {
      if (k.key === "Enter" || k.key === " ") {
        k.preventDefault();
        items[i].querySelector("a")?.focus();
      }
    });
  });
  root.append(html("p", "source", `Sources: one per event, linked above (${T.meta.file} in the repo).`));
  return {};
}
