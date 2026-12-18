#!/usr/bin/env node
// Brings the effects of a catch, and of evolving, from the pixelfx library into this mod: node tools/import_effects.mjs
// Writes effects/<name>.png, a grid with a cell per frame, cropped and enlarged pixel by pixel, and
// effects/sheets.json: per name, the place of a cell from the effect's middle, its size, and the timing.
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LIB = process.env.PIXELFX ?? join(homedir(), "Projects/pixelfx-study");
const { loadEffect, renderFrames } = await import(join(LIB, "tools/lib/fxlib.mjs"));
const { encodePNG } = await import(join(LIB, "tools/lib/png.mjs"));
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../effects");
const K = 2, ZOOM = 1.5, FPS = 20; // screen px per art px, at the app's zoom; as tools/import_sprites.py

// One colour per rarity, dark to bright.
const RAMPS = {
  "common": ["#14161f", "#2b3040", "#525a70", "#8891a8", "#bcc4d6", "#e2e7f2", "#ffffff"],
  "uncommon": ["#04160f", "#0b3324", "#146344", "#22a066", "#58dc8c", "#b0f8c8", "#ffffff"],
  "rare": ["#050f24", "#0d2550", "#174a94", "#2780dc", "#5cb8ff", "#b4e2ff", "#ffffff"],
  "pseudo-legendary": ["#140622", "#341058", "#602098", "#9640dc", "#c880ff", "#e8c8ff", "#ffffff"],
  "legendary": ["#241202", "#5a3206", "#9c600c", "#dc9a1c", "#ffcc40", "#fff0a0", "#ffffff"],
};
const EVOLVING = ["#04202a", "#0a4a5c", "#12889c", "#38c8d0", "#8cf0e8", "#d4fff8", "#ffffff"];
// `at`: the middle, up from the effect's origin. `from` and `to`: the seconds kept.
const jobs = [["escape", "spawn/poof", { at: -17 }], ["aura-legendary", "holy/sunburst", { palette: RAMPS.legendary, fps: 12 }],
  ["evolving", "holy/sunburst", { palette: EVOLVING, fps: 12 }], ["evolved", "arcane/mana-burst", { palette: EVOLVING, at: "burst", from: 0.2 }]];
for (const [rarity, palette] of Object.entries(RAMPS)) {
  jobs.push([`suck-${rarity}`, "explosions/implosion", { palette, to: 0.95 }]);
  jobs.push([`caught-${rarity}`, ...(rarity === "legendary" ? ["explosions/firework-burst", { palette, at: "burst", from: 0.45, to: 2.7 }]
    : rarity === "pseudo-legendary" ? ["arcane/mana-burst", { palette, at: "burst", from: 0.2 }]
    : ["pickups/collect-burst", { palette, at: -30 }])]);
}

mkdirSync(OUT, { recursive: true });
const sheets = {};
for (const [name, id, { palette, at = 0, from = 0, to = Infinity, fps = FPS }] of jobs) {
  const fx = await loadEffect(id), [OX, OY] = fx.meta.origin;
  // Rendered at the pace it was made for, then thinned out.
  const r = renderFrames(fx, { fps: fps * 3, bg: "none", actor: false, options: palette && { palette } });
  const frames = r.frames.filter((f, i) => i % 3 === 0 && f.t >= from - 1e-6 && f.t <= to).map((f) => f.clear);
  let [x0, y0, x1, y1] = [r.w, r.h, 0, 0];
  for (const f of frames) for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (f[(y * r.w + x) * 4 + 3] > 8)
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
  while (frames.length > 1 && !frames.at(-1).some((v, i) => i % 4 === 3 && v > 8)) frames.pop();
  let middle = at;
  if (at === "burst") { // the middle of the light in the frame where it is brightest
    let best = 0;
    for (const f of frames) {
      let sum = 0, up = 0;
      for (let i = 3; i < f.length; i += 4) { sum += f[i]; up += f[i] * Math.floor(i / 4 / r.w); }
      if (sum > best) [best, middle] = [sum, Math.round(up / sum) - OY];
    }
  }
  const w = x1 - x0, h = y1 - y0, columns = Math.ceil(Math.sqrt(frames.length * h / w)), rows = Math.ceil(frames.length / columns);
  const W = columns * w * K, H = rows * h * K, big = new Uint8ClampedArray(W * H * 4);
  frames.forEach((f, n) => {
    const left = (n % columns) * w * K, top = Math.floor(n / columns) * h * K;
    for (let y = 0; y < h * K; y++) for (let x = 0; x < w * K; x++) {
      const i = ((y0 + (y / K | 0)) * r.w + x0 + (x / K | 0)) * 4;
      big.set(f.subarray(i, i + 4), ((top + y) * W + left + x) * 4);
    }
  });
  writeFileSync(join(OUT, `${name}.png`), encodePNG(W, H, big));
  const px = (n) => Math.round(n * K / ZOOM * 100) / 100;
  sheets[name] = { x: px(x0 - OX), y: px(y0 - OY - middle), w: px(w), h: px(h), columns, rows, frames: frames.length, ms: 1000 / fps };
  console.log(name, `${frames.length} frames`, `${W}x${H}`, `${(W * H * 4 / 1e6).toFixed(1)} MB shown`, "middle", middle);
}
writeFileSync(join(OUT, "sheets.json"), JSON.stringify(sheets, null, 1) + "\n");
