// The size of the window the game draws in, in CSS pixels: the canvas, the HUD and everything that maps the 3D view
// onto the screen read it here rather than from innerWidth/innerHeight, so there is one answer.
//
// An iPhone home-screen app on iOS 26 and later can be handed a window shorter than the screen by the status bar's
// height, with the strip at the bottom (WebKit bugs 313800, 237961, 254868).  Nothing the page draws reaches into
// that strip, a canvas or a fixed layer included; only the page's background shows there.  So the game stays in
// the window it is given, the strip is printed as the page's bottom margin (css/style.css, the root background), and
// the class 'strip' on <html> drops the bottom safe area, since the window's edge already clears the home indicator.

export const view = { w: 0, h: 0, strip: 0 };

/** Measures the window, and the strip below it in a short home-screen app.  Returns true when either changed. */
export function measureView() {
  const w = innerWidth,
    h = innerHeight;
  let strip = 0;
  if (navigator.standalone === true && screen && screen.width > 0) {
    // iOS reports the screen in portrait whichever way the phone is held
    const land = w > h,
      sw = land ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height),
      sh = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height),
      short = sh - h;
    // only when the app is as wide as the screen (not an iPad window beside another app) and what is missing is
    // about a status bar's worth, the shape of the bug, rather than something else covering the screen
    if (Math.abs(sw - w) <= 2 && short > 0 && short <= 120) strip = short;
  }
  const changed = w !== view.w || h !== view.h || strip !== view.strip;
  view.w = w;
  view.h = h;
  view.strip = strip;
  document.documentElement.classList.toggle('strip', strip > 0);
  return changed;
}
