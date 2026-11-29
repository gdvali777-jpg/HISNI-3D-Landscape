import './real360.css';
import * as THREE from 'three';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Unlinked test page. The camera is the main site's wide 3D home view: far
// enough back that all four towers and the city around them fit, at the same
// angle. The drone photo stays locked on the plot (its nadir is the site
// center) and is turned so the towers stand on that photo's construction pit.
// Tower height stays 36 × 3.45 m plus the crown. Portrait frames keep that
// sightline and open the field so the complex is not cropped.

const PODIUM_H = 13.8;
const HOME_POS = [261, 410, -338];
const HOME_LOOK = [0, 45, 10];
const HOME_FOV = 38;

const DRONE_H = 180;
const VIEWS = {
  1: { yaw: 0, sunEl: 35, sunAz: -129 },
  2: { yaw: 2.2, sunEl: 32, sunAz: -100 },
  3: { yaw: 0, sunEl: 38, sunAz: -145 },
};

const viewEl = document.querySelector('#view');
const note = document.querySelector('#note');
const card = document.querySelector('#card');
const buttons = [...document.querySelectorAll('#views button')];
const params = new URLSearchParams(location.search);

const stats = { fps: 0, view: 1, bytes: 0 };
let frames = 0;
setInterval(() => { stats.fps = frames; frames = 0; }, 1000);
window.__hisniReal360 = stats;

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const res = await nativeFetch(input, init);
  const len = Number(res.headers.get('content-length'));
  if (len > 0) stats.bytes += len;
  return res;
};

let sceneApi = null;
let world = null;
let apartments = [];
let current = 0;
let ourSky = null;
let groundClip = null;
let panoTex = null;
let panoToken = 0;
let forceUntil = 0;
let active = null;
let seated = false;
let shadowMap = null;
const panoLoader = new THREE.TextureLoader();

function colorFor(apt) {
  return apt.status === 'available' ? '#2f9e44' : '#8a8f98';
}

function openTower(id) {
  const floor = apartments.filter((apt) => apt.block === id && apt.floor === 19);
  sceneApi.highlightTower(id);
  if (floor.length) sceneApi.buildFloor(id, 19, floor, colorFor);
  const free = floor.filter((apt) => apt.status === 'available').length;
  card.hidden = false;
  card.textContent = `ბლოკი ${id} · სართული 19 · თავისუფალი: ${free}`;
}

function narrow() {
  return window.innerWidth < 700;
}

function portrait() {
  const w = viewEl.clientWidth || window.innerWidth;
  const h = viewEl.clientHeight || window.innerHeight;
  return w / Math.max(1, h) < 0.8;
}

function poseOf() {
  // Same position and aim as scene.js HOME_WIDE. A phone keeps the sightline
  // that seats the towers, and uses a wider field so all four fit.
  return {
    pos: new THREE.Vector3(...HOME_POS),
    target: new THREE.Vector3(...HOME_LOOK),
    fov: portrait() ? 78 : HOME_FOV,
  };
}

function prepTex(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function loadPano(id) {
  const token = ++panoToken;
  const size = narrow() ? '2k' : '4k';
  const root = `/panos/view${id}-`;
  const take = (tex) => {
    if (token !== panoToken) { tex.dispose(); return; }
    if (panoTex && panoTex !== tex) panoTex.dispose();
    panoTex = prepTex(tex);
    if (active) hold(active);
  };
  panoLoader.load(`${root}${size}.webp`, take, undefined, () => {
    panoLoader.load(`${root}${size}.jpg`, take);
  });
}

function ensureSky(spec) {
  const tex = panoTex;
  if (!tex) return false;
  const res = narrow() ? 48 : 80;
  const height = DRONE_H;
  if (!(height > 0)) return false;
  if (!ourSky || ourSky.material.map !== tex || ourSky.userData.height !== height) {
    if (ourSky) {
      world.remove(ourSky);
      ourSky.geometry.dispose();
      ourSky.material.dispose();
    }
    ourSky = new GroundedSkybox(tex, height, 3600, res);
    ourSky.material.fog = false;
    ourSky.material.toneMapped = false;
    ourSky.material.depthWrite = false;
    ourSky.frustumCulled = false;
    ourSky.renderOrder = -1;
    ourSky.raycast = () => {};
    ourSky.userData.height = height;
    world.add(ourSky);
  }
  // The photo stays on the plot. The camera is the distant 3D home view.
  ourSky.position.set(0, height, 0);
  ourSky.rotation.y = spec.yaw;
  ourSky.visible = true;
  return true;
}

function applyLimits(pose) {
  const { controls } = sceneApi;
  const offset = pose.pos.clone().sub(pose.target);
  const sph = new THREE.Spherical().setFromVector3(offset);
  controls.minDistance = sph.radius * 0.72;
  controls.maxDistance = sph.radius * 1.35;
  controls.minPolarAngle = Math.max(0.35, sph.phi - 0.18);
  controls.maxPolarAngle = Math.min(1.25, sph.phi + 0.12);
  controls.minAzimuthAngle = sph.theta - 0.45;
  controls.maxAzimuthAngle = sph.theta + 0.45;
}

function grade(spec) {
  const { renderer } = sceneApi;
  world.fog = null;
  world.background = null;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const el = THREE.MathUtils.degToRad(spec.sunEl);
  const az = THREE.MathUtils.degToRad(spec.sunAz);
  world.traverse((obj) => {
    if (!obj.isDirectionalLight) return;
    obj.position.set(Math.sin(az) * Math.cos(el) * 700, Math.sin(el) * 700, -Math.cos(az) * Math.cos(el) * 700);
    obj.color.setHex(0xfff1d0);
    obj.intensity = 1.6;
  });
  world.traverse((obj) => {
    if (!obj.isHemisphereLight) return;
    obj.intensity = 0.55;
  });
}

function projectRoot() {
  let mesh = null;
  world.traverse((obj) => {
    if (!mesh && obj.userData?.kind === 'tower' && !obj.userData.realBase) mesh = obj;
  });
  if (!mesh) return null;
  let node = mesh;
  while (node.parent && node.parent !== world) node = node.parent;
  return node;
}

function isInside(obj, root) {
  let node = obj;
  while (node) {
    if (node === root) return true;
    node = node.parent;
  }
  return false;
}

function ensureClip() {
  if (groundClip || !world) return;
  groundClip = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide }),
  );
  groundClip.rotation.x = -Math.PI / 2;
  groundClip.position.y = 0.4;
  groundClip.renderOrder = -0.5;
  groundClip.frustumCulled = false;
  groundClip.raycast = () => {};
  world.add(groundClip);
}

function hideContext() {
  const project = projectRoot();
  world.traverse((obj) => {
    if (obj === ourSky || obj === groundClip) return;
    if (project && isInside(obj, project)) {
      const kind = obj.userData?.kind;
      if (kind === 'tower' || kind === 'apt' || kind === 'real-base' || kind === 'real-shadow') obj.visible = true;
      else if (obj.isMesh || obj.isInstancedMesh) obj.visible = false;
      return;
    }
    if (obj.userData?.kind === 'real-shadow') return;
    if (obj.isMesh || obj.isInstancedMesh) obj.visible = false;
  });
  if (ourSky) ourSky.visible = true;
}

function shadowTexture() {
  if (shadowMap) return shadowMap;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.45, 'rgba(0,0,0,0.28)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  shadowMap = new THREE.CanvasTexture(c);
  return shadowMap;
}

function seatBases() {
  if (seated || !world) return;
  const bodies = [];
  world.traverse((obj) => {
    if (obj.userData?.kind === 'tower' && obj.isMesh && !obj.isInstancedMesh && !obj.userData.realBase && !Array.isArray(obj.material)) bodies.push(obj);
  });
  if (!bodies.length) return;
  const chosen = new Map();
  for (const body of bodies) {
    const group = body.parent;
    if (!group || group.userData.realSeated) continue;
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox;
    const h = bb.max.y - bb.min.y;
    if (h < 40) continue;
    const prev = chosen.get(group);
    if (!prev || h > prev.h) chosen.set(group, { body, h, bb });
  }
  if (!chosen.size) return;
  const mat = new THREE.MeshBasicMaterial({ color: 0xd5d0c2 });
  const map = shadowTexture();
  for (const [group, { body, bb }] of chosen) {
    const rx = Math.max(6, (bb.max.x - bb.min.x) / 2) * 1.04;
    const rz = Math.max(6, (bb.max.z - bb.min.z) / 2) * 1.04;
    const shaftH = PODIUM_H + 0.6;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, shaftH, 40), mat);
    shaft.scale.set(rx, 1, rz);
    shaft.position.y = shaftH / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    shaft.userData = { kind: 'tower', id: body.userData.id, realBase: true };
    group.add(shaft);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(Math.max(rx, rz) + 22, 40),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: 0x000000, toneMapped: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.55;
    disc.renderOrder = 2;
    disc.raycast = () => {};
    disc.userData = { kind: 'real-shadow' };
    group.add(disc);
    group.userData.realSeated = true;
  }
  seated = true;
}

function hold(spec) {
  if (!world) return;
  seatBases();
  ensureClip();
  hideContext();
  const ready = ensureSky(spec);
  const pose = poseOf();
  const { camera, controls } = sceneApi;
  camera.fov = pose.fov;
  camera.position.copy(pose.pos);
  camera.lookAt(pose.target);
  camera.updateProjectionMatrix();
  controls.target.copy(pose.target);
  applyLimits(pose);
  controls.update();
  grade(spec);
  if (ready && note.textContent === 'იტვირთება…') note.hidden = true;
}

function showView(n) {
  const id = String(n);
  if (!sceneApi || !VIEWS[id]) return;
  current = Number(id);
  stats.view = current;
  card.hidden = true;
  note.hidden = false;
  note.textContent = 'იტვირთება…';
  buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.view === id)));
  active = VIEWS[id];
  layoutKey = layoutNow();
  forceUntil = performance.now() + 800;
  loadPano(id);
  hold(active);
}

buttons.forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));
let layoutKey = '';
function layoutNow() {
  return `${portrait() ? 'p' : 'w'}${narrow() ? 'n' : 'd'}`;
}
window.addEventListener('resize', () => {
  if (!active || !sceneApi) return;
  const key = layoutNow();
  if (key === layoutKey) return;
  const texChanged = layoutKey && key.endsWith('n') !== layoutKey.endsWith('n');
  layoutKey = key;
  if (texChanged) loadPano(current);
  hold(active);
});

async function boot() {
  const ctx = await (await fetch('/data/context.json')).json();
  try { apartments = (await loadApartments('/')).apartments || []; } catch { apartments = []; }
  sceneApi = await createScene(viewEl, ctx, {
    weak: narrow(),
    onPick(hit) {
      if (!hit) { card.hidden = true; return; }
      if (hit.kind === 'tower' || hit.kind === 'real-base') openTower(hit.id);
      if (hit.kind === 'apt') {
        const apt = apartments.find((item) => item.id === hit.id);
        card.hidden = false;
        card.textContent = apt ? `ბინა ${apt.number ?? apt.no ?? apt.id}` : `ბინა ${hit.id}`;
      }
    },
  });
  sceneApi.setLight('day');
  const renderer = sceneApi.renderer;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    world = scene;
    frames += 1;
    if (active) {
      if (performance.now() < forceUntil) hold(active);
      else {
        seatBases();
        hideContext();
        ensureSky(active);
        grade(active);
      }
    }
    render(scene, camera);
    if (active) requestAnimationFrame(() => sceneApi?.request());
  };
  const asked = params.get('view');
  showView(asked === '2' || asked === '3' ? asked : '1');
}

boot().catch((error) => {
  note.hidden = false;
  note.textContent = error?.message || 'scene failed';
});
