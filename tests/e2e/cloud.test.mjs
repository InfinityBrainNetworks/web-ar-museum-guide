/**
 * The cloud workflow, end to end, against the Firebase emulators:
 *
 *   the Studio is claimed, the deployed gallery imported, a second admin
 *   added who adds a moderator in turn; the queen's anchor is moved and
 *   locked in the floor editor; a release is built and put live; the guide
 *   loads it and stands the queen on that anchor; a visitor shares an AR
 *   photo with consent, a moderator approves it, and it appears on the wall;
 *   a visitor leaves feedback, and it lands in the inbox.
 *
 *   cd tests/e2e && npm run test:cloud
 *
 * which wraps this file in `firebase emulators:exec` (Java 21 needed). The
 * `demo-` project keeps the emulators offline and needs no Google account.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT, serve, launch, until, cameraOf, floorPlan, shadowPicture, sleep } from './lib.mjs';

const PROJECT = 'demo-museum';
const QUEEN = 'sigiriya-ex08';
const TALL = JSON.parse(fs.readFileSync(ROOT + 'assets/content/content.json', 'utf8'))
  .exhibits.find((e) => e.id === QUEEN).model.heightMeters;
let site, browser;

async function resetEmulators() {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

/** How many exhibits have a map pin, read past the rules - what the server really holds. */
async function pinnedOnServer() {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/exhibits?pageSize=50`,
    { headers: { Authorization: 'Bearer owner' } });
  const body = await r.json();
  return (body.documents || []).filter((d) => d.fields.mapPin && d.fields.mapPin.mapValue).length;
}

before(async () => {
  await resetEmulators();
  site = await serve(8150);
  browser = await launch({ camera: cameraOf(ROOT + 'assets/content/ex08-the-queen-of-kasyapa-target.jpg') });
});
after(async () => {
  if (browser) await browser.close();
  if (site) await site.close();
});

/**
 * The Studio, signed in as `email` through the emulator's own sign-in - in a
 * browser context of its own, like a separate machine, so nobody is already
 * signed in. Closing the page closes the context.
 */
async function studio(email, hash = '') {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const close = page.close.bind(page);
  page.close = async () => { await close(); await context.close(); };
  await page.setViewport({ width: 1400, height: 900 });
  page.logs = [];
  page.on('console', (m) => page.logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => page.logs.push('pageerror: ' + e.message));
  await page.goto(site.url + 'studio/?emu=1' + hash);
  await until(page, () => document.getElementById('emuSignIn'), { timeout: 30000, what: 'the sign-in screen' });
  await page.evaluate((address) => {
    document.querySelector('.gate-card input[type=email]').value = address;
    document.getElementById('emuSignIn').click();
  }, email);
  return page;
}

/** SHOTS=<folder> saves a screenshot at the moments worth looking at. */
async function shot(page, name) {
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' });
}

/** Click the button saying exactly `text` (or, failing that, containing it) - in the newest dialog if several are open. */
const click = (page, text, scope = 'button') => page.evaluate((t, s) => {
  const all = Array.from(document.querySelectorAll(s)).filter((n) => !n.closest('.backdrop.out'));
  const b = all.reverse().find((n) => n.textContent.trim() === t) || all.find((n) => n.textContent.includes(t));
  if (!b) throw new Error('no ' + s + ' saying ' + t);
  b.click();
}, text, scope);

async function viewer(hash = '') {
  const page = await browser.newPage();
  page.logs = [];
  page.on('console', (m) => page.logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => page.logs.push('pageerror: ' + e.message));
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('ar-museum-language', 'en');
    sessionStorage.setItem('ar-museum-splash', '1');
    localStorage.setItem('ar-museum-offline', 'later');   // this test is not about the download
  });
  await page.goto(site.url + '?emu=1' + hash);
  await until(page, () => window.ARViewer && window.ARViewer.ready(), { timeout: 30000, what: 'the guide' });
  return page;
}

test('the first account claims the Studio and imports the deployed gallery', async () => {
  const page = await studio('owner@gmail.com');
  await until(page, () => /Claim this Studio/.test(document.body.innerText), { what: 'the claim offer' });
  await click(page, 'Claim this Studio');
  await until(page, () => /Import the 10 deployed exhibits/.test(document.body.innerText), { timeout: 20000, what: 'the empty gallery' });
  await click(page, 'Import the 10 deployed exhibits');
  await until(page, () => Array.from(document.querySelectorAll('.dialog-foot button')).some((b) => b.textContent === 'Import'));
  await click(page, 'Import', '.dialog-foot button');
  await until(page, () => document.querySelectorAll('.ex-row').length === 10 && !document.querySelector('.busy'),
    { timeout: 180000, what: 'ten exhibits' });
  const banner = await page.evaluate(() => document.querySelector('.banner') ? document.querySelector('.banner').textContent : '');
  assert.equal(banner, '', 'the imported tracker should match the imported order');
  await page.close();
});

test('figures that changed in the repo come into the cloud from one button', async () => {
  // As if exhibit 4 had been imported before the repo gave her a dancer.
  const doc = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/exhibits/sigiriya-ex04`;
  await fetch(doc + '?updateMask.fieldPaths=model', {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { model: { mapValue: { fields: {} } } } }),
  });
  const page = await studio('owner@gmail.com', '#/exhibits');
  await until(page, () => document.querySelectorAll('.ex-list > *').length === 10, { timeout: 30000, what: 'the list' });
  await click(page, 'Update from the repo');
  await until(page, () => /1 update from the repo/.test(document.body.innerText), { timeout: 60000, what: 'the comparison' });
  assert.match(await page.evaluate(() => document.querySelector('.figure-changes').innerText), /Two Apsaras.*New figure.*ex04-two-apsaras-among-the-clouds-scene\.glb/s);
  await click(page, 'Update', '.dialog-foot button');
  await until(page, () => /Updated: 1 change/.test(document.body.innerText), { timeout: 60000, what: 'the update' });
  const model = await (await fetch(doc, { headers: { Authorization: 'Bearer owner' } })).json();
  const m = model.fields.model.mapValue.fields;
  assert.equal(m.fileName.stringValue, 'ex04-two-apsaras-among-the-clouds-scene.glb');
  assert.equal(m.heightMeters.doubleValue, 1.6);
  // A second look finds nothing left to do.
  await click(page, 'Update from the repo');
  await until(page, () => /Everything already matches the repo/.test(document.body.innerText), { timeout: 60000, what: 'all matching' });
  await page.close();
});

test('a gallery from before the new wall frames is brought up to date by the same button, and goes live', async () => {
  const docs = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/`;
  const auth = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const get = async (p) => (await fetch(docs + p, { headers: auth })).json();
  // As the live gallery was: exhibit 10 on show, two paintings unknown, and
  // photos imported before the Studio kept the repo's own hash.
  const nine = await get('exhibits/sigiriya-ex09');
  nine.fields.name = { stringValue: 'Exhibit 10 · A Golden Apsara' };
  await fetch(docs + 'exhibits/sigiriya-ex10', { method: 'PATCH', headers: auth, body: JSON.stringify({ fields: { ...nine.fields, order: { integerValue: '6' } } }) });
  for (const id of ['sigiriya-new-cave-scene', 'sigiriya-new-blue-flower']) await fetch(docs + 'exhibits/' + id, { method: 'DELETE', headers: auth });
  const four = await get('exhibits/sigiriya-ex04');
  delete four.fields.image.mapValue.fields.repoHash;
  four.fields.details.mapValue.fields.en.mapValue.fields.title = { stringValue: 'A title corrected in the Studio' };
  await fetch(docs + 'exhibits/sigiriya-ex04', { method: 'PATCH', headers: auth, body: JSON.stringify({ fields: four.fields }) });

  const page = await studio('owner@gmail.com', '#/exhibits');
  await until(page, () => document.querySelectorAll('.ex-row').length === 9, { timeout: 30000, what: 'the old list' });
  await click(page, 'Update from the repo');
  await until(page, () => /4 updates from the repo/.test(document.body.innerText), { timeout: 60000, what: 'the comparison' });
  const said = await page.evaluate(() => document.querySelector('.figure-changes').innerText);
  assert.match(said, /New exhibit 1 — New exhibit/);
  assert.match(said, /New exhibit 2 — New exhibit/);
  assert.match(said, /Two Apsaras.*New painting and video/);
  assert.match(said, /Golden Apsara — Hidden from visitors/);
  await click(page, 'Update', '.dialog-foot button');
  await until(page, () => /Live: visitors get it/.test(document.body.innerText), { timeout: 60000, what: 'it to go live by itself' });
  await until(page, () => document.querySelectorAll('.ex-row').length === 11 && !document.querySelector('.banner'), { what: 'eleven rows and a matching tracker' });
  await page.close();

  const guide = await viewer();
  const b = await guide.evaluate(() => window.ARViewer.bundle().exhibits.map((e) => ({ id: e.id, title: e.details.en.title, plays: e.media.kind, figure: !!e.model.src })));
  assert.deepEqual(b.map((e) => e.id.replace('sigiriya-', '')), ['ex04', 'ex05', 'ex06', 'ex07', 'ex08', 'ex09', 'ex13', 'ex41', 'new-cave-scene', 'new-blue-flower']);
  assert.equal(b[0].title, 'A title corrected in the Studio', 'labels are left alone');
  assert.deepEqual(b.slice(7).map((e) => [e.title, e.plays, e.figure]), [['The Lion Flag', 'video', true], ['New exhibit 1', 'video', false], ['New exhibit 2', 'video', false]]);
  await guide.close();
  await fetch(docs + 'exhibits/sigiriya-ex10', { method: 'DELETE', headers: auth });
});

test('an admin can make another admin, who can then add people too', async () => {
  const owner = await studio('owner@gmail.com', '#/people');
  await until(owner, () => /The team/.test(document.body.innerText), { what: 'the people screen' });
  await click(owner, 'Add a person');
  await until(owner, () => document.querySelector('.dialog [name=email]'));
  await owner.evaluate(() => {
    document.querySelector('.dialog [name=email]').value = 'Curator.Two@gmail.com';
    document.querySelector('.dialog [name=role][value=admin]').click();
  });
  await click(owner, 'Add', '.dialog-foot button');
  // The toast, not the list: Firestore lists a pending write at once, and
  // only the toast waits for the server to have it.
  await until(owner, () => /curator\.two@gmail\.com added as admin/.test(document.body.innerText), { what: 'the new admin saved' });
  await owner.close();

  // The second admin, on another machine.
  const second = await studio('curator.two@gmail.com', '#/people');
  await until(second, () => /The team/.test(document.body.innerText), { timeout: 20000, what: 'the second admin in' })
    .catch(async (err) => {
      await second.screenshot({ path: process.env.TEMP + '/second-admin.png' });
      console.log(await second.evaluate(() => document.body.innerText.slice(0, 600)), second.logs.slice(-15).join('\n'));
      throw err;
    });
  await click(second, 'Add a person');
  await until(second, () => document.querySelector('.dialog [name=email]'));
  await second.evaluate(() => {
    document.querySelector('.dialog [name=email]').value = 'frontdesk@gmail.com';
    document.querySelector('.dialog [name=role][value=moderator]').click();
  });
  await click(second, 'Add', '.dialog-foot button');
  await until(second, () => /frontdesk@gmail\.com added as moderator/.test(document.body.innerText), { what: 'the moderator added by the second admin' });
  // ...but an admin cannot touch the owner: no role menu, no remove button on that row.
  const ownerRow = await second.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tr')).find((r) => /owner@gmail\.com/.test(r.textContent));
    return { select: !!row.querySelector('select'), remove: !!row.querySelector('button') };
  });
  assert.deepEqual(ownerRow, { select: false, remove: false });
  await second.close();
});

test('the floor editor moves the anchor without moving the figure, and locks it', async () => {
  const page = await studio('owner@gmail.com', '#/floor/' + QUEEN);
  await until(page, () => !!(window.__stage && window.__stage.holder), { timeout: 60000, what: 'the queen in the floor editor' });
  await page.evaluate(() => document.querySelector('[data-preset=centre]').click());
  const s = await page.evaluate(() => window.__stage.getState());
  assert.deepEqual(s.anchor, { x: 0, y: 0.5, z: 0 });
  assert.ok(Math.abs(s.offset.y - TALL / 2) < 0.001, 'the offset is solved so she stays put: ' + s.offset.y);
  const box = await page.evaluate(() => { const b = window.__stage.posedBox(); return { min: b.min.y, max: b.max.y }; });
  assert.ok(Math.abs(box.min) < 0.05, 'still standing on the floor, lowest point ' + box.min);

  await page.keyboard.press('l');            // lock it, Blender-style
  const locked = await page.evaluate(() => document.querySelector('[data-preset=base]').disabled);
  assert.equal(locked, true, 'presets are disabled once the anchor is locked');
  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await until(page, () => /Saved/.test(document.querySelector('.save-state').textContent) &&
    !/Unsaved/.test(document.querySelector('.save-state').textContent), { what: 'the save' });
  await page.close();
});

test('the floor editor warns when a figure is drawn at the wrong size', async () => {
  const page = await studio('owner@gmail.com', '#/exhibits');
  await until(page, () => document.querySelectorAll('.ex-row').length === 10, { timeout: 30000, what: 'the list' });
  // A sizing mistake like the one that once made giants: twice too tall.
  await page.evaluate((q) => {
    const fit = window.ARPlacement.fit;
    window.ARPlacement.fit = (T, root, height, ...rest) => fit(T, root, height * 2, ...rest);
    location.hash = '#/floor/' + q;
  }, QUEEN);
  await until(page, () => /This figure is drawn 3\.\d+ m tall instead of 1\.73 m/.test(document.body.innerText), { timeout: 60000, what: 'the warning' });
  await page.close();
});

test('a release is built and put live, and the guide reads it from the cloud', async () => {
  const page = await studio('owner@gmail.com', '#/publish');
  await until(page, () => /tracker matches/.test(document.body.innerText), { timeout: 30000, what: 'the checks' });
  await page.evaluate(() => { document.querySelector('.card input[type=text]').value = 'The queen on her anchor'; });
  await click(page, 'Build a release');
  await until(page, () => document.querySelector('.qr img'), { timeout: 30000, what: 'the preview QR' });
  await click(page, 'Go live now', '.dialog-foot button');
  await until(page, () => Array.from(document.querySelectorAll('.dialog-foot button')).some((b) => b.textContent === 'Go live'));
  await click(page, 'Go live', '.dialog-foot button');
  await until(page, () => document.querySelector('.chip.live'), { timeout: 20000, what: 'LIVE' });
  await page.close();

  const guide = await viewer();
  const b = await guide.evaluate(() => {
    const bundle = window.ARViewer.bundle();
    const q = bundle.exhibits.find((e) => e.id === 'sigiriya-ex08');
    return { source: bundle.source, n: bundle.exhibits.length, anchor: q.model.anchor, offset: q.model.offset };
  });
  assert.equal(b.source, 'cloud');
  assert.equal(b.n, 10);
  assert.deepEqual(b.anchor, { x: 0, y: 0.5, z: 0 });
  assert.ok(Math.abs(b.offset.y - TALL / 2) < 0.001);
  await guide.close();
});

test('an admin saves a small adjustment and it goes live by itself, no Publish needed', async () => {
  const before = await viewer();
  const was = await before.evaluate(() => window.ARViewer.bundle().releaseId);
  await before.close();

  const page = await studio('owner@gmail.com', '#/floor/' + QUEEN);
  await until(page, () => !!(window.__stage && window.__stage.holder), { timeout: 60000, what: 'the queen in the floor editor' });
  await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.xyz')).find((r) => r.firstChild.textContent === 'Strength');
    const input = row.querySelector('input');
    input.value = '0.35';
    input.dispatchEvent(new Event('change'));
  });
  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await until(page, () => /Live: visitors get it/.test(document.body.innerText), { timeout: 30000, what: 'the edit to go live' });
  await page.close();

  const guide = await viewer();
  const now = await guide.evaluate(() => {
    const b = window.ARViewer.bundle();
    return { release: b.releaseId, shadow: b.exhibits.find((e) => e.id === 'sigiriya-ex08').model.shadowOpacity };
  });
  assert.notEqual(now.release, was, 'a new release is live');
  assert.equal(now.shadow, 0.35);
  await guide.close();
});

test('a shadow built from shapes and a picture in the floor editor is the one the guide gets', async () => {
  // She arrived with her prebuilt shadow (tools/bake-shadows.mjs), uploaded into
  // Storage beside her figure by the import.
  const doc = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/exhibits/${QUEEN}`;
  const auth = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const imported = (await (await fetch(doc, { headers: auth })).json()).fields.model.mapValue.fields;
  const baked = imported.shadows.arrayValue.values.map((v) => v.mapValue.fields);
  assert.equal(baked.length, 1, 'one baked shadow picture');
  assert.equal(baked[0].s.stringValue, 'image');
  assert.match(baked[0].src.stringValue, /127\.0\.0\.1:9199\/.*shadow-0-[0-9a-f]+\.png/, 'served from Storage, not the repo');
  assert.equal(imported.shadowFollow.booleanValue, true, 'it turns and scales with her');
  assert.ok(imported.repoSig && imported.repoSig.stringValue, 'and remembers which bake it was');

  // From here she is built a shadow by hand, starting from the automatic circle.
  await fetch(doc + '?updateMask.fieldPaths=model.shadows', {
    method: 'PATCH', headers: auth,
    body: JSON.stringify({ fields: { model: { mapValue: { fields: { shadows: { arrayValue: {} } } } } } }),
  });

  const page = await studio('owner@gmail.com', '#/floor/' + QUEEN);
  await until(page, () => !!(window.__stage && window.__stage.holder), { timeout: 60000, what: 'the queen in the floor editor' });
  const auto = await page.evaluate(() => window.__stage.autoBlob());

  await click(page, 'Ellipse');
  await until(page, () => window.__stage.state.shadows.length === 1, { what: 'the first ellipse' });
  const first = await page.evaluate(() => ({
    blob: window.__stage.state.shadows[0], edit: window.__stage.shadowEdit, floor: window.__stage.patch.visible,
    held: window.__stage.gizmo.object === window.__stage.shadowGroup.children[0],
  }));
  assert.equal(first.blob.s, 'ellipse');
  assert.ok(Math.abs(first.blob.w - auto.w) < 0.01, 'the first shape takes over the automatic circle, so nothing jumps');
  assert.equal(first.edit, 0, 'and is selected');
  assert.equal(first.held, true, 'the gizmo holds the shape, not the figure');
  assert.equal(first.floor, true, 'the white floor goes down to see it by');
  await shot(page, 'shadow-1-ellipse');

  await click(page, 'Rectangle');
  await until(page, () => window.__stage.state.shadows.length === 2, { what: 'the rectangle' });
  // The gizmo drags it 30 cm to the right and turns it.
  const moved = await page.evaluate(() => {
    const st = window.__stage;
    const w = st.shadowGroup.children[1];
    const was = st.state.shadows[1].x;
    w.position.x += 0.3;
    w.rotation.y = Math.PI / 6;
    st.fromGizmo();
    st.commit();
    return { dx: st.state.shadows[1].x - was, r: st.state.shadows[1].r, s: st.state.shadows[1].s, f: st.state.shadows[1].f };
  });
  assert.ok(Math.abs(moved.dx - 0.3) < 0.002, 'moved 30 cm: ' + moved.dx);
  assert.ok(Math.abs(moved.r - 30) < 0.2, 'turned 30°: ' + moved.r);
  assert.deepEqual([moved.s, moved.f], ['rect', 0.5]);

  // Softer, by the slider.
  await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.slider-row')).find((r) => r.firstChild.textContent === 'Softness');
    const input = row.querySelector('input');
    input.value = '0.2';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  });

  const [chooser] = await Promise.all([page.waitForFileChooser(), click(page, 'Picture (PNG)')]);
  await chooser.accept([shadowPicture()]);
  await until(page, () => window.__stage.state.shadows.length === 3, { timeout: 30000, what: 'the picture uploaded' });
  await until(page, () => !!window.__stage.shadowGroup.children[2].children[0].material.map, { timeout: 15000, what: 'the picture drawn' });
  const pic = await page.evaluate(() => window.__stage.state.shadows[2]);
  assert.equal(pic.s, 'image');
  assert.match(pic.src, /shadow-[0-9a-f]{16}\.png/);
  assert.ok(Math.abs(pic.d / pic.w - 0.5) < 0.02, 'its depth from the picture, 600 × 300: ' + (pic.d / pic.w));
  await page.evaluate(() => window.__stage.view('top'));
  await sleep(300);
  await shot(page, 'shadow-2-three-shapes');
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('.toggle')).find((t) => /Show the figure/.test(t.textContent)).querySelector('input').click();
  });
  assert.equal(await page.evaluate(() => window.__stage.pivot.visible), false, 'the figure steps aside');
  await shot(page, 'shadow-3-figure-hidden');
  await page.evaluate(() => window.__stage.view('visitor'));
  await sleep(300);
  await shot(page, 'shadow-4-from-the-visitor');
  await page.evaluate(() => document.querySelector('.shadow-sec').scrollIntoView());
  await shot(page, 'shadow-5-panel');

  // Esc hands the gizmo back to the figure.
  await page.keyboard.press('Escape');
  const back = await page.evaluate(() => ({ edit: window.__stage.shadowEdit, held: window.__stage.gizmo.object === window.__stage.pivot }));
  assert.deepEqual(back, { edit: null, held: true });

  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await until(page, () => /Live: visitors get it/.test(document.body.innerText), { timeout: 30000, what: 'the shadow to go live' });
  await page.close();

  const guide = await viewer();
  const got = await guide.evaluate(() => window.ARViewer.bundle().exhibits.find((e) => e.id === 'sigiriya-ex08').model.shadows);
  assert.deepEqual(got.map((b) => b.s), ['ellipse', 'rect', 'image']);
  assert.equal(got[1].f, 0.2);
  assert.equal(got[2].src, pic.src);
  await guide.close();
});

test('on the phone she stands where the Studio put her, then a photo goes to the wall', async () => {
  // Switch the photobooth on, as an admin would in Settings.
  const admin = await studio('owner@gmail.com', '#/photos');
  await until(admin, () => /Visitors can share to the wall/.test(document.body.innerText), { what: 'the photobooth screen' });
  await admin.evaluate(() => {
    const t = Array.from(document.querySelectorAll('.toggle')).find((n) => /Visitors can share/.test(n.textContent));
    t.querySelector('input').click();
  });
  await until(admin, () => /Visitors can share photos from the AR guide/.test(document.body.innerText), { what: 'photobooth on' });

  // The visitor gallery is hidden in the guide itself (js/config.js, photoWall),
  // whatever the Studio says - until the config, or ?wall=1, opens it.
  const hidden = await viewer();
  assert.equal(await hidden.evaluate(() => window.ARCommunity.feature('photobooth')), false, 'no sharing to the wall');
  await hidden.close();
  const closed = await browser.newPage();
  await closed.goto(site.url + 'photobooth/?emu=1');
  await until(closed, () => /resting for now/.test(document.body.innerText), { timeout: 20000, what: 'the closed wall' });
  await closed.close();

  const guide = await viewer('&wall=1');
  await guide.evaluate(() => window.ARViewer.startAR());
  await until(guide, () => { const s = window.ARViewer.inspect(); return s.mode === 'scan' && s.activeIndex === 4 && s.mediaReady; },
    { timeout: 60000, what: 'the queen found' });
  await guide.evaluate(() => document.getElementById('arBtn').click());
  await guide.evaluate(() => { window.__tilt = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma: 0 })), 40); });
  await until(guide, () => window.ARViewer.inspect().floorStable, { timeout: 20000, what: 'the floor' });
  await guide.evaluate(() => document.getElementById('placeBtn').click());
  const placed = await until(guide, () => { const s = window.ARViewer.inspect(); return s.figure && s.figure.loaded && s; }, { timeout: 30000, what: 'her model' });
  assert.deepEqual(placed.anchor, { x: 0, y: 0.5, z: 0 });
  assert.ok(Math.abs(placed.figure.min.y) < 0.01, 'anchored at her middle and lifted half her height: feet on the floor, got ' + placed.figure.min.y);
  // Under her, the three shapes from the Studio - the picture once it has loaded.
  const shadow = await until(guide, () => {
    const group = document.getElementById('floorShadow').getObject3D('mesh');
    if (!group || group.children.length !== 3) return false;
    const drawn = group.children.map((w) => w.visible && !!w.children[0].material.map);
    return drawn.every(Boolean) && drawn.length;
  }, { timeout: 15000, what: 'the three shadow shapes' });
  assert.equal(shadow, 3);

  // The photo, and the two steps to the wall.
  await guide.evaluate(() => document.getElementById('shotBtn').click());
  await until(guide, () => !document.getElementById('photoSheet').classList.contains('hidden'), { timeout: 20000, what: 'the photo' });
  await until(guide, () => !document.getElementById('photoShare').classList.contains('hidden'), { timeout: 10000, what: 'the share offer' });
  await guide.evaluate(() => document.getElementById('photoShare').click());
  const blocked = await guide.evaluate(() => document.getElementById('photoSend').disabled);
  assert.equal(blocked, true, 'nothing can be sent before consent is given');
  await guide.evaluate(() => {
    document.getElementById('photoAgree').click();
    document.getElementById('photoName').value = 'Asha';
    document.getElementById('photoSend').click();
  });
  await until(guide, () => !document.getElementById('photoShared').classList.contains('hidden'), { timeout: 30000, what: 'shared' });
  const said = await guide.evaluate(() => document.getElementById('photoSharedText').textContent);
  assert.match(said, /once the museum staff have seen it/);

  // The moderator's yes.
  await until(admin, () => document.querySelectorAll('.photo').length === 1, { timeout: 20000, what: 'the photo waiting' });
  await click(admin, 'Approve');
  await until(admin, () => document.querySelectorAll('.photo').length === 0, { what: 'it leaves the queue' });

  const wall = await browser.newPage();
  await wall.setViewport({ width: 1600, height: 900 });
  await wall.goto(site.url + 'photobooth/?emu=1&wall=1');
  await until(wall, () => document.querySelectorAll('.tile').length === 1 && document.querySelector('.hero-slide'),
    { timeout: 30000, what: 'the photo on the wall' });
  const cap = await wall.evaluate(() => document.querySelector('.tile .plaque').textContent);
  assert.match(cap, /^Asha · /);
  if (process.env.WALL_SHOT) { await sleep(2500); await wall.screenshot({ path: process.env.WALL_SHOT }); }
  await wall.close();
  await admin.close();
  await guide.close();
});

test('the floor plan and its pins reach the guide’s Map tab, with found ones marked', async () => {
  const page = await studio('owner@gmail.com', '#/map');
  await until(page, () => /Upload the gallery/.test(document.body.innerText), { what: 'the empty map' });
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('.map-edit .drop')]);
  await chooser.accept([floorPlan()]);
  await until(page, () => { const i = document.querySelector('.map-plan img'); return i && i.complete && i.naturalWidth > 0; },
    { timeout: 30000, what: 'the plan uploaded' });

  // Three pins: the first three exhibits, each auto-selected in turn.
  for (const [fx, fy] of [[0.2, 0.3], [0.3, 0.6], [0.7, 0.4]]) {
    const box = await page.evaluate(() => { const r = document.querySelector('.map-plan img').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const before = await page.evaluate(() => document.querySelectorAll('.map-plan .map-pin').length);
    await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
    await until(page, (n) => document.querySelectorAll('.map-plan .map-pin').length === n + 1, { arg: before, what: 'a pin dropped' });
  }
  // The queen too - she has been found on this phone already.
  await page.evaluate(() => Array.from(document.querySelectorAll('.map-row')).find((r) => /Queen of Kasyapa/.test(r.textContent)).click());
  const box = await page.evaluate(() => { const r = document.querySelector('.map-plan img').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(box.x + box.w * 0.8, box.y + box.h * 0.7);
  await until(page, () => document.querySelectorAll('.map-plan .map-pin').length === 4, { what: 'the queen pinned' });
  // A pin shows before the server has it; closing the page too soon loses it.
  for (let i = 0; i < 100 && (await pinnedOnServer()) < 4; i++) await sleep(200);
  assert.equal(await pinnedOnServer(), 4, 'all four pins saved');
  await shot(page, 'studio-map');
  await page.close();

  // A new release carries it.
  const pub = await studio('owner@gmail.com', '#/publish');
  await until(pub, () => /tracker matches/.test(document.body.innerText), { timeout: 30000, what: 'the checks' });
  await pub.evaluate(() => { document.querySelector('.card input[type=text]').value = 'The map'; });
  await click(pub, 'Build a release');
  await until(pub, () => document.querySelector('.qr img'), { timeout: 30000, what: 'the release' });
  await click(pub, 'Go live now', '.dialog-foot button');
  await until(pub, () => Array.from(document.querySelectorAll('.dialog-foot button')).some((b) => b.textContent === 'Go live'));
  await click(pub, 'Go live', '.dialog-foot button');
  await until(pub, () => /The map/.test((document.querySelector('.release.live') || {}).textContent || ''), { timeout: 20000, what: 'the map release live' });
  await pub.close();

  const guide = await viewer();
  await until(guide, () => !document.querySelector('[data-nav=map]').classList.contains('dimmed'), { what: 'the Map tab' });
  await guide.evaluate(() => document.querySelector('[data-nav=map]').click());
  await until(guide, () => { const i = document.getElementById('mapImage'); return i.complete && i.naturalWidth > 0; }, { what: 'the plan in the guide' });
  const pins = await guide.evaluate(() => Array.from(document.querySelectorAll('#mapPins .map-pin')).map((p) => ({ n: p.textContent, found: p.classList.contains('found') })));
  assert.equal(pins.length, 4);
  assert.deepEqual(pins.filter((p) => p.found).map((p) => p.n), ['5'], 'the queen (exhibit 5) is marked found');
  await guide.evaluate(() => Array.from(document.querySelectorAll('#mapPins .map-pin')).find((p) => p.textContent === '5').click());
  const card = await until(guide, () => !document.getElementById('mapCard').classList.contains('hidden') && document.getElementById('mapCardTitle').textContent);
  assert.match(card, /Queen of Kasyapa/);
  if (process.env.SHOTS) {
    await until(guide, () => document.getElementById('syncScreen').classList.contains('hidden'), { timeout: 20000 }).catch(() => {});
    await shot(guide, 'guide-map');
  }
  await guide.evaluate(() => document.getElementById('mapCardGo').click());
  await until(guide, () => document.getElementById('viewExhibit').classList.contains('on'), { what: 'her label page' });
  await guide.close();
});

test('a visitor leaves feedback, and it reaches the inbox', async () => {
  const guide = await viewer();
  await until(guide, () => !document.querySelector('[data-nav=feedback]').classList.contains('dimmed'), { what: 'feedback on' });
  await guide.evaluate(() => document.querySelector('[data-nav=feedback]').click());
  await until(guide, () => document.querySelectorAll('.fb-star').length === 5, { what: 'the stars' });
  await guide.evaluate(() => {
    document.querySelectorAll('.fb-star')[3].click();
    document.getElementById('fbMessage').value = 'The dancing queen was wonderful';
    document.getElementById('fbSend').click();
  });
  await until(guide, () => !document.getElementById('fbThanks').classList.contains('hidden'), { timeout: 20000, what: 'thanks' })
    .catch((err) => { console.log(guide.logs.slice(-30).join('\n')); throw err; });
  await guide.close();

  const inbox = await studio('frontdesk@gmail.com', '#/feedback');
  await until(inbox, () => /The dancing queen was wonderful/.test(document.body.innerText), { timeout: 20000, what: 'the message, read by the moderator' });
  const nav = await inbox.evaluate(() => Array.from(document.querySelectorAll('.nav-item')).map((n) => n.textContent.replace(/\d+$/, '').trim()));
  assert.ok(!nav.includes('Exhibits') && !nav.includes('People'), 'a moderator sees only the photobooth and the feedback: ' + nav.join(', '));
  await inbox.close();
});

test('the photo logos are changed in Settings and the guide prints the new ones', async () => {
  const page = await studio('owner@gmail.com', '#/settings');
  await until(page, () => document.querySelectorAll('.logo-row').length === 3, { timeout: 30000, what: 'the built-in logos' });
  assert.match(await page.evaluate(() => document.body.innerText), /Showing the logos built into the app/);
  await shot(page, 'studio-logos');
  const [chooser] = await Promise.all([page.waitForFileChooser(),
    page.evaluate(() => [...document.querySelector('.logo-row').querySelectorAll('button')].find((b) => b.textContent === 'Replace').click())]);
  await chooser.accept([ROOT + 'assets/icons/icon-512.png']);
  await until(page, () => /Live: visitors get it/.test(document.body.innerText), { timeout: 60000, what: 'the new logo live' });
  assert.match(await page.evaluate(() => document.body.innerText), /Use the built-in logos/);
  await page.close();

  const guide = await viewer();
  const logos = await guide.evaluate(() => window.ARContent.photoLogos(window.ARViewer.bundle()));
  assert.equal(logos.length, 3);
  assert.match(logos[0].src, /9199|firebasestorage/, 'the first logo now comes from Storage: ' + logos[0].src);
  assert.equal(logos[0].label, 'IBN', 'a replaced logo keeps its name');
  await guide.close();
});
