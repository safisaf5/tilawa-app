/**
 * The welcome's city at fajr, as plain geometry: no React here, only path data and the windows that are lit. The
 * scene is a panorama in depth layers. Each layer is wider than the screen by how far it travels across the three
 * pages, and the last page's view (its right end) holds the mosque the sun comes up behind.
 *
 * Coordinates are points. A layer's `y` runs down from its top; its base, the horizon, is at `height`.
 */

/** How far each layer travels across one page, as a fraction of the screen's width: the nearer, the further. */
export const SPEED = { stars: 0.03, hills: 0.06, mistFar: 0.09, far: 0.12, mid: 0.22, mistNear: 0.3, near: 0.4 } as const;

/** A window lit before dawn, and the point in the swipe (`sky`, 0..2) where its light goes out. */
export type Light = { x: number; y: number; w: number; h: number; arch: boolean; out: number };
export type Layer = { width: number; height: number; d: string[]; lights: Light[] };
export type Star = { x: number; y: number; r: number; o: number; set: number; tint: number };

/** A seeded generator: the same city every time. */
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const f = (n: number) => Math.round(n * 10) / 10;

/**
 * A pen over one layer. `y` arguments are heights above the base; every outline is drawn clockwise on screen so the
 * parts of a building merge, and openings are drawn the other way so they cut through to what lies behind.
 */
function pen(base: number) {
  const Y = (up: number) => f(base - up);
  return {
    Y,
    box: (x: number, w: number, h: number, y0 = 0) => `M${f(x)} ${Y(y0)}V${Y(y0 + h)}H${f(x + w)}V${Y(y0)}Z`,
    /** An opening: a rectangle drawn counter-clockwise. */
    slot: (x: number, w: number, h: number, y0: number) => `M${f(x)} ${Y(y0)}H${f(x + w)}V${Y(y0 + h)}H${f(x)}Z`,
    /** A pointed arch opening, springing at `spring` and peaking `rise` above it. */
    arch: (cx: number, w: number, y0: number, spring: number, rise: number) => {
      const l = cx - w / 2;
      const r = cx + w / 2;
      const top = y0 + spring + rise;
      return `M${f(l)} ${Y(y0)}H${f(r)}V${Y(y0 + spring)}C${f(r)} ${Y(y0 + spring + rise * 0.55)} ${f(cx + w * 0.12)} ${Y(top - rise * 0.15)} ${f(cx)} ${Y(top)}C${f(cx - w * 0.12)} ${Y(top - rise * 0.15)} ${f(l)} ${Y(y0 + spring + rise * 0.55)} ${f(l)} ${Y(y0 + spring)}Z`;
    },
    circle: (cx: number, cy: number, r: number) => `M${f(cx - r)} ${Y(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx + r)} ${Y(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx - r)} ${Y(cy)}Z`,
    tri: (cx: number, w: number, h: number, y0: number) => `M${f(cx - w / 2)} ${Y(y0)}L${f(cx)} ${Y(y0 + h)}L${f(cx + w / 2)} ${Y(y0)}Z`,
  };
}
type Pen = ReturnType<typeof pen>;

/** A finial: a rod, two beads and a crescent opening upward. */
function finial(p: Pen, cx: number, y0: number, s: number) {
  const rod = p.box(cx - 0.45 * s, 0.9 * s, 7 * s, y0);
  const beads = p.circle(cx, y0 + 2.4 * s, 1.25 * s) + p.circle(cx, y0 + 4.8 * s, 0.95 * s);
  // The crescent: the outer circle's lower arc, then back along a smaller circle set higher.
  const cy = y0 + 8.6 * s;
  const R = 2.3 * s;
  const crescent = `M${f(cx - R)} ${p.Y(cy)}A${f(R)} ${f(R)} 0 0 0 ${f(cx + R)} ${p.Y(cy)}A${f(R * 1.05)} ${f(R * 0.82)} 0 0 1 ${f(cx - R)} ${p.Y(cy)}Z`;
  return rod + beads + crescent;
}

/** A dome on its base line. `shape`: a full Ottoman dome, an onion, or a pointed Mamluk one. */
function dome(p: Pen, cx: number, r: number, h: number, y0: number, shape: "round" | "onion" | "pointed", s: number) {
  const l = f(cx - r);
  const rr = f(cx + r);
  const b = p.Y(y0);
  const t = y0 + h;
  let d: string;
  if (shape === "round") d = `M${l} ${b}C${l} ${p.Y(y0 + h * 0.62)} ${f(cx - r * 0.56)} ${p.Y(t)} ${f(cx)} ${p.Y(t)}C${f(cx + r * 0.56)} ${p.Y(t)} ${rr} ${p.Y(y0 + h * 0.62)} ${rr} ${b}Z`;
  else if (shape === "onion")
    d = `M${l} ${b}C${f(cx - r * 1.32)} ${p.Y(y0 + h * 0.38)} ${f(cx - r * 0.18)} ${p.Y(y0 + h * 0.68)} ${f(cx)} ${p.Y(t)}C${f(cx + r * 0.18)} ${p.Y(y0 + h * 0.68)} ${f(cx + r * 1.32)} ${p.Y(y0 + h * 0.38)} ${rr} ${b}Z`;
  else d = `M${l} ${b}C${l} ${p.Y(y0 + h * 0.66)} ${f(cx - r * 0.42)} ${p.Y(y0 + h * 0.86)} ${f(cx)} ${p.Y(t)}C${f(cx + r * 0.42)} ${p.Y(y0 + h * 0.86)} ${rr} ${p.Y(y0 + h * 0.66)} ${rr} ${b}Z`;
  // A thin collar where the dome meets its drum.
  return d + p.box(cx - r - 1.2 * s, 2 * r + 2.4 * s, 1.6 * s, y0 - 1.6 * s) + finial(p, cx, t - 0.6 * s, s * (r > 14 * s ? 1.15 : 0.8));
}

/** A balcony ring round a minaret: a corbelled platform, a railing of balusters and its rail. */
function balcony(p: Pen, cx: number, w: number, y0: number, s: number) {
  let d = p.box(cx - w * 0.36, w * 0.72, 1.6 * s, y0 - 1.6 * s) + p.box(cx - w / 2, w, 1.3 * s, y0);
  const rail = y0 + 1.3 * s;
  const n = Math.max(3, Math.round(w / (1.9 * s)));
  for (let i = 0; i <= n; i++) d += p.box(cx - w / 2 + (i * (w - 0.7 * s)) / n, 0.7 * s, 2.6 * s, rail);
  return d + p.box(cx - w / 2, w, 0.8 * s, rail + 2.6 * s);
}

/** A minaret: an Ottoman pencil with a cone, or a Mamluk tower in tiers under a bulb. */
function minaret(p: Pen, cx: number, h: number, kind: "pencil" | "tiered", s: number) {
  const w = 7 * s;
  let d = p.box(cx - w * 0.7, w * 1.4, h * 0.14);
  if (kind === "pencil") {
    d += p.box(cx - w / 2, w, h * 0.8);
    d += balcony(p, cx, w * 1.9, h * 0.52, s) + balcony(p, cx, w * 1.7, h * 0.7, s);
    d += p.box(cx - w * 0.38, w * 0.76, h * 0.86 - h * 0.7, h * 0.7);
    d += p.tri(cx, w * 1.05, h * 0.13, h * 0.86) + finial(p, cx, h * 0.985, s * 0.8);
  } else {
    d += p.box(cx - w * 0.6, w * 1.2, h * 0.46) + balcony(p, cx, w * 1.9, h * 0.46, s);
    d += p.box(cx - w * 0.44, w * 0.88, h * 0.2, h * 0.46) + balcony(p, cx, w * 1.5, h * 0.66, s);
    // An open pavilion of four columns under the bulb.
    const y = h * 0.66 + 3.9 * s;
    d += p.box(cx - w * 0.44, w * 0.88, h * 0.1, y) + p.slot(cx - w * 0.24, w * 0.16, h * 0.07, y) + p.slot(cx + w * 0.08, w * 0.16, h * 0.07, y);
    d += dome(p, cx, w * 0.5, h * 0.12, y + h * 0.1, "onion", s * 0.75);
  }
  return d;
}

/** A flat roof's parapet of small stepped merlons, as in the old Gulf towns. */
function merlons(p: Pen, x: number, w: number, y0: number, s: number) {
  let d = "";
  const step = 4.4 * s;
  for (let m = x + 1.2 * s; m + 2.6 * s < x + w; m += step) d += p.box(m, 2.6 * s, 1.6 * s, y0) + p.box(m + 0.65 * s, 1.3 * s, 2.9 * s, y0);
  return d;
}

/** A rooftop railing: posts and a rail. */
function railing(p: Pen, x: number, w: number, y0: number, s: number) {
  let d = p.box(x, w, 0.8 * s, y0 + 3.4 * s);
  for (let m = x; m < x + w; m += 2.6 * s) d += p.box(m, 0.6 * s, 3.4 * s, y0);
  return d;
}

/** A wind tower: a tall shaft over the roof, open at the top on vertical slots, under a flared cap. */
function windTower(p: Pen, x: number, w: number, h: number, y0: number, s: number) {
  let d = p.box(x, w, h, y0) + p.box(x - 1.2 * s, w + 2.4 * s, 1.6 * s, y0 + h) + merlons(p, x - 1.2 * s, w + 2.4 * s, y0 + h + 1.6 * s, s * 0.8);
  const n = Math.max(2, Math.round(w / (4 * s)));
  const gap = w / n;
  for (let i = 0; i < n; i++) d += p.slot(x + i * gap + gap * 0.32, gap * 0.36, h * 0.38, y0 + h * 0.5);
  return d;
}

/** A date palm: a leaning, tapering trunk and drooping fronds. Abstract-botanical. */
function palm(p: Pen, x: number, h: number, lean: number, s: number, next: () => number) {
  const top = { x: x + lean * h, y: h };
  const w0 = 2.6 * s;
  const w1 = 1.5 * s;
  let d = `M${f(x - w0 / 2)} ${p.Y(0)}Q${f(x + lean * h * 0.2 - w1)} ${p.Y(h * 0.55)} ${f(top.x - w1 / 2)} ${p.Y(top.y)}L${f(top.x + w1 / 2)} ${p.Y(top.y)}Q${f(x + lean * h * 0.2 + w1)} ${p.Y(h * 0.55)} ${f(x + w0 / 2)} ${p.Y(0)}Z`;
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = Math.PI * (0.06 + (0.88 * i) / (fronds - 1)) + (next() - 0.5) * 0.18;
    const len = (10 + next() * 5) * s * (h / (40 * s)) ** 0.4;
    const dx = -Math.cos(a) * len;
    const dy = Math.sin(a) * len * 0.55;
    const droop = len * (0.35 + 0.4 * Math.abs(Math.cos(a)));
    const tip = { x: top.x + dx, y: top.y + dy - droop };
    const mid = { x: top.x + dx * 0.55, y: top.y + dy + len * 0.18 };
    const nx = (-dy / len) * 2.6 * s;
    const ny = (dx / len) * 2.6 * s;
    d += `M${f(top.x)} ${p.Y(top.y)}Q${f(mid.x + nx)} ${p.Y(mid.y + ny)} ${f(tip.x)} ${p.Y(tip.y)}Q${f(mid.x - nx)} ${p.Y(mid.y - ny)} ${f(top.x)} ${p.Y(top.y)}Z`;
  }
  return d;
}

/** A grid of small windows on a facade, each lit until its own moment in the swipe. */
function windows(lights: Light[], p: Pen, x: number, w: number, h: number, y0: number, s: number, next: () => number, from: number, to: number, density = 0.55) {
  const ww = 2.6 * s;
  const wh = 4.2 * s;
  const cols = Math.max(1, Math.floor((w - 4 * s) / (ww + 3.6 * s)));
  const rows = Math.max(1, Math.floor((h - 5 * s) / (wh + 4.6 * s)));
  const gx = (w - cols * ww) / (cols + 1);
  const gy = (h - rows * wh) / (rows + 1);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (next() > density) continue;
      lights.push({ x: f(x + gx + c * (ww + gx)), y: f(p.Y(y0 + gy + r * (wh + gy) + wh)), w: f(ww), h: f(wh), arch: true, out: f(from + next() * (to - from)) });
    }
}

/** A house: a flat-roofed block with a parapet, and now and then a small dome, a wind tower or a roof railing. */
function house(p: Pen, lights: Light[], x: number, w: number, h: number, s: number, next: () => number, out: [number, number], extras = true) {
  let d = p.box(x, w, h) + merlons(p, x, w, h, s);
  const roll = next();
  if (extras && roll < 0.22) d += dome(p, x + w * (0.3 + next() * 0.4), Math.min(w * 0.28, 9 * s), Math.min(w * 0.3, 10 * s), h, next() < 0.5 ? "round" : "onion", s * 0.8);
  else if (extras && roll < 0.42) d += windTower(p, x + w * (0.15 + next() * 0.45), 8 * s, 12 * s + next() * 6 * s, h, s);
  else if (extras && roll < 0.58) d += railing(p, x + 1.5 * s, w * 0.6, h, s);
  windows(lights, p, x, w, h, 0, s, next, out[0], out[1]);
  return d;
}

/** An arcade: a long low hall opened on pointed arches, with a gallery of small windows above. */
function arcade(p: Pen, lights: Light[], x: number, w: number, h: number, s: number, next: () => number, out: [number, number]) {
  let d = p.box(x, w, h) + merlons(p, x, w, h, s);
  const n = Math.max(3, Math.round(w / (11 * s)));
  const bay = w / n;
  for (let i = 0; i < n; i++) d += p.arch(x + bay * (i + 0.5), bay * 0.62, 0, h * 0.3, h * 0.22);
  windows(lights, p, x, w, h * 0.36, h * 0.6, s, next, out[0], out[1], 0.7);
  return d;
}

/** The mosque the sun rises behind: a great dome on a windowed drum, half-domes, a gate, and two minarets. */
function mosque(ground: Pen, lights: Light[], cx: number, s: number, lift: number, next: () => number) {
  // It stands on a terrace, so the ground's curve in the middle of the page doesn't hide its hall.
  const p = pen(ground.Y(lift));
  const hall = 30 * s;
  let d = ground.box(cx - 80 * s, 160 * s, lift) + p.box(cx - 56 * s, 112 * s, hall) + merlons(p, cx - 56 * s, 112 * s, hall, s);
  // The prayer hall's arcade, its arches open to the dawn behind.
  for (let i = -3; i <= 3; i++) if (i !== 0) d += p.arch(cx + i * 13 * s, 7.5 * s, 0, 9 * s, 6 * s);
  // The gate: a tall frame round a deep pointed arch.
  d += p.box(cx - 12 * s, 24 * s, 44 * s) + merlons(p, cx - 12 * s, 24 * s, 44 * s, s * 0.9) + p.arch(cx, 13 * s, 0, 18 * s, 12 * s);
  // Half-domes and the drum.
  d += dome(p, cx - 31 * s, 15 * s, 13 * s, hall, "round", s * 0.8) + dome(p, cx + 31 * s, 15 * s, 13 * s, hall, "round", s * 0.8);
  d += dome(p, cx - 50 * s, 6 * s, 7 * s, hall, "round", s * 0.7) + dome(p, cx + 50 * s, 6 * s, 7 * s, hall, "round", s * 0.7);
  const drum = 12 * s;
  d += p.box(cx - 25 * s, 50 * s, drum, hall);
  for (let i = -3; i <= 3; i++) lights.push({ x: f(cx + i * 6.6 * s - 1.4 * s), y: f(p.Y(hall + drum - 3 * s)), w: f(2.8 * s), h: f(6 * s), arch: true, out: f(1.55 + next() * 0.35) });
  d += dome(p, cx, 27 * s, 30 * s, hall + drum, "round", s * 1.2);
  d += minaret(p, cx - 68 * s, 124 * s, "pencil", s) + minaret(p, cx + 68 * s, 124 * s, "pencil", s);
  for (let i = -3; i <= 3; i++) if (i !== 0) lights.push({ x: f(cx + i * 13 * s - 1.6 * s), y: f(p.Y(hall - 6 * s)), w: f(3.2 * s), h: f(5 * s), arch: true, out: f(1.2 + next() * 0.6) });
  return d;
}

/** A smooth, slightly irregular ridge across the whole layer. */
function ridge(p: Pen, width: number, lo: number, hi: number, next: () => number) {
  const waves = [0, 1, 2].map((i) => ({ k: (2 + i * 3.1 + next()) / width, ph: next() * 6.3, a: 1 / (1 + i * 1.6) }));
  const norm = waves.reduce((n, w) => n + w.a, 0);
  let d = `M0 ${p.Y(0)}`;
  for (let x = 0; x <= width + 8; x += 8) {
    const v = waves.reduce((n, w) => n + w.a * Math.sin(x * w.k * Math.PI * 2 + w.ph), 0) / norm;
    d += `L${x} ${p.Y(lo + (hi - lo) * (0.5 + v / 2))}`;
  }
  return `${d}L${width + 8} ${p.Y(0)}Z`;
}

/**
 * Builds the four layers for a screen `width` wide, with `k` the scale of the drawing. Every layer's base sits a few
 * points below the horizon so the ground's edge hides it.
 */
export function buildScene(width: number, k: number) {
  const span = (speed: number) => Math.ceil(width * (1 + 2 * speed));
  const sink = 10;

  const hills = (() => {
    const w = span(SPEED.hills);
    const h = 90 * k + sink;
    const p = pen(h);
    const next = rng(11);
    return { width: w, height: h, d: [ridge(p, w, 22 * k + sink, 70 * k + sink, next), ridge(p, w, 6 * k + sink, 40 * k + sink, next)], lights: [] } as Layer;
  })();

  const far = (() => {
    const w = span(SPEED.far);
    const h = 70 * k + sink;
    const p = pen(h);
    const next = rng(23);
    const lights: Light[] = [];
    let d = "";
    for (let x = -10; x < w + 10; ) {
      const bw = (10 + next() * 22) * k;
      const bh = sink + (6 + next() * 14) * k;
      d += p.box(x, bw, bh);
      const roll = next();
      if (roll < 0.3) d += dome(p, x + bw / 2, Math.min(bw * 0.4, 7 * k), 7 * k, bh, roll < 0.15 ? "onion" : "round", k * 0.6);
      else if (roll < 0.42) d += minaret(p, x + bw * 0.7, sink + (34 + next() * 20) * k, next() < 0.5 ? "pencil" : "tiered", k * 0.5);
      if (next() < 0.55) lights.push({ x: f(x + bw * (0.2 + next() * 0.6)), y: f(p.Y(bh - 4 * k)), w: f(1.4 * k), h: f(1.6 * k), arch: false, out: f(0.5 + next() * 1.3) });
      x += bw + next() * 3 * k;
    }
    return { width: w, height: h, d: [d], lights } as Layer;
  })();

  const mid = (() => {
    const w = span(SPEED.mid);
    const h = 230 * k + sink;
    const p = pen(h);
    const next = rng(37);
    const lights: Light[] = [];
    const hero = SPEED.mid * 2 * width + width / 2;
    // Minarets that stand beside the demo card on the first two pages, and the mosque on the last.
    const towers = [width * 0.045, width * 0.955, width * (SPEED.mid + 0.045)];
    const d: string[] = [mosque(p, lights, hero, k * 1.3, sink + 24 * k, next)];
    towers.forEach((x, i) => d.push(minaret(p, x, sink + (170 + i * 14) * k, i === 1 ? "tiered" : "pencil", k)));
    let city = "";
    for (let x = -12; x < w + 12; ) {
      const bw = (18 + next() * 30) * k;
      // Keep the mosque's own ground clear: the houses there stay low.
      const nearHero = Math.abs(x + bw / 2 - hero) < 110 * k;
      const bh = sink + (nearHero ? 4 + next() * 8 : 12 + next() * 30) * k;
      const roll = next();
      if (!nearHero && roll < 0.16) city += arcade(p, lights, x, bw * 1.5, bh * 0.8, k, next, [0.35, 1.85]);
      else if (!nearHero && roll < 0.25) {
        city += house(p, lights, x, bw, bh, k, next, [0.35, 1.85], false) + dome(p, x + bw / 2, bw * 0.42, bw * 0.46, bh, next() < 0.5 ? "round" : "pointed", k);
      } else city += house(p, lights, x, bw, bh, k, next, [0.35, 1.85]);
      x += (roll < 0.16 && !nearHero ? bw * 1.5 : bw) + next() * 2 * k;
    }
    d.push(city);
    return { width: w, height: h, d, lights } as Layer;
  })();

  const near = (() => {
    const w = span(SPEED.near);
    const h = 120 * k + sink;
    const p = pen(h);
    const next = rng(53);
    const lights: Light[] = [];
    let d = "";
    const hero = SPEED.near * 2 * width + width / 2;
    for (let x = -14; x < w + 14; ) {
      const bw = (26 + next() * 40) * k;
      // The last page looks over the rooftops to the mosque: leave that stretch open but for a palm or two.
      if (Math.abs(x + bw / 2 - hero) < 120 * k) {
        if (next() < 0.5) d += palm(p, x + bw / 2, sink + (34 + next() * 18) * k, (next() - 0.5) * 0.4, k * 1.2, next);
        x += bw;
        continue;
      }
      const bh = sink + (18 + next() * 34) * k;
      d += house(p, lights, x, bw, bh, k * 1.25, next, [0.25, 1.7]);
      if (next() < 0.3) d += palm(p, x + bw + 2 * k, bh + (14 + next() * 24) * k, (next() - 0.5) * 0.3, k * 1.2, next);
      x += bw + (next() < 0.35 ? (4 + next() * 14) * k : 0);
    }
    return { width: w, height: h, d: [d], lights } as Layer;
  })();

  return { hills, far, mid, near };
}

/** The stars, over the upper sky in unit coordinates, thinning toward the horizon: dust, a few bright ones, and three sets that twinkle apart. */
export const STARS: Star[] = (() => {
  const next = rng(7);
  return Array.from({ length: 120 }, (_, i) => {
    const y = next() ** 1.5;
    const big = next();
    const r = big > 0.94 ? 1.5 + next() * 0.5 : big > 0.7 ? 0.8 + next() * 0.5 : 0.35 + next() * 0.4;
    return { x: next(), y: y * 0.92, r, o: (0.35 + next() * 0.65) * (1 - y * 0.55), set: i % 3, tint: Math.floor(next() * 3) };
  });
})();

/** Soft banks of mist along a band `width` by `height`: where each sits and how big it is. */
export function mistBanks(width: number, height: number, seed: number) {
  const next = rng(seed * 9301);
  return Array.from({ length: Math.ceil(width / 150) }, (_, i) => ({ x: i * 150 - 40 + next() * 60, w: 180 + next() * 160, y: next() * height * 0.5, h: height * (0.5 + next() * 0.5) }));
}

/** A four-pointed glint for the brightest stars, centred on 0,0. */
export const glint = (r: number) => `M0 ${-r}Q${f(r * 0.16)} ${f(-r * 0.16)} ${r} 0Q${f(r * 0.16)} ${f(r * 0.16)} 0 ${r}Q${f(-r * 0.16)} ${f(r * 0.16)} ${-r} 0Q${f(-r * 0.16)} ${f(-r * 0.16)} 0 ${-r}Z`;

/** The waning crescent centred on 0,0, lit along its left edge. */
export const crescent = (r: number) => `M${f(r * 0.28)} ${f(-r * 0.96)}A${r} ${r} 0 1 0 ${f(r * 0.28)} ${f(r * 0.96)}A${f(r * 0.86)} ${f(r * 0.86)} 0 1 1 ${f(r * 0.28)} ${f(-r * 0.96)}Z`;

/** A hanging lantern, 24 wide and 56 tall, hung from its ring at the top: its metal, and the glass that lights. */
export const LANTERN = (() => {
  const metal =
    // Ring, cap and finial.
    "M12 0.5a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4ZM12 1.6a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2Z" +
    "M11.4 4.6h1.2v3h-1.2Z" +
    "M5.5 13.2C6 9.6 8.6 7.4 12 7.4s6 2.2 6.5 5.8Z" +
    "M3.6 13h16.8v1.8H3.6Z" +
    // The body's frame: the outline of the six-sided lantern seen face on, and its ribs.
    "M3.8 14.8h1.6l-1.4 13.6l1.4 13.6h-1.6L2.4 28.4Z" +
    "M18.6 14.8h1.6l1.4 13.6l-1.4 13.6h-1.6l1.4-13.6Z" +
    "M8.3 14.8h1.1l-0.6 13.6l0.6 13.6H8.3L7.7 28.4Z" +
    "M14.6 14.8h1.1l-0.6 13.6l0.6 13.6h-1.1l0.6-13.6Z" +
    "M2.4 27.8h19.2v1.2H2.4Z" +
    // The eight-pointed star pierced in the middle pane, as a frame.
    "M12 20.2l1.2 2.9l2.9 1.2l-2.9 1.2L12 28.4l-1.2-2.9l-2.9-1.2l2.9-1.2Z" +
    "M9.1 21.3h5.8v5.8H9.1Zm1 1v3.8h3.8v-3.8Z" +
    // Base, a pointed foot and its drop.
    "M3.6 42h16.8v1.8H3.6Z" +
    "M5.2 43.8h13.6L12 50.4Z" +
    "M12 51.4a1.5 1.5 0 1 1 0 3a1.5 1.5 0 1 1 0-3Z";
  const glass = "M4.6 14.8h14.8l1.4 13.6l-1.4 13.6H4.6L3.2 28.4Z";
  return { metal, glass, width: 24, height: 56 };
})();
