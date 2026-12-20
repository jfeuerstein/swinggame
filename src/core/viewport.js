// The size of the screen the game draws on, in CSS pixels: the canvas, the HUD and everything that maps the 3D
// view onto the screen use this, never innerWidth/innerHeight directly.
//
// Usually it is the window's inner size.  An iPhone home-screen app is the exception: it is drawn under the status
// bar (viewport-fit=cover, black-translucent), and WebKit then reports a viewport (100%, 100vh, innerHeight) short
// of the screen by about the status bar's height, so the canvas and the HUD stopped short and left a dark strip
// along the bottom (WebKit bugs 237961, 254868 and 313800).  A full-screen app fills the screen, so there the
// screen's own size is used, and the page is sized to it through --vw and --vh (css/style.css).

export const view = { w: 0, h: 0, fixed: false };

/** Measures the screen to draw on and sizes the page to it.  Returns true when the size changed. */
export function measureView() {
  let w = innerWidth,
    h = innerHeight,
    fixed = false;
  if (navigator.standalone === true && screen && screen.width > 0) {
    // iOS reports the screen in portrait whichever way the phone is held
    const land = w > h,
      sw = land ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height),
      sh = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height),
      short = sh - h;
    // only when the app fills the screen's width (not an iPad window beside another app) and what is missing is
    // about a status bar's worth, the shape of the bug, rather than something else covering the screen
    if (Math.abs(sw - w) <= 2 && short > 0 && short <= 120) {
      w = sw;
      h = sh;
      fixed = true;
    }
  }
  const changed = w !== view.w || h !== view.h || fixed !== view.fixed;
  view.w = w;
  view.h = h;
  view.fixed = fixed;
  const st = document.documentElement.style;
  if (fixed) {
    st.setProperty('--vw', w + 'px');
    st.setProperty('--vh', h + 'px');
  } else {
    st.removeProperty('--vw');
    st.removeProperty('--vh');
  }
  return changed;
}
