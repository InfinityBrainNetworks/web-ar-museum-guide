/**
 * Selfie mode (a development feature: js/config.js, dev.selfie).
 *
 * Browser AR on Android owns the BACK camera for the whole session, so a
 * selfie cannot happen inside it. Instead this opens the FRONT camera on its
 * own and stands the current exhibit's figure in a small three.js scene of its
 * own, a step behind the visitor and to one side, turning its head to look at
 * the lens. One finger moves it, two fingers pinch it bigger or smaller and
 * twist it round. The shutter stacks the camera, the figure and the logo strip
 * into one picture (js/capture.js, compose) - mirrored, exactly as seen.
 *
 * Plain script, no modules. Uses A-Frame's copy of three.js and the glTF
 * loader A-Frame already ships, so nothing new is downloaded.
 *
 *   ARSelfie.open({ src, height, yaw, baked, title, log, onPhoto, onClose })
 *   ARSelfie.close()
 */
window.ARSelfie = (function () {
  'use strict';

  var T = null;            // THREE
  var log = null;
  var opts = null;
  var dom = null;          // { root, video, canvas, shutter, close, hint, title }
  var stream = null;
  var three = null;        // { renderer, scene, camera, clock }
  var fig = null;          // { group, model, mixer, rigs, size }
  var raf = 0;
  var place = { x: 0.32, y: 0, z: -3.0, k: 1, yaw: 0 };
  var touch = { pts: {}, n: 0, last: null, angle: 0, spread: 1, k: 1 };
  var loaders = {};

  function say(kind, msg) { if (log && log[kind]) log[kind]('selfie: ' + msg); }

  function build() {
    if (dom) return dom;
    var root = document.createElement('section');
    root.id = 'selfieScreen';
    root.className = 'selfie-screen hidden';
    root.setAttribute('aria-label', 'Selfie');
    root.innerHTML =
      '<video class="selfie-video" playsinline muted autoplay></video>' +
      '<canvas class="selfie-canvas"></canvas>' +
      '<button type="button" class="selfie-close" aria-label="Back to AR">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-close"></use></svg></button>' +
      '<div class="selfie-title"><span class="dot"></span><span class="t"></span></div>' +
      '<p class="selfie-hint">Drag to move · Pinch to resize · Twist to turn</p>' +
      '<button type="button" class="shutter selfie-shutter" aria-label="Take a selfie"><span class="shutter-ring"></span></button>';
    (document.getElementById('overlay') || document.body).appendChild(root);
    dom = {
      root: root,
      video: root.querySelector('video'),
      canvas: root.querySelector('canvas'),
      close: root.querySelector('.selfie-close'),
      shutter: root.querySelector('.selfie-shutter'),
      hint: root.querySelector('.selfie-hint'),
      title: root.querySelector('.selfie-title .t'),
    };
    dom.close.addEventListener('click', function () { close(); });
    dom.shutter.addEventListener('click', shoot);
    var c = dom.canvas;
    c.addEventListener('pointerdown', down, { passive: false });
    c.addEventListener('pointermove', move, { passive: false });
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    return dom;
  }

  // ------------------------------------------------------------------ open
  function open(o) {
    T = window.AFRAME && window.AFRAME.THREE;
    if (!T || !T.GLTFLoader) return Promise.reject(new Error('three.js or its glTF loader is not available'));
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('this browser cannot open the front camera'));
    }
    opts = o || {};
    log = opts.log || null;
    build();
    dom.title.textContent = opts.title || '';
    place = { x: 0.32, y: 0, z: -3.0, k: 1, yaw: 0 };

    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
    }).then(function (s) {
      stream = s;
      dom.video.srcObject = s;
      return dom.video.play().catch(function () { /* autoplay muted: fine */ });
    }).then(function () {
      dom.root.classList.remove('hidden');
      startThree();
      loadFigure(opts.src);
      say('ok', 'front camera on');
      clearTimeout(open._hint);
      dom.hint.classList.add('on');
      open._hint = setTimeout(function () { dom.hint.classList.remove('on'); }, 4500);
    });
  }

  function startThree() {
    var c = dom.canvas;
    var renderer = new T.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    if ('outputColorSpace' in renderer && T.SRGBColorSpace) renderer.outputColorSpace = T.SRGBColorSpace;
    var scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xfff4e8, 0x3a3029, 1.6));
    var sun = new T.DirectionalLight(0xffffff, 1.4);
    sun.position.set(1.2, 2.2, 1.5);
    scene.add(sun);
    // A front camera at face height: the visitor's eyes are the origin.
    var camera = new T.PerspectiveCamera(58, 1, 0.05, 50);
    three = { renderer: renderer, scene: scene, camera: camera, clock: new T.Clock() };
    resize();
    window.addEventListener('resize', resize);
    loop();
  }

  function resize() {
    if (!three) return;
    var w = window.innerWidth, h = window.innerHeight;
    three.renderer.setSize(w, h, false);
    three.camera.aspect = w / h;
    three.camera.updateProjectionMatrix();
  }

  function loadFigure(src) {
    if (!src) return;
    var loader = loaders.gltf || (loaders.gltf = new T.GLTFLoader());
    loader.load(src, function (gltf) {
      if (!three) return;
      var model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!model) return;
      // Its real height, base on the floor, centred, facing the lens.
      model.updateMatrixWorld(true);
      var box = new T.Box3().setFromObject(model);
      var size = box.getSize(new T.Vector3());
      var s = (opts.height || 1.6) / (size.y || 1);
      var holder = new T.Group();
      model.scale.setScalar(s);
      model.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
      holder.add(model);
      holder.rotation.y = (opts.yaw || 0) * Math.PI / 180;
      var group = new T.Group();
      group.add(holder);
      if (opts.baked !== false) unlit(model);
      three.scene.add(group);

      var mixer = null;
      if (gltf.animations && gltf.animations.length) {
        mixer = new T.AnimationMixer(model);
        gltf.animations.forEach(function (clip) { mixer.clipAction(clip).play(); });
      }
      fig = { group: group, model: model, mixer: mixer, rigs: rigsOf(model), size: size.y * s };
      say('ok', 'figure loaded (' + fig.rigs.length + ' head(s) watching the lens)');
    }, undefined, function (err) {
      say('error', 'figure failed to load: ' + (err && err.message ? err.message : err));
    });
  }

  /** Baked scans carry their own light: draw the texture as authored. */
  function unlit(model) {
    model.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      var swap = function (m) {
        var b = new T.MeshBasicMaterial({ map: m.map || null, color: m.map ? 0xffffff : (m.color || 0xffffff),
          transparent: !!m.transparent, opacity: m.opacity, alphaTest: m.alphaTest || 0, side: m.side });
        return b;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
  }

  function rigsOf(model) {
    var out = [];
    model.traverse(function (o) {
      if (!o.isBone) return;
      var n = (o.name || '').toLowerCase();
      if (/(^|[_:.])head(_\d+)?$/.test(n)) {
        var neck = null;
        for (var p = o.parent; p && !neck; p = p.parent) if (p.isBone && /neck/i.test(p.name || '')) neck = p;
        out.push({ head: o, neck: neck, rest: o.quaternion.clone(), neckRest: neck ? neck.quaternion.clone() : null, w: 0 });
      }
    });
    return out;
  }

  // ------------------------------------------------------------------ every frame
  var tmp = null;
  function temps() {
    return tmp || (tmp = { p: new T.Vector3(), d: new T.Vector3(), f: new T.Vector3(), r: new T.Vector3(),
      q: new T.Quaternion(), qy: new T.Quaternion(), qp: new T.Quaternion(), pw: new T.Quaternion(), bw: new T.Quaternion(),
      up: new T.Vector3(0, 1, 0) });
  }

  function turn(bone, q, share) {
    var t = temps();
    t.q.identity().slerp(q, share);
    bone.parent.updateMatrixWorld(true);
    bone.parent.getWorldQuaternion(t.pw);
    bone.getWorldQuaternion(t.bw);
    t.bw.premultiply(t.q);
    bone.quaternion.copy(t.pw.invert().multiply(t.bw));
  }

  /** The figure looks at the lens - at the visitor - after a moment. */
  function lookAtLens(dt) {
    if (!fig || !fig.rigs.length) return;
    var t = temps();
    var a = 1 - Math.exp(-dt / 0.6);
    fig.group.updateMatrixWorld(true);
    t.f.set(0, 0, 1).transformDirection(fig.group.children[0].matrixWorld);
    t.f.y = 0;
    if (t.f.lengthSq() < 1e-8) return;
    t.f.normalize();
    t.r.crossVectors(t.f, t.up).normalize();
    fig.rigs.forEach(function (r, i) {
      if (!fig.mixer) { r.head.quaternion.copy(r.rest); if (r.neck) r.neck.quaternion.copy(r.neckRest); }
      r.w += (1 - r.w) * a * (i ? 0.7 : 1);
      r.head.getWorldPosition(t.p);
      t.d.copy(t.p).negate();                      // towards the camera at the origin
      var flat = Math.hypot(t.d.x, t.d.z);
      if (flat < 1e-4) return;
      var yaw = Math.atan2(t.d.x, t.d.z) - Math.atan2(t.f.x, t.f.z);
      while (yaw > Math.PI) yaw -= 2 * Math.PI;
      while (yaw < -Math.PI) yaw += 2 * Math.PI;
      yaw = Math.max(-1.13, Math.min(1.13, yaw));
      var pitch = Math.max(-0.45, Math.min(0.38, Math.atan2(t.d.y, flat)));
      t.qy.setFromAxisAngle(t.up, yaw * r.w);
      t.qp.setFromAxisAngle(t.r, pitch * r.w);
      t.q.copy(t.qy).multiply(t.qp);
      if (r.neck) turn(r.neck, t.q, 0.4);
      turn(r.head, t.q, r.neck ? 0.6 : 1);
    });
  }

  function loop() {
    if (!three) return;
    raf = requestAnimationFrame(loop);
    var dt = Math.min(0.1, three.clock.getDelta());
    if (fig) {
      // Feet on a floor 1.45 m below the eyes, a few steps behind the visitor
      // and just off-centre, so she stands whole in a portrait frame beside them.
      fig.group.position.set(place.x, -1.45 + place.y, place.z);
      fig.group.scale.setScalar(place.k);
      fig.group.rotation.y = place.yaw;
      if (fig.mixer) fig.mixer.update(dt);
      try { lookAtLens(dt); } catch (e) { /* never break the preview */ }
    }
    three.renderer.render(three.scene, three.camera);
  }

  // ------------------------------------------------------------------ hands
  // The preview is mirrored, so a finger moving right moves the figure left in
  // the scene's own x - which is right on screen. Hence the minus.
  function metresPerPixel() {
    var h = window.innerHeight || 1;
    var depth = Math.abs(place.z);
    return 2 * depth * Math.tan((three ? three.camera.fov : 58) * Math.PI / 360) / h;
  }

  function down(e) {
    e.preventDefault();
    touch.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    touch.n = Object.keys(touch.pts).length;
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    dom.hint.classList.remove('on');
    if (touch.n === 2) {
      var g = two();
      touch.angle = g.angle; touch.spread = g.spread || 1; touch.k = place.k;
    }
    touch.last = touch.n === 1 ? { x: e.clientX, y: e.clientY } : null;
  }

  function two() {
    var ids = Object.keys(touch.pts), a = touch.pts[ids[0]], b = touch.pts[ids[1]];
    return { angle: Math.atan2(b.y - a.y, b.x - a.x), spread: Math.hypot(b.x - a.x, b.y - a.y) };
  }

  function move(e) {
    var p = touch.pts[e.pointerId];
    if (!p) return;
    e.preventDefault();
    p.x = e.clientX; p.y = e.clientY;
    if (touch.n === 1 && touch.last) {
      var m = metresPerPixel();
      place.x = Math.max(-2.5, Math.min(2.5, place.x - (e.clientX - touch.last.x) * m));
      place.y = Math.max(-0.8, Math.min(0.8, place.y - (e.clientY - touch.last.y) * m));
      touch.last = { x: e.clientX, y: e.clientY };
    } else if (touch.n === 2) {
      var g = two();
      var d = g.angle - touch.angle;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      place.yaw += d;                              // mirrored: the same sense as the fingers
      touch.angle = g.angle;
      place.k = Math.max(0.4, Math.min(2.2, touch.k * g.spread / touch.spread));
    }
  }

  function up(e) {
    delete touch.pts[e.pointerId];
    touch.n = Object.keys(touch.pts).length;
    touch.last = null;
  }

  // ------------------------------------------------------------------ the picture
  function shoot() {
    if (!window.ARCapture || !three) return;
    dom.shutter.disabled = true;
    dom.shutter.classList.add('busy');
    var v = dom.video;
    var c = dom.canvas;
    three.renderer.render(three.scene, three.camera);
    window.ARCapture.compose([
      v.videoWidth ? { source: v, width: v.videoWidth, height: v.videoHeight, mirror: true } : null,
      { source: c, width: c.width, height: c.height },
    ]).then(function (shot) {
      dom.shutter.disabled = false;
      dom.shutter.classList.remove('busy');
      say('ok', 'took a selfie ' + shot.width + 'x' + shot.height);
      if (opts.onPhoto) opts.onPhoto(shot);
    }, function (err) {
      dom.shutter.disabled = false;
      dom.shutter.classList.remove('busy');
      say('error', 'selfie failed: ' + (err && err.message ? err.message : err));
    });
  }

  // ------------------------------------------------------------------ close
  function close() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener('resize', resize);
    if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* gone */ } });
    stream = null;
    if (dom) { dom.video.srcObject = null; dom.root.classList.add('hidden'); }
    if (three) {
      try { three.renderer.dispose(); } catch (e) { /* fine */ }
      if (three.renderer.forceContextLoss) { try { three.renderer.forceContextLoss(); } catch (e) { /* fine */ } }
    }
    three = null;
    fig = null;
    touch = { pts: {}, n: 0, last: null, angle: 0, spread: 1, k: 1 };
    var done = opts && opts.onClose;
    opts = null;
    say('info', 'closed');
    if (done) done();
  }

  return {
    open: open,
    close: close,
    isOpen: function () { return !!three; },
    state: function () { return { open: !!three, figure: !!fig, heads: fig ? fig.rigs.length : 0, place: Object.assign({}, place) }; },
  };
})();
