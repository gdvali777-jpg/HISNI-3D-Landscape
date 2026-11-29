import './google3d.css';
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin, ReorientationPlugin } from '3d-tiles-renderer/three/plugins';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Prototype page. Google tiles start only from the button below.
// Never log the Map Tiles key or any request URL that carries it.

const ORIGIN = [41.6858861, 44.8381523];
const LOGO = 'https://maps.gstatic.com/mapfiles/api-3/images/google_white5.png';
const ROOT_PATH = '/v1/3dtiles/root.json';
const CACHE_KEY = 'hisni-g3d-root-v1';
const THROTTLE_KEY = 'hisni-g3d-until';
const THROTTLE_MS = 20_000;
const SESSION_MS = 2 * 60 * 60 * 1000;
const BOT = /googlebot|bingbot|baiduspider|yandexbot|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|semrush|ahrefs|petalbot|bytespider|headlesschrome/i;

const view = document.querySelector('#view');
const button = document.querySelector('#real-map');
const note = document.querySelector('#note');
const card = document.querySelector('#card');
const attrib = document.querySelector('#attrib');
const attribLogo = document.querySelector('#attrib-logo');
const attribText = document.querySelector('#attrib-text');

const stats = {
  rootRequests: 0, bytes: 0, errorStatus: 0, errorText: '', fps: 0, mode: 'osm',
  settled: false, hits: 0, visible: 0, pitch: 0, height: 0,
};
let frames = 0;
setInterval(() => { stats.fps = frames; frames = 0; }, 1000);
window.__hisniGoogle3d = stats;

function redact(value) {
  return String(value ?? '').replace(/([?&]key=)[^&\s"'<>]*/gi, '$1REDACTED');
}

const report = console.error.bind(console);
console.error = (...args) => {
  report(...args.map((item) => {
    if (typeof item === 'string') return redact(item);
    if (item instanceof Error) {
      const copy = new Error(redact(item.message));
      copy.stack = redact(item.stack || '');
      return copy;
    }
    return item;
  }));
};

function hostOf(input) {
  try {
    const raw = typeof input === 'string' ? input : input?.url || input?.href || '';
    return new URL(raw, location.href);
  } catch {
    return null;
  }
}

function readRootCache() {
  try {
    const data = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (!data || !data.json || Date.now() - data.at > SESSION_MS) return null;
    return data.json;
  } catch {
    return null;
  }
}

function writeRootCache(json) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), json }));
  } catch { /* a full cache must not start a second root request */ }
}

function clearRootCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
}

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = hostOf(input);
  const isRoot = url?.host === 'tile.googleapis.com' && url.pathname === ROOT_PATH;
  if (isRoot) {
    const cached = readRootCache();
    if (cached) {
      return new Response(JSON.stringify(cached), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
  }
  const res = await nativeFetch(input, init);
  if (url?.host === 'tile.googleapis.com') {
    const len = Number(res.headers.get('content-length'));
    if (len > 0) stats.bytes += len;
  }
  if (!isRoot) return res;
  stats.rootRequests += 1;
  if (!res.ok) {
    stats.errorStatus = res.status;
    const body = redact(await res.clone().text());
    stats.errorText = body;
    return res;
  }
  res.clone().json().then((json) => writeRootCache(json)).catch(() => {});
  return res;
};

function showNote(text) {
  note.textContent = redact(text);
  note.hidden = false;
}

function blockedReason() {
  if (navigator.webdriver) return 'webdriver';
  if (BOT.test(navigator.userAgent || '')) return 'bot';
  if (document.hidden) return 'hidden';
  return '';
}

function throttled() {
  try {
    return Date.now() < Number(localStorage.getItem(THROTTLE_KEY) || 0);
  } catch {
    return false;
  }
}

function armThrottle() {
  try { localStorage.setItem(THROTTLE_KEY, String(Date.now() + THROTTLE_MS)); } catch { /* ignore */ }
}

let world = null;
let tiles = null;
let started = false;
let attribTimer = 0;
let attribOn = false;
let settled = false;
let userMoved = false;
let dronePlaced = false;
let shadowFrames = 0;
let siteRing = [];
let towerPoints = [];
const contacts = [];
const hidden = [];
const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3(0, 3000, 0);
const rayDown = new THREE.Vector3(0, -1, 0);

function under(obj, root) {
  for (let n = obj; n; n = n.parent) if (n === root) return true;
  return false;
}

function hideOsm() {
  if (!world || !tiles) return;
  world.traverse((obj) => {
    if (!(obj.isMesh || obj.isInstancedMesh) || !obj.visible) return;
    if (under(obj, tiles.group)) return;
    const kind = obj.userData && obj.userData.kind;
    if (kind === 'tower' || kind === 'apt') return;
    obj.visible = false;
    hidden.push(obj);
  });
}

function showOsm() {
  hidden.forEach((obj) => { obj.visible = true; });
  hidden.length = 0;
}

function insideSite(x, z) {
  const ring = siteRing;
  if (ring.length < 3) return Math.hypot(x, z) < 95;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function maskSite() {
  if (!tiles) return;
  tiles.group.updateWorldMatrix(true, true);
  tiles.group.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
    const sphere = obj.geometry.boundingSphere;
    if (!sphere) return;
    const center = sphere.center.clone().applyMatrix4(obj.matrixWorld);
    // Drop photogrammetry buildings and the old plot inside our footprint.
    // Large terrain sheets stay, so the streets around the towers remain.
    if (insideSite(center.x, center.z) && center.y > 4 && sphere.radius < 90) obj.visible = false;
  });
}

function groundHits() {
  const points = towerPoints.length ? [...towerPoints] : [[0, 0]];
  points.push([7, 12], [24, -8], [-16, -24], [48, 18], [-58, 8], [0, 40]);
  const ys = [];
  raycaster.near = 0;
  raycaster.far = 2000;
  for (const [x, z] of points) {
    rayOrigin.set(x, 600, z);
    raycaster.set(rayOrigin, rayDown);
    const hit = raycaster.intersectObject(tiles.group, true)[0];
    if (hit) ys.push(hit.point.y);
  }
  return ys;
}

function liftTowers(groundY) {
  world.traverse((obj) => {
    if (obj.userData?.kind === 'tower') obj.position.y += groundY;
  });
}

function settle() {
  if (!tiles || settled) return;
  const samples = groundHits();
  stats.hits = samples.length;
  if (samples.length < 4) return;
  samples.sort((a, b) => a - b);
  // Leave the photogrammetry where Google placed it. Raise our towers to that ground.
  const groundY = samples[Math.floor(samples.length * 0.35)];
  liftTowers(groundY);
  settled = true;
  stats.settled = true;
  stats.ground = Math.round(groundY);
  hideOsm();
  maskSite();
  placeDrone(groundY);
  // A sudden drop to 4–6 hid the parent tiles. 10 is sharper than the old aerial and stays drawn.
  tiles.errorTarget = window.innerWidth >= 1100 ? 10 : 14;
  dronePlaced = true;
}

function googleMessage(event) {
  const raw = stats.errorText || '';
  try {
    const data = JSON.parse(raw);
    const message = data?.error?.message || data?.message;
    if (message) return `${stats.errorStatus || ''} ${message}`.trim();
  } catch { /* body is not JSON */ }
  if (raw) return raw;
  return redact(event?.error?.message || 'Google tiles failed');
}

function presentPhoto(root) {
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    for (const m of [].concat(obj.material)) {
      if (!m || m.userData.photo) continue;
      m.toneMapped = false;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      if (m.envMapIntensity != null) m.envMapIntensity = 0;
      m.userData.photo = true;
      m.needsUpdate = true;
    }
  });
}

function droneSpec() {
  const w = window.innerWidth;
  // Height above the plot, look height, and horizontal distance from the towers.
  // The camera sits south-west of the site.
  if (w < 700) return { y: 240, lookY: 30, horiz: 350 };
  if (w < 1100) return { y: 250, lookY: 32, horiz: 370 };
  return { y: 280, lookY: 36, horiz: 390 };
}

function placeDrone(groundY) {
  const v = droneSpec();
  const look = new THREE.Vector3(7, groundY + v.lookY, 12);
  const { camera, controls } = sceneApi;
  camera.position.set(look.x - 0.62 * v.horiz, groundY + v.y, look.z + 0.78 * v.horiz);
  controls.target.copy(look);
  controls.minDistance = 90;
  controls.maxDistance = 720;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = 1.25;
  controls.update();
  stats.height = v.y;
  stats.ground = Math.round(groundY);
  stats.pitch = Math.round(Math.atan2(v.y - v.lookY, v.horiz) * 180 / Math.PI * 10) / 10;
}

function clampCamera() {
  const { camera, controls } = sceneApi;
  if (camera.position.y < 18) camera.position.y = 18;
  const dist = camera.position.distanceTo(controls.target);
  if (dist > controls.maxDistance) {
    camera.position.lerpVectors(controls.target, camera.position, controls.maxDistance / dist);
  }
}

function applyGrade() {
  const { renderer } = sceneApi;
  world.background = new THREE.Color(0x9eb4c4);
  // The day preset fades to white from 900 m, which washes the photo out.
  // Keep only a faint horizon fade well beyond the drone view.
  world.fog = new THREE.Fog(0xb7c6d0, 2200, 7000);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  if (!world.environment) world.environment = skyEnv(renderer);
  world.traverse((obj) => {
    if (obj.isDirectionalLight) obj.intensity = 1.35;
    if (obj.isHemisphereLight) obj.intensity = 0.45;
    if (obj.userData?.kind !== 'tower' || !obj.material?.isMeshStandardMaterial) return;
    obj.material.envMapIntensity = 0.42;
    obj.material.roughness = Math.min(obj.material.roughness ?? 0.6, 0.5);
    obj.material.metalness = Math.max(obj.material.metalness ?? 0, 0.06);
    obj.material.needsUpdate = true;
  });
}

function skyEnv(renderer) {
  const room = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(20, 20, 12),
    new THREE.MeshBasicMaterial({ color: 0xa9c0d0, side: THREE.BackSide }),
  );
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(20, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x6e655c }),
  );
  ground.position.y = -1;
  room.add(sky, ground, new THREE.HemisphereLight(0xd5e4ef, 0x8d7b68, 1));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  return tex;
}

function addContactShadows() {
  if (contacts.length || !towerPoints.length) return;
  const geo = new THREE.CircleGeometry(1, 28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x1a1814, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false,
  });
  for (const [x, z] of towerPoints) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.35, z);
    mesh.scale.setScalar(34);
    mesh.userData.kind = 'tower';
    mesh.renderOrder = 2;
    world.add(mesh);
    contacts.push(mesh);
  }
}

function fallback(message) {
  clearInterval(attribTimer);
  attribOn = false;
  if (tiles) {
    world?.remove(tiles.group);
    tiles.dispose();
    tiles = null;
  }
  contacts.forEach((mesh) => mesh.removeFromParent());
  contacts.length = 0;
  showOsm();
  sceneApi?.setLight('day');
  attrib.hidden = true;
  stats.mode = 'fallback';
  showNote(message);
  clearRootCache();
}

function paintAttributions() {
  if (!tiles || stats.mode !== 'google') return;
  const list = [];
  tiles.getAttributions(list);
  const text = list.filter((item) => item.type !== 'image').map((item) => item.value).filter(Boolean).join(' · ');
  if (text || (tiles.visibleTiles && tiles.visibleTiles.size > 0)) attribOn = true;
  if (!attribOn) return;
  attribText.textContent = text || '© Google';
  attribLogo.src = LOGO;
  attribLogo.alt = 'Google';
  attrib.hidden = false;
}

function colorFor(apt) {
  return apt.status === 'available' ? '#2f9e44' : '#8a8f98';
}

let sceneApi = null;
let apartments = [];

function openTower(id) {
  const floor = apartments.filter((apt) => apt.block === id && apt.floor === 19);
  sceneApi.highlightTower(id);
  sceneApi.focusTower(id);
  if (floor.length) sceneApi.buildFloor(id, 19, floor, colorFor);
  const free = floor.filter((apt) => apt.status === 'available').length;
  card.hidden = false;
  card.textContent = `ბლოკი ${id} · სართული 19 · თავისუფალი: ${free}`;
}

async function boot() {
  const ctx = await (await fetch('/data/context.json')).json();
  siteRing = ctx.site?.boundary || [];
  towerPoints = (ctx.towers || []).map((T) => [T.x, T.z]);
  try { apartments = (await loadApartments('/')).apartments || []; } catch { apartments = []; }
  const narrow = matchMedia('(max-width: 700px)').matches;
  sceneApi = await createScene(view, ctx, {
    weak: narrow,
    onPick(hit) {
      if (!hit) { card.hidden = true; return; }
      if (hit.kind === 'tower') openTower(hit.id);
      if (hit.kind === 'apt') {
        const apt = apartments.find((item) => item.id === hit.id);
        card.hidden = false;
        card.textContent = apt ? `ბინა ${apt.number ?? apt.no ?? apt.id}` : `ბინა ${hit.id}`;
      }
    },
  });
  sceneApi.setLight('day');
  sceneApi.controls.addEventListener('start', () => { userMoved = true; });
  window.addEventListener('resize', () => { if (tiles && dronePlaced && !userMoved) placeDrone(stats.ground || 0); });
  const renderer = sceneApi.renderer;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    world = scene;
    frames += 1;
    if (tiles) {
      try {
        tiles.setCamera(camera);
        tiles.setResolutionFromRenderer(camera, renderer);
        tiles.update();
        stats.visible = tiles.visibleTiles ? tiles.visibleTiles.size : 0;
        settle();
        clampCamera();
        if (shadowFrames < 40) {
          renderer.shadowMap.needsUpdate = true;
          shadowFrames += 1;
        }
      } catch (error) {
        fallback(redact(error?.message || 'Google tiles failed'));
      }
    }
    render(scene, camera);
  };
  // The main scene draws only while the camera moves. Tile streaming needs a frame every tick.
  (function pump() {
    requestAnimationFrame(pump);
    if (tiles) sceneApi.request();
  }());
}

async function startGoogle() {
  // Deep links do not start tiles. Only this click does.
  if (started) return;
  const reason = blockedReason();
  if (reason) {
    showNote(reason === 'hidden' ? 'ჩანართი ფონურია — რუკა არ ჩაიტვირთა.' : 'ეს გარემო რუკას არ ტვირთავს.');
    return;
  }
  if (!readRootCache() && throttled()) {
    showNote('რუკა ცოტა ხნის წინ უკვე მოითხოვა. სცადეთ თავიდან.');
    return;
  }
  if (!world) {
    showNote('სცენა ჯერ იტვირთება.');
    return;
  }
  const token = String(import.meta.env.VITE_GOOGLE_MAPS_KEY || '').trim();
  if (!token) {
    stats.mode = 'fallback';
    showNote('Google Map Tiles key is not set for this build.');
    return;
  }
  started = true;
  button.disabled = true;
  if (!readRootCache()) armThrottle();
  try { await MeshoptDecoder.ready; } catch { /* the glTF plugin still tries the other decoders */ }

  const lat = ORIGIN[0] * Math.PI / 180;
  const lon = ORIGIN[1] * Math.PI / 180;
  tiles = new TilesRenderer();
  tiles.accelerateRaycast = false;
  tiles.registerPlugin(new GoogleCloudAuthPlugin({
    apiToken: token,
    autoRefreshToken: false,
    logoUrl: LOGO,
    useRecommendedSettings: true,
  }));
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const ktx2 = new KTX2Loader();
  ktx2.setTranscoderPath(`${import.meta.env.BASE_URL}basis/`);
  ktx2.detectSupport(sceneApi.renderer);
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco, ktxLoader: ktx2, meshoptDecoder: MeshoptDecoder }));
  // Our scene is +X east, +Z south. The plugin's default frame is +X west, +Z north.
  tiles.registerPlugin(new ReorientationPlugin({ lat, lon, height: 0, azimuth: Math.PI, recenter: true }));
  const sharp = window.innerWidth >= 1100;
  // Stay coarse until the plot is seated. A fine error target from the first frame
  // drops the parent tiles before the drone camera can see them.
  tiles.errorTarget = 16;
  tiles.maxDepth = Infinity;
  const cache = tiles.lruCache;
  const gb = 1024 ** 3;
  if (sharp) {
    cache.minBytesSize = 0.6 * gb;
    cache.maxBytesSize = 1.2 * gb;
    cache.maxSize = 12000;
  } else {
    cache.minBytesSize = 0.22 * gb;
    cache.maxBytesSize = 0.5 * gb;
    cache.maxSize = 5000;
  }
  sceneApi.camera.far = 8000;
  sceneApi.camera.updateProjectionMatrix();
  // High enough to see the tiles before they are dropped onto the plot.
  sceneApi.camera.position.set(-330 * 1.75, 260 * 1.75, 420 * 1.75);
  sceneApi.controls.target.set(0, 45, 10);
  sceneApi.controls.update();
  applyGrade();
  addContactShadows();
  if (sharp) sceneApi.renderer.shadowMap.enabled = true;
  world.add(tiles.group);
  tiles.addEventListener('load-model', ({ scene }) => {
    if (stats.mode !== 'google' || !scene) return;
    presentPhoto(scene);
    settle();
  });
  tiles.addEventListener('load-error', (event) => {
    const status = stats.errorStatus;
    const rootFailed = !event.tile;
    if (rootFailed || status === 401 || status === 403 || status === 429) fallback(googleMessage(event));
  });
  stats.mode = 'google';
  sceneApi.request();
  attribTimer = setInterval(() => { if (tiles && stats.mode === 'google') paintAttributions(); }, 1000);
}

button.addEventListener('click', () => { startGoogle(); });

boot().catch((error) => {
  showNote(redact(error?.message || 'scene failed'));
});
