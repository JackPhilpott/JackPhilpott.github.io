// "Livestock emissions, square by square" (work/gleam-livestock-emissions.qmd).
// 100 squares (1% of livestock agrifood systems emissions, 2015 each) that gather into one
// block and re-deal into a new split when the reader picks a view (FLIP animation with the
// Web Animations API), plus dot rows for the intensity gaps and flip cards for the levers.
// Colours come from the house style (styles/viz/jp-viz.css) as CSS variables, so the
// light/dark toggle needs no redraw. Figures are in gleam-data.json, with their sources.
import * as V from "../../styles/viz/jp-viz.js";

const DATA_URL = new URL("gleam-data.json", import.meta.url);
const COLS = 20;
const BASE = 100;
const DUR = 1100; // ms, one view change
const MID = 0.42; // share of DUR spent gathering
const STEP_MS = 3600; // pause between views when playing

const fig = document.getElementById("units-fig");
const host = document.getElementById("units");
const says = document.getElementById("units-says");
const tabs = [...document.querySelectorAll(".g-tab")];
const playBtn = document.getElementById("units-play");

const motion = () => !V.reducedMotion();

// ---------------------------------------------------------------- the unit chart
let views = {};
let order = [];
let squares = []; // {el, x, y, visible}
let labelLayer;
let state = { view: null, slotOf: null, height: 0 };
let timers = [];
let playing = null;
let lastWidth = 0;

function geometry() {
  const W = host.clientWidth;
  const wide = W >= 600;
  const gap = wide ? 4 : 3;
  const labelW = wide ? Math.min(220, Math.round(W * 0.3)) : 0;
  const s = Math.max(9, Math.min(26, Math.floor((W - labelW - (COLS - 1) * gap) / COLS)));
  return { W, wide, gap, labelW, s, step: s + gap };
}

function labelFor(view, gr, gi, g) {
  const box = V.el("div", { class: `g-label v-${view.id} k-${gr.key}` });
  const head = V.el("div", { class: "g-label-head" },
    V.el("span", { class: "g-label-name", text: gr.label }),
    V.el("span", { class: "g-label-value", text: gr.value }));
  box.append(head);
  if (view.id === "future") {
    box.append(V.el("div", { class: "g-label-keys" },
      V.el("span", { class: "g-k" }, V.el("i", { class: "base" }), "2015 level"),
      V.el("span", { class: "g-k" }, V.el("i", { class: "added" }), "added by 2050")));
  } else if (gr.sub) {
    box.append(V.el("div", { class: "g-label-sub", text: gr.sub }));
  }
  box.style.width = g.wide ? `${g.labelW - 14}px` : `${g.W}px`;
  box.dataset.gi = gi;
  return box;
}

// Slots for one view: squares in rows of COLS, one block per group; labels to the left
// (wide) or above (narrow), each block as tall as its label needs.
function layout(view, g, labels) {
  const slots = [];
  const tops = [];
  const groupGap = g.wide ? 14 : 12;
  let y = 0;
  view.groups.forEach((gr, gi) => {
    const lh = labels[gi].offsetHeight;
    tops.push(y);
    if (!g.wide) y += lh + 4;
    const rows = Math.ceil(gr.squares / COLS);
    for (let i = 0; i < gr.squares; i++) {
      slots.push({ x: g.labelW + (i % COLS) * g.step, y: y + Math.floor(i / COLS) * g.step, gi, i, gr });
    }
    const h = rows * g.step - g.gap;
    y += g.wide ? Math.max(h, lh) : h;
    y += groupGap;
  });
  return { slots, tops, height: y - groupGap };
}

// The gathered block: all 100 squares as one 20 x 5 block at the top.
function gatherSlot(k, g) {
  return { x: g.labelW + (k % COLS) * g.step, y: Math.floor(k / COLS) * g.step };
}

function shuffled(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const tf = (p) => `translate(${p.x}px, ${p.y}px)`;

function currentPos(el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return null;
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}

function colourClass(view, slot) {
  if (view.id === "future") return slot.i < (slot.gr.base || BASE) ? "base" : "added";
  return `c${slot.gi + 1}`;
}

function setColour(sq, cls) {
  sq.el.className = `g-sq ${cls}`;
}

function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

function show(id, { animate = true, reshuffle = true } = {}) {
  const view = views[id];
  if (!view) return;
  clearTimers();
  const g = geometry();
  lastWidth = g.W;
  host.style.setProperty("--s", `${g.s}px`);
  const anim = animate && motion() && state.view !== null;

  // a change mid-move starts from where each square is now
  squares.forEach((sq) => {
    if (sq.el.getAnimations().length) {
      const p = currentPos(sq.el);
      if (p) { sq.x = p.x; sq.y = p.y; }
    }
  });

  // labels for the new view, measured before placing
  const fresh = V.el("div", { class: "g-labels measuring" });
  const labels = view.groups.map((gr, gi) => labelFor(view, gr, gi, g));
  fresh.append(...labels);
  host.append(fresh);
  const L = layout(view, g, labels);
  labels.forEach((lab, gi) => { lab.style.transform = `translate(0px, ${L.tops[gi]}px)`; });

  // which square goes to which slot: the first 100 slots get the base squares, dealt at random
  let slotOf = state.slotOf;
  if (reshuffle || !slotOf || state.view !== id) {
    const deal = shuffled(BASE);
    slotOf = new Array(squares.length).fill(-1);
    deal.forEach((sqId, k) => { slotOf[sqId] = k; });
    for (let k = BASE; k < L.slots.length; k++) slotOf[k] = k;
  }

  // gathered positions keep the current reading order, so the gather itself is calm
  const visibleNow = squares.map((sq, i) => ({ sq, i })).filter((d) => d.sq.visible && d.i < BASE);
  visibleNow.sort((a, b) => (a.sq.y - b.sq.y) || (a.sq.x - b.sq.x));
  const gatherIdx = new Map(visibleNow.map((d, k) => [d.i, k]));

  host.style.height = `${Math.max(L.height, 5 * g.step)}px`;

  squares.forEach((sq, i) => {
    const k = slotOf[i];
    const slot = k >= 0 ? L.slots[k] : null;
    const target = slot ? { x: slot.x, y: slot.y } : null;
    const cls = slot ? colourClass(view, slot) : "base";
    sq.el.getAnimations().forEach((a) => a.cancel());

    if (!anim) {
      if (target) {
        sq.el.style.transform = tf(target);
        sq.el.hidden = false;
        sq.x = target.x; sq.y = target.y; sq.visible = true;
        setColour(sq, cls);
      } else {
        sq.el.hidden = true;
        sq.visible = false;
      }
      return;
    }

    const delay = Math.round(Math.random() * 90);
    if (i < BASE) {
      const from = { x: sq.x, y: sq.y };
      const mid = gatherSlot(gatherIdx.has(i) ? gatherIdx.get(i) : i, g);
      sq.el.hidden = false;
      sq.el.style.transform = tf(target);
      sq.el.animate(
        [
          { transform: tf(from), easing: "cubic-bezier(.45,0,.25,1)" },
          { transform: tf(mid), offset: MID, easing: "cubic-bezier(.3,0,.2,1)" },
          { transform: tf(target) },
        ],
        { duration: DUR, delay, fill: "backwards" }
      );
      setColour(sq, "neutral");
      timers.push(setTimeout(() => setColour(sq, cls), DUR * MID + delay));
      sq.x = target.x; sq.y = target.y; sq.visible = true;
    } else if (target) {
      // squares added by 2050 appear after the deal
      sq.el.hidden = false;
      sq.el.style.transform = tf(target);
      setColour(sq, cls);
      const d = DUR * 0.85 + (i - BASE) * 14;
      sq.el.animate(
        [
          { transform: `${tf(target)} scale(0)`, opacity: 0 },
          { transform: tf(target), opacity: 1 },
        ],
        { duration: 320, delay: d, easing: "cubic-bezier(.2,.8,.3,1.2)", fill: "backwards" }
      );
      sq.x = target.x; sq.y = target.y; sq.visible = true;
    } else if (sq.visible) {
      const a = sq.el.animate(
        [
          { transform: tf(sq), opacity: 1 },
          { transform: `${tf(sq)} scale(0)`, opacity: 0 },
        ],
        { duration: 260, delay: (i - BASE) * 4, easing: "ease-in" }
      );
      a.onfinish = () => { sq.el.hidden = true; };
      sq.visible = false;
    }
  });

  // swap the labels at the middle of the move
  const old = labelLayer;
  labelLayer = fresh;
  if (anim) {
    fresh.classList.add("out");
    fresh.classList.remove("measuring");
    if (old) old.classList.add("out");
    timers.push(setTimeout(() => {
      if (old) old.remove();
      fresh.classList.remove("out");
    }, DUR * MID));
  } else {
    fresh.classList.remove("measuring");
    if (old) old.remove();
  }

  state = { view: id, slotOf, height: L.height };
  tabs.forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.view === id)));
  if (says.textContent !== view.says) says.textContent = view.says;
}

// Start: the total as one block, then dealt into the split by animal.
function showTotal() {
  const g = geometry();
  lastWidth = g.W;
  host.style.setProperty("--s", `${g.s}px`);
  host.style.height = `${5 * g.step - g.gap}px`;
  squares.forEach((sq, i) => {
    if (i < BASE) {
      const p = gatherSlot(i, g);
      sq.el.style.transform = tf(p);
      sq.x = p.x; sq.y = p.y; sq.visible = true; sq.el.hidden = false;
      setColour(sq, "neutral");
    } else {
      sq.el.hidden = true; sq.visible = false;
    }
  });
  labelLayer = V.el("div", { class: "g-labels" });
  const lab = V.el("div", { class: "g-label" },
    V.el("div", { class: "g-label-head" }, V.el("span", { class: "g-label-name", text: "Total, 2015" })));
  lab.style.width = g.wide ? `${g.labelW - 14}px` : `${g.W}px`;
  labelLayer.append(lab);
  host.append(labelLayer);
  if (!g.wide) {
    // narrow: the label sits above the block
    const lh = lab.offsetHeight + 4;
    squares.forEach((sq) => { if (sq.visible) { sq.y += lh; sq.el.style.transform = tf(sq); } });
    host.style.height = `${5 * g.step - g.gap + lh}px`;
  }
  state = { view: "total", slotOf: null, height: 0 };
}

function stopPlaying() {
  if (!playing) return;
  clearInterval(playing);
  playing = null;
  playBtn.setAttribute("aria-pressed", "false");
  playBtn.querySelector(".g-play-text").textContent = "Play all";
}

function startPlaying() {
  const seq = order.slice();
  let k = Math.max(0, seq.indexOf(state.view));
  if (k === seq.length - 1 || state.view === "total") k = -1;
  const next = () => {
    k += 1;
    if (k >= seq.length) { stopPlaying(); return; }
    show(seq[k]);
  };
  playBtn.setAttribute("aria-pressed", "true");
  playBtn.querySelector(".g-play-text").textContent = "Pause";
  next();
  playing = setInterval(next, STEP_MS);
}

async function initUnits() {
  const res = await fetch(DATA_URL);
  if (!res.ok) throw new Error(`gleam-data.json: HTTP ${res.status}`);
  const data = await res.json();
  data.views.forEach((v) => { views[v.id] = v; });
  order = data.views.map((v) => v.id);
  const nMax = Math.max(...data.views.map((v) => v.groups.reduce((s, gr) => s + gr.squares, 0)));

  squares = Array.from({ length: nMax }, () => {
    const el = V.el("span", { class: "g-sq neutral" });
    host.append(el);
    return { el, x: 0, y: 0, visible: false };
  });
  fig.classList.add("is-live");

  tabs.forEach((t) => t.addEventListener("click", () => {
    stopPlaying();
    if (state.view !== t.dataset.view) show(t.dataset.view);
  }));
  playBtn.addEventListener("click", () => (playing ? stopPlaying() : startPlaying()));

  if (!motion() || !("IntersectionObserver" in window)) {
    showTotal();
    show("animal", { animate: false });
  } else {
    showTotal();
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        if (state.view === "total") timers.push(setTimeout(() => show("animal"), 350));
      }
    }, { threshold: 0.35 });
    io.observe(host);
  }

  new ResizeObserver(() => {
    const w = host.clientWidth;
    if (Math.abs(w - lastWidth) < 1 || !state.view) return;
    if (state.view === "total") {
      labelLayer?.remove();
      showTotal();
    } else {
      show(state.view, { animate: false, reshuffle: false });
    }
  }).observe(host);
}

// ---------------------------------------------------------------- intensity gaps: dot rows
function initGaps() {
  const figGaps = document.getElementById("gaps-fig");
  if (!figGaps) return;
  figGaps.querySelectorAll(".gap-dots").forEach((row) => {
    const n = +row.dataset.n;
    row.setAttribute("aria-hidden", "true");
    for (let i = 0; i < n; i++) row.append(V.el("i", { style: { "--i": i } }));
  });
  if (!motion() || !("IntersectionObserver" in window)) {
    figGaps.classList.add("go", "instant");
    return;
  }
  figGaps.classList.add("armed");
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      figGaps.classList.add("go");
    }
  }, { threshold: 0.4 });
  io.observe(figGaps);
}

// ---------------------------------------------------------------- lever cards: flip for the catch
function initLevers() {
  document.querySelectorAll(".lever").forEach((card) => {
    const front = card.querySelector(".front");
    const back = card.querySelector(".back");
    const toBack = front.querySelector(".lever-btn");
    const toFront = back.querySelector(".lever-btn");
    card.classList.add("can-flip");
    back.inert = true;
    const flip = (showBack) => {
      card.classList.toggle("flipped", showBack);
      front.inert = showBack;
      back.inert = !showBack;
      toBack.setAttribute("aria-expanded", String(showBack));
      (showBack ? toFront : toBack).focus({ preventScroll: true });
    };
    toBack.addEventListener("click", () => flip(true));
    toFront.addEventListener("click", () => flip(false));
  });
}

initGaps();
initLevers();
initUnits().catch((err) => {
  console.error(err);
  fig.classList.add("is-static");
});
