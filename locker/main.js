// Mystery lockers: a capsule machine sells you a random key, the key's number
// is your locker, and the Chosen box inside it goes on to the app's own
// opening and reveal. One continuous 3D scene.
//
// Every locker's prize is drawn when the page loads, before any key is; the
// key only decides which locker you get.
//
// A demo page: nothing is charged and nothing is saved.
//   ?key=87   always hands out that key

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PRIZE_POOL } from "../js/prizeDataCollectibles.js";
import { RARITY_META } from "../js/rarity.js";
import { playRevealFX } from "../js/reveal.js";
import { sfx } from "./sfx.js";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---- What's for sale --------------------------------------------------------

const PRICE = 180; // the Collectibles crate
const CASH_OUT = 0.8; // as js/player.js
const COLS = 30, ROWS = 5, COUNT = COLS * ROWS;
const ROW_COLORS = ["#dc2418", "#f2601a", "#dc2418", "#f79a14", "#f9c81a"];

// The crate holds back its three dearest pieces, as the app does.
const held = new Set([...PRIZE_POOL].sort((a, b) => b.price - a.price).slice(0, 3));
const pool = PRIZE_POOL.filter((p) => !held.has(p));
const totalWeight = pool.reduce((s, p) => s + p.weight, 0);
function drawPrize() {
  let r = Math.random() * totalWeight;
  for (const p of pool) if ((r -= p.weight) < 0) return p;
  return pool[pool.length - 1];
}
// A few were emptied before you got here.
const TAKEN = new Set([4, 13, 22, 38, 41, 57, 63, 76, 85, 94, 108, 119, 127, 142]);
const lockers = Array.from({ length: COUNT }, (_, i) => ({
  n: i + 1, col: Math.floor(i / ROWS), row: i % ROWS, taken: TAKEN.has(i + 1), prize: drawPrize(),
}));

// ---- Stage --------------------------------------------------------------------

const canvas = $("#stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#efe9e1");
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const FOV = 35;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 80);
scene.add(camera);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-5, 9, 14);
scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xd8c8bc, 0.7));

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, envMapIntensity: 0.45, ...o });
const metal = (color, o = {}) => std(color, { metalness: 1, roughness: 0.24, envMapIntensity: 1.5, ...o });

function drawn(w, h, paint, { srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function roundRect(shape, x, y, w, h, r) {
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}
const anton = (px) => `400 ${px}px Anton, Impact, sans-serif`;
function image(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const blob = drawn(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(30,14,10,.75)"); g.addColorStop(1, "rgba(30,14,10,0)");
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
});

// ---- The locker wall ------------------------------------------------------------
// Front face on z = 0, numbered down each column like the real ones.

const CW = 1, CH = 0.82, DEPTH = 0.75;
const DW = 0.94, DH = 0.76; // door
const WIN = { x: 0.055, y: -0.325, w: 0.66, h: 0.65, r: 0.07 }; // its window, in door space
const LOCK = { x: 0.835, slot: -0.09, coin: 0.09 };
const BASE = 0.6, TOP = BASE + ROWS * CH, HEAD = 0.95;
const WALL_W = COLS * CW;
const cellX = (l) => -WALL_W / 2 + l.col * CW; // left edge
const cellY = (l) => TOP - (l.row + 0.5) * CH; // centre
const BOX_X = WIN.x + WIN.w / 2 + 0.01;
const BOX_W = 0.5;

const wall = new THREE.Group();
scene.add(wall);

const M = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0), C = new THREE.Color();
function instanced(geo, mat, place) {
  const m = new THREE.InstancedMesh(geo, mat, COUNT);
  lockers.forEach((l, i) => m.setMatrixAt(i, place(l)));
  m.frustumCulled = false;
  wall.add(m);
  return m;
}
const atDoor = (l) => new THREE.Matrix4().makeTranslation(cellX(l) + 0.03, cellY(l), 0);

let doorGeo, doorMats, glassGeo, glassMat, lockGeo, slotGeo, lockMat, slotMat, plateMat;
const parts = {};

function buildWall(logo) {
  // Cabinet: white grid, seen between the doors.
  const grid = [];
  for (let c = 0; c <= COLS; c++) grid.push(box(0.05, ROWS * CH, DEPTH, -WALL_W / 2 + c * CW, BASE + (ROWS * CH) / 2, -DEPTH / 2 - 0.01));
  for (let r = 0; r <= ROWS; r++) grid.push(box(WALL_W, 0.05, DEPTH, 0, BASE + r * CH, -DEPTH / 2 - 0.01));
  wall.add(new THREE.Mesh(mergeGeometries(grid), std("#f4f1ec")));

  // Lit insides: bright at the top, cooler toward the floor and the back.
  const cav = [];
  const face = (w, h, rx, ry, x, y, z, a, b) => {
    const g = new THREE.PlaneGeometry(w, h).rotateX(rx).rotateY(ry).translate(x, y, z);
    const p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { C.set(b).lerp(new THREE.Color(a), clamp(p.getY(i) / CH + 0.5)); col.push(C.r, C.g, C.b); }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    cav.push(g);
  };
  const w = CW - 0.066, h = CH - 0.066, H = Math.PI / 2;
  face(w, h, 0, 0, 0, 0, -DEPTH, "#e9f4ff", "#b9d2ea");
  face(DEPTH, h, 0, H, -w / 2, 0, -DEPTH / 2, "#dcebfa", "#a5c1dd");
  face(DEPTH, h, 0, -H, w / 2, 0, -DEPTH / 2, "#dcebfa", "#a5c1dd");
  face(w, DEPTH, H, 0, 0, h / 2, -DEPTH / 2, "#ffffff", "#ffffff");
  face(w, DEPTH, -H, 0, 0, -h / 2, -DEPTH / 2, "#f2f7fc", "#f2f7fc");
  const center = (l) => new THREE.Matrix4().makeTranslation(cellX(l) + CW / 2, cellY(l), 0);
  parts.cavity = instanced(mergeGeometries(cav), new THREE.MeshBasicMaterial({ vertexColors: true }), center);

  // Doors: a printed frame round a window. Drawn in greys, tinted per row.
  const shape = roundRect(new THREE.Shape(), 0, -DH / 2, DW, DH, 0.03);
  shape.holes.push(roundRect(new THREE.Path(), WIN.x, WIN.y, WIN.w, WIN.h, WIN.r));
  doorGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false, curveSegments: 5 });
  const PX = 640;
  const print = drawn(PX * DW, PX * DH, (c, cw, ch) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, cw, ch);
    // Halftone, thickening toward the lock's bottom corner.
    for (let y = 0; y < ch; y += 15) for (let x = (y / 15) % 2 ? 7 : 0; x < cw; x += 15) {
      const k = clamp((x / cw) * 0.75 + (y / ch) * 0.7 - 0.5);
      if (k <= 0) continue;
      c.fillStyle = "rgba(120,20,0,.34)"; c.beginPath(); c.arc(x, y, k * 7.6, 0, 7); c.fill();
    }
    c.strokeStyle = "#160b0a"; c.lineWidth = 13;
    c.beginPath(); c.roundRect(3, 3, cw - 6, ch - 6, 16); c.stroke();
    c.beginPath(); c.roundRect(WIN.x * PX - 4, (DH / 2 - WIN.y - WIN.h) * PX - 4, WIN.w * PX + 8, WIN.h * PX + 8, WIN.r * PX); c.stroke();
  });
  print.wrapS = print.wrapT = THREE.RepeatWrapping;
  print.repeat.set(1 / DW, 1 / DH); print.offset.set(0, 0.5);
  doorMats = [std("#fff", { map: print, roughness: 0.6, envMapIntensity: 0.2 }), std("#8a8a8a")];
  parts.door = instanced(doorGeo, doorMats, atDoor);
  lockers.forEach((l, i) => parts.door.setColorAt(i, C.set(ROW_COLORS[l.row])));

  glassGeo = new THREE.PlaneGeometry(WIN.w, WIN.h).translate(WIN.x + WIN.w / 2, 0, 0.012);
  glassMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    map: drawn(256, 256, (c) => {
      c.fillStyle = "rgba(190,220,250,.04)"; c.fillRect(0, 0, 256, 256);
      c.transform(1, 0, -0.55, 1, 0, 0);
      c.fillStyle = "rgba(255,255,255,.2)"; c.fillRect(150, 0, 46, 256); c.fillRect(210, 0, 13, 256);
    }),
  });

  lockGeo = mergeGeometries([LOCK.slot, LOCK.coin].flatMap((y) => [
    new THREE.CylinderGeometry(0.052, 0.056, 0.03, 24).rotateX(H).translate(LOCK.x, y, 0.045),
    new THREE.TorusGeometry(0.05, 0.007, 8, 24).translate(LOCK.x, y, 0.062),
  ]));
  slotGeo = mergeGeometries([box(0.013, 0.05, 0.004, LOCK.x, LOCK.slot, 0.062), box(0.03, 0.03, 0.004, LOCK.x, LOCK.coin, 0.062)]);
  lockMat = metal("#cfd3d8"); slotMat = std("#101014");
  parts.lock = instanced(lockGeo, lockMat, atDoor);
  parts.slot = instanced(slotGeo, slotMat, atDoor);

  // Number plates, from one sheet.
  const GX = 15, GY = COUNT / GX;
  plateMat = new THREE.MeshBasicMaterial({
    map: drawn(GX * 128, GY * 88, (c) => {
      c.fillStyle = "#14121a"; c.fillRect(0, 0, GX * 128, GY * 88);
      c.fillStyle = "#fff"; c.font = anton(62); c.textAlign = "center"; c.textBaseline = "middle";
      lockers.forEach((l, i) => c.fillText(l.n, (i % GX) * 128 + 64, Math.floor(i / GX) * 88 + 48));
    }),
  });
  parts.plateGeo = lockers.map((l, i) => {
    const g = new THREE.PlaneGeometry(0.15, 0.103), uv = g.attributes.uv, x = i % GX, y = GY - 1 - Math.floor(i / GX);
    for (let k = 0; k < 4; k++) uv.setXY(k, (x + uv.getX(k)) / GX, (y + uv.getY(k)) / GY);
    return g.translate(WIN.x + 0.085, WIN.y + WIN.h - 0.06, 0.02);
  });
  const all = mergeGeometries(parts.plateGeo.map((g, i) => g.clone().applyMatrix4(atDoor(lockers[i]))));
  parts.plates = new THREE.Mesh(all, plateMat);
  wall.add(parts.plates);

  // Header, plinth and the printed floor.
  const strip = (h, bg, mark, every) => {
    const t = drawn(1024, Math.round((1024 * h) / every), (c, cw, ch) => {
      c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
      for (let y = 0; y < ch; y += 22) for (let x = (y / 22) % 2 ? 11 : 0; x < cw; x += 22) {
        c.fillStyle = "rgba(110,0,0,.3)"; c.beginPath(); c.arc(x, y, 8 * (y / ch), 0, 7); c.fill();
      }
      const lh = ch * mark, lw = (lh * logo.width) / logo.height;
      c.drawImage(logo, (cw - lw) / 2, (ch - lh) / 2, lw, lh);
    });
    t.wrapS = THREE.RepeatWrapping; t.repeat.x = WALL_W / every;
    return new THREE.MeshBasicMaterial({ map: t });
  };
  const head = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, HEAD), strip(HEAD, "#dc2418", 0.52, 5));
  head.position.set(0, TOP + HEAD / 2 + 0.03, 0.12);
  const headTop = new THREE.Mesh(box(WALL_W, HEAD, 0.8, 0, TOP + HEAD / 2 + 0.03, -0.29), std("#8f1510"));
  const base = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, BASE - 0.06), strip(BASE, "#141114", 0.42, 2));
  base.position.set(0, BASE / 2 - 0.03, 0.03);
  wall.add(head, headTop, base);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 60).rotateX(-H).translate(0, 0, 10), std("#d9d2c9", { roughness: 0.7 }));
  const rays = drawn(1024, 256, (c, cw, ch) => {
    c.fillStyle = "#e2301f"; c.fillRect(0, 0, cw, ch);
    c.fillStyle = "#b51a10";
    for (let i = 0; i < 26; i++) { const x = i * 42 - 20; c.beginPath(); c.moveTo(512 + (x - 512) * 0.55, 0); c.lineTo(x, ch); c.lineTo(x + 17, ch); c.fill(); }
    c.fillStyle = "#141114"; c.fillRect(0, ch - 12, cw, 12);
  });
  rays.wrapS = THREE.RepeatWrapping; rays.repeat.x = 6;
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, 2.2).rotateX(-H).translate(0, 0.006, 1.12), new THREE.MeshBasicMaterial({ map: rays }));
  scene.add(floor, mat);
}

// ---- The Chosen box ----------------------------------------------------------------
// The same model the app opens, closed in its idle pose. The wall's are
// instances of its parts; yours is the real thing, so it can open.

let boxModel, boxFit; // { scale, center, h }
async function loadBox() {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("../assets/models/box-chosen-od.glb");
  boxModel = gltf;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.color.setRGB(1.2, 1.02, 0.78); o.material.envMapIntensity = 0.35;
  });
  const { root } = poseBox(gltf.scene.clone(true));
  root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(root.getObjectByName("CrateBody")), s = b.getSize(v3()), c = b.getCenter(v3());
  const scale = BOX_W / s.x;
  boxFit = { scale, center: c, h: s.y * scale, d: s.z * scale };
  const local = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z));
  parts.boxes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const inner = local.clone().multiply(o.matrixWorld);
    parts.boxes.push(instanced(o.geometry, o.material, (l) => (l.taken ? HIDE : boxSpot(l).multiply(inner))));
  });
  parts.shadow = instanced(new THREE.PlaneGeometry(0.86, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }),
    (l) => (l.taken ? HIDE : boxSpot(l).multiply(M.makeTranslation(0, 0.004, 0.02))));
}
const boxFloor = (l) => cellY(l) - CH / 2 + 0.026;
// A little off square, each its own way, like something set down by hand.
const boxSpot = (l) => new THREE.Matrix4().makeRotationY(((l.n * 37) % 17 - 8) * 0.022).setPosition(cellX(l) + 0.03 + BOX_X, boxFloor(l), -0.36);
function poseBox(root) {
  const mixer = new THREE.AnimationMixer(root);
  const clip = (n) => boxModel.animations.find((a) => a.name === n);
  const idle = mixer.clipAction(clip("Idle"));
  idle.play(); mixer.update(0);
  return {
    root, mixer, length: clip("Open").duration,
    open() {
      idle.stop();
      const a = mixer.clipAction(clip("Open"));
      a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play();
    },
  };
}
function liveBox() {
  const posed = poseBox(boxModel.scene.clone(true)), g = new THREE.Group(), s = boxFit.scale;
  posed.root.scale.setScalar(s);
  posed.root.position.set(-boxFit.center.x * s, -boxFit.center.y * s, -boxFit.center.z * s);
  g.add(posed.root);
  return { ...posed, group: g };
}

// ---- The machine ---------------------------------------------------------------------

const MZ = 8, machine = new THREE.Group();
machine.position.z = MZ;
scene.add(machine);
const FRONT = 0.66;
const KNOB = v3(0.44, 1.02, FRONT), CHUTE = v3(-0.45, 0.78, FRONT);
const knob = new THREE.Group();
let ringMat;

function buildMachine(logo) {
  const cream = std("#fbf4e8", { roughness: 0.32 }), ink = std("#17131a", { roughness: 0.35 });
  const rb = (w, h, d, r, m, x, y, z) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), m); o.position.set(x, y, z); machine.add(o); return o; };
  rb(1.86, 0.2, 1.14, 0.03, ink, 0, 0.1, 0);
  rb(2.04, 1.46, 1.3, 0.09, cream, 0, 0.93, 0);
  rb(2.04, 0.1, 1.3, 0.04, std("#dc2418"), 0, 1.69, 0);
  rb(2.04, 0.13, 1.3, 0.05, cream, 0, 2.72, 0);
  // Tank: a red back, four posts, clear front and sides.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.98), new THREE.MeshBasicMaterial({
    map: drawn(512, 270, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 270); g.addColorStop(0, "#ffd23a"); g.addColorStop(1, "#f28a18");
      c.fillStyle = g; c.fillRect(0, 0, 512, 270);
      c.fillStyle = "rgba(255,255,255,.35)";
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; c.beginPath(); c.moveTo(256, 170); c.lineTo(256 + Math.cos(a) * 500, 170 + Math.sin(a) * 500); c.lineTo(256 + Math.cos(a + 0.17) * 500, 170 + Math.sin(a + 0.17) * 500); c.fill(); }
    }),
  }));
  back.position.set(0, 2.2, -0.57); machine.add(back);
  for (const x of [-0.97, 0.97]) for (const z of [-0.6, 0.6]) rb(0.06, 1, 0.06, 0.02, metal("#d9dbe0"), x, 2.2, z);
  const pane = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    map: drawn(512, 256, (c) => {
      c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(0, 0, 512, 256);
      c.transform(1, 0, -0.5, 1, 0, 0); c.fillStyle = "rgba(255,255,255,.3)"; c.fillRect(150, 0, 60, 256); c.fillRect(228, 0, 16, 256);
    }),
  });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.98), pane); front.position.set(0, 2.2, 0.62); front.renderOrder = 2;
  machine.add(front);

  // Sign.
  const sign = drawn(1024, 440, (c, w, h) => {
    c.fillStyle = "#dc2418"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#c11a10";
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; c.beginPath(); c.moveTo(w / 2, h * 0.6); c.lineTo(w / 2 + Math.cos(a) * 900, h * 0.6 + Math.sin(a) * 900); c.lineTo(w / 2 + Math.cos(a + 0.13) * 900, h * 0.6 + Math.sin(a + 0.13) * 900); c.fill(); }
    const lw = 270; c.drawImage(logo, (w - lw) / 2, 28, lw, (lw * logo.height) / logo.width);
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    c.font = anton(182); c.lineWidth = 26; c.strokeStyle = "#17131a"; c.strokeText("Mystery lockers", w / 2, 220, 940); c.fillStyle = "#ffd428"; c.fillText("Mystery lockers", w / 2, 220, 940);
    c.fillStyle = "#fff"; c.beginPath(); c.roundRect(162, 344, 700, 72, 20); c.fill();
    c.fillStyle = "#17131a"; c.font = anton(44); c.fillText(`A key in every capsule. Lockers 1 to ${COUNT}`, w / 2, 383, 660);
  });
  rb(2.16, 0.94, 0.3, 0.05, ink, 0, 3.24, 0.44);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 0.885), new THREE.MeshBasicMaterial({ map: sign })); face.position.set(0, 3.24, 0.595);
  machine.add(face);

  // Front panel: lit rings, the chute, the price.
  ringMat = new THREE.MeshBasicMaterial({ color: "#2ab4ff" });
  const rim = (r, t, m, p, z = 0) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 16, 64), m); o.position.copy(p); o.position.z += z; machine.add(o); };
  const disc = (r, m, p, z) => { const o = new THREE.Mesh(new THREE.CircleGeometry(r, 48), m); o.position.copy(p); o.position.z += z; machine.add(o); };
  const navy = std("#1a2170", { roughness: 0.3 });
  rim(0.385, 0.035, navy, CHUTE); rim(0.335, 0.028, ringMat, CHUTE, 0.02);
  disc(0.33, new THREE.MeshBasicMaterial({ map: drawn(256, 256, (c) => {
    const g = c.createRadialGradient(128, 90, 10, 128, 128, 128); g.addColorStop(0, "#0c0a18"); g.addColorStop(1, "#2a2a6e");
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  }) }), CHUTE, 0.004);
  rb(0.62, 0.05, 0.3, 0.02, navy, CHUTE.x, CHUTE.y - 0.35, FRONT + 0.12);
  rim(0.41, 0.045, navy, KNOB); rim(0.35, 0.028, ringMat, KNOB, 0.02);
  knob.position.copy(KNOB);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.325, 0.09, 48).rotateX(Math.PI / 2), cream);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.56, 0.17, 4, 0.05), std("#dc2418", { roughness: 0.3 })); grip.position.z = 0.11;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), std("#fff")); dot.position.set(0, 0.2, 0.197);
  knob.add(plate, grip, dot); machine.add(knob);

  const label = (w, h, x, y, paint) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ transparent: true, map: drawn(Math.round(w * 640), Math.round(h * 640), paint) }));
    o.position.set(x, y, FRONT - 0.005); machine.add(o);
  };
  label(0.6, 0.2, CHUTE.x, 1.4, (c, w, h) => {
    c.fillStyle = "#17131a"; c.beginPath(); c.roundRect(0, 0, w, h, 22); c.fill();
    c.fillStyle = "#6fd4ff"; c.font = anton(100); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(`$${PRICE}`, w / 2, h / 2 + 6);
  });
  label(0.72, 0.13, KNOB.x, 0.42, (c, w, h) => {
    c.fillStyle = "#17131a"; c.font = anton(58); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Turn one full lap", w / 2, h / 2 + 4);
  });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
  shade.position.y = 0.012; machine.add(shade);
}

// Capsules in the tank: spheres that fall, pile and knock about.
const CAPS = 62, CR = 0.135;
const TANK = { x: 0.92, y: 1.75, z: 0.54 };
const caps = [];
let capMesh, bandMesh, stir = 0;
const shellGeo = (part) => new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, part ? Math.PI / 2 : 0, Math.PI / 2);
const shellTop = () => std("#3a3444", { roughness: 0.12, envMapIntensity: 1.2, side: THREE.DoubleSide });
const shellBot = () => std("#141118", { roughness: 0.16, envMapIntensity: 1.1, side: THREE.DoubleSide });
function buildCapsules() {
  const paint = (g, hex) => { C.set(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
  capMesh = new THREE.InstancedMesh(mergeGeometries([paint(shellGeo(0), "#3a3444"), paint(shellGeo(1), "#141118")]), std("#fff", { vertexColors: true, roughness: 0.14, envMapIntensity: 1.1 }), CAPS);
  bandMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.045, 8, 32).rotateX(Math.PI / 2), std("#6d6578", { roughness: 0.3 }), CAPS);
  capMesh.frustumCulled = bandMesh.frustumCulled = false;
  machine.add(capMesh, bandMesh);
  for (let i = 0; i < CAPS; i++) caps.push({
    p: v3((Math.random() - 0.5) * 1.5, TANK.y + 0.15 + Math.random() * 0.75, (Math.random() - 0.5) * 0.8), v: v3(),
    q: new THREE.Quaternion().random(), s: 1,
  });
  for (let i = 0; i < 240; i++) stepCapsules(1 / 60);
}
const d3 = v3(), ax = v3(), dq = new THREE.Quaternion();
function stepCapsules(dt) {
  for (const a of caps) {
    a.v.y -= 7 * dt; a.v.multiplyScalar(0.985);
    if (stir > 0) { a.v.x += (Math.random() - 0.5) * stir * 26 * dt; a.v.z += (Math.random() - 0.5) * stir * 20 * dt; a.v.y += Math.random() * stir * 17 * dt; }
    a.o = a.o || v3(); a.o.copy(a.p); a.p.addScaledVector(a.v, dt);
  }
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < CAPS; i++) for (let j = i + 1; j < CAPS; j++) {
      d3.subVectors(caps[j].p, caps[i].p);
      const l2 = d3.lengthSq(); if (l2 >= 4 * CR * CR || l2 < 1e-9) continue;
      const l = Math.sqrt(l2); d3.multiplyScalar(((2 * CR - l) / l) * 0.5);
      caps[i].p.sub(d3); caps[j].p.add(d3);
    }
    for (const a of caps) {
      a.p.x = clamp(a.p.x, -TANK.x + CR, TANK.x - CR); a.p.z = clamp(a.p.z, -TANK.z + CR, TANK.z - CR);
      a.p.y = clamp(a.p.y, TANK.y + CR, 2.64 - CR);
    }
  }
  for (const a of caps) {
    a.v.subVectors(a.p, a.o).divideScalar(dt);
    const sp = a.v.length(); if (sp > 3) a.v.multiplyScalar(3 / sp);
    if (sp > 0.12) { ax.set(a.v.z, 0, -a.v.x); const l = ax.length(); if (l > 0.05) a.q.premultiply(dq.setFromAxisAngle(ax.divideScalar(l), (l / CR) * dt * 0.6)); }
  }
}
function drawCapsules() {
  const s = v3();
  caps.forEach((a, i) => { M.compose(a.p, a.q, s.setScalar(CR * 0.985 * a.s)); capMesh.setMatrixAt(i, M); bandMesh.setMatrixAt(i, M); });
  capMesh.instanceMatrix.needsUpdate = bandMesh.instanceMatrix.needsUpdate = true;
}

// ---- Your capsule and key -------------------------------------------------------------

const capsule = new THREE.Group();
const capTop = new THREE.Mesh(shellGeo(0), shellTop()), capBot = new THREE.Mesh(shellGeo(1), shellBot());
const capBand = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 12, 48).rotateX(Math.PI / 2), std("#6d6578", { roughness: 0.3 }));
capBot.add(capBand); capsule.add(capTop, capBot); capsule.visible = false;
scene.add(capsule);

const keyring = new THREE.Group(), key = new THREE.Group(), tag = new THREE.Group();
let tagFace;
function buildKey() {
  const s = new THREE.Shape();
  s.absarc(0, -0.1, 0.13, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absarc(0, -0.06, 0.045, 0, Math.PI * 2, true); s.holes.push(hole);
  const blade = new THREE.Shape([[-0.032, -0.2], [0.032, -0.2], [0.032, -0.3], [0.032, -0.4], [0.08, -0.4], [0.08, -0.445], [0.032, -0.445], [0.032, -0.48], [0.095, -0.48], [0.095, -0.53], [0.032, -0.53], [0.032, -0.6], [0, -0.635], [-0.032, -0.6]].map(([x, y]) => new THREE.Vector2(x, y)));
  const opt = { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 32 };
  const g = mergeGeometries([new THREE.ExtrudeGeometry(s, opt), new THREE.ExtrudeGeometry(blade, opt)]).translate(0, 0.06, -0.011);
  key.add(new THREE.Mesh(g, std("#ffc02e", { metalness: 0.45, roughness: 0.26, envMapIntensity: 1.3 })));
  key.rotation.order = "ZXY";
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 10, 40), metal("#dfe3e8")); ring.position.y = 0.045;

  const ts = roundRect(new THREE.Shape(), -0.24, -0.45, 0.48, 0.41, 0.07);
  const th = new THREE.Path(); th.absarc(0, -0.085, 0.022, 0, Math.PI * 2, true); ts.holes.push(th);
  tagFace = std("#fff", { roughness: 0.35 });
  const tm = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth: 0.024, bevelEnabled: false, curveSegments: 16 }).translate(0, 0.075, 0.03), [tagFace, std("#fff")]);
  tag.add(tm); tag.userData.edge = tm.material[1];
  keyring.add(ring, key, tag); keyring.visible = false;
  scene.add(keyring);
}
function printTag(l) {
  tagFace.map?.dispose();
  tagFace.map = drawn(480, 410, (c, w, h) => {
    c.fillStyle = ROW_COLORS[l.row]; c.fillRect(0, 0, w, h);
    c.fillStyle = "#fff"; c.beginPath(); c.roundRect(34, 88, w - 68, h - 122, 44); c.fill();
    c.fillStyle = "#17131a"; c.font = anton(236); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(l.n, w / 2, 244, w - 110);
  });
  tagFace.map.wrapS = tagFace.map.wrapT = THREE.RepeatWrapping;
  tagFace.map.repeat.set(1 / 0.48, 1 / 0.41); tagFace.map.offset.set(0.5, 0.45 / 0.41);
  tagFace.needsUpdate = true;
  tag.userData.edge.color.set(ROW_COLORS[l.row]);
}

// Two sheets that ride with the camera: a comic burst behind the key, and a
// dark veil behind the box.
const sheet = (mat) => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), mat); m.visible = false; m.renderOrder = 5; camera.add(m); return m; };
const burst = sheet(new THREE.MeshBasicMaterial({ transparent: true, map: drawn(1024, 1024, (c) => {
  c.fillStyle = "#fff"; c.fillRect(0, 0, 1024, 1024);
  c.fillStyle = "rgba(0,0,0,.13)";
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; c.beginPath(); c.moveTo(512, 512); c.lineTo(512 + Math.cos(a) * 900, 512 + Math.sin(a) * 900); c.lineTo(512 + Math.cos(a + 0.112) * 900, 512 + Math.sin(a + 0.112) * 900); c.fill(); }
  const g = c.createRadialGradient(512, 512, 0, 512, 512, 300); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g; c.fillRect(0, 0, 1024, 1024);
}) }));
const veil = sheet(new THREE.MeshBasicMaterial({ color: "#120a0c", transparent: true, opacity: 0, depthWrite: false }));
function fillSheet(m, d, k = 1) {
  const h = 2 * d * Math.tan(THREE.MathUtils.degToRad(FOV / 2)), s = Math.hypot(h, h * camera.aspect) * 1.1 * k;
  m.position.z = -d; m.scale.set(s, s, 1);
}

// ---- Time and camera ---------------------------------------------------------------------

const ease = {
  io: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t ** 3,
  back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  lin: (t) => t,
};
const tweens = new Set();
let now = 0, rush = 1;
const tween = (d, fn, e = ease.io) => new Promise((done) => tweens.add({ t: 0, d: CALM ? Math.min(d, 0.35) : d, fn, e, done }));
const pause = (d) => tween(d, () => {}, ease.lin);
const slide = (o, to, d, e) => { const from = o.clone(); return tween(d, (k) => o.lerpVectors(from, to, k), e); };

// A shot frames a w by h patch around a point from a direction, whatever the
// screen's shape. The patch sits a touch high, clear of the button.
function shot(at, w, h, dir) {
  const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), d = Math.max(h / 2 / t, w / 2 / (t * camera.aspect));
  const look = at.clone(); look.y -= d * t * 0.13;
  return { look, pos: look.clone().addScaledVector(dir.clone().normalize(), d) };
}
const cam = { pos: v3(), look: v3() };
let framing = null; // re-run on resize
const cut = (f) => { framing = f; const s = f(); cam.pos.copy(s.pos); cam.look.copy(s.look); };
async function move(f, d, e) {
  const p = cam.pos.clone(), l = cam.look.clone();
  framing = null;
  await tween(d, (k) => { const s = f(); cam.pos.lerpVectors(p, s.pos, k); cam.look.lerpVectors(l, s.look, k); }, e);
  framing = f;
}
const HERO = v3(0, 1.75, MZ + 2.1);
const SHOTS = {
  machine: () => shot(v3(0, 1.86, MZ + 0.6), 2.5, 4.5, v3(0.2, 0.05, 1)),
  hero: () => shot(HERO, 1.15, 1.5, v3(0, 0.04, 1)),
  locker: (l) => () => shot(v3(cellX(l) + CW / 2, cellY(l), 0), 1.5, 1.75, v3(0.16, 0.05, 1)),
  box: (l) => () => shot(v3(cellX(l) + CW / 2, cellY(l), 1.5), 1.15, 1.15, v3(0, 0.42, 1)),
};

// ---- Interface ------------------------------------------------------------------------------

let phase = "loading", round = null;
function show(p, label = "", note = "") {
  phase = p; document.body.dataset.phase = p;
  $("#dock").classList.toggle("off", !label);
  if (label) $("#act").textContent = label;
  $("#note").textContent = note; $("#note").hidden = !note;
}
const left = () => lockers.filter((l) => !l.taken).length;

// ---- The round --------------------------------------------------------------------------------

let turned = 0, notch = 0;
function turnKnob(by) { // radians, clockwise
  if (by <= 0) return;
  turned += by; knob.rotation.z = -turned;
  stir = 0.6;
  const n = Math.floor(turned / (Math.PI / 4));
  if (n !== notch) { notch = n; sfx.ratchet(); if (n % 2) sfx.rattle(); navigator.vibrate?.(8); }
}
const LAP = Math.PI * 2;
async function autoTurn() {
  show("turning");
  const from = turned;
  await tween(1.5 * (1 - from / LAP) + 0.1, (k) => turnKnob(mix(from, LAP, k) - turned));
  dispense();
}

async function dispense() {
  show("dropping");
  knob.rotation.z = 0; turned = 0; notch = 0; stir = 0;
  const open = lockers.filter((l) => !l.taken), want = Number(params.get("key"));
  const locker = open.find((l) => l.n === want) || open[Math.floor(Math.random() * open.length)];
  round = { locker };
  new Image().src = "../" + locker.prize.image;
  printTag(locker);
  // One goes down through the middle of the pile.
  const drop = caps.reduce((a, b) => (Math.hypot(b.p.x, b.p.z) + b.p.y * 1.5 < Math.hypot(a.p.x, a.p.z) + a.p.y * 1.5 ? b : a));
  await tween(0.22, (k) => (drop.s = 1 - k));
  drop.p.set(0, 2.45, 0); drop.v.set(0, 0, 0); drop.s = 1;

  capsule.visible = true; capsule.scale.setScalar(0.17); capsule.rotation.set(0.5, 0, 0.5);
  capTop.position.set(0, 0, 0); capTop.rotation.set(0, 0, 0); capBot.position.set(0, 0, 0); capBot.rotation.set(0, 0, 0);
  const a = CHUTE.clone().add(machine.position).add(v3(0, 0.12, -0.15)), b = CHUTE.clone().add(machine.position).add(v3(0, -0.15, 0.16));
  sfx.drop();
  await tween(0.5, (k, t) => { capsule.position.lerpVectors(a, b, k); capsule.position.y += Math.abs(Math.sin(t * Math.PI * 2.5)) * 0.09 * (1 - t); capsule.rotation.x = 0.5 + k * 5; }, ease.out);
  await pause(0.25);
  const p0 = capsule.position.clone(), r0 = capsule.rotation.x;
  move(SHOTS.hero, 0.95);
  await tween(0.95, (k) => {
    capsule.position.lerpVectors(p0, HERO, k); capsule.position.z += Math.sin(k * Math.PI) * 0.25;
    capsule.scale.setScalar(mix(0.17, 0.36, k)); capsule.rotation.set(mix(r0, LAP + 0.12, k), 0, mix(0.5, -0.2, k));
  });
  show("capsule", "Crack it open");
}

async function crack() {
  show("cracking");
  await tween(0.45, (k, t) => (capsule.rotation.z = -0.2 + Math.sin(t * 34) * 0.13 * t), ease.lin);
  sfx.pop(); navigator.vibrate?.(30);
  burst.material.color.set(round.locker.row < 3 ? "#ffcb1f" : "#dc2418"); burst.material.opacity = 1; burst.visible = true;
  keyring.visible = true; keyring.position.copy(HERO); keyring.rotation.set(0, 0, 0);
  key.rotation.set(0, 0, 0); tag.rotation.set(0, 0, 0); tag.scale.setScalar(1);
  const d = cam.pos.distanceTo(HERO) + 1.0;
  tween(0.5, (k) => fillSheet(burst, d, Math.max(0.001, k)), ease.out);
  tween(0.7, (k) => {
    capTop.position.set(-1.2 * k, 3.4 * k, 0.6 * k); capTop.rotation.z = 2.4 * k;
    capBot.position.set(0.9 * k, -4.6 * k, 0.4 * k); capBot.rotation.z = -1.7 * k;
  }, ease.in).then(() => (capsule.visible = false));
  sfx.jingle();
  const big = camera.aspect < 0.8 ? 1.12 : 1.42;
  await tween(0.85, (k) => {
    keyring.scale.setScalar(mix(0.2, big, k)); keyring.position.x = camera.aspect < 0.8 ? 0.09 * k : 0; keyring.position.y = HERO.y + mix(0, 0.24, k);
    keyring.rotation.y = (1 - k) * LAP; key.rotation.z = KEY_LEAN * k; tag.rotation.z = TAG_LEAN * k;
  }, ease.back);
  show("key", `Find locker ${round.locker.n}`);
}

const KEY_LEAN = -1.0, TAG_LEAN = 0.24;
const KEY_RIDE = v3(0, -0.2, -2);
async function find() {
  show("finding");
  const l = round.locker, tx = cellX(l) + CW / 2, side = tx > 0 ? -1 : 1;
  camera.attach(keyring);
  const kp = keyring.position.clone(), ks = keyring.scale.x;
  await tween(0.35, (k) => { keyring.position.lerpVectors(kp, KEY_RIDE, k); keyring.scale.setScalar(mix(ks, 0.62, k)); });
  machine.visible = false;
  // Travel in close and along the wall, looking down its length, then turn
  // square to your door.
  const end = SHOTS.locker(l), sx = tx + side * 11;
  const at = (k) => {
    const e = end(), near = Math.min(2.6, e.pos.z), sq = ease.io(clamp((k - 0.62) / 0.38));
    const x = mix(sx, e.pos.x, k);
    return { pos: v3(x, mix(2.7, e.pos.y, sq), mix(near, e.pos.z, sq)), look: v3(mix(x - side * 3.4, e.look.x, sq), mix(2.45, e.look.y, sq), mix(0.2, e.look.z, sq)) };
  };
  framing = null;
  const go = (k) => { const s = at(k); cam.pos.copy(s.pos); cam.look.copy(s.look); };
  go(0);
  tween(0.4, (k) => (burst.material.opacity = 1 - k)).then(() => (burst.visible = false));
  let col = null;
  await tween(4.2, (k, t) => {
    go(k); scan = mix(sx - side * 2, tx, clamp(k * 1.04));
    const c = Math.round(scan); if (c !== col) { col = c; sfx.pass(t); }
  }, (t) => (t < 0.35 ? (t / 0.35) ** 2 * 0.35 * 1.3 * 0.72 : 1 - (1 - 0.35 * 1.3 * 0.72) * ((1 - t) / 0.65) ** 2.6));
  rush = 1; scan = null; lit = l; framing = end;
  prepareLocker(l);
  sfx.land(); navigator.vibrate?.(20);
  show("locker", `Unlock ${l.n}`);
  // Clear of the window, so you can see what you're about to open.
  const aside = camera.aspect > 1 ? v3(0.62, 0.06, -2) : v3(0.06, -0.2, -2), was = keyring.position.clone();
  await tween(0.45, (k) => { if (keyring.parent !== camera) return; keyring.position.lerpVectors(was, aside, k); keyring.scale.setScalar(mix(0.62, 0.5, k)); });
}

// Your locker leaves the instanced wall and becomes real parts that move.
function prepareLocker(l) {
  const i = l.n - 1;
  for (const p of [parts.door, parts.lock, parts.slot, parts.glass]) { p.setMatrixAt(i, HIDE); p.instanceMatrix.needsUpdate = true; }
  for (const p of [...parts.boxes, parts.shadow]) { p.setMatrixAt(i, HIDE); p.instanceMatrix.needsUpdate = true; }
  const pos = parts.plates.geometry.attributes.position;
  for (let k = 0; k < 4; k++) pos.setXYZ(i * 4 + k, 0, -9, 0);
  pos.needsUpdate = true;

  const door = new THREE.Group();
  const mats = doorMats.map((m) => { const c = m.clone(); c.color.multiply(C.set(ROW_COLORS[l.row])); return c; });
  const slot = new THREE.Group(); slot.position.set(LOCK.x, LOCK.slot, 0);
  door.add(new THREE.Mesh(doorGeo, mats), new THREE.Mesh(lockGeo, lockMat), new THREE.Mesh(slotGeo, slotMat), new THREE.Mesh(glassGeo, glassMat), new THREE.Mesh(parts.plateGeo[i], plateMat));
  door.position.set(cellX(l) + 0.03, cellY(l), 0);
  wall.add(door);
  const live = liveBox(), spot = boxSpot(l);
  live.group.position.setFromMatrixPosition(spot).add(v3(0, boxFit.h / 2, 0));
  live.group.quaternion.setFromRotationMatrix(spot);
  scene.add(live.group);
  Object.assign(round, { door, box: live });
}

async function unlock() {
  show("unlocking");
  const l = round.locker, { door, box: b } = round;
  scene.attach(keyring);
  const p0 = keyring.position.clone(), q0 = keyring.quaternion.clone(), s0 = keyring.scale.x, kz = key.rotation.z, tz = tag.rotation.z;
  const S = 0.5, hole = door.position.clone().add(v3(LOCK.x, LOCK.slot, 0.06)), out = hole.clone().add(v3(0, 0, 0.36)), flat = new THREE.Quaternion();
  await tween(0.8, (k) => {
    keyring.position.lerpVectors(p0, out, k); keyring.quaternion.slerpQuaternions(q0, flat, k); keyring.scale.setScalar(mix(s0, S, k));
    key.rotation.set((k * Math.PI) / 2, 0, kz * (1 - k)); tag.rotation.z = tz * (1 - k);
  });
  sfx.insert();
  await slide(keyring.position, hole.clone().add(v3(0, 0, 0.11)), 0.3, ease.lin);
  await pause(0.18);
  sfx.unlock(); navigator.vibrate?.([12, 40, 30]);
  await tween(0.32, (k) => { key.rotation.z = (-k * Math.PI) / 2; tag.rotation.z = Math.sin(k * Math.PI) * 0.3; });
  await pause(0.2);
  door.attach(keyring);
  sfx.door();
  await tween(0.85, (k) => (door.rotation.y = -2.55 * k), ease.out);
  lit = null;

  // Out it comes, and up to the camera as the room goes dark behind it.
  const g = b.group, stage = v3(cellX(l) + CW / 2, cellY(l), 1.5), q1 = g.quaternion.clone();
  sfx.slide();
  await slide(g.position, v3(g.position.x, g.position.y, 0.42), 0.6, ease.io);
  veil.visible = true;
  move(SHOTS.box(l), 1.15);
  const from = g.position.clone(), spin = new THREE.Quaternion(), up = v3(0, 1, 0);
  await tween(1.15, (k) => {
    g.position.lerpVectors(from, stage, k); g.position.y += Math.sin(k * Math.PI) * 0.16;
    g.quaternion.slerpQuaternions(q1, flat, k).premultiply(spin.setFromAxisAngle(up, -LAP * k));
    fillSheet(veil, cam.pos.distanceTo(g.position) + 0.62); veil.material.opacity = 0.86 * k;
  });
  framing = () => { const s = SHOTS.box(l)(); fillSheet(veil, s.pos.distanceTo(stage) + 0.62); return s; };
  show("box", "Open the box");
}

const modal = $("#prizeModal");
async function openBox() {
  show("opening");
  const b = round.box, prize = round.locker.prize, meta = RARITY_META[prize.rarity];
  round.locker.taken = true;
  b.open(); b.opening = true;
  await pause(b.length * 0.92);

  // From here on it's the app's own reveal.
  const fx = modal.querySelector(".reveal-fx"), img = $("#prizeRevealImg"), money = (n) => `$${n.toLocaleString("en-US")}`;
  modal.style.setProperty("--rarity-color", meta.color);
  modal.querySelector(".reveal-rarity-banner span").textContent = meta.label;
  img.src = "../" + prize.image; img.alt = prize.name;
  modal.querySelector(".prize-modal-price").textContent = money(prize.price);
  modal.querySelector(".prize-modal-name").textContent = prize.name;
  modal.querySelector(".slab-note").textContent = `Locker ${round.locker.n}. ${meta.label}`;
  modal.querySelector(".exit-btn-sub").textContent = `${money(Math.round(prize.price * CASH_OUT))} now`;
  modal.classList.remove("hidden"); modal.classList.add("revealing");
  void modal.offsetWidth;
  modal.classList.add("visible", "is-open");
  await (sfx.on ? playRevealFX(fx, prize.rarity, meta.color) : pause(0.6));
  modal.classList.remove("revealing");
  phase = "result";
  $("#keep").focus({ preventScroll: true });
}

// Back to the machine. Your locker stays open and empty behind you.
function again(kept) {
  if (phase !== "result") return;
  modal.classList.remove("visible", "is-open");
  setTimeout(() => { modal.classList.add("hidden"); modal.querySelector(".reveal-fx").innerHTML = ""; }, 300);
  scene.remove(round.box.group);
  veil.visible = false; keyring.visible = false; scene.attach(keyring);
  machine.visible = true;
  cut(SHOTS.machine);
  round = null;
  if (left()) show("ready", "Turn for another key", `${kept ? "Kept" : "Cashed out"} (demo, nothing saved). ${left()} lockers left`);
  else show("empty", "Restock the lockers");
}

const ACTIONS = { ready: autoTurn, capsule: crack, key: find, locker: unlock, box: openBox, empty: () => location.reload() };
const act = () => ACTIONS[phase]?.();
$("#act").addEventListener("click", act);
$("#keep").addEventListener("click", () => again(true));
$("#cashOut").addEventListener("click", () => again(false));
$("#sound").addEventListener("click", (e) => { const on = sfx.toggle(); e.currentTarget.textContent = on ? "Sound on" : "Sound off"; e.currentTarget.setAttribute("aria-pressed", on); });

// The knob turns by hand too: drag round it, or tap it to let it run.
let grab = null;
const P = v3();
function knobOnScreen() {
  P.copy(KNOB).add(machine.position).project(camera);
  const x = (P.x + 1) / 2 * innerWidth, y = (1 - P.y) / 2 * innerHeight;
  P.copy(KNOB).add(machine.position); P.x += 0.45; P.project(camera);
  return { x, y, r: Math.max(44, Math.abs((P.x + 1) / 2 * innerWidth - x) * 1.25) };
}
canvas.addEventListener("pointerdown", (e) => {
  if (phase === "finding") { rush = 3; return; }
  if (phase !== "ready") return act();
  const k = knobOnScreen();
  if (Math.hypot(e.clientX - k.x, e.clientY - k.y) > k.r) return;
  grab = { ...k, a: Math.atan2(e.clientY - k.y, e.clientX - k.x), moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!grab) {
    if (phase === "ready") { const k = knobOnScreen(); canvas.style.cursor = Math.hypot(e.clientX - k.x, e.clientY - k.y) < k.r ? "grab" : ""; } else canvas.style.cursor = ACTIONS[phase] ? "pointer" : "";
    return;
  }
  const a = Math.atan2(e.clientY - grab.y, e.clientX - grab.x);
  const d = Math.atan2(Math.sin(a - grab.a), Math.cos(a - grab.a));
  grab.a = a; grab.moved += Math.abs(d);
  turnKnob(d);
  if (turned >= LAP) { grab = null; dispense(); }
});
const release = () => { if (!grab) return; const tap = grab.moved < 0.12; grab = null; stir = 0; if (tap) autoTurn(); };
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

// ---- Frame --------------------------------------------------------------------------------------

let scan = null, lit = null;
function glow() {
  // The lights follow the search along the wall, then settle on your door.
  lockers.forEach((l, i) => {
    let v = 0.97;
    if (scan !== null) v = 0.62 + 0.5 * Math.exp(-(((cellX(l) + CW / 2 - scan) / 0.9) ** 2));
    else if (lit) v = l === lit ? 1.06 + 0.06 * Math.sin(now * 5) : 0.66;
    parts.cavity.setColorAt(i, C.setScalar(v));
  });
  parts.cavity.instanceColor.needsUpdate = true;
}
function frame(dt) {
  dt *= rush; now += dt;
  for (const t of [...tweens]) {
    t.t += dt; const k = clamp(t.t / t.d);
    t.fn(t.e(k), k);
    if (k >= 1) { tweens.delete(t); t.done(); }
  }
  if (machine.visible) { if (!grab && phase === "ready") stir = 0; stepCapsules(1 / 60); drawCapsules(); }
  ringMat.color.set("#2ab4ff").multiplyScalar(phase === "ready" ? 0.88 + 0.22 * Math.sin(now * 4) : 1);
  if (phase === "capsule") { capsule.position.y = HERO.y + Math.sin(now * 2.2) * 0.02; capsule.rotation.z = -0.2 + Math.sin(now * 1.7) * 0.06; }
  if (phase === "key") { keyring.rotation.y = Math.sin(now * 1.5) * 0.2; tag.rotation.z = TAG_LEAN + Math.sin(now * 2.1) * 0.05; }
  if (phase === "finding" || phase === "locker") { keyring.rotation.y = Math.sin(now * 2) * 0.15; tag.rotation.z = TAG_LEAN + Math.sin(now * 3.4) * 0.09; key.rotation.z = KEY_LEAN + Math.sin(now * 2.9) * 0.05; }
  if (phase === "box") round.box.group.rotation.set(0, Math.sin(now * 0.9) * 0.14, 0);
  if (round?.box) { if (round.box.opening) { round.box.group.rotation.y *= 0.9; round.box.mixer.update(dt); } }
  glow();
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  renderer.render(scene, camera);
}
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (framing) cut(framing);
}
addEventListener("resize", resize);

try {
  const [logo] = await Promise.all([image("logo.svg"), document.fonts.load(anton(60), "Mystery 0123456789").catch(() => {})]);
  buildWall(logo);
  await loadBox();
  parts.glass = instanced(glassGeo, glassMat, atDoor); // after the boxes, so it draws over them
  parts.glass.renderOrder = 1;
  buildMachine(logo); buildCapsules(); buildKey();
  resize(); cut(SHOTS.machine); frame(0);
  show("ready", "Turn the knob", `Demo. ${left()} lockers left`);
  let last = performance.now();
  renderer.setAnimationLoop((t) => { const dt = clamp((t - last) / 1000, 0, 0.05); last = t; frame(dt); });
  // For testing: run the clock by hand.
  if (params.has("probe")) window.__probe = {
    renderer, scene, get phase() { return phase; }, get round() { return round; },
    async run(s) { renderer.setAnimationLoop(null); for (let i = 0; i < s * 60; i++) { frame(1 / 60); await null; await null; await null; } return phase; },
  };
} catch (err) {
  console.error(err);
  show("error");
}
