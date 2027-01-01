/**
 * The moving painting stays on the painting while the phone moves.
 *
 *   cd tests/e2e && node --test sync.test.mjs
 *
 * The fake camera films a painting that swings from side to side. Every camera
 * picture carries its own number as black and white blocks along the top edge,
 * so the test can read which picture is on screen, knows where the painting is
 * in it, and measures how far off the projected one is.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, SCRATCH, serve, launch, open, until, sleep } from './lib.mjs';

const W = 640, H = 480, FRAMES = 120, FPS = 15, SWING = 70, BLOCK = 20;
const offset = (n) => 2 * Math.round(SWING / 2 * Math.sin(2 * Math.PI * n / FRAMES));

/** Written picture by picture, so number and place cannot disagree. */
function swingingPainting() {
  const jpg = ROOT + 'assets/content/ex08-the-queen-of-kasyapa-target.jpg';
  const w = 400;
  const raw = execFileSync(process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-i', jpg, '-vf', `scale=${w}:-2,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
  const h = raw.length / w, top = Math.round((H - h) / 2);
  const out = path.join(SCRATCH, 'swing.y4m');
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F${FPS}:1 Ip A1:1 C420jpeg\n`)];
  for (let n = 0; n < FRAMES; n++) {
    const y = Buffer.alloc(W * H, 128);
    for (let r = 0; r < h; r++) raw.copy(y, (top + r) * W + (W - w) / 2 + offset(n), r * w, (r + 1) * w);
    for (let k = 0; k < 8; k++) {
      for (let r = 0; r < BLOCK; r++) y.fill((n >> k) & 1 ? 235 : 16, r * W + k * BLOCK, r * W + (k + 1) * BLOCK);
    }
    parts.push(Buffer.from('FRAME\n'), y, Buffer.alloc(W * H / 2, 128));
  }
  fs.writeFileSync(out, Buffer.concat(parts));
  return out;
}

let site, browser;
before(async () => { site = await serve(8130); browser = await launch({ camera: swingingPainting() }); });
after(async () => { await browser.close(); await site.close(); });

test('the moving painting stays on the wall painting while the phone moves', async () => {
  const page = await open(browser, 'about:blank');
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('ar-museum-language', 'en');
    localStorage.setItem('ar-museum-offline', 'later');
    sessionStorage.setItem('ar-museum-splash', '1');
  });
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { what: 'boot' });
  // Software graphics are slower than any phone; do not fall back to the live camera here.
  await page.evaluate((live) => {
    window.AR_CONFIG.tracking.slowestMs = 1e6;
    if (live) window.AR_CONFIG.tracking.sync = false;
    window.ARViewer.startAR();
  }, process.env.SYNC === '0');
  await until(page, () => { const s = window.ARViewer.inspect(); return s.mode === 'scan' && s.mediaReady; },
    { timeout: 60000, what: 'the painting to be found' });
  await sleep(1000);

  const seen = await page.evaluate(async (W, H, BLOCK) => {
    const scene = document.querySelector('a-scene'), sys = scene.systems['mindar-image-system'], video = sys.video;
    const strip = document.createElement('canvas'); strip.width = 8 * BLOCK; strip.height = BLOCK;
    const x = strip.getContext('2d', { willReadFrequently: true });
    const out = [], end = performance.now() + 12000;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      const anchor = sys.anchorEntities.map((a) => a.el.el.object3D).find((o) => o.visible);
      if (!anchor) continue;
      const feed = document.getElementById('trackedFeed');
      const tracked = !!feed && !feed.classList.contains('hidden');
      x.drawImage(tracked ? feed : video, 0, 0);
      const d = x.getImageData(0, BLOCK / 2, 8 * BLOCK, 1).data;
      let n = 0;
      for (let k = 0; k < 8; k++) if (d[(k * BLOCK + BLOCK / 2) * 4] > 128) n |= 1 << k;
      const m = anchor.matrix.elements;
      const p = new AFRAME.THREE.Vector3(m[12], m[13], m[14]).project(scene.camera);
      const r = video.getBoundingClientRect(), box = sys.container;
      const fr = tracked ? feed.getBoundingClientRect() : r;
      out.push({ n, tracked, x: ((p.x + 1) / 2 * box.clientWidth - r.left) / r.width * W,
        over: Math.abs(fr.left - r.left) + Math.abs(fr.width - r.width) + Math.abs(fr.top - r.top) });
    }
    return out;
  }, W, H, BLOCK);

  const gaps = seen.map((s) => Math.abs(s.x - W / 2 - offset(s.n))).sort((a, b) => a - b);
  const report = `${seen.length} looks, ${new Set(seen.map((s) => s.n)).size} pictures, gap typically ` +
    `${gaps[gaps.length >> 1].toFixed(1)}, at most ${gaps.at(-1).toFixed(1)} of ${W} pixels`;
  console.log('  ' + report);
  assert.ok(new Set(seen.map((s) => s.n)).size >= 8, 'the painting was seen moving: ' + report);
  assert.ok(seen.every((s) => s.tracked && s.over < 1), 'the tracked picture covers the live one exactly');
  assert.ok(gaps[Math.floor(gaps.length * 0.95)] < 4, report);

  // Leaving the camera puts the picture away: nothing may cover the next screen.
  await page.evaluate(() => window.ARViewer.exitAR && window.ARViewer.exitAR());
  await until(page, () => document.getElementById('trackedFeed').classList.contains('hidden'), { what: 'the picture put away' });
});
