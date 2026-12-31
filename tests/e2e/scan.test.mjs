/**
 * Every framed painting is recognised, and as itself.
 *
 *   cd tests/e2e && node --test scan.test.mjs
 *
 * MindAR's own detector and matcher, with the deployed tracker, looking at each
 * painting as a phone would: hung in the wooden frame all ten share, seen from
 * straight on, from the side, from further off, in a dim room and under a warm
 * spotlight. Each picture is matched against all ten targets.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT, serve, launch } from './lib.mjs';

const { exhibits, mindSrc } = JSON.parse(fs.readFileSync(ROOT + 'assets/content/content.json', 'utf8'));
let site, browser;
before(async () => { site = await serve(8127); browser = await launch(); });
after(async () => { await browser.close(); await site.close(); });

// width: the painting's share of the picture's width. turn: how far the far
// side shrinks when seen from the left (+) or right (-).
const VIEWS = {
  'straight on': { width: 0.72 },
  'from the left': { width: 0.7, turn: 0.28 },
  'from the right': { width: 0.7, turn: -0.28 },
  'from further off': { width: 0.42 },
  'phone tilted': { width: 0.6, roll: 14 },
  'dim room': { width: 0.7, filter: 'brightness(0.45) contrast(0.9)' },
  'warm spotlight': { width: 0.7, filter: 'sepia(0.35) brightness(1.15)', glare: true },
};

// Three pages side by side; each takes every third painting.
const LANES = 3;
test('each of the ten framed paintings is found, and never taken for another', async () => {
  const seen = (await Promise.all(Array.from({ length: LANES }, (_, lane) => look(lane)))).flat();
  assert.equal(seen.length, exhibits.length * Object.keys(VIEWS).length);
  assert.deepEqual(seen.filter(Boolean), []);
});

/** One lane's views: null for each that was right, a sentence for each that was not. */
async function look(lane) {
  const page = await browser.newPage();
  await page.goto(site.url + 'manifest.webmanifest');
  await page.evaluate(async (mind) => {
    await import('https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js');
    window.W = 640; window.H = 480;
    window.ctl = new window.MINDAR.IMAGE.Controller({ inputWidth: W, inputHeight: H, maxTrack: 1, onUpdate() {} });
    await window.ctl.addImageTargets(mind);
    const warm = document.createElement('canvas'); warm.width = W; warm.height = H;
    window.ctl.dummyRun(warm);
  }, '/' + mindSrc.replace(/^\.\//, ''));

  const seen = [];
  for (let i = lane; i < exhibits.length; i += LANES) {
    const found = await page.evaluate(async (src, views, n) => {
      const img = new Image(); img.src = src; await img.decode();
      // The painting in its frame.
      const b = Math.round(img.width * 0.055);
      const framed = document.createElement('canvas');
      framed.width = img.width + 2 * b; framed.height = img.height + 2 * b;
      const f = framed.getContext('2d');
      f.fillStyle = '#7a2f14'; f.fillRect(0, 0, framed.width, framed.height);
      f.strokeStyle = '#c98a3a'; f.lineWidth = 8; f.strokeRect(b - 6, b - 6, img.width + 12, img.height + 12);
      f.drawImage(img, b, b);
      const out = {};
      for (const [name, v] of Object.entries(views)) {
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#8a7f72'; x.fillRect(0, 0, W, H);
        x.save();
        x.translate(W / 2, H / 2); x.rotate((v.roll || 0) * Math.PI / 180);
        if (v.filter) x.filter = v.filter;
        const w = W * v.width * framed.width / img.width, h = w * framed.height / framed.width;
        // Seen from the side: thin upright slices, each a little smaller.
        const cols = Math.round(w), turn = v.turn || 0, squeeze = 1 - Math.abs(turn) * 0.8;
        for (let k = 0; k < cols; k++) {
          const s = 1 - Math.abs(turn) * (turn > 0 ? k / cols : 1 - k / cols);
          x.drawImage(framed, k / cols * framed.width, 0, framed.width / cols, framed.height,
            (k - cols / 2) * squeeze, -h * s / 2, squeeze + 0.6, h * s);
        }
        x.restore();
        if (v.glare) {
          const g = x.createRadialGradient(W * 0.62, H * 0.3, 0, W * 0.62, H * 0.3, 130);
          g.addColorStop(0, 'rgba(255,240,205,.75)'); g.addColorStop(1, 'rgba(255,240,205,0)');
          x.fillStyle = g; x.fillRect(0, 0, W, H);
        }
        const { featurePoints } = await window.ctl.detect(c);
        out[name] = [];
        for (let t = 0; t < n; t++) {
          const m = await window.ctl.match(featurePoints, t);
          if (m && m.modelViewTransform) out[name].push(t);
        }
      }
      return out;
    }, '/' + exhibits[i].image.src.replace(/^\.\//, ''), VIEWS, exhibits.length);
    for (const [view, hits] of Object.entries(found)) {
      seen.push(hits.length === 1 && hits[0] === i ? null
        : `${exhibits[i].id}, ${view}: ${hits.length ? 'found as ' + hits.map((t) => exhibits[t].id).join(' + ') : 'not found'}`);
    }
  }
  await page.close();
  return seen;
}
