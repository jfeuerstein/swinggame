// The performance test (More → Playtesting → Run the performance test, or ?bench): the same flight every time, on
// autopilot, down Broadway from Times Square to Houston Street past Herald Square, the Flatiron and Union Square, at
// swinging height and speed (about 55 m/s, rising and dipping as a swing would) in the day with no weather.  The
// city, its traffic and crowds, the HUD and auto quality all run as they do in play; nothing is collected or saved.
//
// Every display frame is timed: the interval since the last one (what the eye sees) and the time the game's own code
// took to update and draw it (the CPU side; the rest of a long frame is the GPU or the browser).  With it go the draw
// calls, triangles and the resolution auto quality had chosen.  The result is a block of plain text to paste into a
// message, read against the budgets in docs/DESIGN.md.
import { BUILD } from '../version.js';
import { broadwayRoute } from './broadway.js';

const SPEED = 55, // m/s along the route
  SETTLE = 2.5, // seconds flown before timing starts (the first tiles stream in)
  NORTH = 40.759, // Times Square
  SOUTH = 40.7253, // Houston Street
  ALT = 46,
  DIP = 13, // the swing's rise and fall either side of ALT
  WAVE = 130; // metres from one low point of the swing to the next
// the stretches the report is split into, by latitude (north to south)
const STRETCHES = [
  [40.7545, 'Times Square'],
  [40.7475, 'Herald Square'],
  [40.739, 'Madison Square'],
  [40.7325, 'Union Square'],
  [0, 'NoHo'],
];

/** A smooth path through the points (centripetal Catmull-Rom), sampled about every `step` metres, with its arc length. */
function smoothPath(pts, step = 4) {
  const xs = [],
    zs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      xs.push(f(p0.x, p1.x, p2.x, p3.x));
      zs.push(f(p0.z, p1.z, p2.z, p3.z));
    }
  }
  const last = pts[pts.length - 1];
  xs.push(last.x);
  zs.push(last.z);
  const s = [0];
  for (let i = 1; i < xs.length; i++) s.push(s[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]));
  return { xs, zs, s, length: s[s.length - 1] };
}

const pct = (sorted, k) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * k))] : 0);
const med = (a) =>
  pct(
    [...a].sort((p, q) => p - q),
    0.5,
  );

export class Bench {
  constructor(game) {
    this.game = game;
    this.on = false;
  }

  /** The flight, north to south: Broadway's centreline between Times Square and Houston Street. */
  _route() {
    const w = this.game.world,
      r = broadwayRoute(w.streets, w.unproject);
    if (!r) return null;
    const pts = r.pts.filter((p) => {
      const lat = w.unproject(p.x, p.z).lat;
      return lat <= NORTH && lat >= SOUTH;
    });
    return pts.length > 8 ? smoothPath(pts.reverse()) : null;
  }

  /**
   * Fly the test.  Resolves with the report ({ text, ... }), or null if it was stopped or could not run.
   * `secs` cuts the flight short (the test suite flies a few seconds of it).
   */
  run({ secs = 0 } = {}) {
    const g = this.game;
    if (this.on || (g.run && !g.run.roam)) return Promise.resolve(null);
    const path = this._route();
    if (!path) return Promise.resolve(null);
    this.path = path;
    this.limit = secs ? Math.min(path.length, (secs + SETTLE) * SPEED) : path.length;
    return new Promise((done) => {
      this.done = done;
      g.transition(() => {
        try {
          this._begin();
        } catch (e) {
          this.on = false;
          if (this.el) this.el.remove();
          this.done = null;
          done(null);
          throw e;
        }
      });
    });
  }

  _begin() {
    const g = this.game,
      d = g.save.data;
    // put back afterwards: where the open city resumes, and the time of day
    this.keep = { pos: d.world.pos ? [...d.world.pos] : d.world.pos, env: g.world.env.name };
    if (g.state !== 'play' || !g.run || !g.run.roam) g.startRoam();
    g.world.env.set('day');
    g.input.enabled = false;
    g.input.reset();
    g.state = 'bench';
    this.on = true;
    this.s = 0;
    this.t = 0;
    this._i = 1;
    this.frames = [];
    this.last = 0;
    this.scale0 = g.fps.scale;
    this.shed0 = g.fps.shed || 0;
    this.drive(0);
    g.cam.dcur = undefined;
    g.cam.snap();
    // a strip at the top says what is happening; a tap anywhere stops it
    const el = (this.el = document.createElement('div'));
    el.id = 'bench';
    el.setAttribute('data-ui', '');
    el.innerHTML = '<b>Performance test</b><span>Hands off · tap to stop</span>';
    el.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      this._end(false);
    });
    document.body.append(el);
  }

  /** Moves the hero along the flight (instead of the player's own physics) and ends it at the far end. */
  drive(dt) {
    const g = this.game,
      p = g.player,
      P = this.path;
    this.t += dt;
    this.s = Math.min(this.limit, this.s + SPEED * dt);
    // the samples are 4 m apart and the hero moves under 2 m a frame: a short walk on from the last index
    let i = Math.max(1, this._i || 1);
    while (i < P.s.length - 1 && P.s[i] < this.s) i++;
    this._i = i;
    const a = i - 1,
      u = (this.s - P.s[a]) / Math.max(1e-6, P.s[i] - P.s[a]);
    const x = P.xs[a] + (P.xs[i] - P.xs[a]) * u,
      z = P.zs[a] + (P.zs[i] - P.zs[a]) * u;
    const tx = (P.xs[i] - P.xs[a]) / Math.max(1e-6, P.s[i] - P.s[a]),
      tz = (P.zs[i] - P.zs[a]) / Math.max(1e-6, P.s[i] - P.s[a]);
    const ph = (this.s / WAVE) * Math.PI * 2,
      y = ALT + DIP * Math.cos(ph);
    p.pos.set(x, y, z);
    p.vel.set(tx * SPEED, -DIP * Math.sin(ph) * ((Math.PI * 2) / WAVE) * SPEED, tz * SPEED);
    p.speed = p.vel.length();
    p.mode = 'air';
    p.heading = Math.atan2(-tx, -tz); // the facing (fx, fz) follows from it
    p.turnRate = 0;
    if (this.on && this.s >= this.limit) this._end(true);
  }

  /** Once a display frame, from the main loop: `now` is the frame's time, `cpu` what update and render took (ms). */
  sample(now, cpu) {
    if (!this.on) return;
    const prev = this.last;
    this.last = now;
    if (!prev || this.t < SETTLE) return;
    const g = this.game,
      i = g.misprint.sceneInfo || {},
      w = g.world,
      p = g.player.pos;
    this.frames.push({
      at: this.t - SETTLE,
      ms: now - prev,
      cpu,
      calls: i.calls || 0,
      tris: i.triangles || 0,
      scale: g.fps.scale,
      lat: w.unproject(p.x, p.z).lat,
    });
  }

  _end(finished) {
    if (!this.on) return;
    this.on = false;
    const g = this.game;
    if (this.el) this.el.remove();
    const report = finished ? this.report() : null;
    // back to the hub, leaving the save as it was
    g.state = 'play';
    g.toHub();
    const d = g.save.data;
    d.world.pos = this.keep.pos;
    g.save.commit();
    g.world.env.set(this.keep.env);
    if (report) g.menus.benchResults(report.text);
    const done = this.done;
    this.done = null;
    if (done) done(report);
  }

  /** The report: the whole flight, then each stretch of it, then the slowest frames. */
  report() {
    const g = this.game,
      F = this.frames,
      s = g.save.data.settings,
      c = g.renderer.domElement;
    const stretch = (lat) => STRETCHES.find(([l]) => lat >= l)[1];
    const sum = (list) => {
      const ms = list.map((f) => f.ms).sort((a, b) => a - b),
        cpu = list.map((f) => f.cpu).sort((a, b) => a - b),
        time = ms.reduce((a, b) => a + b, 0) || 1;
      return {
        n: list.length,
        fps: (list.length * 1000) / time,
        p50: pct(ms, 0.5),
        p90: pct(ms, 0.9),
        p95: pct(ms, 0.95),
        p99: pct(ms, 0.99),
        worst: ms[ms.length - 1] || 0,
        over20: list.filter((f) => f.ms > 20).length / (list.length || 1),
        over34: list.filter((f) => f.ms > 34).length / (list.length || 1),
        hitches: list.filter((f) => f.ms > 50).length,
        cpu50: pct(cpu, 0.5),
        cpu95: pct(cpu, 0.95),
        cpuWorst: cpu[cpu.length - 1] || 0,
        calls: med(list.map((f) => f.calls)),
        callsMax: Math.max(0, ...list.map((f) => f.calls)),
        tris: med(list.map((f) => f.tris)),
        trisMax: Math.max(0, ...list.map((f) => f.tris)),
      };
    };
    const all = sum(F);
    let gpu = '';
    try {
      const gl = g.renderer.getContext(),
        ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch (e) {
      gpu = '?';
    }
    const scales = F.map((f) => f.scale);
    const f1 = (v) => v.toFixed(1),
      f0 = (v) => v.toFixed(0),
      k = (v) => Math.round(v / 1000) + 'k',
      pc = (v) => (v * 100).toFixed(1) + '%';
    const lines = [
      'SKYHOOK PERFORMANCE TEST 1',
      'Build ' +
        BUILD +
        ' · ' +
        new Date().toISOString().slice(0, 16).replace('T', ' ') +
        ' · ' +
        f0(all.n ? F[F.length - 1].at : 0) +
        ' s down Broadway, Times Square to Houston St',
      '',
      'DEVICE',
      navigator.userAgent,
      'Screen ' +
        screen.width +
        '×' +
        screen.height +
        ' · dpr ' +
        (devicePixelRatio || 1) +
        ' · canvas ' +
        c.width +
        '×' +
        c.height +
        ' · GPU ' +
        gpu +
        ' · cores ' +
        (navigator.hardwareConcurrency || '?') +
        ' · installed ' +
        (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'yes' : 'no'),
      'Settings: quality ' +
        s.quality +
        ' · print ' +
        (s.print === false ? 'clean' : 'comic') +
        ' · media ' +
        (s.media === false ? 'all comic' : 'on') +
        ' · anim ' +
        s.anim +
        ' · fps cap ' +
        (s.fpsCap || 'none') +
        ' · motion ' +
        s.motion,
      'Resolution scale: start ' +
        this.scale0.toFixed(2) +
        ', end ' +
        g.fps.scale.toFixed(2) +
        ', lowest ' +
        Math.min(1, ...scales).toFixed(2) +
        ' · city shed ' +
        ((g.fps.shed || 0) - this.shed0),
      '',
      'WHOLE FLIGHT',
      'Frames ' + all.n + ' · average ' + f1(all.fps) + ' fps',
      'Frame interval (ms): median ' +
        f1(all.p50) +
        ' · 90th ' +
        f1(all.p90) +
        ' · 95th ' +
        f1(all.p95) +
        ' · 99th ' +
        f1(all.p99) +
        ' · worst ' +
        f0(all.worst),
      'Missed: ' + pc(all.over20) + ' of frames over 20 ms · ' + pc(all.over34) + ' over 34 ms · ' + all.hitches + ' hitches over 50 ms',
      'Game code per frame (ms): median ' + f1(all.cpu50) + ' · 95th ' + f1(all.cpu95) + ' · worst ' + f0(all.cpuWorst),
      'Draw calls: median ' + all.calls + ' (most ' + all.callsMax + ') · triangles: median ' + k(all.tris) + ' (most ' + k(all.trisMax) + ')',
      '',
      'BY STRETCH (fps · 95th ms · worst ms · code ms median · calls · triangles)',
    ];
    for (const [, name] of STRETCHES) {
      const part = F.filter((f) => stretch(f.lat) === name);
      if (!part.length) continue;
      const q = sum(part);
      lines.push(
        name.padEnd(15) +
          f1(q.fps).padStart(5) +
          ' fps' +
          f1(q.p95).padStart(7) +
          f0(q.worst).padStart(6) +
          f1(q.cpu50).padStart(7) +
          String(q.calls).padStart(6) +
          k(q.tris).padStart(7),
      );
    }
    lines.push('', 'SLOWEST FRAMES (when · where · ms · code ms)');
    for (const f of [...F].sort((a, b) => b.ms - a.ms).slice(0, 6))
      lines.push(f1(f.at).padStart(5) + ' s  ' + stretch(f.lat).padEnd(15) + f0(f.ms).padStart(5) + f1(f.cpu).padStart(7));
    return { text: lines.join('\n'), all, frames: F.length };
  }
}
