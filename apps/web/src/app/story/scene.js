/* The scroll story. One number, p (0 to 5), decides everything on screen:
   whole numbers are the chapters. Scroll forward or back and the scene follows. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const FIRST = 4,
  LAST = 19,
  LOST = 10; // film pieces, two seconds each; piece 10 is the missing one
const ICE = "#a5ecf2",
  HOT = "#ff5486",
  ORANGE = "#ff5a1c",
  BG = "#05191d";
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
/* Value of a track of keyframes, one per chapter. */
const at = (track, p) => {
  const i = Math.min(track.length - 2, Math.floor(p)),
    t = ease(clamp(p - i));
  return Array.isArray(track[0]) ? track[0].map((_, k) => mix(track[i][k], track[i + 1][k], t)) : mix(track[i], track[i + 1], t);
};

/*            stream   pieces   missing  frozen   notes    rewind */
const HEAD = [4.0, 5.2, 7.0, 10, 10, 7.0];
const FAIL = [0, 0, 1, 1, 1, 1];
const NOTES = [0, 0, 0, 0, 1, 0.55];
const WIDE = {
  eye: [
    [-5.6, 3.0, 11.8],
    [5.8, 3.3, 5.6],
    [5.6, 2.5, 2.2],
    [-3.2, 1.3, 12.2],
    [-5.6, 2.1, 9.4],
    [4.6, 1.5, 1.7],
  ],
  look: [
    [-0.6, -0.05, 0],
    [0.6, 0.0, -5.6],
    [1.9, -0.15, -4.4],
    [-1.4, -0.15, 0],
    [-1.9, -0.2, 1.2],
    [2.0, 0.0, -4.4],
  ],
};
const TALL = {
  eye: [
    [-3.6, 2.6, 17.5],
    [7.0, 4.4, 9.6],
    [6.6, 3.6, 5.8],
    [-2.6, 2.0, 17.0],
    [-5.0, 3.0, 15.0],
    [6.0, 2.9, 5.6],
  ],
  look: [
    [-0.9, 2.1, 0],
    [1.4, 2.0, -5.6],
    [2.1, 1.5, -4.4],
    [-1.1, 1.9, 0],
    [-1.3, 1.5, 1.2],
    [2.1, 1.9, -4.4],
  ],
};

/** Lets the browser answer the visitor between two heavy steps. */
const breathe = () => new Promise((ok) => setTimeout(ok, 0));

/** Builds the scene and keeps it in step with the scroll position. Gives a function that stops it and frees its memory. */
export async function journey({ root, canvas, tags, onChange, onReady, still, signal }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  scene.fog = new THREE.Fog(BG, 13, 42);
  const pm = new THREE.PMREMGenerator(renderer);
  await breathe();
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  await breathe();
  scene.environmentIntensity = 0.45;
  const sun = new THREE.DirectionalLight("#ffe3cf", 2.6);
  sun.position.set(-5, 7, 8);
  scene.add(sun);
  const back = new THREE.PointLight(ICE, 60, 30);
  back.position.set(3, 4, -14);
  scene.add(back);

  const load = (u) =>
    new THREE.TextureLoader().loadAsync(u).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
  const [pieces, film] = await Promise.all([load("/story/pieces.webp"), load(innerWidth < 700 ? "/story/film-small.webp" : "/story/film.webp")]);

  /* world holds everything that the floor reflects */
  const world = new THREE.Group(),
    glass = new THREE.Group();
  scene.add(world, glass);
  glass.scale.y = -1;
  const FLOOR = -1.32;
  glass.position.y = FLOOR * 2;

  const W = 2.6,
    H = (W * 9) / 16,
    r = 0.12;
  const card = (w, h, rad) => {
    const s = new THREE.Shape(),
      x = -w / 2,
      y = -h / 2;
    s.moveTo(x + rad, y);
    s.lineTo(x + w - rad, y);
    s.absarc(x + w - rad, y + rad, rad, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - rad);
    s.absarc(x + w - rad, y + h - rad, rad, 0, Math.PI / 2);
    s.lineTo(x + rad, y + h);
    s.absarc(x + rad, y + h - rad, rad, Math.PI / 2, Math.PI);
    s.lineTo(x, y + rad);
    s.absarc(x + rad, y + rad, rad, Math.PI, Math.PI * 1.5);
    return s;
  };
  const face = (w, h, rad, cols, rows, n) => {
    const g = new THREE.ShapeGeometry(card(w, h, rad), 8),
      P = g.attributes.position,
      U = g.attributes.uv;
    for (let i = 0; i < P.count; i++)
      U.setXY(
        i,
        ((n % cols) + clamp(P.getX(i) / w + 0.5, 0.004, 0.996)) / cols,
        1 - (Math.floor(n / cols) + 1 - clamp(P.getY(i) / h + 0.5, 0.004, 0.996)) / rows,
      );
    return g;
  };
  const edge = new THREE.BufferGeometry().setFromPoints(card(W, H, r).getPoints(8));
  const body = new RoundedBoxGeometry(W, H, 0.16, 3, 0.07);

  const slabs = [];
  for (let n = FIRST; n <= LAST; n++) {
    const s = { n, parts: [] },
      faceG = face(W, H, r, 4, 4, n - FIRST);
    for (const [parent, k] of [
      [world, 1],
      [glass, 0.16],
    ]) {
      const g = new THREE.Group();
      const solid = new THREE.MeshStandardMaterial({ color: "#11444c", metalness: 0.55, roughness: 0.22, transparent: true });
      const pic = new THREE.MeshBasicMaterial({ map: pieces, transparent: true, toneMapped: false, side: THREE.DoubleSide });
      const rim = new THREE.LineBasicMaterial({ color: ICE, transparent: true, toneMapped: false });
      const a = new THREE.Mesh(body, solid),
        b = new THREE.Mesh(faceG, pic),
        c = new THREE.LineLoop(edge, rim);
      if (k < 1) solid.side = THREE.BackSide;
      a.position.z = -0.1;
      b.position.z = 0.005;
      c.position.z = 0.02;
      g.add(a, b, c);
      parent.add(g);
      s.parts.push({ g, solid, pic, rim, k });
      if (n === LOST) {
        const ring = new THREE.LineLoop(edge, rim);
        ring.scale.setScalar(1.05);
        ring.position.z = -0.12;
        g.add(ring);
        s.ring ??= ring;
      }
    }
    slabs.push(s);
  }

  /* the viewer's screen */
  const SW = 4.5,
    SH = (SW * 9) / 16,
    tv = new THREE.Group(),
    frames = [];
  const shell = new THREE.Mesh(
    new RoundedBoxGeometry(SW + 0.18, SH + 0.18, 0.16, 4, 0.08),
    new THREE.MeshStandardMaterial({ color: "#0b2126", metalness: 0.8, roughness: 0.25 }),
  );
  shell.position.z = -0.1;
  tv.add(shell);
  for (let i = 0; i < 25; i++) frames.push(face(SW, SH, 0.07, 5, 5, i));
  const shown = new THREE.MeshBasicMaterial({ map: film, toneMapped: false, color: "#fff" }),
    pane = new THREE.Mesh(frames[0], shown);
  pane.position.z = 0.005;
  tv.add(pane);
  const spinner = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.035, 10, 48, Math.PI * 1.5),
    new THREE.MeshBasicMaterial({ color: "#fff", toneMapped: false, transparent: true }),
  );
  spinner.position.z = 0.05;
  tv.add(spinner);
  tv.position.set(-1.0, 0.18, 1.5);
  world.add(tv);
  const tvGlass = new THREE.Mesh(
    frames[0],
    new THREE.MeshBasicMaterial({ map: film, toneMapped: false, transparent: true, opacity: 0.13, side: THREE.DoubleSide }),
  );
  tvGlass.position.copy(tv.position);
  glass.add(tvGlass);

  /* the recorder: a flight recorder is orange, so that people can find it */
  const rec = new THREE.Group(),
    paint = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.42, metalness: 0.12, emissive: ORANGE, emissiveIntensity: 0.16 }),
    dark = new THREE.MeshStandardMaterial({ color: "#1b2527", metalness: 0.7, roughness: 0.35 });
  const add = (geo, mat, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    rec.add(m);
    return m;
  };
  add(new RoundedBoxGeometry(1.9, 0.62, 0.95, 4, 0.07), paint, 0, 0, 0);
  add(new THREE.CylinderGeometry(0.4, 0.4, 1.16, 40), paint, -0.3, 0.62, 0, 0, Math.PI / 2);
  for (const x of [-0.88, 0.28]) add(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 40), paint, x, 0.62, 0, 0, Math.PI / 2);
  const white = new THREE.MeshStandardMaterial({ color: "#fff4ea", roughness: 0.5 });
  for (const x of [-0.62, 0.02]) add(new THREE.CylinderGeometry(0.406, 0.406, 0.12, 40, 1, true), white, x, 0.62, 0, 0, Math.PI / 2);
  add(new RoundedBoxGeometry(0.46, 0.36, 0.7, 3, 0.05), dark, 0.68, 0.48, 0);
  for (const x of [-0.86, 0.86])
    for (const y of [-0.22, 0.22]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), dark, x, y, 0.485, Math.PI / 2);
  const lamp = add(
    new THREE.SphereGeometry(0.05, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#fff", toneMapped: false }),
    0.68,
    0.7,
    0.2,
  );
  const c2 = Object.assign(document.createElement("canvas"), { width: 1024, height: 256 }),
    x2 = c2.getContext("2d");
  const font = getComputedStyle(document.body).fontFamily;
  await document.fonts.load(`800 92px ${font}`).catch(() => {});
  x2.fillStyle = "#fff4ea";
  x2.font = `800 92px ${font}`;
  x2.textAlign = "center";
  x2.fillText("PLAYBACK", 512, 108);
  x2.fillText("BLACK BOX", 512, 212);
  const label = new THREE.CanvasTexture(c2);
  label.colorSpace = THREE.SRGBColorSpace;
  label.anisotropy = 4;
  add(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: label, transparent: true, toneMapped: false }), 0, 0, 0.481);
  rec.position.set(-3.5, FLOOR + 0.32, 2.75);
  rec.rotation.y = 0.42;
  world.add(rec);

  /* where the pieces come from */
  const srv = new THREE.Group();
  srv.position.set(13.5, 0, -27);
  srv.rotation.y = -0.35;
  world.add(srv);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      new RoundedBoxGeometry(2.1, 5.4 - i * 0.7, 2, 3, 0.1),
      new THREE.MeshStandardMaterial({
        color: "#1d5963",
        metalness: 0.4,
        roughness: 0.4,
        emissive: "#0f4650",
        emissiveIntensity: 0.55,
        fog: false,
      }),
    );
    m.position.set(i * 2.35 - 2.3, FLOOR + 2.7 - i * 0.35, -i * 0.6);
    srv.add(m);
    for (let k = 0; k < 8 - i; k++) {
      const l = new THREE.Mesh(
        new THREE.PlaneGeometry(1.4, 0.05),
        new THREE.MeshBasicMaterial({
          color: ICE,
          toneMapped: false,
          transparent: true,
          fog: false,
          opacity: 0.5 + ((k * 7 + i * 3) % 5) / 8,
        }),
      );
      l.position.set(i * 2.35 - 2.3, FLOOR + 0.6 + k * 0.56, 1.02 - i * 0.6);
      srv.add(l);
    }
  }

  /* Position of a piece that is d pieces behind the one on screen. */
  const road = new THREE.CatmullRomCurve3(
    [
      [-1.0, 0.1, 0.1],
      [0.3, 0.05, -1.3],
      [2.0, 0, -3.6],
      [4.2, 0, -8.4],
      [7.4, 0, -15],
      [12.6, 0, -26],
    ].map((a) => new THREE.Vector3(...a)),
  );
  const LEN = road.getLength(),
    u = (d) => clamp((d <= 4.4 ? d * 1.62 : 4.4 * 1.62 + (d - 4.4) * 2.5) / LEN);
  for (const off of [-1.45, 1.45]) {
    const pts = road.getSpacedPoints(90).map((q, i) => {
      const t = road.getTangentAt(i / 90);
      return new THREE.Vector3(q.x - t.z * off, FLOOR + 0.01, q.z + t.x * off);
    });
    world.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: ICE, transparent: true, opacity: 0.42 }),
      ),
    );
  }

  /* notes: beads that run from each piece to the recorder */
  const PER = 16,
    SRC = 7,
    beads = new Float32Array(PER * SRC * 3),
    bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.BufferAttribute(beads, 3));
  const dot = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }),
    dx = dot.getContext("2d"),
    gr = dx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, "#fff");
  gr.addColorStop(0.35, "#ffffffcc");
  gr.addColorStop(1, "#fff0");
  dx.fillStyle = gr;
  dx.fillRect(0, 0, 64, 64);
  const dotT = new THREE.CanvasTexture(dot),
    beadM = new THREE.PointsMaterial({ color: "#ff8a50", size: 0.19, map: dotT, transparent: true, depthWrite: false, toneMapped: false }),
    beadP = new THREE.Points(bg, beadM);
  beadP.frustumCulled = false;
  scene.add(beadP);
  const dust = new Float32Array(360 * 3);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 360; i++) dust.set([mix(-13, 20, rnd()), mix(FLOOR, 8, rnd()), mix(-34, 6, rnd())], i * 3);
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(dust, 3));
  scene.add(
    new THREE.Points(
      dg,
      new THREE.PointsMaterial({ color: ICE, size: 0.06, map: dotT, transparent: true, opacity: 0.55, depthWrite: false }),
    ),
  );

  const v = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  let tall = false,
    w = 0,
    h = 0,
    state = { p: 0, freeze: 0 };

  function place(p, time) {
    /* The opening drifts by itself, and hands over to the scroll without a jump. */
    const drift = still ? 0 : clamp(1 - p) * 0.55 * (0.5 - 0.5 * Math.cos(time / 5200));
    const head = at(HEAD, p) + drift,
      fail = at(FAIL, p),
      notes = at(NOTES, p),
      freeze = clamp((head - 9.9) * 10);
    for (const s of slabs) {
      const d = s.n - head,
        lost = s.n === LOST,
        t = u(Math.max(0, d)),
        arriving = clamp((LAST + 0.4 - s.n) / 2);
      road.getPointAt(t, v);
      const tan = road.getTangentAt(t);
      const seen = clamp(d * 3 + 0.9) * (lost ? 1 : s.n > LOST ? mix(1, 0.5, fail) : 1) * mix(0.35, 1, arriving);
      for (const q of s.parts) {
        q.g.visible = seen > 0.01 && !(lost && freeze > 0.5);
        q.g.position.copy(v);
        q.g.rotation.y = Math.atan2(-tan.x, -tan.z) * 0.42 - 0.1;
        q.g.position.y += still ? 0 : Math.sin(time / 1500 + s.n * 0.8) * 0.025 * (1 - freeze);
        const solid = lost ? 1 - fail : 1;
        q.pic.opacity = seen * solid * (q.k < 1 ? q.k : 1);
        q.solid.opacity = seen * solid * (q.k < 1 ? q.k * 0.5 : 0.92);
        q.rim.opacity = seen * (q.k < 1 ? q.k * 1.6 : lost ? 1 : 0.75);
        q.rim.color.set(ICE);
        if (lost) q.rim.color.lerp(new THREE.Color(HOT), fail);
      }
      if (s.ring) s.ring.visible = fail > 0.5;
      s.at = v.clone();
      s.seen = seen;
    }
    const f = frames[clamp(Math.floor((head - FIRST) * 4), 0, 24)];
    if (pane.geometry !== f) pane.geometry = tvGlass.geometry = f;
    shown.color.setScalar(mix(1, 0.36, freeze));
    spinner.material.opacity = freeze;
    spinner.visible = freeze > 0.02;
    spinner.rotation.z = still ? 0 : -time / 300;
    beadM.opacity = notes;
    beadP.visible = notes > 0.02;
    if (beadP.visible) {
      const src = slabs.filter((s) => s.n >= LOST - 6 && s.n <= LOST);
      for (let i = 0; i < SRC; i++) {
        const s = src[i],
          past = Math.max(0, head - s.n);
        a.copy(s.at);
        if (past) a.copy(tv.position).add(v.set((i / SRC - 0.5) * 4, 1.2 - (i % 3) * 0.7, 0.2));
        c.copy(rec.position).add(v.set(-0.2, 0.7, 0));
        b.lerpVectors(a, c, 0.5);
        b.y += 1.7 + (i % 3) * 0.45;
        b.z += 1.2;
        for (let k = 0; k < PER; k++) {
          const t = (k / PER + (still ? 0 : time / 4200) + i * 0.13) % 1,
            m = 1 - t;
          beads.set(
            [
              m * m * a.x + 2 * m * t * b.x + t * t * c.x,
              m * m * a.y + 2 * m * t * b.y + t * t * c.y,
              m * m * a.z + 2 * m * t * b.z + t * t * c.z,
            ],
            (i * PER + k) * 3,
          );
        }
      }
      bg.attributes.position.needsUpdate = true;
    }
    lamp.material.color.set(freeze > 0.5 && Math.sin(time / 260) > 0 ? HOT : "#fff");

    const path = tall ? TALL : WIDE,
      e = at(path.eye, p),
      l = at(path.look, p);
    mouse.sx += (mouse.x - mouse.sx) * 0.06;
    mouse.sy += (mouse.y - mouse.sy) * 0.06;
    cam.position.set(e[0] + mouse.sx * 0.35, e[1] - mouse.sy * 0.2, e[2]);
    cam.lookAt(...l);
    cam.updateMatrixWorld();

    /* words pinned to things in the scene */
    const pin = (el, pos, on) => {
      v.copy(pos).project(cam);
      const x = ((v.x + 1) / 2) * w,
        y = ((1 - v.y) / 2) * h,
        ok = on && v.z < 1 && x > (tall ? 100 : Math.max(w * 0.4, 600)) && x < w - 100 && y > (tall ? h * 0.42 : 90) && y < h - 110;
      el.style.opacity = ok ? 1 : 0;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    };
    const up = (o, y) => a.copy(o).setY(o.y + y);
    const lost = slabs[LOST - FIRST],
      next = slabs[LOST - FIRST - 3];
    pin(tags.piece, up(next.at, 0.95), Math.abs(p - 1) < 0.45);
    pin(tags.lost, up(lost.at, 0.95), (p > 1.55 && p < 2.5) || (p > 4.6 && !tall));
    pin(tags.box, up(rec.position, 1.35), p > 3.5 && p < 4.5);
    pin(tags.server, up(srv.position, 4.6), p > 0.6 && p < 1.5);
    const end = fail > 0.4 ? LOST : Math.min(LOST, head + 4);
    state = { p, seconds: head * 2, saved: Math.max(0, (end - head) * 2), freeze };
    onChange(state);
  }
  function size() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    tall = w / h < 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    rec.position.set(...(tall ? [-2.3, FLOOR + 0.32, 3.7] : [-3.5, FLOOR + 0.32, 2.75]));
    if (tall) cam.clearViewOffset();
    else cam.setViewOffset(w, h, -w * (w / h > 1.35 ? 0.2 : 0.22), 0, w, h);
    cam.aspect = w / h;
    cam.fov = tall ? 44 : w / h < 1.35 ? 46 : 38;
    cam.updateProjectionMatrix();
  }
  const stops = [...root.querySelectorAll("[data-stop]")];
  /* Each chapter is reached when its text block is centred. */
  const target = () => {
    const mid = innerHeight / 2,
      y = stops.map((s) => {
        const q = s.getBoundingClientRect();
        return q.top + q.height / 2 - mid;
      });
    let i = y.findLastIndex((k) => k <= 0);
    if (i < 0) return 0;
    if (i >= y.length - 1) return y.length - 1;
    const t = -y[i] / (y[i + 1] - y[i]);
    return i + clamp((t - 0.16) / 0.68);
  };
  let p = target(),
    raf = 0,
    visible = true,
    drawn = 0,
    busy = performance.now();
  /* Draw only while something moves: 20 seconds after the last scroll, the scene rests. */
  function loop(time) {
    raf = 0;
    const to = target(),
      gap = to - p;
    // By time, not by frame. Otherwise a phone that draws slowly would also move slowly.
    const frames = clamp((time - drawn) / 16.7, 1, 15);
    drawn = time;
    p = still || Math.abs(gap) < 0.0005 ? to : p + gap * (1 - 0.89 ** frames);
    if (Math.abs(gap) > 0.0005) busy = time;
    place(p, time);
    renderer.render(scene, cam);
    if (visible && !document.hidden && (still ? Math.abs(gap) > 0.0005 : time - busy < 20000)) wake();
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(loop);
  };
  const poke = () => {
    busy = performance.now();
    if (visible) wake();
  };
  addEventListener("scroll", poke, { passive: true, signal });
  document.addEventListener("visibilitychange", poke, { signal });
  if (!still && matchMedia("(hover:hover)").matches)
    addEventListener(
      "pointermove",
      (e) => {
        mouse.x = (e.clientX / innerWidth) * 2 - 1;
        mouse.y = (e.clientY / innerHeight) * 2 - 1;
        poke();
      },
      { passive: true, signal },
    );
  const seen = new IntersectionObserver(([x]) => {
    visible = x.isIntersecting;
    if (visible) poke();
  });
  seen.observe(root);
  const fit = new ResizeObserver(() => {
    size();
    poke();
  });
  fit.observe(canvas);
  // The graphics card may take the scene away. The still picture is behind it.
  canvas.addEventListener("webglcontextlost", () => onReady(false), { signal });
  size();
  place(p, 0);
  // Preparing the materials is the slowest part, and the graphics card can do it on the side.
  await renderer.compileAsync(scene, cam);
  for (const picture of [pieces, film]) {
    await breathe();
    renderer.initTexture(picture);
  }
  const stop = () => {
    visible = false;
    cancelAnimationFrame(raf);
    seen.disconnect();
    fit.disconnect();
    scene.traverse((thing) => {
      thing.geometry?.dispose();
      thing.material?.map?.dispose();
      thing.material?.dispose();
    });
    scene.environment.dispose();
    renderer.dispose();
  };
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  renderer.render(scene, cam);
  onReady(true);
  wake();
}
