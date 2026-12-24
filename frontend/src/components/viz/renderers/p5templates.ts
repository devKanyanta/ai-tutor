import type p5 from 'p5';

/**
 * Trusted p5 simulation templates. The AI only ever chooses a template name and numeric
 * parameters (validated and clamped against the specs below) — it cannot supply code.
 * Each sketch reads live state through `get()`, so sliders update the running simulation.
 *
 * To add an experiment: add a template here (params + sketch) and list it in the backend
 * schema (app/tutor/visuals.py SIM_TEMPLATES) and the prompt guide.
 */

export interface ParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number; // default
  unit?: string;
}

export interface SimState {
  params: Record<string, number>;
  variant: string;
  data: number[];
  playing: boolean;
  resetCount: number;
}

export interface SimTemplateDef {
  params: ParamSpec[];
  /** Fixed-step sketches (e.g. sorting) expose their own pace; most templates just run. */
  sketch: (p: p5, get: () => SimState) => void;
}

const INK = '#131d33';
const BOARD = '#34507f';
const AMBER = '#e8912a';
const CLAY = '#b4472f';
const GREEN = '#3f7d4e';
const PAPER = '#fffdf8';
const GRID = '#ece7dc';

const dt = (p: p5) => Math.min(0.05, (p.deltaTime || 16) / 1000);

function canvasSize(p: p5): [number, number] {
  const holder = (p as unknown as { _userNode?: HTMLElement })._userNode;
  const w = Math.max(280, Math.min(900, holder?.clientWidth ?? 560));
  return [w, Math.round(w * 0.56)];
}

function frame(p: p5) {
  p.background(PAPER);
  p.noFill();
  p.stroke(GRID);
  p.strokeWeight(1);
  p.rect(0.5, 0.5, p.width - 1, p.height - 1, 8);
}

/* ------------------------------- projectile ------------------------------- */
const projectile: SimTemplateDef = {
  params: [
    { key: 'speed', label: 'Launch speed', min: 5, max: 60, step: 1, value: 25, unit: ' m/s' },
    { key: 'angle', label: 'Angle', min: 10, max: 80, step: 1, value: 45, unit: '°' },
    { key: 'gravity', label: 'Gravity', min: 1, max: 25, step: 0.1, value: 9.8, unit: ' m/s²' },
  ],
  sketch(p, get) {
    let t = 0;
    let lastReset = -1;
    let trail: [number, number][] = [];
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      if (s.resetCount !== lastReset) { lastReset = s.resetCount; t = 0; trail = []; }
      const v = s.params.speed, a = (s.params.angle * Math.PI) / 180, g = Math.max(0.5, s.params.gravity);
      const range = (v * v * Math.sin(2 * a)) / g;
      const peak = (v * v * Math.sin(a) ** 2) / (2 * g);
      const scale = Math.min((p.width - 60) / Math.max(1, range), (p.height - 60) / Math.max(1, peak));
      const ox = 30, oy = p.height - 26;

      const flight = (2 * v * Math.sin(a)) / g;
      if (s.playing && t < flight) t = Math.min(flight, t + dt(p));
      const x = v * Math.cos(a) * t, y = v * Math.sin(a) * t - 0.5 * g * t * t;
      const px = ox + x * scale, py = oy - Math.max(0, y) * scale;
      if (trail.length === 0 || Math.hypot(px - trail[trail.length - 1][0], py - trail[trail.length - 1][1]) > 3) trail.push([px, py]);

      frame(p);
      p.stroke('#bbb8b0'); p.strokeWeight(2); p.line(16, oy + 10, p.width - 16, oy + 10); // ground
      p.noFill(); p.stroke(BOARD); p.strokeWeight(1.5);
      p.beginShape(); for (const [tx, ty] of trail) p.vertex(tx, ty); p.endShape();
      // velocity vector
      const vx = v * Math.cos(a), vy = v * Math.sin(a) - g * t;
      p.stroke(GREEN); p.strokeWeight(2); p.line(px, py, px + vx * 1.6, py - vy * 1.6);
      p.noStroke(); p.fill(CLAY); p.circle(px, py, 14);
      p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      p.text(`t = ${t.toFixed(1)} s   range ≈ ${range.toFixed(1)} m   peak ≈ ${peak.toFixed(1)} m`, 14, 10);
      if (t >= flight) { p.fill('#4b566c'); p.text('Landed — press reset to launch again', 14, 26); }
    };
  },
};

/* -------------------------------- pendulum -------------------------------- */
const pendulum: SimTemplateDef = {
  params: [
    { key: 'length', label: 'Length', min: 0.5, max: 3, step: 0.1, value: 1.5, unit: ' m' },
    { key: 'gravity', label: 'Gravity', min: 1, max: 25, step: 0.1, value: 9.8, unit: ' m/s²' },
    { key: 'damping', label: 'Damping', min: 0, max: 0.5, step: 0.01, value: 0.05 },
  ],
  sketch(p, get) {
    let theta = Math.PI / 3, omega = 0, lastReset = -1;
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      if (s.resetCount !== lastReset) { lastReset = s.resetCount; theta = Math.PI / 3; omega = 0; }
      const L = s.params.length, g = s.params.gravity, d = s.params.damping;
      if (s.playing) {
        const h = dt(p);
        omega += (-(g / L) * Math.sin(theta) - d * omega) * h;
        theta += omega * h;
      }
      const ox = p.width / 2, oy = 36;
      const scale = (p.height - 90) / 3;
      const bx = ox + Math.sin(theta) * L * scale, by = oy + Math.cos(theta) * L * scale;
      frame(p);
      p.stroke('#bbb8b0'); p.strokeWeight(3); p.line(ox - 26, oy, ox + 26, oy);
      p.stroke(BOARD); p.strokeWeight(2); p.line(ox, oy, bx, by);
      p.noStroke(); p.fill(INK); p.circle(ox, oy, 7);
      p.fill(AMBER); p.stroke('#8a5000'); p.strokeWeight(1.5); p.circle(bx, by, 26);
      const period = 2 * Math.PI * Math.sqrt(L / g);
      p.noStroke(); p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      p.text(`θ = ${((theta * 180) / Math.PI).toFixed(0)}°   period T ≈ ${period.toFixed(2)} s`, 14, 10);
    };
  },
};

/* ------------------------------ gravity balls ------------------------------ */
const gravityBalls: SimTemplateDef = {
  params: [
    { key: 'gravity', label: 'Gravity', min: 0, max: 30, step: 0.5, value: 9.8, unit: ' m/s²' },
    { key: 'elasticity', label: 'Bounciness', min: 0.1, max: 1, step: 0.05, value: 0.8 },
    { key: 'count', label: 'Balls', min: 1, max: 25, step: 1, value: 8 },
  ],
  sketch(p, get) {
    interface Ball { x: number; y: number; vx: number; vy: number; r: number; hue: string }
    let balls: Ball[] = [];
    let lastReset = -1;
    const colors = [BOARD, AMBER, CLAY, GREEN, '#6d5096', '#2f7a7a'];
    const spawn = (n: number) => Array.from({ length: n }, (_, i): Ball => ({
      x: 30 + Math.random() * (p.width - 60), y: 20 + Math.random() * (p.height / 3),
      vx: (Math.random() - 0.5) * 160, vy: Math.random() * 40, r: 8 + Math.random() * 10,
      hue: colors[i % colors.length],
    }));
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      const n = Math.round(s.params.count);
      if (s.resetCount !== lastReset || balls.length !== n) { lastReset = s.resetCount; balls = spawn(n); }
      const g = s.params.gravity * 40, e = s.params.elasticity, h = dt(p);
      frame(p);
      for (const b of balls) {
        if (s.playing) {
          b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h;
          if (b.y + b.r > p.height - 4) { b.y = p.height - 4 - b.r; b.vy = -Math.abs(b.vy) * e; b.vx *= 0.995; }
          if (b.x - b.r < 4) { b.x = 4 + b.r; b.vx = Math.abs(b.vx) * e; }
          if (b.x + b.r > p.width - 4) { b.x = p.width - 4 - b.r; b.vx = -Math.abs(b.vx) * e; }
        }
        p.noStroke(); p.fill(b.hue); p.circle(b.x, b.y, b.r * 2);
      }
      p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      p.text('Watch how gravity and bounciness change the motion', 14, 10);
    };
  },
};

/* ---------------------------------- waves ---------------------------------- */
const waves: SimTemplateDef = {
  params: [
    { key: 'amplitude', label: 'Amplitude', min: 5, max: 60, step: 1, value: 30, unit: ' px' },
    { key: 'frequency', label: 'Frequency', min: 0.5, max: 4, step: 0.1, value: 1.5, unit: ' Hz' },
    { key: 'speed', label: 'Wave speed', min: 0.5, max: 6, step: 0.1, value: 2 },
  ],
  sketch(p, get) {
    let t = 0, lastReset = -1;
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      if (s.resetCount !== lastReset) { lastReset = s.resetCount; t = 0; }
      if (s.playing) t += dt(p);
      const A = s.params.amplitude, f = s.params.frequency, v = s.params.speed;
      const mid = p.height / 2, k = (2 * Math.PI * f) / (v * 100);
      frame(p);
      p.stroke(GRID); p.line(10, mid, p.width - 10, mid);
      p.noFill(); p.stroke(BOARD); p.strokeWeight(2);
      p.beginShape();
      for (let x = 10; x < p.width - 10; x += 4) p.vertex(x, mid + A * Math.sin(k * x * 100 / 100 - 2 * Math.PI * f * t));
      p.endShape();
      // medium particles: they move up and down, not along
      p.noStroke(); p.fill(AMBER);
      for (let i = 0; i < 9; i++) {
        const x = 30 + (i * (p.width - 60)) / 8;
        p.circle(x, mid + A * Math.sin(k * x - 2 * Math.PI * f * t), 11);
      }
      p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      p.text(`wavelength λ ≈ ${((2 * Math.PI) / k / 100).toFixed(2)} ·  the dots only move up and down`, 14, 10);
    };
  },
};

/* --------------------------------- sorting --------------------------------- */
export interface SortFrame { array: number[]; active: [number, number]; sortedFrom: number }

/** Exported for tests: the precomputed playback frames of a sorting run. */
export function sortFrames(input: number[], variant: string): SortFrame[] {
  const a = [...input];
  const frames: SortFrame[] = [{ array: [...a], active: [-1, -1], sortedFrom: a.length }];
  const push = (i: number, j: number, sortedFrom = a.length) => frames.push({ array: [...a], active: [i, j], sortedFrom });
  if (variant === 'selection') {
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) { push(min, j); if (a[j] < a[min]) min = j; }
      [a[i], a[min]] = [a[min], a[i]]; push(i, min);
    }
  } else if (variant === 'insertion') {
    for (let i = 1; i < a.length; i++) {
      let j = i;
      while (j > 0 && a[j - 1] > a[j]) { push(j - 1, j); [a[j - 1], a[j]] = [a[j], a[j - 1]]; j--; }
      push(j, i);
    }
  } else { // bubble
    for (let i = 0; i < a.length - 1; i++) {
      for (let j = 0; j < a.length - 1 - i; j++) {
        push(j, j + 1, a.length - i);
        if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; push(j, j + 1, a.length - i); }
      }
    }
  }
  frames.push({ array: [...a], active: [-1, -1], sortedFrom: 0 });
  return frames.slice(0, 600);
}

const sorting: SimTemplateDef = {
  params: [{ key: 'speed', label: 'Speed', min: 0.5, max: 12, step: 0.5, value: 3, unit: ' steps/s' }],
  sketch(p, get) {
    let frames: SortFrame[] = [];
    let idx = 0, acc = 0, lastReset = -1, lastKey = '';
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      const data = s.data.length >= 3 ? s.data : [7, 2, 9, 4, 11, 1, 8, 5, 12, 3, 10, 6];
      const key = `${s.variant}|${data.join(',')}`;
      if (s.resetCount !== lastReset || key !== lastKey) {
        lastReset = s.resetCount; lastKey = key; frames = sortFrames(data, s.variant || 'bubble'); idx = 0; acc = 0;
      }
      if (s.playing && idx < frames.length - 1) {
        acc += dt(p) * s.params.speed;
        while (acc >= 1 && idx < frames.length - 1) { acc -= 1; idx++; }
      }
      const fr = frames[Math.min(idx, frames.length - 1)];
      frame(p);
      const n = fr.array.length;
      const bw = (p.width - 40) / n;
      const maxVal = Math.max(...fr.array, 1);
      fr.array.forEach((v, i) => {
        const h = ((p.height - 70) * v) / maxVal;
        const isActive = i === fr.active[0] || i === fr.active[1];
        p.noStroke();
        p.fill(isActive ? CLAY : i >= fr.sortedFrom ? GREEN : BOARD);
        p.rect(22 + i * bw, p.height - 22 - h, Math.max(2, bw - 4), h, 3);
        if (n <= 16) { p.fill(INK); p.textSize(10); p.textAlign(p.CENTER, p.BOTTOM); p.text(String(v), 22 + i * bw + bw / 2 - 2, p.height - 6); }
      });
      p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      const name = s.variant === 'selection' ? 'Selection sort' : s.variant === 'insertion' ? 'Insertion sort' : 'Bubble sort';
      p.text(`${name} — step ${Math.min(idx, frames.length - 1)} of ${frames.length - 1}`, 14, 10);
    };
  },
};

/* --------------------------------- circuit --------------------------------- */
const circuit: SimTemplateDef = {
  params: [
    { key: 'voltage', label: 'Voltage', min: 1, max: 24, step: 0.5, value: 9, unit: ' V' },
    { key: 'resistance', label: 'Resistance', min: 1, max: 100, step: 1, value: 10, unit: ' Ω' },
  ],
  sketch(p, get) {
    let t = 0;
    p.setup = () => { p.createCanvas(...canvasSize(p)); };
    p.draw = () => {
      const s = get();
      const V = s.params.voltage, R = Math.max(0.5, s.params.resistance);
      const I = V / R, P = V * I;
      if (s.playing) t += dt(p) * Math.min(3, 0.25 + I);
      frame(p);
      const left = p.width * 0.18, right = p.width * 0.82, top = p.height * 0.24, bottom = p.height * 0.78;
      p.stroke(INK); p.strokeWeight(2.5); p.noFill();
      // loop with gaps for battery (left) and resistor (top) and bulb (right)
      p.line(left, top + 24, left, (top + bottom) / 2 - 16);
      p.line(left, (top + bottom) / 2 + 16, left, bottom); p.line(left, bottom, right, bottom);
      p.line(right, bottom, right, top + 26); p.line(left, top, left + (right - left) * 0.3, top);
      p.line(left + (right - left) * 0.62, top, right, top); p.line(left, top, left, top + 24);
      // battery
      const by = (top + bottom) / 2;
      p.line(left - 14, by - 10, left + 14, by - 10); p.line(left - 7, by + 10, left + 7, by + 10);
      p.noStroke(); p.fill(INK); p.textSize(11); p.textAlign(p.LEFT, p.CENTER);
      p.text(`${V.toFixed(1)} V`, left + 18, by);
      // resistor (zigzag)
      p.stroke(INK); p.strokeWeight(2.5); p.noFill();
      const rx0 = left + (right - left) * 0.3, rx1 = left + (right - left) * 0.62;
      p.beginShape();
      p.vertex(rx0, top);
      for (let i = 0; i < 6; i++) p.vertex(rx0 + ((i + 0.5) * (rx1 - rx0)) / 6, top + (i % 2 === 0 ? -10 : 10));
      p.vertex(rx1, top);
      p.endShape();
      p.noStroke(); p.fill(INK); p.textAlign(p.CENTER, p.BOTTOM); p.text(`${R.toFixed(0)} Ω`, (rx0 + rx1) / 2, top - 14);
      // bulb glows with power
      const glow = Math.min(1, P / 30);
      p.fill(242, 163, 58, 40 + glow * 160); p.circle(right, top, 30 + glow * 34);
      p.fill(AMBER); p.stroke('#8a5000'); p.strokeWeight(1.5); p.circle(right, top, 22);
      // electrons flowing (conventional current direction)
      const path: [number, number][] = [];
      const per = 26;
      for (let i = 0; i < per; i++) path.push([left + ((right - left) * i) / per, bottom]);
      for (let i = 0; i < per; i++) path.push([right, bottom - ((bottom - top) * i) / per]);
      for (let i = 0; i < per; i++) path.push([right - ((right - left) * i) / per, top]);
      for (let i = 0; i < per; i++) path.push([left, top + ((bottom - top) * i) / per]);
      p.noStroke(); p.fill(BOARD);
      const nDots = 14;
      for (let i = 0; i < nDots; i++) {
        const pos = Math.floor(((t * 30 + (i * path.length) / nDots) % path.length + path.length) % path.length);
        p.circle(path[pos][0], path[pos][1], 6);
      }
      p.fill(INK); p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      p.text(`Ohm's law:  I = V / R = ${I.toFixed(2)} A    Power = ${P.toFixed(1)} W`, 14, 10);
    };
  },
};

export const SIM_TEMPLATES: Record<string, SimTemplateDef> = {
  projectile, pendulum, gravity_balls: gravityBalls, waves, sorting, circuit,
};
