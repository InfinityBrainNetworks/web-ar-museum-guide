/**
 * The safety net: a painting the camera cannot find still leads to its figure.
 *
 *   cd tests/e2e && node --test scanhelp.test.mjs
 *
 * One camera films an empty wall, for as long as it takes. The other films the
 * empty wall first and the queen only later, so the offer has to make way.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, SCRATCH, serve, launch, until, sleep } from './lib.mjs';

const { exhibits } = JSON.parse(fs.readFileSync(ROOT + 'assets/content/content.json', 'utf8'));
const withFigure = exhibits.map((ex, i) => (ex.model && ex.model.src ? i : -1)).filter((i) => i >= 0);

function film(name, seconds, paintingFrom) {
  const out = path.join(SCRATCH, name + '.y4m');
  const jpg = ROOT + 'assets/content/ex08-the-queen-of-kasyapa-target.jpg';
  execFileSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', `color=c=0x8a7f72:s=640x480:d=${seconds}:r=5`, '-loop', '1', '-i', jpg, '-filter_complex',
    `[1]scale=400:-1[t];[0][t]overlay=(W-w)/2:(H-h)/2:shortest=1:enable='gte(t,${paintingFrom})',format=yuv420p`, out]);
  return out;
}

let site;
before(async () => { site = await serve(8132); });
after(async () => { await site.close(); });

/** A phone with its camera open and looking. */
async function scanning(browser, after) {
  const page = await browser.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('ar-museum-language', 'en');
    localStorage.setItem('ar-museum-offline', 'later');
    sessionStorage.setItem('ar-museum-splash', '1');
  });
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { timeout: 40000, what: 'boot' });
  await page.evaluate((s) => {
    if (s) window.AR_CONFIG.scanHelpAfter = s;
    // The moments the test compares, by the page's own clock.
    window.when = {};
    setInterval(() => {
      if (window.ARViewer.inspect().mode === 'scan') window.when.scan = window.when.scan || performance.now();
      if (document.getElementById('scanHelp').offsetHeight) window.when.help = window.when.help || performance.now();
    }, 50);
    window.ARViewer.startAR();
  }, after);
  await until(page, () => window.when.scan, { timeout: 60000, what: 'the viewfinder' });
  return page;
}
const offered = () => document.getElementById('scanHelp').offsetHeight > 0;

test('ten seconds without a painting: pick yours, and its figure stands on the floor', async () => {
  const browser = await launch({ camera: film('wall', 2, 99) });
  try {
    const page = await scanning(browser);
    await until(page, offered, { timeout: 30000, what: 'the offer' });
    const waited = await page.evaluate(() => window.when.help - window.when.scan);
    assert.ok(waited > 9000 && waited < 13000, `after ten seconds, got ${Math.round(waited)} ms`);
    assert.deepEqual(await page.$$eval('.scan-pick', (b) => b.map((x) => Number(x.dataset.index))), withFigure);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/help-offer.png' });

    // A real tap, on a picture other than the one the guide would have guessed.
    const pick = withFigure[2];
    await page.tap(`.scan-pick[data-index="${pick}"]`);
    await until(page, () => window.ARViewer.inspect().mode === 'floor', { what: 'AR' });
    assert.equal(await page.evaluate(offered), false, 'the offer is gone in AR');
    await page.evaluate(() => setInterval(() => window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma: 0 })), 40));
    await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 30000, what: 'the floor' });
    await page.evaluate(() => document.getElementById('placeBtn').click());
    const s = await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded && s; },
      { timeout: 40000, what: 'the figure' });
    assert.equal(s.exhibit, exhibits[pick].id, 'the figure of the painting that was tapped');

    // Back: the camera looks again, and the way to AR is still there at once.
    await page.evaluate(() => document.getElementById('backBtn').click());
    await until(page, () => window.ARViewer.inspect().mode === 'scan', { what: 'the viewfinder again' });
    await until(page, offered, { timeout: 2000, what: 'the offer again' });
    assert.deepEqual(page.errors, []);
  } finally { await browser.close(); }
});

test('the camera goes on looking: finding the painting ends the offer', async () => {
  const browser = await launch({ camera: film('later', 45, 15) });
  try {
    const page = await scanning(browser, 2);
    await until(page, offered, { timeout: 12000, what: 'the offer' });
    await until(page, () => { const s = window.ARViewer.inspect(); return s.mediaReady && s.exhibit; },
      { timeout: 50000, what: 'the painting' });
    assert.equal(await page.evaluate(offered), false, 'the painting was found, so the offer is gone');
    assert.match(await page.evaluate(() => window.ARViewer.inspect().exhibit), /ex08/);
    await sleep(3000);
    assert.equal(await page.evaluate(offered), false, 'and it stays away while the painting is in view');
    assert.deepEqual(page.errors, []);
  } finally { await browser.close(); }
});
