/**
 * Bake a realistic floor shadow for every exhibit figure, and ship it with it.
 *
 *   cd tools && npm install
 *   node bake-shadows.mjs                 # every exhibit with a figure
 *   node bake-shadows.mjs sigiriya-ex04   # just these
 *
 * For each exhibit in assets/content/content.json that has a 3D figure, this
 * renders the figure in headless Chrome (tools/bake-shadows.html), writes
 * `<figure>-shadow.png` beside the .glb, and sets the exhibit's model to use
 * it: one picture shadow, riding on the figure (shadowFollow) so it turns and
 * scales with it, at full strength. The guide already knows how to draw a
 * picture shadow (js/shadows.js), the offline download already fetches it, and
 * the Studio's Exhibits > "Figures from the repo" carries it into the cloud with
 * the figure - so baking is the whole of the job.
 *
 * Re-run it whenever a figure changes. Set CHROME to Chrome's path if it is not
 * in the usual place.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CONTENT = path.join(ROOT, 'assets', 'content', 'content.json');
const THREE_DIR = path.join(HERE, 'node_modules', 'three');
const CHROME = process.env.CHROME || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const SAMPLES = 16;   // poses averaged across the animation

const only = new Set(process.argv.slice(2));
const content = JSON.parse(fs.readFileSync(CONTENT, 'utf8'));
const jobs = content.exhibits.filter((ex) => ex.model && ex.model.src && (!only.size || only.has(ex.id)));
if (!jobs.length) { console.log('No exhibits with a figure to bake.'); process.exit(0); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = null;
  if (url === '/') file = path.join(HERE, 'bake-shadows.html');
  else if (url.startsWith('/three/')) file = path.join(THREE_DIR, url.slice(7));
  else if (url.startsWith('/site/')) file = path.join(ROOT, url.slice(6));
  // Nothing outside the repo is served, however the path is spelled.
  if (file) file = path.resolve(file);
  if (!file || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8233, '127.0.0.1', r));

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://127.0.0.1:8233/', { waitUntil: 'load' });
  await page.waitForFunction('window.ready === true');

  const baked = new Map();   // the same figure is shared by several exhibits: bake it once
  for (const ex of jobs) {
    const m = ex.model;
    const glb = m.src.replace(/^\.\//, '');
    const height = (m.heightMeters || 1) * (m.scale || 1);
    const key = glb + '@' + height;
    let result = baked.get(key);
    if (!result) {
      process.stdout.write(`${ex.id}: baking ${path.basename(glb)} at ${height} m … `);
      result = await page.evaluate((u, h, n) => window.bake(u, h, n), '/site/' + glb, height, SAMPLES);
      const png = glb.replace(/\.glb$/i, '') + '-shadow.png';
      fs.writeFileSync(path.join(ROOT, png), Buffer.from(result.png.split(',')[1], 'base64'));
      result.src = './' + png;
      baked.set(key, result);
      console.log(`${result.span.toFixed(2)} m square, ${result.frames} pose(s) → ${path.basename(png)}`);
    } else {
      console.log(`${ex.id}: same figure as before → ${path.basename(result.src)}`);
    }
    // One picture, centred under the base, riding on the figure.
    m.shadows = [{ s: 'image', src: result.src, n: path.basename(result.src), x: 0, z: 0,
                   w: +result.span.toFixed(3), d: +result.span.toFixed(3), r: 0, o: 1, c: '#000000' }];
    m.shadowFollow = true;
    m.shadowScale = m.scale || 1;
    m.shadowOpacity = 0.8;
  }
  fs.writeFileSync(CONTENT, JSON.stringify(content, null, 2) + '\n');
  console.log(`Updated ${path.relative(ROOT, CONTENT)} (${jobs.length} exhibit(s)).`);
} finally {
  await browser.close();
  server.close();
}
