// The 3D view's picture is the white SharePoint facade isometry.
// Floor shapes stay the paths from biograpi.ge /ka/block/hisni/hi1.
// The SVG viewBox maps that page's coordinates onto the larger white file
// (scale 16/9, origin shifted by +53.81, -110.333). Green and red are ours.

import { floorIsGreen } from './floor-match.js';

const BASE = import.meta.env.BASE_URL;
const GREEN = 'rgba(139, 155, 70, 0.55)';
const RED = 'rgba(210, 42, 36, 0.55)';

export async function createIsometryView(opts) {
  const root = document.querySelector('#isometry-view');
  const svg = document.querySelector('#iso-svg');
  const tip = document.querySelector('#iso-tip');
  if (!root || !svg) return null;
  const cfg = await (await fetch(`${BASE}data/isometry-floors.json`)).json();
  if (cfg.viewBox) svg.setAttribute('viewBox', cfg.viewBox.join(' '));

  function draw() {
    const floors = cfg.floors.map((band) => {
      const free = floorIsGreen(opts.apartments(), band.block, band.floor);
      const fill = free ? GREEN : RED;
      const label = `${opts.towerName(band.block)} ${opts.t('floor')} ${band.floor}`;
      return `<path class="iso-floor ${free ? 'is-free' : 'is-sold'}" data-block="${band.block}" data-floor="${band.floor}" d="${band.d}" fill="${fill}" tabindex="-1" role="button" aria-label="${label}"/>`;
    });
    const roofs = cfg.roofs.map((r) => {
      const label = opts.t('roofTypes');
      return `<rect class="iso-roof" data-block="${r.block}" data-roof="1" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" tabindex="-1" role="button" aria-label="${label}"/>`;
    });
    const badges = cfg.badges.map((b) => {
      const has = opts.block(b.id)?.has_data;
      const fill = has ? '#8B9B46' : '#1c1322';
      const color = has ? '#1c1322' : '#f4efe4';
      return `<g class="iso-badge" pointer-events="none" aria-hidden="true"><circle cx="${b.x}" cy="${b.y}" r="28" fill="${fill}" stroke="rgba(255,255,255,.92)" stroke-width="3"/><text x="${b.x}" y="${b.y}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="${b.id.length > 2 ? 16 : 18}" font-weight="700" font-family="PingL, Effra, system-ui, sans-serif">${b.id}</text></g>`;
    });
    svg.innerHTML = floors.join('') + roofs.join('') + badges.join('');
  }

  function tipFor(el, ev) {
    if (!el || !tip) { if (tip) tip.hidden = true; return; }
    tip.hidden = false;
    if (el.dataset.roof) tip.textContent = opts.t('roofTypes');
    else tip.textContent = `${opts.t('floor')} ${el.dataset.floor}`;
    const box = root.getBoundingClientRect();
    tip.style.left = `${Math.min(box.width - 120, Math.max(8, ev.clientX - box.left + 14))}px`;
    tip.style.top = `${Math.min(box.height - 48, Math.max(8, ev.clientY - box.top + 14))}px`;
  }

  svg.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.iso-roof, .iso-floor');
    tipFor(el, e);
  });
  svg.addEventListener('pointerleave', () => { if (tip) tip.hidden = true; });
  svg.addEventListener('click', (e) => {
    const floor = e.target.closest?.('.iso-floor');
    if (floor) { opts.onFloor(floor.dataset.block, +floor.dataset.floor); return; }
    const roof = e.target.closest?.('.iso-roof');
    if (roof) opts.onRoof?.(roof.dataset.block);
  });

  draw();
  return {
    show() { root.hidden = false; draw(); },
    hide() { root.hidden = true; if (tip) tip.hidden = true; },
    refresh() { if (!root.hidden) draw(); },
  };
}
