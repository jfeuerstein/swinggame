// Touch feedback.  Android browsers expose navigator.vibrate.  iOS Safari does
// not, but toggling a native switch control produces a system haptic tick, so a
// hidden one is clicked instead (works on recent iOS versions; silently does
// nothing where it is unsupported).  Everything here is best-effort.
export class Haptics {
  constructor(save) {
    this.save = save;
    this.last = 0;
    this.label = null;
    this.canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const ios = /iP(hone|ad|od)/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
    if (!this.canVibrate && ios && typeof document !== 'undefined') {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.append(input);
      document.body.append(label);
      this.label = label;
    }
  }

  /** kind: 'light' | 'medium' | 'heavy' */
  tick(kind = 'light') {
    if (!this.save.data.settings.haptics) return;
    const now = performance.now();
    if (now - this.last < 45) return;
    this.last = now;
    try {
      if (this.canVibrate) navigator.vibrate(kind === 'heavy' ? 30 : kind === 'medium' ? 16 : 8);
      else if (this.label) {
        this.label.click();
        if (kind === 'heavy') setTimeout(() => this.label.click(), 55);
      }
    } catch (e) {
      /* unsupported */
    }
  }
}
