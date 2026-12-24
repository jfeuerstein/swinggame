// One-thumb input.  The whole screen is the controller:
//   hold            -> GO   (swing in the air, sprint on the ground, climb on walls)
//   drag sideways   -> steer (virtual stick anchored where the thumb landed)
//   flick up        -> BOOST (air dash / jump)
//   flick down      -> DIVE
//   quick tap       -> ACTION (zip to a ledge)
//   swipe sideways  -> TRICK (in the air: a corkscrew that way; a quick stroke that lifts while still moving)
// Keyboard mirrors it for desktop testing: Space, A/D or arrows, W, S, E, and Q / R for tricks.
import { view } from '../core/viewport.js';

export class Input {
  constructor(el) {
    this.el = el;
    this.hold = false; // GO is engaged
    this.steer = 0; // -1..1
    this.lift = 0; // -1..1 vertical stick (up = +1), used for wall running / camera
    this.events = []; // queued one-shot intents: 'tap' | 'boost' | 'dive'
    this.down = false; // a thumb has just been put down (what it turns out to be takes a moment more, and a jump is timed by this)
    this.enabled = true;
    this.onGesture = null; // (kind: 'down' | 'up' | 'flick') called inside the real touch event, so haptics are allowed
    this.touch = null; // active pointer state (for the on-screen stick visual)
    this.stickRadius = 70;
    this.holdDelay = 0.085; // seconds before a press counts as GO (lets flicks through)
    this.bottomInset = 0; // px reserved for the system home indicator (set from the safe area)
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
      if (e.clientY > (view.h || innerHeight) - Math.max(14, this.bottomInset || 0)) return;
      // the newest finger takes control (a palm resting on the edge cannot lock out the thumb);
      // switching thumbs mid-hold carries the hold straight over
      const prev = this.touch,
        t0 = now(e);
      this.touch = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        x: e.clientX,
        y: e.clientY,
        t0,
        moved: 0,
        swipe: null,
        held: !!(prev && prev.held && prev.swipe !== 'boost' && prev.swipe !== 'dive'),
        hist: [[t0, e.clientX, e.clientY]],
      };
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {
        /* synthetic events */
      }
      this.down = true;
      if (this.onGesture) this.onGesture('down');
      e.preventDefault();
    };
    const move = (e) => {
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const tn = now(e);
      t.x = e.clientX;
      t.y = e.clientY;
      t.hist.push([tn, t.x, t.y]);
      while (t.hist.length > 2 && tn - t.hist[0][0] > 90) t.hist.shift();
      const dx = t.x - t.x0,
        dy = t.y - t.y0;
      t.moved = Math.max(t.moved, Math.hypot(dx, dy));
      const age = tn - t.t0;
      // an early, mostly vertical stroke is a flick, judged on the whole stroke rather than one sample
      if (!t.swipe && !t.held && age < 240 && Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx) * 1.3) {
        t.swipe = dy < 0 ? 'boost' : 'dive';
        this.events.push(t.swipe);
        if (this.onGesture) this.onGesture('flick');
        // leave the thumb down and it becomes a hold again (after a dive, long enough not to catch a line by accident)
        setTimeout(
          () => {
            if (this.touch === t) {
              t.swipe = 'held';
              t.flickBase = t.y - t.y0;
            }
          },
          t.swipe === 'dive' ? 320 : 160,
        );
      }
      // while holding, a sharp vertical flick still fires: 46 px within the last 90 ms, clearly more vertical than sideways
      if (t.held && (!t.swipe || t.swipe === 'held') && !t.flickLock) {
        const h0 = t.hist[0],
          wy = t.y - h0[2],
          wx = t.x - h0[1],
          wt = Math.max(16, tn - h0[0]);
        if (Math.abs(wy) > 46 && Math.abs(wy) / wt > 0.9 && Math.abs(wy) > Math.abs(wx) * 2) {
          this.events.push(wy < 0 ? 'boost' : 'dive');
          if (this.onGesture) this.onGesture('flick');
          t.flickLock = true;
          t.hist = [[tn, t.x, t.y]];
          setTimeout(() => {
            if (this.touch === t) t.flickLock = false;
          }, 260);
        }
      }
      // stick: let the anchor trail the thumb so steering never saturates awkwardly
      const R = this.stickRadius;
      if (Math.abs(dx) > R) t.x0 = t.x - Math.sign(dx) * R;
      if (Math.abs(dy) > R * 1.4) t.y0 = t.y - Math.sign(dy) * R * 1.4;
      e.preventDefault();
    };
    const up = (e) => {
      const t = this.touch;
      if (!t || e.pointerId !== t.id) return;
      const age = now(e) - t.t0;
      // a quick sideways stroke that lifts while still moving is a trick swipe (a line it fired is taken back)
      const sdx = t.x - t.sx,
        sdy = t.y - t.sy,
        vx = this._recentVx(t, now(e));
      if (!t.swipe && age < 320 && Math.abs(sdx) > 40 && Math.abs(sdx) > Math.abs(sdy) * 1.4 && Math.abs(vx) > 0.45 && Math.sign(vx) === Math.sign(sdx)) {
        if (t.held) this.events.push('cancel');
        this.events.push(sdx > 0 ? 'trickR' : 'trickL');
        if (this.onGesture) this.onGesture('flick');
      } else if (!t.swipe && age < 210 && t.moved < 16) {
        // a tap: anything the press started in its first moments (a line) is taken back first
        if (t.held) this.events.push('cancel');
        this.events.push('tap');
      }
      if (this.onGesture) this.onGesture('up');
      this.touch = null;
      e.preventDefault();
    };
    const cancel = (e) => {
      const t = this.touch;
      if (t && e.pointerId === t.id) this.touch = null;
    }; // a system gesture took the touch: never a tap
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointermove', move, { passive: false });
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', cancel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this._keys[e.code] = true;
      if (!this.enabled) return;
      if (['Space', 'KeyW', 'ArrowUp', 'KeyE', 'Enter'].includes(e.code)) this.down = true;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.events.push('boost');
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.events.push('dive');
      if (e.code === 'KeyE' || e.code === 'Enter') this.events.push('tap');
      if (e.code === 'KeyQ') this.events.push('trickL');
      if (e.code === 'KeyR') this.events.push('trickR');
    });
    addEventListener('keyup', (e) => {
      this._keys[e.code] = false;
    });
    addEventListener('blur', () => {
      this._keys = {};
      this.touch = null;
    });
  }

  /** Sideways speed of the thumb over the last 60 ms, in px/ms (0 once it has stopped). */
  _recentVx(t, tn) {
    const h = t.hist;
    let i = 0;
    while (i < h.length && tn - h[i][0] > 60) i++;
    if (i >= h.length) return 0;
    return (t.x - h[i][1]) / Math.max(16, tn - h[i][0]);
  }

  /** Call once per frame before the simulation reads the intents. */
  update() {
    const k = this._keys;
    let hold = false,
      steer = 0,
      lift = 0;
    const t = this.touch;
    if (t && this.enabled) {
      const age = (performance.now() - t.t0) / 1000;
      // a press becomes a hold after a moment, or at once if the thumb slides sideways (steering);
      // a young vertical stroke is given time to turn out to be a flick
      const sideways = Math.abs(t.x - t.x0) > 12 && Math.abs(t.x - t.x0) > Math.abs(t.y - t.y0);
      // a young stroke still racing sideways may be a trick swipe: wait for it to settle (steering) or lift (swipe)
      const racing = !t.held && age < 0.2 && sideways && Math.abs(this._recentVx(t, performance.now())) > 0.5;
      if (!t.swipe || t.swipe === 'held') {
        if (!racing && (age >= this.holdDelay || sideways || t.moved > 40)) t.held = true;
      }
      hold = t.held && t.swipe !== 'boost' && t.swipe !== 'dive';
      const dx = (t.x - t.x0) / this.stickRadius,
        dy = (t.y0 - t.y) / (this.stickRadius * 1.4);
      const dz = 0.12;
      steer = Math.abs(dx) < dz ? 0 : Math.sign(dx) * Math.min(1, (Math.abs(dx) - dz) / (1 - dz));
      lift = Math.max(-1, Math.min(1, dy));
    }
    if (this.enabled) {
      if (k.Space) hold = true;
      if (k.KeyA || k.ArrowLeft) steer -= 1;
      if (k.KeyD || k.ArrowRight) steer += 1;
    }
    this.hold = hold;
    this.steer = Math.max(-1, Math.min(1, steer));
    this.lift = lift;
  }

  /** The intents queued since the last call (two buffers swap, so no array is allocated per frame). */
  take() {
    const e = this.events;
    this.events = this._spare || [];
    this.events.length = 0;
    this._spare = e;
    this.down = false;
    return e;
  }
  reset() {
    this.events.length = 0;
    this.touch = null;
    this.down = false;
    this.hold = false;
    this.steer = 0;
  }
}
