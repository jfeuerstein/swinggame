// One-thumb input.  The whole screen is the controller:
//   hold            -> GO   (swing in the air, sprint on the ground, climb on walls)
//   drag sideways   -> steer (virtual stick anchored where the thumb landed)
//   flick up        -> BOOST (air dash / jump)
//   flick down      -> DIVE
//   quick tap       -> ACTION (strike a target, or zip to a ledge)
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
    this._keys = {};
    this._bind();
  }

  _bind() {
    const el = this.el;
    const down = (e) => {
      if (!this.enabled || this.touch) return;
      if (e.target.closest && e.target.closest('[data-ui]')) return;
      this.touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: 0, swipe: null, held: false, peakVy: 0, lastY: e.clientY, lastT: performance.now() };
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      if (this.onGesture) this.onGesture('down');
      e.preventDefault();
    };
    const move = (e) => {
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const now = performance.now();
      const vy = (e.clientY - t.lastY) / Math.max(1, now - t.lastT);
      t.lastY = e.clientY; t.lastT = now;
      if (Math.abs(vy) > Math.abs(t.peakVy)) t.peakVy = vy;
      t.x = e.clientX; t.y = e.clientY;
      const dx = t.x - t.x0, dy = t.y - t.y0;
      t.moved = Math.max(t.moved, Math.hypot(dx, dy));
      const age = now - t.t0;
      // an early, fast, mostly vertical move is a flick, not a hold
      if (!t.held && !t.swipe && age < 220 && Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx) * 1.3) {
        t.swipe = dy < 0 ? 'boost' : 'dive';
        this.events.push(t.swipe);
        if (this.onGesture) this.onGesture('flick');
      }
      // while holding, a sharp vertical flick still fires (thumb stays down)
      if (t.held && !t.swipe && Math.abs(vy) > 1.5 && Math.abs(dy - (t.flickBase || 0)) > 46) {
        this.events.push(vy < 0 ? 'boost' : 'dive');
        if (this.onGesture) this.onGesture('flick');
        t.flickBase = dy; t.swipe = 'held';
        setTimeout(() => { if (this.touch === t) t.swipe = null; }, 260);
      }
      // stick: let the anchor trail the thumb so steering never saturates awkwardly
      const R = this.stickRadius;
      if (Math.abs(dx) > R) t.x0 = t.x - Math.sign(dx) * R;
      if (Math.abs(dy) > R * 1.4) { const adj = t.y - Math.sign(dy) * R * 1.4; if (t.flickBase !== undefined) t.flickBase -= t.y0 - adj; t.y0 = adj; }
      e.preventDefault();
    };
    const up = (e) => {
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const age = performance.now() - t.t0;
      if (!t.swipe && age < 210 && t.moved < 16) this.events.push('tap');
      if (this.onGesture) this.onGesture('up');
      this.touch = null;
      e.preventDefault();
    };
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointermove', move, { passive: false });
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', up, { passive: false });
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
    addEventListener('blur', () => { this._keys = {}; this.touch = null; });
  }

  /** Call once per frame before the simulation reads the intents. */
  update() {
    const k = this._keys;
    let hold = false, steer = 0, lift = 0;
    const t = this.touch;
    if (t && this.enabled) {
      const age = (performance.now() - t.t0) / 1000;
      if (!t.swipe || t.swipe === 'held') { if (age >= this.holdDelay || t.moved > 12) t.held = true; }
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

  take() { const e = this.events; this.events = []; return e; }
  reset() { this.events.length = 0; this.touch = null; this.hold = false; this.steer = 0; }
}
