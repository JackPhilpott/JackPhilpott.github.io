// A unit chart: one dot per UNIT. For each country-year, the new internal displacements (IDMC, which
// counts movements: one person displaced twice is counted twice) sit in one block; the change in people
// abroad at the year's end (UNHCR) sits past a divider. The legend carries the units. Changing the rows re-deals the dots with a FLIP animation through
// the Web Animations API, as the site's GLEAM page does; no chart library. Decisions B13, D7.
import { V, el, html, num, signed } from "./common.js";

export const UNIT = 20000;
const DUR = 900;

export function createUnits(host, { unit = UNIT } = {}) {
  host.classList.add("units");
  host.setAttribute("aria-hidden", "true");
  const dots = new Map(); // key -> {el, x, y}
  let current = null;
  const tf = (p) => `translate(${p.x}px, ${p.y}px)`;
  const motion = () => !V.reducedMotion();

  function geometry() {
    const W = host.clientWidth || 600;
    const wide = W >= 560;
    const s = wide ? 8 : 6;
    const gap = 2;
    const step = s + gap;
    const labelW = wide ? 128 : 0;
    const outCols = 8;
    const divider = 22;
    const outW = Math.max(outCols * step, 112); // room for "+826,799 abroad" under the block
    const inCols = Math.max(10, Math.floor((W - labelW - divider - outW) / step));
    return { W, wide, s, gap, step, labelW, outCols, divider, inCols };
  }
  const count = (v) => (v == null || v <= 0 ? 0 : Math.max(1, Math.round(v / unit)));

  // Lay the rows out: returns slots keyed by dot identity, labels and the total height.
  function layout(rows, g) {
    const slots = new Map();
    const labels = [];
    let y = 0;
    for (const r of rows) {
      const nIn = count(r.inside);
      const nOut = count(r.abroad);
      const rowsIn = Math.ceil(nIn / g.inCols);
      const rowsOut = Math.ceil(nOut / g.outCols);
      const top = y + (g.wide ? 0 : 20);
      for (let k = 0; k < nIn; k++) slots.set(`${r.key}:in:${k}`, { x: g.labelW + (k % g.inCols) * g.step, y: top + Math.floor(k / g.inCols) * g.step, cls: `in ${r.cls}` });
      const x0 = g.labelW + g.inCols * g.step + g.divider;
      for (let k = 0; k < nOut; k++) slots.set(`${r.key}:out:${k}`, { x: x0 + (k % g.outCols) * g.step, y: top + Math.floor(k / g.outCols) * g.step, cls: `out${r.abroad < unit / 2 ? " part" : ""}` });
      const h = Math.max(rowsIn, rowsOut, 1) * g.step;
      labels.push({ r, top, h, x0, nIn, nOut });
      y = top + h + (g.wide ? 26 : 40); // a narrow frame wraps the inside count label to two lines (B28)
    }
    return { slots, labels, height: y };
  }

  function show(rows, { animate = true } = {}) {
    const g = geometry();
    host.style.setProperty("--s", `${g.s}px`);
    const L = layout(rows, g);
    const anim = animate && motion() && current !== null;
    host.style.height = `${L.height}px`;
    // dots that go away
    for (const [key, d] of dots) {
      if (L.slots.has(key)) continue;
      if (anim) {
        const a = d.el.animate([{ transform: tf(d), opacity: 1 }, { transform: `${tf(d)} scale(0)`, opacity: 0 }], { duration: 240, easing: "ease-in" });
        a.onfinish = () => d.el.remove();
      } else d.el.remove();
      dots.delete(key);
    }
    // dots that move or appear
    let born = 0;
    for (const [key, slot] of L.slots) {
      let d = dots.get(key);
      if (d) {
        d.el.getAnimations().forEach((a) => a.cancel());
        const from = { x: d.x, y: d.y };
        d.el.className = `udot ${slot.cls}`;
        d.el.style.transform = tf(slot);
        if (anim && (from.x !== slot.x || from.y !== slot.y)) {
          d.el.animate([{ transform: tf(from) }, { transform: tf(slot) }], { duration: DUR, delay: Math.random() * 120, easing: "cubic-bezier(.45,0,.25,1)", fill: "backwards" });
        }
        d.x = slot.x;
        d.y = slot.y;
      } else {
        const i = el("i", `udot ${slot.cls}`);
        i.style.transform = tf(slot);
        host.append(i);
        d = { el: i, x: slot.x, y: slot.y };
        dots.set(key, d);
        if (anim) i.animate([{ transform: `${tf(slot)} scale(0)`, opacity: 0 }, { transform: tf(slot), opacity: 1 }], { duration: 320, delay: DUR * 0.6 + Math.min(600, born++ * 2), easing: "cubic-bezier(.2,.8,.3,1.2)", fill: "backwards" });
      }
    }
    // labels: the country, then the two counts under their blocks
    host.querySelectorAll(".ulabel, .udiv").forEach((n) => n.remove());
    for (const { r, top, h, x0, nIn, nOut } of L.labels) {
      const who = html("div", "ulabel who", `<b>${r.name}</b><small>${r.year}</small>`);
      who.style.transform = `translate(0px, ${g.wide ? top : top - 20}px)`;
      who.style.width = g.wide ? `${g.labelW - 10}px` : `${g.W}px`;
      const inL = html("div", "ulabel count", `<b>${num(r.inside)}</b> ${r.insideLabel}${nIn ? "" : ""}`);
      inL.style.transform = `translate(${g.labelW}px, ${top + h + 2}px)`;
      inL.style.maxWidth = `${g.inCols * g.step - 2}px`; // stays under its block, wrapping if it must (B28)
      const outL = html("div", "ulabel count out", `<b>${signed(r.abroad)}</b> abroad${nOut === 0 ? "" : ""}`);
      outL.style.transform = `translate(${x0}px, ${top + h + 2}px)`;
      const div = el("div", "udiv");
      div.style.transform = `translate(${x0 - g.divider / 2}px, ${top}px)`;
      div.style.height = `${h}px`;
      div.title = "border";
      host.append(who, inL, outL, div);
      if (anim) [who, inL, outL, div].forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: DUR * 0.5, fill: "backwards" }));
    }
    current = rows;
  }
  // Re-lay the dots only when the width changes. show() sets the host's height, which also fires the
  // observer; re-showing on that would cancel the re-deal one frame after it starts (B26).
  let lastW = host.clientWidth;
  new ResizeObserver(() => {
    const w = host.clientWidth;
    if (w === lastW || !current) return;
    lastW = w;
    show(current, { animate: false });
  }).observe(host);
  return { show, unit };
}
