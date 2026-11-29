import './real360.css';
import * as THREE from 'three';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Unlinked test page. The drone hovered over the construction pit, about 110 m
// up (neighbouring roofs sit just under the horizon). The towers keep their
// real height, 36 floors × 3.45 m plus the crown. Each view's yaw and position
// are the fit that puts those footprints on the concrete in that photo.
// View 2 looks across the pit toward blocks III and IV. The other heading
// faces block II from about 35 m and the tower fills the lens.

const PODIUM_H = 13.8;

const VIEWS = {
  1: { pos: [50, 110, 0], yaw: 1.59, az: -40, el: -28, dist: 130, fov: 120, fovPhone: 135, sunEl: 35, sunAz: -129 },
  2: { pos: [10, 110, 50], yaw: 4.76, az: -116, el: -26, dist: 140, fov: 110, fovPhone: 130, sunEl: 32, sunAz: -100 },
  3: { pos: [-20, 110, -20], yaw: 2.65, az: -5, el: -28, dist: 120, fov: 112, fovPhone: 130, sunEl: 38, sunAz: -145 },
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

function poseOf(spec) {
  const az = THREE.MathUtils.degToRad(spec.az);
  const el = THREE.MathUtils.degToRad(spec.el);
  const horiz = spec.dist * Math.cos(el);
  const pos = new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]);
  const target = new THREE.Vector3(
    pos.x + Math.sin(az) * horiz,
    pos.y + Math.sin(el) * spec.dist,
    pos.z + Math.cos(az) * horiz,
  );
  return { pos, target, fov: narrow() ? spec.fovPhone : spec.fov };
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
  const height = spec.pos[1];
  if (!(height > 0)) return false;
  if (!ourSky || ourSky.material.map !== tex || ourSky.userData.height !== height) {
    if (ourSky) {
      world.remove(ourSky);
      ourSky.geometry.dispose();
      ourSky.material.dispose();
    }
    ourSky = new GroundedSkybox(tex, height, 2200, res);
    ourSky.material.fog = false;
    ourSky.material.toneMapped = false;
    ourSky.material.depthWrite = false;
    ourSky.frustumCulled = false;
    ourSky.renderOrder = -1;
    ourSky.raycast = () => {};
    ourSky.userData.height = height;
    world.add(ourSky);
  }
  ourSky.position.set(spec.pos[0], height, spec.pos[2]);
  ourSky.rotation.y = spec.yaw;
  ourSky.visible = true;
  return true;
}

function applyLimits(pose) {
  const { controls } = sceneApi;
  const offset = pose.pos.clone().sub(pose.target);
  const sph = new THREE.Spherical().setFromVector3(offset);
  controls.minDistance = sph.radius * 0.94;
  controls.maxDistance = sph.radius * 1.08;
  controls.minPolarAngle = Math.max(0.2, sph.phi - 0.2);
  controls.maxPolarAngle = Math.min(1.45, sph.phi + 0.16);
  controls.minAzimuthAngle = sph.theta - 0.28;
  controls.maxAzimuthAngle = sph.theta + 0.28;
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

function hideContext() {
  const project = projectRoot();
  world.traverse((obj) => {
    if (obj === ourSky) return;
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
  const mat = new THREE.MeshStandardMaterial({ color: 0xd5d0c2, roughness: 0.92, metalness: 0 });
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
    disc.position.y = 0.25;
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
  hideContext();
  const ready = ensureSky(spec);
  const pose = poseOf(spec);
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
  forceUntil = performance.now() + 800;
  loadPano(id);
  hold(active);
}

buttons.forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));
window.addEventListener('resize', () => {
  if (active && sceneApi && performance.now() >= forceUntil) {
    const { camera } = sceneApi;
    camera.fov = narrow() ? active.fovPhone : active.fov;
    camera.updateProjectionMatrix();
  }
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
