/**
 * The camera button always gets an answer (js/capture.js on its own, with the
 * scene faked): a stopped AR session, a camera that throws, a camera that is
 * black at first, and a logo that never loads.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch } from './lib.mjs';

let site, browser;
before(async () => { site = await serve(8129); browser = await launch(); });
after(async () => { await browser.close(); await site.close(); });

async function shoot(setup) {
  const page = await browser.newPage();
  await page.goto(site.url + 'manifest.webmanifest');
  await page.evaluate(() => new Promise((ok) => { const s = document.createElement('script'); s.src = '/js/capture.js'; s.onload = ok; document.documentElement.appendChild(s); }));
  const r = await page.evaluate(async (code) => {
    const canvas = document.createElement('canvas'); canvas.width = 300; canvas.height = 500;
    const gl = { calls: 0, FRAMEBUFFER: 1, FRAMEBUFFER_COMPLETE: 2, getParameter() {}, createFramebuffer: () => ({}), bindFramebuffer() {},
      framebufferTexture2D() {}, checkFramebufferStatus: () => 2,
      readPixels(x, y, w, h, f, t, out) { this.calls++; if (this.calls > 3) out.fill(120); } };
    const world = { presenting: true, logo: [], frame: null, gl };
    window.XRWebGLBinding = function () { return { getCameraImage: () => ({}) }; };
    world.xrFrame = { session: {}, getViewerPose: () => ({ views: [{ camera: { width: 40, height: 60 } }] }) };
    new Function('world', code)(world);
    ARCapture.init({ log: null, photo: {}, branding: {}, logos: () => world.logo, sceneObject: () => null, camera: () => null, videoFeed: () => null,
      renderer: () => ({ domElement: canvas, getContext: () => gl, xr: { isPresenting: world.presenting, getReferenceSpace: () => ({}) } }) });
    const t0 = performance.now();
    const ticking = world.frame ? setInterval(() => ARCapture.tick(world.frame), 16) : 0;
    const shot = await ARCapture.request().then((s) => ({ feed: s.hasFeed, size: s.blob.size }), (e) => ({ error: String(e) }));
    clearInterval(ticking);
    return { ...shot, ms: performance.now() - t0, reads: gl.calls };
  }, setup);
  await page.close();
  return r;
}

test('no frames at all: a photo within 4 seconds', async () => {
  const r = await shoot('');
  assert.ok(r.size > 0 && r.ms < 4000, JSON.stringify(r));
});
test('a camera that throws does not take the button with it', async () => {
  const r = await shoot('world.frame = { getViewerPose() { throw new Error("lost"); }, session: {} };');
  assert.ok(r.size > 0 && r.ms < 4000, JSON.stringify(r));
});
test('black first frames are waited out', async () => {
  const r = await shoot('world.frame = world.xrFrame;');
  assert.equal(r.feed, true, JSON.stringify(r));
  assert.ok(r.reads > 3 && r.ms < 2500, JSON.stringify(r));
});
test('a logo that never loads costs two seconds, not the photo', async () => {
  const r = await shoot('world.frame = world.xrFrame; Object.defineProperty(Image.prototype, "src", { set() {} }); world.logo = [{ src: "/x.png", label: "X" }];');
  assert.equal(r.feed, true, JSON.stringify(r));
  assert.ok(r.ms < 3500, JSON.stringify(r));
});
