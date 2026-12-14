// Floor, interior, lobby and gallery photos. Loaded on the first tap, not with the landing page.

export function createLightbox({ $, t, esc }) {
  let viewer = null;

  function ensure() {
    let box = $('#shot-lightbox');
    if (box) return box;
    box = document.createElement('dialog');
    box.id = 'shot-lightbox';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.innerHTML = `<div class="shot-lightbox-bar"><p class="shot-lightbox-note"></p><button type="button" class="shot-lightbox-x" aria-label="${esc(t('close'))}">×</button></div><div class="shot-lightbox-stage"><button type="button" class="shot-lightbox-prev" aria-label="${esc(t('interiorPrev'))}">‹</button><img alt=""><button type="button" class="shot-lightbox-next" aria-label="${esc(t('interiorNext'))}">›</button></div>`;
    document.body.appendChild(box);
    for (const [sel, act] of [
      ['.shot-lightbox-x', () => close()],
      ['.shot-lightbox-prev', () => step(-1)],
      ['.shot-lightbox-next', () => step(1)],
    ]) {
      const btn = box.querySelector(sel);
      let start = null;
      let handled = false;
      btn.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; handled = false; });
      btn.addEventListener('pointerup', (e) => {
        if (!start) return;
        const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10;
        start = null;
        if (moved) return;
        // Touch can drop the click that follows a drag. Act on the release itself.
        handled = true;
        act();
      });
      btn.addEventListener('click', (e) => {
        if (!handled) { act(); return; }
        handled = false;
        e.preventDefault();
        e.stopPropagation();
      });
    }
    const stage = box.querySelector('.shot-lightbox-stage');
    let swipe = null;
    let swallowClick = false;
    let swallowTimer = 0;
    const clearSwallow = () => { swallowClick = false; clearTimeout(swallowTimer); };
    const armSwallow = () => {
      swallowClick = true;
      clearTimeout(swallowTimer);
      // Only the click that belongs to this drag. A later tap must not wait out a long guard.
      swallowTimer = setTimeout(clearSwallow, 32);
    };
    document.addEventListener('pointerdown', clearSwallow, true);
    document.addEventListener('click', (e) => {
      if (!swallowClick) return;
      clearSwallow();
      if (e.target.closest?.('.shot-lightbox-x, .shot-lightbox-prev, .shot-lightbox-next')) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      swipe = { x: e.clientX, y: e.clientY };
    });
    stage.addEventListener('pointerup', (e) => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (dy > 72 && Math.abs(dy) > Math.abs(dx)) { armSwallow(); close(); return; }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) { armSwallow(); step(dx < 0 ? 1 : -1); }
    });
    return box;
  }

  function paint() {
    if (!viewer) return;
    const box = ensure();
    const slide = viewer.slides[viewer.index];
    const img = box.querySelector('img');
    img.src = slide.src;
    img.alt = slide.alt;
    box.querySelector('.shot-lightbox-note').textContent = slide.caption;
    box.querySelector('.shot-lightbox-x').setAttribute('aria-label', t('close'));
    box.querySelector('.shot-lightbox-prev').setAttribute('aria-label', t('interiorPrev'));
    box.querySelector('.shot-lightbox-next').setAttribute('aria-label', t('interiorNext'));
    box.hidden = false;
    if (!box.open) box.showModal();
  }

  function open(slides, index) {
    if (!slides.length) return;
    viewer = { slides, index: Math.max(0, Math.min(index, slides.length - 1)) };
    paint();
  }

  function close() {
    viewer = null;
    const box = $('#shot-lightbox');
    if (!box) return;
    box.hidden = true;
    if (box.open) box.close();
  }

  function step(delta) {
    if (!viewer?.slides.length) return;
    const n = viewer.slides.length;
    viewer.index = (viewer.index + delta + n) % n;
    paint();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !viewer) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }, true);

  return { open, close };
}
