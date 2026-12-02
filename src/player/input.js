// One-thumb input.  The whole screen is the controller:
//   hold            -> GO   (swing in the air, sprint on the ground, climb on walls)
//   drag sideways   -> steer (virtual stick anchored where the thumb landed)
//   flick up        -> BOOST (air dash / jump)
//   flick down      -> DIVE
//   quick tap       -> ACTION (strike a target, or zip to a ledge)
// A touch that starts in the top half does not steer the hero: dragging there turns the camera around him (a second
// finger can do it while the thumb holds a swing).  A quick tap up there is still a tap.
// Keyboard mirrors it for desktop testing: Space, A/D or arrows, W, S, E.
export class Input {
  constructor(el) {
    this.el = el;
    this.hold = false;       // GO is engaged
    this.steer = 0;          // -1..1
    this.lift = 0;           // -1..1 vertical stick (up = +1), used for wall running / camera
    this.events = [];        // queued one-shot intents: 'tap' | 'boost' | 'dive'
    this.enabled = true;
    this.onGesture = null;   // (kind: 'down' | 'up' | 'flick') called inside the real touch event, so haptics are allowed
    this.touch = null;       // active pointer state (for the on-screen stick visual)
    this.stickRadius = 70;
    this.holdDelay = 0.085;  // seconds before a press counts as GO (lets flicks through)
    this.bottomInset = 0;    // px reserved for the system home indicator (set from the safe area)
    this.lookZone = 0.5;     // touches that start above this fraction of the screen's height turn the camera (0 switches it off)
    this.look = null;        // the pointer doing that, if any
    this.lookDX = 0; this.lookDY = 0;
    this._keys = {};
    this._bind();
  }

  _bind() {
    const el = this.el;
    const now = (e) => (e && e.timeStamp > 0 ? e.timeStamp : performance.now());
    const down = (e) => {
      if (!this.enabled) return;
      if (e.target.closest && e.target.closest('[data-ui]')) return;
      // the strip above the home indicator belongs to the system swipe
      if (e.clientY > innerHeight - Math.max(14, this.bottomInset || 0)) return;
      if (this.lookZone > 0 && e.clientY < innerHeight * this.lookZone) {
        // the top of the screen: this finger looks around
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: now(e), moved: 0 };
        try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
        e.preventDefault();
        return;
      }
      // the newest finger takes control (a palm resting on the edge cannot lock out the thumb);
      // switching thumbs mid-hold carries the hold straight over
      const prev = this.touch, t0 = now(e);
      this.touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0, moved: 0, swipe: null, held: !!(prev && prev.held && prev.swipe !== 'boost' && prev.swipe !== 'dive'), hist: [[t0, e.clientX, e.clientY]] };
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      if (this.onGesture) this.onGesture('down');
      e.preventDefault();
    };
    const move = (e) => {
      const lk = this.look;
      if (lk && e.pointerId === lk.id) {
        const dx = e.clientX - lk.x, dy = e.clientY - lk.y;
        lk.x = e.clientX; lk.y = e.clientY; lk.moved += Math.abs(dx) + Math.abs(dy);
        this.lookDX += dx; this.lookDY += dy;
        e.preventDefault();
        return;
      }
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const tn = now(e);
      t.x = e.clientX; t.y = e.clientY;
      t.hist.push([tn, t.x, t.y]); while (t.hist.length > 2 && tn - t.hist[0][0] > 90) t.hist.shift();
      const dx = t.x - t.x0, dy = t.y - t.y0;
      t.moved = Math.max(t.moved, Math.hypot(dx, dy));
      const age = tn - t.t0;
      // an early, mostly vertical stroke is a flick, judged on the whole stroke rather than one sample
      if (!t.swipe && !t.held && age < 240 && Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx) * 1.3) {
        t.swipe = dy < 0 ? 'boost' : 'dive';
        this.events.push(t.swipe);
        if (this.onGesture) this.onGesture('flick');
        // leave the thumb down and it becomes a hold again (after a dive, long enough not to catch a line by accident)
        setTimeout(() => { if (this.touch === t) { t.swipe = 'held'; t.flickBase = t.y - t.y0; } }, t.swipe === 'dive' ? 320 : 160);
      }
      // while holding, a sharp vertical flick still fires: 46 px within the last 90 ms, clearly more vertical than sideways
      if (t.held && (!t.swipe || t.swipe === 'held') && !t.flickLock) {
        const h0 = t.hist[0], wy = t.y - h0[2], wx = t.x - h0[1], wt = Math.max(16, tn - h0[0]);
        if (Math.abs(wy) > 46 && Math.abs(wy) / wt > 0.9 && Math.abs(wy) > Math.abs(wx) * 2) {
          this.events.push(wy < 0 ? 'boost' : 'dive');
          if (this.onGesture) this.onGesture('flick');
          t.flickLock = true; t.hist = [[tn, t.x, t.y]];
          setTimeout(() => { if (this.touch === t) t.flickLock = false; }, 260);
        }
      }
      // stick: let the anchor trail the thumb so steering never saturates awkwardly
      const R = this.stickRadius;
      if (Math.abs(dx) > R) t.x0 = t.x - Math.sign(dx) * R;
      if (Math.abs(dy) > R * 1.4) t.y0 = t.y - Math.sign(dy) * R * 1.4;
      e.preventDefault();
    };
    const up = (e) => {
      const lk = this.look;
      if (lk && e.pointerId === lk.id) {
        // it never moved: that was a tap, wherever on the screen it landed
        if (now(e) - lk.t0 < 210 && lk.moved < 16) this.events.push('tap');
        this.look = null;
        e.preventDefault();
        return;
      }
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const age = now(e) - t.t0;
      if ((!t.swipe) && age < 210 && t.moved < 16) {
        // a tap: anything the press started in its first moments (a line) is taken back first
        if (t.held) this.events.push('cancel');
        this.events.push('tap');
      }
      if (this.onGesture) this.onGesture('up');
      this.touch = null;
      e.preventDefault();
    };
    const cancel = (e) => { const t = this.touch; if (t && e.pointerId === t.id) this.touch = null; if (this.look && e.pointerId === this.look.id) this.look = null; };   // a system gesture took the touch: never a tap
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointermove', move, { passive: false });
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', cancel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this._keys[e.code] = true;
      if (!this.enabled) return;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.events.push('boost');
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.events.push('dive');
      if (e.code === 'KeyE' || e.code === 'Enter') this.events.push('tap');
    });
    addEventListener('keyup', (e) => { this._keys[e.code] = false; });
    addEventListener('blur', () => { this._keys = {}; this.touch = null; this.look = null; });
  }

  /** Call once per frame before the simulation reads the intents. */
  update() {
    const k = this._keys;
    let hold = false, steer = 0, lift = 0;
    const t = this.touch;
    if (t && this.enabled) {
      const age = (performance.now() - t.t0) / 1000;
      // a press becomes a hold after a moment, or at once if the thumb slides sideways (steering);
      // a young vertical stroke is given time to turn out to be a flick
      const sideways = Math.abs(t.x - t.x0) > 12 && Math.abs(t.x - t.x0) > Math.abs(t.y - t.y0);
      if (!t.swipe || t.swipe === 'held') { if (age >= this.holdDelay || sideways || t.moved > 40) t.held = true; }
      hold = t.held && t.swipe !== 'boost' && t.swipe !== 'dive';
      const dx = (t.x - t.x0) / this.stickRadius, dy = (t.y0 - t.y) / (this.stickRadius * 1.4);
      const dz = 0.12;
      steer = Math.abs(dx) < dz ? 0 : Math.sign(dx) * Math.min(1, (Math.abs(dx) - dz) / (1 - dz));
      lift = Math.max(-1, Math.min(1, dy));
    }
    if (this.enabled) {
      if (k.Space) hold = true;
      if (k.KeyA || k.ArrowLeft) steer -= 1;
      if (k.KeyD || k.ArrowRight) steer += 1;
    }
    this.hold = hold; this.steer = Math.max(-1, Math.min(1, steer)); this.lift = lift;
  }

  /** The intents queued since the last call (two buffers swap, so no array is allocated per frame). */
  take() { const e = this.events; this.events = this._spare || []; this.events.length = 0; this._spare = e; return e; }
  reset() { this.events.length = 0; this.touch = null; this.look = null; this.lookDX = this.lookDY = 0; this.hold = false; this.steer = 0; }
  /** How far the looking finger has moved since the last call, in px (out is reused). */
  takeLook(out) { out.dx = this.lookDX; out.dy = this.lookDY; out.active = !!this.look; this.lookDX = this.lookDY = 0; return out; }
}
