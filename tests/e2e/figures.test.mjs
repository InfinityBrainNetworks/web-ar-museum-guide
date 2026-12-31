/**
 * Every figure, at the size it is really DRAWN.
 *
 *   cd tests/e2e && node --test figures.test.mjs
 *
 * The other tests ask the viewer how tall a figure is, and the viewer answers
 * with its own measurement - so when that measurement was wrong, two dancers
 * stood over 100 m tall and every test still passed. This one fits each figure
 * with the app's code (js/placement.js) and then measures it independently,
 * with three.js's own skinning, in both versions of three.js the project runs:
 * A-Frame's in the guide, and the newer one in the Studio.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT, serve, launch } from './lib.mjs';

const { exhibits, hiddenExhibits = [] } = JSON.parse(fs.readFileSync(ROOT + 'assets/content/content.json', 'utf8'));
const figures = exhibits.concat(hiddenExhibits).filter((ex) => ex.model && ex.model.src);
const from = (file, re) => re.exec(fs.readFileSync(ROOT + file, 'utf8'))[0];
const AFRAME = from('index.html', /https:[^"]+aframe-master[^"]+/);
const MAP = from('studio/index.html', /\{\s*"imports"[\s\S]*?\}\s*\}/);

const PAGES = {
  guide: `<script src="${AFRAME}"></script><script src="/js/placement.js"></script>
    <script>window.T = AFRAME.THREE; window.Loader = T.GLTFLoader; window.ready = true;</script>`,
  studio: `<script type="importmap">${MAP}</script><script src="/js/placement.js"></script>
    <script type="module">import * as T from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    window.T = T; window.Loader = GLTFLoader; window.ready = true;</script>`,
};

let site, browser;
before(async () => { site = await serve(8126); browser = await launch(); });
after(async () => { await browser.close(); await site.close(); });

for (const [app, html] of Object.entries(PAGES)) {
  test(`every figure is drawn at its real height, feet on the floor (${app})`, async () => {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', (req) => (req.url().endsWith('/figures-test')
      ? req.respond({ status: 200, contentType: 'text/html', body: html }) : req.continue()));
    await page.goto(site.url + 'figures-test');
    await page.waitForFunction('window.ready === true');

    const wrong = [];
    for (const ex of figures) {
      const want = ex.model.heightMeters;
      const got = await page.evaluate(async (src, height) => {
        const gltf = await new Loader().loadAsync(src);
        const root = gltf.scene;
        const parent = new T.Group();
        parent.add(root);
        ARPlacement.fit(T, root, height, null, null);
        const drawn = () => {
          parent.updateMatrixWorld(true);
          const b = new T.Box3().setFromObject(parent, true);   // vertex by vertex, posed
          return { height: b.max.y - b.min.y, floor: b.min.y, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 };
        };
        const standing = drawn();
        const mixer = new T.AnimationMixer(root);
        const length = Math.max(0, ...gltf.animations.map((c) => c.duration));
        gltf.animations.forEach((c) => mixer.clipAction(c).play());
        const moving = [0.1, 0.35, 0.6, 0.85].map((f) => { mixer.setTime(length * f); return drawn(); });
        return { standing, moving };
      }, '/' + ex.model.src.replace(/^\.\//, ''), want);
      const s = got.standing;
      if (Math.abs(s.height - want) > 0.03 || Math.abs(s.floor) > 0.01 || Math.abs(s.x) > 0.01 || Math.abs(s.z) > 0.01) {
        wrong.push(`${ex.id}: ${s.height.toFixed(2)} m for ${want} m, lowest point ${s.floor.toFixed(3)} m`);
      }
      // Knees bend and arms rise in a clip, but nobody grows or sinks.
      got.moving.forEach((m) => {
        if (Math.abs(m.height / want - 1) > 0.15 || Math.abs(m.floor) > 0.03) {
          wrong.push(`${ex.id} while moving: ${m.height.toFixed(2)} m, lowest point ${m.floor.toFixed(3)} m`);
        }
      });
    }
    assert.deepEqual(wrong, []);
    await page.close();
  });
}
