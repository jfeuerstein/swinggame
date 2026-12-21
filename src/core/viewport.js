// The size of the window the game draws in, in CSS pixels: the canvas, the HUD and everything that maps the 3D view
// onto the screen read it here rather than from innerWidth/innerHeight, so there is one answer.
//
// An iPhone home-screen app (viewport-fit=cover, a see-through status bar) can be launched in a window shorter than
// the screen by the status bar's height, with the strip at the bottom (WebKit bugs 254868, 301108, 313800).  Nothing
// the page draws reaches into that strip, a canvas or a fixed layer included; only the page's background shows there.
// WebKit keeps the window that short only while the page is no taller than it: a page as tall as the screen makes it
// grow the window to the screen, within a second, with a resize event (reported by frappe-ui and by the
// ios-pwa-status-bar-gap project).  So the page is made as tall as the screen here (and by css/style.css from the
// first paint), and the game re-measures on the resize.  Until then, or if the window never grows, the game stays in
// the window it is given, the strip shows the page's ink, and the class 'strip' on <html> drops the bottom safe area,
// since the window's edge already clears the home indicator.

export const view = { w: 0, h: 0, strip: 0 };

/** Measures the window, and the strip below it in a short home-screen app.  Returns true when either changed. */
export function measureView() {
  const w = innerWidth,
    h = innerHeight,
    root = document.documentElement;
  let strip = 0,
    tall = '';
  if (navigator.standalone === true && screen && screen.width > 0) {
    // iOS reports the screen in portrait whichever way the phone is held
    const land = w > h,
      sw = land ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height),
      sh = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height),
      short = sh - h;
    // only when the app is as wide as the screen (not an iPad window beside another app); the strip only when what
    // is missing is about a status bar's worth, the shape of the bug, rather than the keyboard covering the screen
    if (Math.abs(sw - w) <= 2) {
      tall = sh + 'px';
      if (short > 0 && short <= 120) strip = short;
    }
  }
  // a page as tall as the screen, which is what makes WebKit grow a short window to fit it
  if (root.style.height !== tall) root.style.height = tall;
  const changed = w !== view.w || h !== view.h || strip !== view.strip;
  view.w = w;
  view.h = h;
  view.strip = strip;
  root.classList.toggle('strip', strip > 0);
  return changed;
}
