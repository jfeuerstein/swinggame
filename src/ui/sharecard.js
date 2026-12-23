// A shift to show someone: one picture (the shift's best frame, what it paid and how each order went) and a line of
// text with the same in squares, for the daily above all, which is one deck for everyone.  Drawn on a canvas on the
// device; nothing is sent anywhere until the player picks where in the phone's own share sheet.
import { fmtNum } from '../core/util.js';

// the interface's own colours and type (css/style.css): the frame is the only loud thing on it
const W = 1080,
  H = 1350,
  BG = '#0f1218',
  FG = '#ffffff',
  FG2 = '#bcc3cf',
  ACC = '#ffc72c',
  GO = '#45d0c1',
  BAD = '#ff705c';
/** How each order went, in the order it happened: dispatch.js tally.strip ('d' delivered, 'p' a photo finish, 'a' the last call won, 'x' late or broken). */
const SQUARE = { d: '🟩', p: '🟨', a: '🏆', x: '🟥' };

const day = (s) => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Where to play: this page, without whatever is after the `?`. */
const home = () => location.origin + location.pathname.replace(/index\.html$/, '');

export function shareText(r) {
  const D = r.dispatch,
    squares = (D.strip || []).map((k) => SQUARE[k]).join('');
  return [
    (r.daily ? 'Skyhook NYC daily · ' + day(r.daily) : 'Skyhook NYC · ' + r.chapter.name) + (r.stars ? ' ' + '★'.repeat(r.stars) : ''),
    squares,
    fmtNum(r.pay) + ' tips · ' + D.delivered + ' delivered' + (D.knocks ? ' · ' + D.knocks + (D.knocks === 1 ? ' drone' : ' drones') + ' knocked' : ''),
  ]
    .filter(Boolean)
    .join('\n');
}

/** The picture.  `snaps`: the shift's highlight frames (game.snaps), the best of which fills the top of it. */
export async function shareCard(r, snaps = []) {
  await Promise.all(['800 64px Archivo', '500 30px Archivo'].map((f) => document.fonts?.load(f).catch(() => {})));
  const name = new Image();
  name.src = 'assets/icons/skyhook.svg';
  await name.decode().catch(() => {});
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    D = r.dispatch,
    M = 64; // the margin
  const type = (px, weight = 500, spacing = 0) => {
    g.font = `${weight} ${px}px Archivo, system-ui, sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = spacing * px + 'px';
  };
  g.fillStyle = BG;
  g.fillRect(0, 0, W, H);
  // the best frame, edge to edge, cropped around where the hero is (a little below the middle), fading into the words
  const ph = 910,
    best = snaps.reduce((a, b) => (!a || b.weight > a.weight ? b : a), null);
  if (best) {
    const im = best.img,
      sh = Math.min(im.height, (im.width * ph) / W),
      sy = Math.max(0, Math.min(im.height - sh, im.height * 0.62 - sh / 2));
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, sy, im.width, sh, 0, 0, W, ph);
  }
  const shade = (y0, a0, y1, a1) => {
    const f = g.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, `rgba(15,18,24,${a0})`);
    f.addColorStop(1, `rgba(15,18,24,${a1})`);
    g.fillStyle = f;
    g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  };
  shade(0, 0.72, 260, 0);
  shade(ph - 330, 0, ph, 1);
  // the masthead, and what it was
  if (name.naturalWidth) g.drawImage(name, M - 24, 30, 440, (440 * name.naturalHeight) / name.naturalWidth);
  g.fillStyle = FG;
  g.textAlign = 'right';
  type(34, 700);
  g.fillText(r.daily ? 'Daily shift' : r.chapter.name, W - M, 98);
  if (r.daily) {
    type(28);
    g.fillText(day(r.daily), W - M, 136);
  }
  g.textAlign = 'left';
  if (best) {
    type(32, 600);
    g.fillText(best.caption, M, 868);
  }
  // what it paid
  type(168, 800, -0.045);
  const pay = fmtNum(r.pay);
  g.fillText(pay, M - 6, 1046);
  const pw = g.measureText(pay).width;
  type(40);
  g.fillStyle = FG2;
  g.fillText('tips', M + pw + 14, 1046);
  // the stars it earned, of three
  for (let i = 0; i < 3; i++) {
    const x = W - M - 28 - (2 - i) * 70,
      y = 1018;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2,
        q = k % 2 ? 12.5 : 29;
      g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    g.closePath();
    g.fillStyle = i < r.stars ? ACC : '#39404c';
    g.fill();
  }
  // how each order went: a line with a stop on it for each one, as the shift report has it
  const strip = D.strip || [],
    n = strip.length,
    y = 1130,
    R = Math.min(20, (W - 2 * M) / Math.max(1, n) / 2.6),
    step = n > 1 ? (W - 2 * M - R * 2) / (n - 1) : 0;
  if (n > 1) {
    g.fillStyle = '#4a5260';
    g.fillRect(M + R, y - 2, W - 2 * M - R * 2, 4);
  }
  strip.forEach((k, i) => {
    const x = M + R + i * step;
    g.beginPath();
    g.arc(x, y, R + 7, 0, 7);
    g.fillStyle = BG;
    g.fill();
    g.beginPath();
    g.arc(x, y, k === 'x' ? R - 3 : R, 0, 7);
    g.lineWidth = 6;
    g.strokeStyle = BAD;
    g.fillStyle = k === 'p' ? ACC : GO;
    if (k === 'x') g.stroke();
    else g.fill();
  });
  g.fillStyle = FG;
  type(36, 600);
  g.fillText(
    [D.delivered + ' delivered', D.stacked ? D.stacked + ' stacked' : '', D.knocks ? D.knocks + (D.knocks === 1 ? ' drone' : ' drones') + ' knocked down' : '']
      .filter(Boolean)
      .join(' · '),
    M,
    1212,
  );
  type(30);
  g.fillStyle = FG2;
  g.fillText('Swing across a real Manhattan. Beat the drones to the door.', M, 1286);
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
