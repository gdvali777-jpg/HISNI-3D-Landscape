import './real360.css';
import * as THREE from 'three';
import { createScene } from './scene.js';
import { loadApartments } from './data/adapter.js';

// Unlinked test page. The three drone panoramas already used by the 360 tour.
// No Google tiles.

const view = document.querySelector('#view');
const note = document.querySelector('#note');
const card = document.querySelector('#card');
const buttons = [...document.querySelectorAll('#views button')];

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

function colorFor(apt) {
  return apt.status === 'available' ? '#2f9e44' : '#8a8f98';
}

function openTower(id) {
  const floor = apartments.filter((apt) => apt.block === id && apt.floor === 19);
  sceneApi.highlightTower(id);
  sceneApi.focusTower(id);
  if (floor.length) sceneApi.buildFloor(id, 19, floor, colorFor);
  const free = floor.filter((apt) => apt.status === 'available').length;
  card.hidden = false;
  card.textContent = `ბლოკი ${id} · სართული 19 · თავისუფალი: ${free}`;
}

function presentPhoto() {
  if (!world || !sceneApi) return;
  world.fog = null;
  const renderer = sceneApi.renderer;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  world.traverse((obj) => {
    if (obj.geometry?.type !== 'SphereGeometry') return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (!mat?.isMaterial || !mat.map || mat.userData.realPhoto) continue;
      mat.toneMapped = false;
      mat.fog = false;
      mat.userData.realPhoto = true;
      mat.needsUpdate = true;
    }
  });
}

function showView(n) {
  const id = String(n);
  if (!sceneApi || !['1', '2', '3'].includes(id)) return;
  current = Number(id);
  stats.view = current;
  card.hidden = true;
  note.hidden = false;
  note.textContent = 'იტვირთება…';
  buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.view === id)));
  sceneApi.setRealView(id);
  presentPhoto();
}

buttons.forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));

async function boot() {
  const ctx = await (await fetch('/data/context.json')).json();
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
  const renderer = sceneApi.renderer;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    world = scene;
    frames += 1;
    try { presentPhoto(); } catch { /* a grade miss must not stop the picture */ }
    render(scene, camera);
    if (note.textContent === 'იტვირთება…') {
      const sky = scene.children.find((obj) => obj.geometry?.type === 'SphereGeometry' && obj.material?.map);
      if (sky?.material.map.image) note.hidden = true;
    }
  };
  const asked = new URLSearchParams(location.search).get('view');
  showView(asked === '2' || asked === '3' ? asked : '1');
}

boot().catch((error) => {
  note.hidden = false;
  note.textContent = error?.message || 'scene failed';
});
