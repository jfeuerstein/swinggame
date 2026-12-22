// A shift to show someone: one picture (the shift's best frame, what it paid and how each order went) and a line of
// text with the same in squares, for the daily above all, which is one deck for everyone.  Drawn on a canvas on the
// device; nothing is sent anywhere until the player picks where in the phone's own share sheet.
import { fmtNum } from '../core/util.js';

const W = 1080,
  H = 1350,
  INK = '#161c36',
  PAPER = '#f6ead0',
  YEL = '#ffe04a',
  RED = '#e8452c',
  TEAL = '#1f9c93';
/** How each order went, in the order it happened: dispatch.js tally.strip ('d' delivered, 'p' a photo finish, 'x' late or broken). */
const SQUARE = { d: ['🟩', TEAL], p: ['🟨', YEL], x: ['🟥', RED] };

const day = (s) => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Where to play: this page, without whatever is after the `?`. */
const home = () => location.origin + location.pathname.replace(/index\.html$/, '');

export function shareText(r) {
  const D = r.dispatch,
    squares = (D.strip || []).map((k) => SQUARE[k][0]).join('');
  return [
    (r.daily ? 'Skyhook NYC daily · ' + day(r.daily) : 'Skyhook NYC · ' + r.chapter.name) + (r.stars ? ' ' + '★'.repeat(r.stars) : ''),
    squares,
    fmtNum(r.pay) + ' tips · ' + D.delivered + ' delivered' + (D.knocks ? ' · ' + D.knocks + (D.knocks === 1 ? ' drone' : ' drones') + ' knocked' : ''),
  ]
    .filter(Boolean)
    .join('\n');
}

/** The picture.  `snaps`: the shift's highlight frames (game.snaps), the best of which fills the panel. */
export async function shareCard(r, snaps = []) {
  await Promise.all(['64px Letter', '700 30px Jup'].map((f) => document.fonts?.load(f).catch(() => {})));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    D = r.dispatch,
    disp = (px) => (g.font = `400 ${px}px Letter, Impact, sans-serif`),
    text = (px) => (g.font = `700 ${px}px Jup, system-ui, sans-serif`);
  const box = (x, y, w, h, fill, line = 7, drop = 12, under = INK) => {
    if (drop) {
      g.fillStyle = under;
      g.fillRect(x + drop, y + drop, w, h);
    }
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
    g.strokeStyle = INK;
    g.lineWidth = line;
    g.strokeRect(x, y, w, h);
  };
  // rays from low in the page, over the night blue the menus use
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#20274a';
  for (let i = 0; i < 24; i += 2) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(W / 2, 820);
    g.arc(W / 2, 820, 1400, a, a + Math.PI / 12);
    g.fill();
  }
  // the masthead
  g.save();
  g.translate(54, 146);
  g.rotate(-0.04);
  disp(138);
  g.lineJoin = 'round';
  g.fillStyle = RED;
  g.fillText('SKYHOOK', 9, 9);
  g.strokeStyle = INK;
  g.lineWidth = 16;
  g.strokeText('SKYHOOK', 0, 0);
  g.fillStyle = YEL;
  g.fillText('SKYHOOK', 0, 0);
  g.restore();
  g.textAlign = 'right';
  disp(46);
  g.fillStyle = PAPER;
  g.fillText(r.daily ? 'THE DAILY' : 'DISPATCH', W - 54, 92);
  text(29);
  g.fillText(r.daily ? day(r.daily) : r.chapter.name, W - 54, 134);
  g.textAlign = 'left';
  // the best frame, cropped to the panel around where the hero is (a little below the middle)
  const px = 54,
    py = 190,
    pw = W - 108,
    ph = 700,
    best = snaps.reduce((a, b) => (!a || b.weight > a.weight ? b : a), null);
  box(px, py, pw, ph, '#2b3358', 0, 14, RED);
  if (best) {
    const im = best.img,
      sh = Math.min(im.height, (im.width * ph) / pw),
      sy = Math.max(0, Math.min(im.height - sh, im.height * 0.62 - sh / 2));
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, sy, im.width, sh, px, py, pw, ph);
  }
  g.strokeStyle = INK;
  g.lineWidth = 9;
  g.strokeRect(px, py, pw, ph);
  if (best) {
    text(30);
    const w = g.measureText(best.caption).width + 44;
    box(px + 24, py + ph - 34, w, 62, YEL, 5, 7);
    g.fillStyle = INK;
    g.fillText(best.caption, px + 46, py + ph + 8);
  }
  // what it paid, and how each order went
  box(54, 970, W - 108, 290, PAPER, 7, 12, RED);
  g.fillStyle = INK;
  disp(128);
  const pay = fmtNum(r.pay);
  g.fillText(pay, 90, 1100);
  const pw2 = g.measureText(pay).width;
  disp(48);
  g.fillText('TIPS', 110 + pw2, 1100);
  g.textAlign = 'right';
  disp(64);
  g.fillStyle = RED;
  g.fillText('★'.repeat(r.stars), W - 90, 1092);
  g.textAlign = 'left';
  g.fillStyle = INK;
  text(31);
  g.fillText(
    [D.delivered + ' delivered', D.stacked ? D.stacked + ' stacked' : '', D.knocks ? D.knocks + (D.knocks === 1 ? ' drone' : ' drones') + ' knocked' : '']
      .filter(Boolean)
      .join('  ·  '),
    90,
    1152,
  );
  const strip = D.strip || [],
    n = Math.max(strip.length, 1),
    s = Math.min(58, (W - 180 - (n - 1) * 10) / n);
  strip.forEach((k, i) => {
    g.fillStyle = SQUARE[k][1];
    g.fillRect(90 + i * (s + 10), 1180, s, s);
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.strokeRect(90 + i * (s + 10), 1180, s, s);
  });
  text(27);
  g.fillStyle = PAPER;
  g.fillText('Beat the drones across a real Manhattan', 54, 1316);
  return c;
}

/**
 * Hands the picture and the text to the phone's share sheet; with none, saves the picture and copies the text.
 * Returns what happened, for the button to say: 'shared', 'saved', 'copied' or '' (put away).
 */
export async function shareShift(r, snaps) {
  const text = shareText(r),
    url = home(),
    c = await shareCard(r, snaps),
    blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9)),
    file = blob && new File([blob], 'skyhook' + (r.daily ? '-' + r.daily : '') + '.jpg', { type: 'image/jpeg' });
  if (navigator.share) {
    try {
      const files = file && navigator.canShare?.({ files: [file] }) ? { files: [file] } : {};
      await navigator.share({ ...files, text: text + '\n' + url });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return ''; // put away: not a failure, and nothing else to do
    }
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(text + '\n' + url);
    copied = true;
  } catch (e) {
    /* no clipboard here */
  }
  if (file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'saved';
  }
  return copied ? 'copied' : '';
}
