/**
 * The Android floor scene, on a simulated AR phone.
 *
 *   cd tests/e2e && node --test android.test.mjs
 *
 * Desktop Chrome has no AR, so Meta's WebXR emulator (iwer) provides the
 * session, and the room is made up here: a real floor, a table standing on it,
 * and an anchor that can be nudged the way ARCore corrects its map. The rest is
 * the guide's own code. A real phone is still the last word - see
 * docs/RELEASE-CHECKLIST.md.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT, serve, launch, until, cameraOf, sleep } from './lib.mjs';

const IWER = 'https://cdn.jsdelivr.net/npm/iwer@2.10.0/build/iwer.min.js';
let site, browser, iwer;
before(async () => {
  site = await serve(8128);
  iwer = await (await fetch(IWER)).text();
  browser = await launch({ camera: cameraOf(ROOT + 'assets/content/ex08-the-queen-of-kasyapa-target.jpg') });
});
after(async () => { await browser.close(); await site.close(); });

async function phone({ failStart = false } = {}) {
  const page = await browser.newPage();
  await page.setBypassServiceWorker(true);
  page.logs = [];
  page.on('pageerror', (e) => page.logs.push(e.message));
  await page.evaluateOnNewDocument(iwer);
  await page.evaluateOnNewDocument((fail) => {
    localStorage.setItem('ar-museum-language', 'en');
    sessionStorage.setItem('ar-museum-splash', '1');
    const device = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false });
    device.installRuntime({ forceInstall: true });   // over the empty one desktop Chrome has
    device.position.set(0, 1.5, 0);
    window.room = { hits: [], shift: 0, fail, pinned: 0, unpinned: 0 };
    const real = navigator.xr.requestSession.bind(navigator.xr);
    navigator.xr.requestSession = (mode) => {
      if (room.fail) return Promise.reject(new Error('ARCore is not ready'));
      return real(mode, { optionalFeatures: ['local-floor'] })   // the emulator knows no other
        .then((s) => { room.session = s; return s; });
    };
    XRSession.prototype.requestHitTestSource = () => Promise.resolve({ cancel() {} });
    const at = (y) => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[13] = y; m[14] = -1.6; return m; };
    XRFrame.prototype.getHitTestResults = () => room.hits.map((y) => ({
      getPose: () => ({ transform: { matrix: at(y) } }),
      createAnchor: () => { room.pinned++; return Promise.resolve({ anchorSpace: 'pin', delete() { room.unpinned++; } }); },
    }));
    const getPose = XRFrame.prototype.getPose;
    XRFrame.prototype.getPose = function (space, base) {
      if (space !== 'pin') return getPose.call(this, space, base);
      return { transform: { position: { x: room.shift, y: 0, z: -1.6 } } };
    };
  }, failStart);
  await page.goto(site.url + '?source=bundle', { waitUntil: 'domcontentloaded' });
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { what: 'boot' });
  await page.evaluate(() => window.ARViewer.startAR());
  await until(page, () => { const s = window.ARViewer.inspect(); return s.mode === 'scan' && s.exhibit === 'sigiriya-ex08' && s.mediaReady; },
    { timeout: 60000, what: 'the queen found' });
  await page.evaluate(() => document.getElementById('arBtn').click());
  return page;
}
const inspect = (page) => page.evaluate(() => window.ARViewer.inspect());
const visible = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && e.getBoundingClientRect().height > 0; }, id);
const engine = (page, name) => until(page, (n) => window.ARViewer.inspect().engine === n, { arg: name, timeout: 30000, what: name });

test('the figure stands on the floor, not on the table, and stays with it', async () => {
  const page = await phone();
  await engine(page, 'webxr');
  // Only a table top at first: too close under the phone to be a floor.
  await page.evaluate(() => { room.hits = [0.75]; });
  await sleep(1800);
  assert.equal((await inspect(page)).floorStable, false, 'a table is not a floor');
  // The ray meets the table, then the floor beneath it.
  await page.evaluate(() => { room.hits = [0.75, 0]; });
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 15000, what: 'the floor' });
  // A low bench afterwards, once the floor is known, is not a floor either.
  await page.evaluate(() => { room.hits = [0.4]; });
  await until(page, () => !window.ARViewer.inspect().floorStable, { timeout: 5000, what: 'the bench to be refused' });
  await page.evaluate(() => { room.hits = [0]; });
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 15000, what: 'the floor again' });
  await page.evaluate(() => document.getElementById('placeBtn').click());
  const s = await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded && s; }, { timeout: 30000, what: 'her' });
  assert.ok(Math.abs(s.placedAt.y) < 0.01, 'on the floor, got ' + s.placedAt.y);
  assert.equal(await visible(page, 'sizeControl'), false, 'real tracking needs no size control');
  // ARCore corrects its map by 10 cm: she goes with the floor.
  await until(page, () => room.pinned === 1);
  await sleep(300);
  await page.evaluate(() => { room.shift = 0.1; });
  await until(page, () => Math.abs(document.getElementById('floorScene').object3D.position.x - 0.1) < 0.005, { what: 'the scene to follow its anchor' });
  assert.deepEqual(page.logs, []);
  await page.close();
});

test('a photo with no camera picture answers in time and offers one with the room; a closed session keeps the photo', async () => {
  const page = await phone();
  await engine(page, 'webxr');
  await page.evaluate(() => { room.hits = [0]; });
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 15000, what: 'the floor' });
  await page.evaluate(() => document.getElementById('placeBtn').click());
  await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded; }, { timeout: 30000, what: 'her' });
  await page.evaluate(() => document.getElementById('shotBtn').click());
  await until(page, () => !document.getElementById('photoSheet').classList.contains('hidden'), { timeout: 6000, what: 'the photo' });
  assert.equal(await visible(page, 'photoMode'), true, 'offers the plain camera');
  // The phone ends the session: back to the painting, photo still there.
  await page.evaluate(() => room.session.end());
  await until(page, () => window.ARViewer.inspect().mode === 'scan', { timeout: 20000, what: 'the painting again' });
  assert.equal(await visible(page, 'photoSheet'), true, 'the photo is not lost');
  await page.evaluate(() => document.getElementById('photoClose').click());
  await until(page, () => window.ARViewer.inspect().mediaReady && document.getElementById('photoSheet').classList.contains('hidden'));
  await page.close();
});

test('photo mode stands her up over the plain camera, where the photo has the room in it', async () => {
  const page = await phone();
  await engine(page, 'webxr');
  await page.evaluate(() => { room.hits = [0]; });
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 15000, what: 'the floor' });
  await page.evaluate(() => document.getElementById('placeBtn').click());
  await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded; }, { timeout: 30000, what: 'her' });
  await page.evaluate(() => document.getElementById('shotBtn').click());
  await until(page, () => document.getElementById('photoMode').getBoundingClientRect().height > 0, { timeout: 6000, what: 'the offer' });
  await page.evaluate(() => {
    document.getElementById('photoMode').click();
    setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma: 0 })), 40);
  });
  await engine(page, 'gyro');
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 30000, what: 'the floor under the plain camera' });
  await page.evaluate(() => document.getElementById('placeBtn').click());
  await until(page, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded; }, { timeout: 30000, what: 'her again' });
  await page.evaluate(() => document.getElementById('shotBtn').click());
  await until(page, () => !document.getElementById('photoSheet').classList.contains('hidden'), { timeout: 8000, what: 'the photo' });
  assert.equal(await visible(page, 'photoMode'), false, 'nothing missing this time');
  await page.close();
});

test('when AR does not start there is a plain camera, and a way to try again', async () => {
  const page = await phone({ failStart: true });
  await page.evaluate(() => setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 95, gamma: 0 })), 40));
  await until(page, () => window.ARViewer.inspect().engine === 'gyro', { timeout: 4000, what: 'the plain camera, without a long wait' });
  await until(page, () => document.getElementById('retryAr').getBoundingClientRect().height > 0, { timeout: 20000, what: 'Try AR again' });
  await page.evaluate(() => { room.fail = false; document.getElementById('retryAr').click(); });
  await engine(page, 'webxr');
  await page.evaluate(() => { room.hits = [0]; });
  await until(page, () => window.ARViewer.inspect().floorStable, { timeout: 15000, what: 'the floor' });
  await page.close();
});
