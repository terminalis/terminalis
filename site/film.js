const W = 384;
const H = 216;
const BEAT = 0.8;
const CUT = { wall: 16, echo: 32, night: 73.6, desk: 81.6, cocoon: 92.8, imago: 107.2, roll: 129.6 };
const WALL_X = 288;
const CELL = 6;
const TAU = Math.PI * 2;

const $ = selector => document.querySelector(selector);
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, p) => a + (b - a) * p;
const ramp = (a, b, t) => clamp((t - a) / (b - a));
const ease = p => p * p * (3 - 2 * p);
const glide = (a, b, t) => ease(ramp(a, b, t));
const gray = v => {
  const c = Math.round(clamp(v) * 255);
  return `rgb(${c},${c},${c})`;
};
const randomFrom = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const BAYER = (() => {
  let m = [[0]];
  while (m.length < 8) {
    const n = m.length;
    const next = Array.from({ length: n * 2 }, () => []);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      next[y][x] = m[y][x] * 4;
      next[y][x + n] = m[y][x] * 4 + 2;
      next[y + n][x] = m[y][x] * 4 + 3;
      next[y + n][x + n] = m[y][x] * 4 + 1;
    }
    m = next;
  }
  return m.flat().map(v => (v + 0.5) / 64);
})();
const dither = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];

const layer = () => {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return canvas.getContext('2d', { willReadFrequently: true });
};
const tone = layer();
const ink = layer();
const dots = new Uint8Array(W * H);
const picture = $('#screen').getContext('2d');
const frame = picture.createImageData(W, H);
let coarse = 0;
let fineUntil = 0;

const checker = cell => {
  const tile = document.createElement('canvas');
  tile.width = tile.height = cell * 2;
  const t = tile.getContext('2d');
  t.fillStyle = '#fff';
  t.fillRect(0, 0, cell, cell);
  t.fillRect(cell, cell, cell, cell);
  return ink.createPattern(tile, 'repeat');
};

function dot(x, y, value = 1) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (x >= 0 && x < W && y >= 0 && y < H) dots[y * W + x] = value;
}

function develop() {
  const t = tone.getImageData(0, 0, W, H).data;
  const k = ink.getImageData(0, 0, W, H).data;
  const out = frame.data;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const p = i * 4;
    const grain = x < fineUntil ? 0 : coarse;
    let lit = t[p] / 255 > dither(x >> grain, y >> grain);
    if (k[p + 3] > 96) lit = k[p] > 127;
    if (dots[i]) lit = dots[i] === 1;
    out[p] = out[p + 1] = out[p + 2] = lit ? 255 : 0;
    out[p + 3] = 255;
  }
  picture.putImageData(frame, 0, 0);
}

function type(target, text, x, y, scale = 1, color = '#fff', count = Infinity) {
  target.fillStyle = color;
  eachPixel(text, (px, py, index) => {
    if (index < count) target.fillRect(Math.round(x) + px * scale, Math.round(y) + py * scale, scale, scale);
  });
}

function glow(x, y, r, level) {
  const g = tone.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, gray(level));
  g.addColorStop(0.5, gray(level * 0.32));
  g.addColorStop(1, '#000');
  tone.globalCompositeOperation = 'lighten';
  tone.fillStyle = g;
  tone.fillRect(x - r, y - r, r * 2, r * 2);
  tone.globalCompositeOperation = 'source-over';
}

const blink = t => t % (BEAT * 1.5) < BEAT * 0.9;

function keystrokes(text, start, pace, seed) {
  const random = randomFrom(seed);
  let t = start;
  return [...text].map(char => {
    const at = t;
    t += pace * (0.55 + random() * 0.9) * (char === ' ' ? 1.7 : char === '.' ? 2.4 : 1);
    return at;
  });
}
const typed = (times, t) => times.filter(time => time <= t).length;

const CALL = 'is anyone here';
const CALL_KEYS = keystrokes(CALL, 3.2, 0.3, 4);
const RETURN_STEPS = Array.from({ length: 8 }, (_, i) => CUT.wall + 3.2 + i * BEAT);

const drift = (() => {
  const random = randomFrom(21);
  const chars = '{}()[];=<>/.:+*#&|!?$_~';
  return Array.from({ length: 46 }, () => ({
    char: chars[Math.floor(random() * chars.length)],
    x: random() * 520,
    y: random() * (H - 20),
    depth: random(),
  }));
})();

function sceneVoice(t) {
  const scale = 3;
  const x0 = Math.round((W - textWidth(CALL) * scale - 18) / 2);
  const y0 = 94;
  const sent = 10.4;
  if (t < sent) {
    const count = typed(CALL_KEYS, t);
    const pen = x0 + (count ? (textWidth(CALL.slice(0, count)) + 2) * scale : 0);
    const busy = t > 3 && t < CALL_KEYS.at(-1) + 0.4;
    if (busy || blink(t)) {
      glow(pen + 6, y0 + 11, 64 + count * 2, 0.34 * ramp(0, 2, t));
      ink.fillStyle = '#fff';
      ink.fillRect(pen, y0, 12, 23);
    }
    type(ink, CALL, x0, y0, scale, '#fff', count);
    return;
  }
  const p = ramp(sent, sent + 1.1, t);
  if (p < 1) {
    const pull = p ** 3;
    ink.fillStyle = '#fff';
    eachPixel(CALL, (px, py) => {
      const y = lerp(y0 + py * scale, y0 + 4 + (py % 7) * 2, ease(p));
      ink.fillRect(x0 + px * scale + pull * 420 * (0.6 + px / 120), y, scale + p * p * 260, lerp(scale, 2, p));
    });
    ink.fillRect(x0 + (textWidth(CALL) + 2) * scale + pull * 600, y0, 12, 23);
    return;
  }
  const run = t - sent - 1.1;
  for (const { char, x, y, depth } of drift) {
    const px = ((x - run * (60 + depth * 420)) % 520 + 520) % 520 - 60;
    const size = depth > 0.85 ? 4 : depth > 0.5 ? 2 : 1;
    if (y + size * 9 > 88 && y < 120) continue;
    type(tone, char, px, y, size, gray((0.15 + depth * 0.4) * ramp(0, 0.6, run)));
    if (size > 1) {
      tone.fillStyle = gray(depth * 0.16);
      tone.fillRect(px + 5 * size, y + 3 * size, 26 * depth, size);
    }
  }
  const head = lerp(-40, 250, glide(0, 1.4, run)) + ease(ramp(0.9, 0, CUT.wall - t)) * 260;
  const y = 98;
  for (let i = 0; i < 26; i++) {
    tone.fillStyle = gray(0.95 - i * 0.037);
    tone.fillRect(head - 60 - i * 12, y + Math.min(4, i / 6), 12, 14 - Math.min(8, i / 3));
  }
  glow(head - 8, y + 7, 60, 0.5);
  ink.fillStyle = '#fff';
  ink.fillRect(head - 60, y, 60, 14);
  ink.fillRect(head, y + 3, 6, 8);
}

function wall(t, hits, level = 0.5) {
  for (let x = WALL_X; x < W; x += CELL) for (let y = 0; y < H; y += CELL) {
    let v = level;
    for (const [at, hy] of hits) {
      const age = t - at;
      if (age < 0 || age > 4) continue;
      const behind = age * 130 - Math.hypot(x - WALL_X, y - hy);
      if (behind > 0) v += level * Math.sin(behind / 9) * Math.exp(-behind / 46 - age * 0.7);
    }
    tone.fillStyle = gray(v);
    tone.fillRect(x, y, CELL, CELL);
  }
}

function sceneWall(t) {
  coarse = 1;
  const hit = CUT.wall + 1.6;
  wall(t, [[hit, 108]], 0.505 * glide(CUT.wall, CUT.wall + 1, t));
  const reach = Math.floor(ramp(hit - 0.5, hit, t) * 18);
  const fade = Math.floor(glide(CUT.echo - 5.6, CUT.echo - 3.4, t) * 18);
  ink.fillStyle = '#fff';
  for (let r = fade; r < reach; r++) ink.fillRect(WALL_X - (17 - r) * CELL - 42, r * CELL, 42, CELL);
  RETURN_STEPS.forEach((at, s) => {
    if (t < at || t > CUT.echo - 3.4 + s * 0.14) return;
    tone.fillStyle = gray(s < 3 ? 0.755 : s < 6 ? 0.505 : 0.255);
    tone.fillRect(WALL_X - 12 * s - 42, 108 + 12 * s, 42, 12);
  });
  const word = glide(CUT.echo - 2.9, CUT.echo - 1.6, t);
  if (word) type(tone, 'here', Math.round(lerp(112, 72, word) / 2) * 2, 168, 4, gray(0.505 * word * ramp(CUT.echo, CUT.echo - 0.4, t)));
}

const EXCHANGES = [
  { at: 32, until: 38.4, call: 'build me an app that...', sent: 2.9, voice: 1, reply: [[3.5, 'building...']], weight: 0.505 },
  { at: 38.4, until: 43.2, call: 'waiting...', voice: 1, reply: [[2.6, 'done']], weight: 0.505 },
  { at: 43.2, until: 50.4, call: "it won't open", sent: 2, voice: 1, reply: [[2.6, 'fixing...'], [5, 'try it now']], weight: 0.63 },
  { at: 50.4, until: 57.6, call: 'can you change...', sent: 2.4, voice: 0.88, reply: [[3, 'done...'], [5, 'you should know...']], weight: 0.69 },
  { at: 57.6, until: 62.4, call: 'thinking...', voice: 0.755, reply: [[2.2, 'waiting...']], weight: 0.755 },
  { at: 62.4, until: 68.8, call: 'waiting', voice: 0.755, reply: [[2.4, 'thinking']], weight: 0.755, stop: 3.05 },
  { at: 68.8, until: 74.4, call: 'build me an app that...', sent: 2.9, voice: 1, reply: [], weight: 0.505 },
].map((exchange, i) => ({
  ...exchange,
  keys: keystrokes(exchange.call, exchange.at + 0.2, 0.09, i + 9),
  rows: wrap(exchange.call, 86),
}));
const SPEECH = 3;
const INTERRUPTION = '[Request interrupted by user]';
const rowY = row => 16 + row * 28;

const ATTEMPTS = [
  [35.8, 45.8, 'const app = build("app")', 20, 112],
  [41, 45.9, 'app.open()', 20, 134],
  [43.6, 46, 'TypeError: app.open is not a function', 20, 158, 1],
  [46.6, 48.2, 'app.window = new Window()', 24, 112],
  [47.8, 49.4, 'await app.open()', 90, 134],
  [49, 50.2, 'if (!app) return', 40, 108],
  [50, 51.2, 'app?.open()', 150, 130],
  [51, 52.2, 'while (closed) retry()', 22, 112],
  [52, 53.2, 'git stash', 170, 134],
  [52.8, 53.8, '9 failed, 0 passed', 48, 110],
  [53.6, 54.6, 'app.open(app)', 92, 132],
  [54.4, 55.4, 'undo', 30, 108],
  [55.2, 56.2, 'undo', 200, 126],
  [56, 57, 'why', 130, 110],
].map(([at, dies, text, x, y, scale = 2]) => ({ at, dies, text, x, y, scale }));

const GRAVITY = 220;
const dust = (() => {
  const random = randomFrom(77);
  const grains = [];
  for (const { dies, text, x, y, scale } of ATTEMPTS) {
    eachPixel(text, (px, py) => {
      for (let i = 0; i < scale * scale; i++) {
        grains.push({
          x0: x + px * scale + (i % scale),
          y0: y + py * scale + Math.floor(i / scale),
          dies,
          start: dies + random() ** 2 * 0.9,
        });
      }
    });
  }
  grains.sort((a, b) => a.start - b.start);
  const height = new Int16Array(W);
  for (const grain of grains) {
    const spread = (random() + random() + random() - 1.5) * 92;
    let x = Math.round(lerp(grain.x0, 144, 0.6) + spread);
    if (x < 6) x = 12 - x;
    if (x > WALL_X - 8) x = 2 * (WALL_X - 8) - x;
    for (;;) {
      const side = random() < 0.5 ? -1 : 1;
      const step = [side, -side].find(d => x + d >= 2 && x + d < WALL_X - 1 && height[x + d] < height[x] - 1);
      if (!step) break;
      x += step;
    }
    grain.x1 = x;
    grain.y1 = H - 1 - height[x]++;
    grain.fall = (14 + Math.sqrt(196 + 2 * GRAVITY * Math.max(1, grain.y1 - grain.y0))) / GRAVITY;
  }
  const order = grains.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  grains.forEach((grain, i) => {
    const depth = grain.y1 - (H - height[grain.x1]);
    const slope = (height[grain.x1 + 3] - height[grain.x1 - 3]) * 0.04;
    grain.lit = clamp(0.92 - depth * 0.03 + slope, 0.1, 1) > dither(grain.x1, grain.y1);
    grain.rank = order[i] / grains.length;
    grain.turn = random() * TAU;
  });
  return grains;
})();

function say(text, x, y, weight) {
  type(weight === 1 ? ink : tone, text, x, y, SPEECH, gray(weight));
}

function sceneEcho(t) {
  coarse = 1;
  fineUntil = WALL_X;
  const hits = EXCHANGES.flatMap(e => [
    ...(e.sent ? [[e.at + e.sent + 0.3, rowY(e.rows.length - 1) + 10]] : []),
    ...e.reply.map(([wait], i) => [e.at + wait, rowY(e.rows.length + i) + 10]),
  ]);
  const e = EXCHANGES.findLast(item => t >= item.at);
  const halted = t - e.at >= e.stop;
  const u = halted ? e.stop : t - e.at;
  wall(e.at + u, hits, 0.505 * ramp(CUT.night - 0.2, CUT.night - 1.2, t));
  if (halted && t < e.until - 0.6) type(ink, INTERRUPTION, 20, rowY(2) + 4, 2);
  if (t < e.until - 0.6) {
    let left = typed(e.keys, t);
    let pen = { x: 20, y: rowY(0) };
    e.rows.forEach((row, i) => {
      if (left <= 0) return;
      const shown = row.slice(0, left);
      say(shown, 20, rowY(i), e.voice);
      pen = { x: 20 + (textWidth(shown) + 2) * SPEECH, y: rowY(i) };
      left -= row.length + 1;
    });
    ink.fillStyle = '#fff';
    if (u < (e.sent ?? e.reply[0][0])) {
      if (t < e.keys.at(-1) + 0.3 || blink(t)) ink.fillRect(pen.x, pen.y, 10, 21);
    } else if (u < e.sent + 0.6) {
      const from = lerp(pen.x, WALL_X, ramp(e.sent + 0.3, e.sent + 0.6, u));
      ink.fillRect(from, pen.y + 6, lerp(pen.x, WALL_X, ramp(e.sent, e.sent + 0.3, u)) - from, 9);
    }
    tone.save();
    tone.beginPath();
    tone.rect(0, 0, WALL_X, H);
    tone.clip();
    e.reply.forEach(([wait, text], i) => {
      const out = glide(wait, wait + 1.2, u);
      if (out > 0) say(text, lerp(WALL_X, 20, out), rowY(e.rows.length + i), e.weight);
    });
    tone.restore();
  }
  for (const a of ATTEMPTS) {
    if (t < a.at || t >= a.dies) continue;
    const doomed = t > a.dies - 0.35;
    ink.fillStyle = doomed ? '#fff' : '#000';
    ink.fillRect(a.x - 4, a.y - 4, textWidth(a.text) * a.scale + 8, 9 * a.scale + 6);
    type(ink, a.text, a.x, a.y, a.scale, doomed ? '#000' : '#fff', (t - a.at) * 42);
  }
  for (const g of dust) {
    if (t < g.dies) continue;
    const age = t - g.start;
    if (age < 0) dot(g.x0, g.y0);
    else if (age < g.fall) dot(lerp(g.x0, g.x1, age / g.fall), g.y0 - 14 * age + 0.5 * GRAVITY * age * age);
    else if (g.lit) dot(g.x1, g.y1);
  }
}

const sky = (() => {
  const random = randomFrom(5);
  return Array.from({ length: 150 }, () => ({ x: Math.floor(random() * W), y: random() * 240, phase: random() * 9, size: random() }));
})();

function stars(t, limit, shift = 0, out = 1) {
  ink.fillStyle = '#fff';
  for (const s of sky) {
    if (s.phase / 9 > out) continue;
    const y = Math.floor((s.y + shift * (0.35 + s.size * 0.65)) % 240);
    if (y > limit || Math.sin(t * 1.1 + s.phase) < -0.8) continue;
    ink.fillRect(s.x, y, 1, 1);
    if (s.size > 0.94) {
      ink.fillRect(s.x - 1, y, 3, 1);
      ink.fillRect(s.x, y - 1, 1, 3);
    }
  }
}

function moon(x, y, r) {
  ink.fillStyle = '#000';
  ink.beginPath();
  ink.arc(x, y, r + 1, 0, TAU);
  ink.fill();
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r) continue;
    let v = 0.72 - (dx / r) * 0.5 - (dy / r) * 0.12;
    for (const [cx, cy, cr] of [[-0.35, -0.3, 0.22], [-0.1, 0.35, 0.3], [-0.6, 0.2, 0.14]]) {
      if (Math.hypot(dx / r - cx, dy / r - cy) < cr) v -= 0.3;
    }
    if (v > dither(x + dx, y + dy)) dot(x + dx, y + dy);
  }
}

const city = (() => {
  const random = randomFrom(12);
  const far = [];
  for (let x = -10; x < W + 10;) {
    const w = Math.round(14 + random() * 26);
    far.push({ x, w, h: Math.round(34 + random() * 52) });
    x += w;
  }
  const near = [
    { x: -20, w: 70, h: 74 }, { x: 50, w: 44, h: 112 }, { x: 94, w: 26, h: 60 },
    { x: 150, w: 92, h: 148 }, { x: 242, w: 22, h: 56 }, { x: 268, w: 58, h: 98 }, { x: 326, w: 80, h: 66 },
  ];
  const windows = [];
  near.forEach((b, i) => {
    let row = 0;
    for (let y = H - b.h + 10; y < H - 6; y += 14, row++) {
      let column = 0;
      for (let x = b.x + 8; x < b.x + b.w - 9; x += 12, column++) {
        const lamp = i === 3 && row === 3 && column === 4;
        if (lamp || random() < 0.4) windows.push({ x, y, lamp, off: lamp ? Infinity : CUT.night + 0.6 + random() * 5 });
      }
    }
  });
  return { far, near, windows, lamp: windows.find(w => w.lamp) };
})();

function skyline(t, drop = 0) {
  const g = tone.createLinearGradient(0, 60 + drop, 0, H + drop);
  g.addColorStop(0, '#000');
  g.addColorStop(1, gray(0.5));
  tone.fillStyle = g;
  tone.fillRect(0, 0, W, H);
  tone.fillStyle = gray(0.07);
  for (const b of city.far) tone.fillRect(b.x, H - b.h + drop, b.w, b.h + 4);
  ink.fillStyle = '#000';
  for (const b of city.near) ink.fillRect(b.x, H - b.h + drop, b.w, b.h + 4);
  ink.fillRect(176, H - 170 + drop, 2, 24);
  ink.fillRect(212, H - 158 + drop, 16, 12);
  for (const w of city.windows) {
    if (t > w.off) continue;
    ink.fillStyle = '#fff';
    ink.fillRect(w.x, w.y + drop, 6, 8);
    ink.fillStyle = '#000';
    if (w.lamp) {
      ink.fillRect(w.x + 2, w.y + 4.4 + drop, 2.4, 3.6);
      ink.fillRect(w.x + 2.6, w.y + 3 + drop, 1.2, 1.6);
    } else ink.fillRect(w.x, w.y + 4 + drop, 6, 1);
  }
}

function sceneNight(t) {
  const p = ramp(CUT.night, CUT.desk, t);
  const near = ease(ramp(0.5, 1, p));
  const zoom = 6 ** near;
  const pan = (zoom - 1) / zoom / (5 / 6);
  const fx = lerp(W / 2, city.lamp.x + 3, pan);
  const fy = lerp(H / 2, city.lamp.y + 4, pan);
  [tone, ink].forEach(c => {
    c.save();
    c.setTransform(zoom, 0, 0, zoom, W / 2 - fx * zoom, H / 2 - fy * zoom);
  });
  stars(t, 126);
  skyline(t);
  [tone, ink].forEach(c => c.restore());
  const arc = lerp(0.05, 1, p);
  const mx = lerp(-20, W + 10, arc);
  const my = 62 - Math.sin(arc * Math.PI) * 36;
  moon(Math.round(W / 2 + (mx - fx) * zoom), Math.round(H / 2 + (my - fy) * zoom), Math.round(13 * zoom ** 0.4));
}

const MONITOR = [
  [0.2, '> whoami', 2], [1.4, 'echo'],
  [1.9, '> while night; do', 2], [3.6, '  ask', 2], [4.2, '  listen', 2], [5.1, '  echo with ai', 2], [6.7, 'done', 0], [7.5, 'with ai'],
  [8.4, '> cd emersio', 2],
].map(([wait, text, given], i) => {
  const at = CUT.desk + wait;
  const command = given !== undefined;
  const shown = command ? given : text.length;
  return { text, command, keys: [...text.slice(0, shown)].map(() => at).concat(keystrokes(text.slice(shown), at + 0.2, 0.07, i + 40)) };
});

function sceneDesk(t) {
  const u = t - CUT.desk;
  glow(192, 80, 210, 0.66 + Math.sin(t * 2.3) * 0.03);
  ink.fillStyle = '#000';
  ink.fillRect(106, 22, 172, 112);
  ink.fillStyle = '#fff';
  ink.fillRect(109, 25, 166, 106);
  const current = MONITOR.findLastIndex(line => t >= line.keys[0]);
  const scroll = Math.max(0, current - 2) * 22;
  ink.save();
  ink.beginPath();
  ink.rect(109, 25, 166, 106);
  ink.clip();
  MONITOR.slice(0, current + 1).forEach((line, i) => {
    const y = 33 + i * 22 - scroll;
    if (y < 33) return;
    const shown = line.text.slice(0, typed(line.keys, t));
    type(ink, shown, 118, y, 2, '#000');
    if (i === current && line.command && (t < line.keys.at(-1) || blink(t))) ink.fillRect(118 + (textWidth(shown) + 3) * 2, y, 8, 15);
  });
  ink.restore();
  const g = tone.createLinearGradient(0, 168, 0, H);
  g.addColorStop(0, gray(0.5));
  g.addColorStop(1, gray(0.02));
  tone.fillStyle = g;
  tone.fillRect(0, 168, W, H - 168);
  ink.fillStyle = '#000';
  ink.fillRect(182, 132, 20, 30);
  ink.fillRect(164, 160, 56, 5);
  ink.fillRect(0, 166, W, 3);
  ink.fillRect(54, 146, 14, 20);
  ink.fillRect(67, 150, 5, 2);
  ink.fillRect(71, 150, 2, 9);
  ink.fillRect(67, 158, 5, 2);
  for (let i = 0; i < 5; i++) {
    const y = Math.round(142 - ((t * 7 + i * 8) % 36));
    ink.fillRect(Math.round(60 + Math.sin(y / 5 + i) * 3), y, 2, 3);
  }
  [[306, 82], [318, 62], [340, 70], [298, 106], [350, 104]].forEach(([x, y]) => {
    ink.beginPath();
    ink.moveTo(322, 148);
    ink.quadraticCurveTo(lerp(325, x, 0.1), y, x, y);
    ink.quadraticCurveTo(lerp(325, x, 1.1), lerp(y, 148, 0.6), 328, 148);
    ink.fill();
  });
  ink.fillRect(314, 146, 22, 20);
  const breath = Math.sin(t * 1.6) * 1.2;
  const nod = glide(4.5, 6.5, u) * 6;
  ink.beginPath();
  ink.moveTo(118, H);
  ink.bezierCurveTo(122, 176 + breath, 146, 164 + breath, 176, 158 + breath);
  ink.lineTo(178, 140 + breath);
  ink.lineTo(206, 140 + breath);
  ink.lineTo(208, 158 + breath);
  ink.bezierCurveTo(238, 164 + breath, 262, 176 + breath, 266, H);
  ink.fill();
  ink.beginPath();
  ink.ellipse(192, 120 + breath + nod, 20, 25, 0, 0, TAU);
  ink.fill();
  ink.strokeStyle = '#fff';
  ink.lineWidth = 1.2;
  ink.beginPath();
  ink.moveTo(124, 204);
  ink.bezierCurveTo(130, 180 + breath, 150, 168 + breath, 174, 162 + breath);
  ink.moveTo(260, 204);
  ink.bezierCurveTo(254, 180 + breath, 234, 168 + breath, 210, 162 + breath);
  ink.stroke();
}

const COCOON = { x: 192, y: 112, h: 70, r: 34 };
const girth = v => (Math.abs(v) >= 1 ? 0 : COCOON.r * (1 - v * v) ** 0.55 * (1 - v * 0.12));
const weave = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 162;
  const c = canvas.getContext('2d');
  const thread = ATTEMPTS.map(a => a.text).join(' ') + ' ';
  for (let row = 0, at = 0; row < 18; row++) {
    for (let x = 0; x < 256;) {
      const char = thread[at++ % thread.length];
      type(c, char, x, row * 9);
      x += glyph(char).width + 1;
    }
  }
  const data = c.getImageData(0, 0, 256, 162).data;
  const turnOver = (v, n) => ((Math.floor(v) % n) + n) % n;
  return (u, v) => data[(turnOver(v, 162) * 256 + turnOver(u, 256)) * 4 + 3] > 0;
})();

function cocoon(t, wound, pulse, split = 0) {
  const { x: cx, y: cy, h } = COCOON;
  const sway = Math.sin(t * 0.9) * 3;
  glow(cx, cy, 92 + pulse * 14, (0.2 + pulse * 0.24) * wound);
  ink.fillStyle = '#fff';
  for (let y = 0; y < cy - h + 3; y++) ink.fillRect(Math.round(cx + sway * (y / cy)), y, 1, 1);
  for (let y = -h; y <= h; y++) {
    const v = y / h;
    const along = (v + 1) / 2;
    if (along > wound) break;
    const r = girth(v);
    const mid = cx + sway * ((cy + y) / cy);
    const seam = split * 1.4 - along;
    const jag = (Math.abs((y * 7) % 11) - 5) * 0.7;
    for (let x = Math.ceil(-r); x <= r; x++) {
      const angle = Math.asin(clamp(x / (r || 1), -1, 1));
      const face = Math.cos(angle + 0.7);
      const value = (weave(angle * 41 + t * 9, y + 70 + angle * 5) ? 0.55 + face * 0.65 : face * 0.16) + pulse * 0.18;
      const torn = seam > 0 && Math.abs(x - jag) < seam * 5;
      dot(mid + x, cy + y, torn || value > dither(x + cx, y + cy) ? 1 : 2);
    }
  }
}

const SPIN = { from: CUT.cocoon + 0.8, spread: 8, travel: 3.2 };
const heartbeat = (t, rate) => Math.exp(-((t * rate) % 1) * 5);

function sceneCocoon(t) {
  const full = SPIN.from + SPIN.travel;
  const wound = ramp(full, full + SPIN.spread, t);
  cocoon(t, wound, wound > 0.6 ? heartbeat(t - CUT.cocoon, 1 / (BEAT * 2)) * (wound - 0.6) * 2 : 0);
  for (const g of dust) {
    const p = (t - SPIN.from - g.rank * SPIN.spread) / SPIN.travel;
    if (p >= 1) continue;
    if (p <= 0) {
      if (g.lit) dot(g.x1 + 48, g.y1);
      continue;
    }
    const e = ease(p);
    const v = g.rank * 2 - 1;
    const angle = g.turn + e * 9;
    const orbit = lerp(Math.max(40, 96 * (1 - Math.abs(e - 0.4))), girth(v), e);
    const x = lerp(g.x1 + 48, COCOON.x + Math.sin(angle) * orbit, ease(clamp(p * 1.7)));
    dot(x, lerp(g.y1, COCOON.y + v * COCOON.h, e) + Math.cos(angle) * orbit * 0.16 * (1 - e));
  }
}

const WING = (() => {
  const fore = new Path2D('M0 -18Q54 -50 104 -48Q102 -20 56 16L0 6Z');
  const hind = new Path2D('M0 9L56 20Q70 62 38 80Q16 78 0 50Z');
  const feeler = new Path2D('M4.5 -31Q14 -50 34 -62');
  const spot = new Path2D();
  spot.arc(38, 47.5, 8.5, 0, TAU);
  const whole = new Path2D(fore);
  whole.addPath(hind);
  return { fore, hind, feeler, spot, whole };
})();
const BODY = (() => {
  const head = new Path2D();
  head.ellipse(0, -24.5, 7.5, 7.2, 0, 0, TAU);
  const chest = new Path2D();
  chest.ellipse(0, -3.5, 12, 16, 0, 0, TAU);
  return [new Path2D('M-8.5 12.5Q-10 26 -6.5 40Q-6 62 0 79Q6 62 6.5 40Q10 26 8.5 12.5Z'), chest, head];
})();
const LINES = 13;
const HATCH = 9.8;
const reachAt = y => {
  let x = 108;
  while (x > 0 && !ink.isPointInPath(WING.whole, x, y)) x--;
  return x;
};

function placed(path, matrix) {
  const result = new Path2D();
  result.addPath(path, matrix);
  return result;
}

function moth({ x, y, size, left = 0, right = 0, turn = 0, hatch = 1, trace = 1, feel = 1, edge = 1 }) {
  const base = new DOMMatrix().translate(x, y).rotate(turn).scale(size);
  const line = clamp(size * 2, 1, 3);
  const wing = (dir, flap) => base.multiply(new DOMMatrix([dir * Math.cos(flap), -Math.sin(flap) * 0.5, 0, 1, dir * 13, 0]));
  const strokePart = (target, path, p) => {
    if (p <= 0) return;
    if (p < 1) target.setLineDash([290 * size * p, 9999]);
    target.stroke(path);
    target.setLineDash([]);
  };
  ink.strokeStyle = '#fff';
  ink.lineWidth = line;
  ink.lineJoin = 'round';

  const lm = wing(-1, left);
  const pitch = Math.max(HATCH, 3.2 / size);
  const rows = Math.ceil((LINES * HATCH) / pitch);
  let pen = null;
  if (edge === 1) {
    ink.fillStyle = '#000';
    ink.fill(placed(WING.whole, lm));
    ink.fill(placed(WING.whole, wing(1, right)));
  }
  ink.save();
  ink.clip(placed(WING.whole, lm));
  ink.fillStyle = '#fff';
  for (let i = 0; i < rows; i++) {
    const p = clamp(hatch * rows - i);
    if (!p) break;
    const bar = new Path2D();
    bar.rect(0, -46 + i * pitch, 108 * p, pitch * 0.48);
    ink.fill(placed(bar, lm));
    if (p < 1) {
      const y = -44 + i * pitch;
      ink.save();
      ink.resetTransform();
      pen = new DOMPoint(Math.min(108 * p, reachAt(y)), y).matrixTransform(lm);
      ink.restore();
    }
  }
  ink.restore();
  if (hatch > 0.8) {
    const ring = placed(WING.spot, lm);
    ink.fillStyle = '#000';
    ink.fill(ring);
    ink.stroke(ring);
  }
  if (pen) {
    ink.fillStyle = '#fff';
    ink.fillRect(Math.round(pen.x) - 4, Math.round(pen.y) - 5, 7, 12);
  }
  strokePart(ink, placed(WING.fore, lm), edge);
  strokePart(ink, placed(WING.hind, lm), edge);

  const rm = wing(1, right);
  const ghost = trace < 1;
  const target = ghost ? tone : ink;
  target.lineJoin = 'round';
  target.strokeStyle = ghost ? gray(0.62) : '#fff';
  target.lineWidth = ghost ? line + 1 : line;
  [WING.fore, WING.hind, WING.spot].forEach((path, i) => strokePart(target, placed(path, rm), clamp(trace * 1.6 - i * 0.3)));

  ink.strokeStyle = '#fff';
  ink.lineWidth = line;
  [-1, 1].forEach(dir => {
    const path = placed(WING.feeler, base.multiply(new DOMMatrix([dir, 0, 0, 1, 0, 0])));
    strokePart(ink, path, feel < 1 ? feel * 0.17 : 1);
  });

  const body = new Path2D();
  BODY.forEach(part => body.addPath(part, base));
  ink.fillStyle = '#000';
  ink.fill(body);
  ink.fillStyle = checker(Math.max(1, Math.round(3.2 * size)));
  ink.fill(body);
  if (size > 0.6) BODY.forEach(part => ink.stroke(placed(part, base)));
}

function restingPlace(t, rise) {
  return {
    x: lerp(192, 322 + Math.sin(t * 0.7) * 9, rise),
    y: lerp(106, 84 + Math.sin(t * 1.1) * 7, rise) - Math.sin(rise * Math.PI) * 30,
    size: lerp(1.2, 0.36, rise),
    turn: Math.sin(rise * Math.PI) * 10 + rise * Math.sin(t * 0.7 + 0.8) * 7,
  };
}

const wingbeat = t => (1 - Math.cos((t - CUT.imago - 17.6) * 8)) * 0.56;

function sceneImago(t) {
  const u = t - CUT.imago;
  const opened = 5.4;
  if (u < opened) {
    const quick = u > 3.2;
    cocoon(t, 1, heartbeat(u, 1 / (quick ? BEAT : BEAT * 2)) * 0.8, ramp(1.6, 4.8, u));
  }
  if (u > 4.8 && u < 7.4) {
    const reach = glide(4.8, 5.8, u) * 260;
    const g = tone.createRadialGradient(192, 108, Math.max(0, reach - 40), 192, 108, reach + 1);
    g.addColorStop(0, gray(1 - glide(5.9, 7.3, u)));
    g.addColorStop(1, '#000');
    tone.fillStyle = g;
    tone.fillRect(0, 0, W, H);
    if (u < opened) for (let i = 0; i < dots.length; i++) {
      if (Math.hypot((i % W) - 192, Math.floor(i / W) - 108) < reach - 10) dots[i] = 0;
    }
  }
  if (u < opened) return;
  if (u > 18.2) {
    const drop = lerp(170, 60, glide(18.2, 22.4, u));
    stars(t, 126 + drop, 0, ramp(18.2, 22, u));
    skyline(t, drop);
  }
  const flutter = (from, to) => Math.abs(Math.sin(ramp(from, to, u) * Math.PI * 3)) * 1.05;
  const lone = flutter(14.4, 16);
  const other = flutter(16, 17.6);
  const both = u > 17.6 ? wingbeat(t) : 0;
  const spot = restingPlace(t, glide(18.2, 22.4, u));
  moth({
    ...spot,
    y: spot.y + (lone + other) * 4,
    turn: spot.turn - lone * 7 + other * 7,
    left: Math.max(lone, both),
    right: Math.max(other, both),
    hatch: ramp(7.2, 11.2, u),
    edge: ramp(10.4, 12, u),
    trace: ramp(8, 12, u),
    feel: ramp(6.4, 8, u),
  });
}

const MARGIN = 32;
const COLUMN = 226;
const MAKER = { name: 'terminalis', description: 'echo on GitHub.', link: 'https://github.com/terminalis' };
const addressOf = credit => credit.link.replace(/^https?:\/\//, '').replace(/\/$/, '');
const ROLL = (() => {
  const items = [];
  let y = 30;
  for (const credit of CREDITS) {
    const text = wrap(credit.description, COLUMN);
    const height = 58 + text.length * 12;
    items.push({ y, size: 38, below: 46, text, height, credit });
    y += height + 38;
  }
  y += 70;
  items.push({ y, size: 52, below: 62, text: [], height: 74, credit: MAKER });
  y += 112;
  const speed = 17;
  const travel = H + y - 128;
  return { items, cursor: y, travel, speed, length: travel / speed + 2 };
})();
const LANDING = CUT.roll + ROLL.length;
const END = LANDING + 9;

function rolled(t) {
  const u = t - CUT.roll;
  const brake = 4;
  const cruise = ROLL.length - brake;
  if (u < cruise) return u * ROLL.speed;
  return lerp(cruise * ROLL.speed, ROLL.travel, 1 - (1 - clamp((u - cruise) / brake)) ** 2);
}

const anchors = new Map([...CREDITS, MAKER].map(credit => {
  const a = document.createElement('a');
  a.href = credit.link;
  a.target = '_blank';
  a.rel = 'noopener';
  a.setAttribute('aria-label', `${credit.name}. ${credit.description}`);
  $('#links').append(a);
  return [credit, a];
}));

function placeLink(credit, y, height) {
  anchors.get(credit).style.cssText = `visibility:visible;left:${(MARGIN / W) * 100}%;top:${(y / H) * 100}%;width:${(COLUMN / W) * 100}%;height:${(height / H) * 100}%`;
}

function address(credit, x, y) {
  const label = `${addressOf(credit)} ↗`;
  const lit = anchors.get(credit).matches(':hover, :focus-visible');
  ink.fillStyle = lit ? '#fff' : '#000';
  ink.fillRect(x - 3, y - 2, textWidth(label) + 6, 12);
  type(ink, label, x, y, 1, lit ? '#000' : '#fff');
}

function serif(text, x, y, size) {
  ink.font = `italic ${size}px "Instrument Serif"`;
  ink.textBaseline = 'top';
  ink.fillStyle = '#fff';
  ink.fillText(text, x, y);
}

function sceneRoll(t) {
  const u = t - CUT.roll;
  const drop = lerp(60, 170, glide(0, 6.5, u));
  stars(t, 126 + drop, rolled(t) * 0.4);
  skyline(t, drop);
  const offset = H - rolled(t);
  for (const item of ROLL.items) {
    const y = Math.round(offset + item.y);
    const seen = y < H && y + item.height > 0;
    if (seen) {
      serif(item.credit.name, MARGIN, y, item.size);
      item.text.forEach((line, i) => {
        ink.fillStyle = '#000';
        ink.fillRect(MARGIN, y + item.below + i * 12 - 2, textWidth(line) + 4, 12);
        type(ink, line, MARGIN + 2, y + item.below + i * 12);
      });
      address(item.credit, MARGIN + 2, y + item.below + item.text.length * 12);
      placeLink(item.credit, y, item.height);
    }
  }
  const lineY = Math.round(offset + ROLL.cursor);
  if (blink(t)) chevron(MARGIN + 2, lineY + 8);
  const air = restingPlace(t, 1);
  const land = glide(LANDING - 0.5, LANDING + 4.4, t);
  const settle = glide(LANDING + 3.6, LANDING + 4.6, t);
  const flap = lerp(wingbeat(t), 0.35 + Math.sin(t * 0.8) * 0.3, settle);
  moth({
    x: lerp(air.x, MARGIN + 62, land) + Math.sin(land * Math.PI) * 26,
    y: lerp(air.y, lineY + 18, land) - Math.sin(land * Math.PI) * 24,
    size: lerp(air.size, 0.28, land),
    turn: lerp(air.turn, -14, land),
    left: flap,
    right: flap,
  });
}

function chevron(x, y) {
  ink.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) ink.fillRect(x + i * 3, y + i * 3, 7, 3);
  [0.76, 0.51, 0.51, 0.3].forEach((v, i) => {
    tone.fillStyle = gray(v);
    tone.fillRect(x + (3 - i) * 3, y + 12 + i * 3, 7, 3);
  });
}

function prompt(t, text) {
  chevron(34, 158);
  type(ink, text, 60, 159, 3);
  if (blink(t)) ink.fillRect(text ? 60 + (textWidth(text) + 2) * 3 : 60, 159, 12, 23);
}

function scenePoster(t) {
  coarse = 1;
  fineUntil = WALL_X;
  wall(t, [[Math.floor(t / 9.6) * 9.6 + 1.6, 108]], 0.505);
  serif('terminalis', 28, 74, 62);
  address(MAKER, 34, 138);
  placeLink(MAKER, 132, 20);
  prompt(t, 'play');
  const breathe = 0.2 + Math.sin(t * 0.8) * 0.2;
  moth({ x: WALL_X, y: 36, size: 0.36, left: breathe, right: breathe });
}

const SCENES = [
  [0, sceneVoice], [CUT.wall, sceneWall], [CUT.echo, sceneEcho], [CUT.night, sceneNight],
  [CUT.desk, sceneDesk], [CUT.cocoon, sceneCocoon], [CUT.imago, sceneImago], [CUT.roll, sceneRoll],
];

function draw(scene, t) {
  coarse = fineUntil = 0;
  tone.fillStyle = '#000';
  tone.fillRect(0, 0, W, H);
  ink.clearRect(0, 0, W, H);
  dots.fill(0);
  anchors.forEach(a => (a.style.cssText = ''));
  scene(t);
  develop();
}
const drawFilm = t => draw(SCENES.findLast(([from]) => t >= from)[1], t);

const partial = n => 55 * n;
const encode = text => [...text].filter(char => char !== ' ').map(char => partial(8 + (char.charCodeAt(0) % 17)));

function buildCues() {
  const cues = [];
  const random = randomFrom(33);
  const add = (...cue) => cues.push(cue);
  const keys = (times, vol = 0.3) => times.forEach(t => add(t, 'tick', vol, random() * 0.6 - 0.3));
  const chord = (at, root, ratios, dur, vol) => ratios.forEach((n, i) => add(at, 'drone', root * n, dur, vol / (1 + i * 0.35), 0.3 + i * 0.17));
  const speak = (text, at, pan, vol = 0.12, pace = 0.05) => {
    encode(text).forEach((freq, i) => add(at + i * pace, 'sine', freq, pace * 0.7, vol, pan));
  };
  const poll = (from, to, pan) => {
    for (let t = from; t < to - 0.1; t += BEAT / 2) add(t, 'sine', partial(32), 0.018, 0.07, pan);
  };
  const grid = (from, to, density, vol) => {
    for (let i = 0; from + i * 0.1 < to - 0.01; i++) {
      const t = from + i * 0.1;
      if (random() > density(t) * (i % 2 ? 0.5 : 1)) continue;
      if (random() < 0.8) add(t, 'tick', vol * (0.5 + random() * 0.5), random() < 0.5 ? -0.9 : 0.9);
      else add(t, 'burst', 0.03, vol * 0.5, 7000, random() < 0.5 ? -0.7 : 0.7);
    }
  };
  const kicks = (from, to, steps, vol) => {
    for (let bar = from; bar < to; bar += BEAT * 4) {
      for (const step of steps) if (bar + step * BEAT < to - 0.01) add(bar + step * BEAT, 'thud', vol);
    }
  };
  const cursor = (from, to) => {
    for (let n = Math.ceil(from / (BEAT * 1.5)); n * BEAT * 1.5 < to; n++) add(n * BEAT * 1.5, 'sine', partial(24), 0.02, 0.05);
  };

  chord(0, 55, [1, 2], 8, 0.05);
  cursor(0, 3);
  keys(CALL_KEYS);
  encode(CALL).forEach((freq, i) => add(CALL_KEYS.filter((_, k) => CALL[k] !== ' ')[i], 'sine', freq, 0.03, 0.06));
  add(10.4, 'thud', 0.45);
  add(10.4, 'sweep', 1.1, 0.25, 300, 6500);
  chord(11.5, 55, [1, 2, 3], 3.4, 0.06);
  for (let i = 0; i < 5; i++) speak(CALL, 11.5 + i * 0.8, lerp(-0.8, 0.8, i / 4), 0.08);

  const hit = CUT.wall + 1.6;
  add(hit, 'thud', 0.8, 180);
  add(hit, 'burst', 0.14, 0.3, 1500);
  RETURN_STEPS.forEach((t, i) => {
    encode(CALL).slice(0, 8 - i).forEach((freq, j) => add(t + j * 0.05, 'sine', freq, 0.035, 0.13 * 0.86 ** i, i % 2 ? -0.8 : 0.8));
  });
  chord(CUT.wall + 4.8, 55, [1, 1.5, 3], 8, 0.05);
  add(CUT.echo - 2.6, 'ping', partial(16), 2.6, 0.12);

  EXCHANGES.forEach((e, i) => {
    const apart = Math.max(0, 0.9 - i * 0.18);
    const sent = e.at + (e.sent ?? 0);
    keys(e.keys);
    if (e.sent) {
      speak(e.call, sent, -apart);
      add(sent + 0.3, 'thud', 0.4);
    }
    let waited = e.sent ? sent + BEAT : e.keys.at(-1) + BEAT / 2;
    e.reply.forEach(([wait, text]) => {
      poll(waited, e.at + wait, apart);
      speak(text, e.at + wait + 0.1, apart);
      waited = e.at + wait + 1.6;
    });
    if (e.stop) add(e.at + e.stop, 'hush', e.until - e.at - e.stop - 0.3);
  });
  chord(32, 55, [1, 2], 12, 0.045);
  chord(45.6, 55, [1, 2, 3], 10, 0.05);
  chord(57.6, 55, [1, 1.5, 3, 4.5], 7.5, 0.05);
  chord(69.2, 55, [1, 2], 4, 0.04);
  kicks(38.4, 48, [0, 2.5], 0.4);
  kicks(48, 57.6, [0, 1.5, 2.5], 0.45);
  grid(38.4, 57.6, t => lerp(0.15, 0.85, ramp(38.4, 56, t)), 0.22);
  ATTEMPTS.forEach(a => {
    keys([0, 0.07, 0.14, 0.21].map(wait => a.at + wait), 0.2);
    add(a.dies, 'burst', 0.09, 0.2, 900);
    add(a.dies, 'sine', partial(2), 0.12, 0.2);
    for (let k = 0; k < 14; k++) add(a.dies + 0.1 + random() ** 2 * 1.2, 'tick', 0.1 + random() * 0.1, random() * 1.6 - 0.8);
  });

  chord(CUT.night, 41.25, [1, 2, 3, 4.5], 7, 0.05);
  chord(CUT.desk, 49.5, [1, 2, 3, 4.5], 9.5, 0.045);
  city.windows.filter(w => !w.lamp).forEach(w => {
    add(w.off, 'tick', 0.16, (w.x / W) * 1.8 - 0.9);
    if (random() < 0.3) add(w.off, 'sine', 41.25 * (16 + Math.floor((H - w.y) / 14) * 2), 0.03, 0.05, (w.x / W) * 1.8 - 0.9);
  });
  MONITOR.forEach((line, i) => {
    if (line.command) {
      keys(line.keys.filter(at => at > line.keys[0]), 0.25);
      add(i === MONITOR.length - 1 ? CUT.cocoon : line.keys.at(-1) + 0.2, 'thud', 0.25);
    } else speak(line.text, line.keys[0], 0, 0.06);
  });

  add(CUT.cocoon + 0.8, 'sweep', 13, 0.05, 900, 5200);
  grid(CUT.cocoon + 0.8, CUT.imago, t => lerp(0.1, 0.8, ramp(CUT.cocoon, CUT.imago, t)), 0.18);
  chord(CUT.cocoon, 55, [1, 1.5, 2, 3], 11, 0.05);
  for (let i = 0; i < 64; i++) {
    const at = CUT.cocoon + 1.6 + i * 0.2;
    if (i % 5 === 3) continue;
    add(at, 'sine', partial([8, 12, 9, 16, 18][i % 5] + Math.floor(i / 16) * 2), 0.04, 0.03 + i * 0.0011, i % 2 ? 0.7 : -0.7);
  }
  for (let t = CUT.cocoon + BEAT * 12; t < CUT.imago; t += BEAT * 2) add(t, 'thud', 0.4);

  const at = CUT.imago;
  [0, 1.6, 3.2, 4].forEach(t => add(at + t, 'thud', 0.5));
  add(at + 1.6, 'sweep', 3.2, 0.2, 500, 8000);
  add(at + 4.8, 'thud', 0.8, 180);
  chord(at + 4.6, 55, [2, 3, 4.5, 6, 9], 3, 0.06);
  for (let i = 0; i < LINES; i++) {
    const line = at + 7.2 + (i * 4) / LINES;
    add(line, 'tick', 0.3, -0.8);
    add(line, 'sine', partial(8 + i), 0.22, 0.07, -0.8);
    add(line + 2 / LINES, 'sine', partial(8 + i), 0.04, 0.07, 0.8);
  }
  chord(at + 11.2, 55, [1, 2, 3, 4.5], 6, 0.05);
  [0, 0.53, 1.06].forEach(t => {
    add(at + 14.4 + t, 'burst', 0.05, 0.2, 600, -0.8);
    add(at + 14.4 + t, 'sine', partial(4), 0.08, 0.16, -0.8);
    add(at + 16 + t, 'burst', 0.05, 0.2, 2400, 0.8);
    add(at + 16 + t, 'sine', partial(16), 0.08, 0.08, 0.8);
  });
  add(at + 17.6, 'thud', 0.6);
  chord(at + 17.6, 49.5, [1, 2, 3, 4.5], 5, 0.055);
  grid(at + 17.6, CUT.roll, () => 0.35, 0.14);

  const roots = [55, 44, 49.5, 41.25];
  const bells = [[0, 8], [1.5, 9], [4.5, 12], [5, 7.5]];
  const span = BEAT * 8;
  const spans = Math.floor((LANDING - CUT.roll) / span);
  for (let s = 0; s < spans; s++) {
    const start = CUT.roll + s * span;
    const root = roots[s % 4];
    chord(start, root, [1, 2, 3, 4.5], span, 0.05);
    add(start, 'thud', 0.35);
    add(start + BEAT * 4.5, 'thud', 0.2);
    bells.slice(s % 2).forEach(([beat, n], i) => add(start + beat * BEAT, 'ping', root * n, 3, 0.1, i % 2 ? 0.5 : -0.5));
  }
  const close = CUT.roll + spans * span;
  grid(CUT.roll, close, () => 0.22, 0.13);
  chord(close, 55, [1, 2, 3, 4.5], Math.max(4, LANDING - close + 3), 0.045);
  speak('here', LANDING + 4.6, 0, 0.1, 0.1);
  cursor(LANDING + 5.4, END);
  return cues;
}

let score = null;
let running = false;

function setRunning(value) {
  running = value;
  document.body.classList.toggle('playing', running);
  $('#play').textContent = running ? 'pause' : 'play';
  if (running) score.resume();
  else score.pause();
}

function playPause() {
  if (!score) {
    score = createScore(buildCues());
    score.seek(0);
  } else if (score.now() > END) {
    score.seek(0);
    setRunning(true);
    return;
  }
  setRunning(!running);
}

function skip(seconds) {
  if (score) score.seek(clamp(score.now() + seconds, 0, END));
}

function mute() {
  if (score) $('#mute').textContent = score.toggleMute() ? 'unmute' : 'mute';
}

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
}

let dozing;
function wake() {
  document.body.classList.add('awake');
  clearTimeout(dozing);
  dozing = setTimeout(() => document.body.classList.remove('awake'), 2200);
}

function fit() {
  const ratio = devicePixelRatio;
  const scale = Math.max(1, Math.floor(Math.min((innerWidth * ratio) / W, (innerHeight * ratio) / H)));
  $('#stage').style.width = (W * scale) / ratio + 'px';
  $('#stage').style.height = (H * scale) / ratio + 'px';
}

function tick(ms) {
  if (score) {
    if (running) score.feed();
    drawFilm(Math.max(0, score.now()));
  } else draw(scenePoster, ms / 1000);
  requestAnimationFrame(tick);
}

$('#screen').addEventListener('click', playPause);
$('#play').addEventListener('click', playPause);
$('#mute').addEventListener('click', mute);
$('#full').addEventListener('click', fullscreen);
addEventListener('pointermove', wake);
addEventListener('pointerdown', wake);
addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) setRunning(false);
});
addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.matches('button, a') && (event.key === ' ' || event.key === 'Enter')) return;
  const action = {
    ' ': playPause, Enter: playPause, m: mute, f: fullscreen,
    ArrowLeft: () => skip(-5), ArrowRight: () => skip(5),
  }[event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

fit();
document.fonts.load('italic 40px "Instrument Serif"').then(() => requestAnimationFrame(tick));
