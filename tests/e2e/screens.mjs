/**
 * Phone-size screenshots of every visitor screen, for design review.
 *
 *   node screens.mjs [outDir]        (default: ./screens)
 *
 * Uses the repo bundle, the fake camera pointed at exhibit 8 and a tilted
 * gyro, the same way viewer.test.mjs does. Not a test: it never fails on
 * looks, it only records them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, serve, launch, cameraOf, until, sleep } from './lib.mjs';

const OUT = path.resolve(process.argv[2] || 'screens');
fs.mkdirSync(OUT, { recursive: true });
const QUEEN = 4; // exhibit 8 in content.json order

const site = await serve(8191);
const browser = await launch({ camera: cameraOf(ROOT + 'assets/content/ex08-the-queen-of-kasyapa-target.jpg') });
let n = 0;
async function shot(page, name) {
  await sleep(700);
  const file = path.join(OUT, String(++n).padStart(2, '0') + '-' + name + '.png');
  await page.screenshot({ path: file });
  console.log(file);
}
async function fresh({ lang = 'en', landing = false } = {}) {
  const page = await browser.newPage();
  await page.setBypassServiceWorker(true);
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.evaluateOnNewDocument((lang, landing) => {
    if (lang) localStorage.setItem('ar-museum-language', lang); else localStorage.removeItem('ar-museum-language');
    sessionStorage.setItem('ar-museum-splash', '1');
    if (!landing) sessionStorage.setItem('ibn-entered', '1');
  }, lang, landing);
  return page;
}
const shown = (id) => { const e = document.getElementById(id); return e && !e.classList.contains('hidden') && e.getBoundingClientRect().height > 0; };

try {
  // Landing: a plain visit, nothing remembered.
  let page = await fresh({ lang: null, landing: true });
  await page.goto(site.url, { waitUntil: 'domcontentloaded' });
  await until(page, () => document.getElementById('landing') && document.getElementById('landing').getBoundingClientRect().height > 0, { what: 'landing' });
  await shot(page, 'landing');
  await page.close();

  // The visitor gallery (photo wall) - empty without a cloud project.
  page = await fresh();
  await page.goto(site.url + 'photobooth/', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await shot(page, 'photo-wall');
  await page.close();

  // Language screen on a first visit.
  page = await fresh({ lang: null });
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, shown, { arg: 'langScreen', what: 'language screen' });
  await shot(page, 'language');
  await page.close();

  // Explore, an exhibit, settings, map, feedback.
  page = await fresh();
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { what: 'boot' });
  await until(page, () => document.querySelectorAll('#exhibitGrid > *').length >= 9, { what: 'cards' });
  await shot(page, 'explore');
  await page.evaluate(() => document.querySelector('#shellBody').scrollTo(0, 700));
  await shot(page, 'explore-scrolled');
  await page.evaluate(() => document.querySelector('#exhibitGrid > *').click());
  await sleep(600);
  await shot(page, 'exhibit');
  for (const nav of ['map', 'feedback', 'settings']) {
    await page.evaluate((n) => document.querySelector(`[data-nav="${n}"]`).click(), nav);
    await shot(page, nav);
  }
  await page.close();

  // The camera: scanning, the painting found, its details, the floor, her placed, a photo.
  page = await fresh();
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { what: 'boot' });
  await page.evaluate(() => window.ARViewer.startAR());
  await shot(page, 'camera-starting');
  await until(page, (i) => { const s = window.ARViewer.inspect(); return s.mode === 'scan' && s.activeIndex === i && s.mediaReady; },
    { arg: QUEEN, timeout: 60000, what: 'the queen found' });
  await shot(page, 'painting-found');
  await page.evaluate(() => document.getElementById('detailsBtn').click());
  await shot(page, 'details-sheet');
  await page.evaluate(() => document.getElementById('detailsClose').click());
  await page.evaluate(() => document.getElementById('arBtn').click());
  await page.evaluate(() => { window.__tilt = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma: 0 })), 40); });
  await shot(page, 'floor-looking');
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 20000, what: 'floor' });
  await shot(page, 'floor-ready');
  await page.evaluate(() => document.getElementById('placeBtn').click());
  await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded; }, { timeout: 60000, what: 'figure' });
  await sleep(1500);
  await shot(page, 'figure-placed');
  // Mid-drag: the white ring on the floor while a finger is on her.
  const cdp = await page.createCDPSession();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 206, y: 600, id: 1 }] });
  for (let x = 206; x <= 266; x += 10) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 600, id: 1 }] }); await sleep(40); }
  await shot(page, 'figure-dragging-ring');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.evaluate(() => document.getElementById('shotBtn').click());
  await until(page, shown, { arg: 'photoSheet', timeout: 20000, what: 'photo sheet' });
  await shot(page, 'photo-sheet');
  const share = await page.evaluate(() => { const b = document.getElementById('photoShare'); if (b && !b.classList.contains('hidden')) { b.click(); return true; } return false; });
  if (share) {
    // Roughly what a phone keyboard does: the visual viewport loses its lower half.
    await page.setViewport({ width: 412, height: 520, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.evaluate(() => { const i = document.querySelector('#photoConsent input[type=text], #photoConsent input:not([type])'); if (i) i.focus(); });
    await shot(page, 'photo-consent-keyboard');
    await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  }
  // Selfie mode: back to the floor, then turn the camera round.
  await page.evaluate(() => document.getElementById('photoClose').click());
  await until(page, () => { const b = document.getElementById('selfieBtn'); return b && !b.classList.contains('hidden'); }, { what: 'selfie button' });
  await page.evaluate(() => document.getElementById('selfieBtn').click());
  await until(page, () => window.ARSelfie.state().figure, { timeout: 60000, what: 'selfie figure' });
  await sleep(2500);
  await shot(page, 'selfie');
  await page.close();
} finally {
  await browser.close();
  await site.close();
}
