// Smoke for the QA rounds that already shipped, plus RG-7 and RG-8.
// Widths come from playwright.smoke.config.js: 1440, 768, 390, 360.
import { test, expect } from '@playwright/test';

const phone = (info) => info.project.name !== 'desktop';

async function openRenderBlock(page, id) {
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator(`#block-menu button[data-block="${id}"]`).click();
  await page.locator('#render-svg [data-floor="35"]').first().waitFor();
}

// Height of a floor at its centre (a curved floor's box also holds the curve).
function floorThickness(el) {
  const r = el.getBoundingClientRect();
  if (el.points.length < 10) return r.height;
  const ctm = el.getScreenCTM();
  const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
  const half = pts.length / 2;
  return Math.abs(pts[pts.length - 1 - Math.floor(half / 2)].y - pts[Math.floor(half / 2)].y);
}

async function clickFloor(page, floor) {
  const point = await page.locator(`#render-svg .floor-paint[data-floor="${floor}"], #render-svg .floor-band[data-floor="${floor}"]`).first().evaluate((el) => {
    const ctm = el.getScreenCTM();
    const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
    // A measured floor is a top curve then a bottom curve: take the middle of the floor at its centre.
    if (pts.length >= 10) {
      const half = pts.length / 2;
      const a = pts[Math.floor(half / 2)];
      const b = pts[pts.length - 1 - Math.floor(half / 2)];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  });
  await page.mouse.click(point.x, point.y);
}

test('commit marker is present', async ({ page }) => {
  await page.goto('/?view=render');
  await expect(page.locator('meta[name="hisni-commit"]')).toHaveAttribute('content', /.+/);
});

test('invalid quality is dropped from the address', async ({ page }) => {
  await page.goto('/?view=render&quality=%3Cimg%20src=x%20onerror=alert(1)%3E');
  await expect(page).not.toHaveURL(/quality=|onerror/i);
  await expect(page.locator('#render-img')).toHaveAttribute('src', /ext-cam-04/);
});

test('render view: infrastructure is level with the phone button (left on phones, in the bottom-right row on desktop)', async ({ page }) => {
  await page.goto('/?view=render');
  await expect(page.locator('#render-img')).toBeVisible();
  const btn = page.locator('#places-btn');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('ინფრასტრუქტურა');
  const fit = await page.evaluate(() => {
    const a = document.querySelector('#places-btn').getBoundingClientRect();
    const phone = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const tools = document.querySelector('.tools').getBoundingClientRect();
    const spin = document.querySelector('.render-spin')?.getBoundingClientRect();
    const map = document.querySelector('#map-share')?.getBoundingClientRect();
    const hit = (r) => r && r.width > 2 && a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
    return {
      left: a.left,
      dy: Math.abs((a.top + a.height / 2) - (phone.top + phone.height / 2)),
      tools: hit(tools),
      phone: hit(phone),
      spin: hit(spin),
      map: hit(map),
      inside: a.left >= -1 && a.right <= innerWidth + 1,
      phoneOnRight: phone.left > innerWidth / 2,
      wide: innerWidth >= 820,
      beforePhone: a.right <= phone.left,
      panel: hit(document.querySelector('.render-panel')?.getBoundingClientRect()),
    };
  });
  expect(fit.dy).toBeLessThanOrEqual(2);
  expect(fit.tools).toBe(false);
  expect(fit.phone).toBe(false);
  expect(fit.spin).toBe(false);
  expect(fit.map).toBe(false);
  expect(fit.inside).toBe(true);
  if (fit.wide) {
    expect(fit.beforePhone).toBe(true);
    expect(fit.panel).toBe(false);
  } else if (fit.phoneOnRight) expect(fit.left).toBeLessThanOrEqual(12);
  await btn.click();
  await expect(page.locator('#places-panel')).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
});

test('the infrastructure button sits in the bottom bar after the project name', async ({ page }) => {
  await page.goto('/?view=3d');
  await expect(page.locator('#places-btn')).toHaveText('ინფრასტრუქტურა');
  const order = await page.evaluate(() => {
    const bar = document.querySelector('.layers');
    const ids = [...bar.querySelectorAll('#layers-toggle, #hisni-panel, #places-btn')].map((el) => el.id);
    const burger = document.querySelector('#layers-toggle').getBoundingClientRect();
    const places = document.querySelector('#places-btn').getBoundingClientRect();
    const hisni = document.querySelector('#hisni-panel');
    const hisniBox = hisni.getBoundingClientRect();
    const hisniVisible = getComputedStyle(hisni).display !== 'none';
    return {
      ids,
      afterBurger: places.left >= burger.right - 4,
      sameRow: Math.abs(places.top - burger.top) < 16,
      afterHisni: !hisniVisible || places.left >= hisniBox.right - 4,
    };
  });
  expect(order.ids).toEqual(['layers-toggle', 'hisni-panel', 'places-btn']);
  expect(order.afterBurger).toBe(true);
  expect(order.sameRow).toBe(true);
  expect(order.afterHisni).toBe(true);
  await page.locator('#places-btn').click();
  await expect(page.locator('#places-panel')).toBeVisible();
  await expect(page.locator('#places-btn')).toHaveAttribute('aria-expanded', 'true');
});

test('the 3D model marks the nearest metro, school and bus stop', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.waitForFunction(() => {
    const on = [...document.querySelectorAll('.label.poi.poi-on')];
    return on.length === 3 && on.every((el) => getComputedStyle(el).display !== 'none' && el.querySelector('.poi-name')?.textContent);
  }, null, { timeout: 20000 });
  const places = await page.evaluate(() => [...document.querySelectorAll('.label.poi.poi-on')].map((el) => ({
    cat: [...el.classList].find((c) => !['label', 'poi', 'poi-on', 'is-compact', 'is-icon', 'is-hot'].includes(c)),
    name: el.querySelector('.poi-name').textContent,
  })));
  expect(places.map((p) => p.cat).sort()).toEqual(['bus', 'metro', 'school']);
  expect(places.find((p) => p.cat === 'metro').name).toContain('ისანი');
  expect(places.find((p) => p.cat === 'school').name).toContain('87');
  expect(places.find((p) => p.cat === 'bus').name).toContain('ისანი');
  await page.locator('#places-btn').click();
  await page.locator('#places-cats [data-cat="metro"]').click();
  await expect.poll(() => page.locator('.label.poi.metro.poi-on').count()).toBe(0);
});

test('maps link, places name, and block wording stay', async ({ page }) => {
  await page.goto('/?view=3d');
  const map = page.locator('#map-share a[href="https://maps.app.goo.gl/FuXM3omkpV5rqm5J7"]');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', /noopener/);
  await expect(page.locator('#places-btn')).toHaveText('ინფრასტრუქტურა');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="IV"]').click();
  await expect(page.locator('#explorer')).toContainText('გაყიდვები მალე დაიწყება');
  await expect(page.locator('#crumbs')).not.toContainText('თაუერ');
});

test('the block close control stays inside the viewport', async ({ page }) => {
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="I"]').click();
  const x = page.locator('.crumb-x');
  await expect(x).toBeVisible();
  const box = await x.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
});

test('the floor list stays available', async ({ page }) => {
  await page.goto('/?view=block&tower=II');
  const floor = page.locator('#explorer .floor-grid button[data-floor="35"]');
  await floor.scrollIntoViewIfNeeded();
  await expect(floor).toBeVisible();
});

test('the last apartment row stays inside the list', async ({ page }) => {
  await page.goto('/?view=floor&tower=III&floor=16');
  const last = page.locator('#explorer .apt-list > *').last();
  await expect(last).toBeAttached();
  await last.scrollIntoViewIfNeeded();
  const box = await last.boundingBox();
  const ex = await page.locator('#explorer').boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(ex.y + ex.height + 2);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
});

test('desktop: a floor tap opens that floor and does not zoom', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await openRenderBlock(page, 'II');
  const before = await page.locator('#render-svg .floor-band[data-floor="20"]').evaluate((el) => el.getBoundingClientRect().height);
  expect(before).toBeGreaterThanOrEqual(23.5);
  const stage = page.locator('#render-stage');
  const transform = await stage.evaluate((el) => el.style.transform);
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.45);
  await page.mouse.wheel(0, 240);
  expect(await stage.evaluate((el) => el.style.transform)).toBe(transform);
  await clickFloor(page, '20');
  await expect(page.locator('#floor-range')).toBeHidden();
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 20');
});

async function scenePoint(page, block, floor) {
  await page.waitForFunction(() => window.__hisni?.S?.floorScreenPoint, null, { timeout: 50000 });
  return page.evaluate(({ block, floor }) => window.__hisni.S.floorScreenPoint(block, floor), { block, floor });
}
async function stableScenePoint(page, block, floor) {
  let prev = null;
  for (let i = 0; i < 10; i++) {
    const point = await scenePoint(page, block, floor);
    if (point && prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 3) return point;
    prev = point;
    await page.waitForTimeout(250);
  }
  return prev;
}
async function assertOnCanvas(page, point) {
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { tag: el?.tagName || '', id: el?.id || '', cls: el?.className?.toString?.() || '' };
  }, point);
  expect(hit.tag, `${hit.id} ${hit.cls}`).toBe('CANVAS');
}
async function tapScene(page, point) {
  await page.evaluate(({ x, y }) => {
    const canvas = document.querySelector('#viewport canvas');
    const fire = (type) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' }));
    fire('pointerdown');
    fire('pointerup');
  }, point);
}
async function tapFloor(page, block, floor) {
  const point = await page.evaluate(({ block, floor }) => {
    const hit = window.__hisni.S.floorScreenPoint(block, floor);
    if (!hit) return null;
    const canvas = document.querySelector('#viewport canvas');
    const fire = (type) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: hit.x, clientY: hit.y, pointerId: 1, pointerType: 'mouse' }));
    fire('pointerdown');
    fire('pointerup');
    return hit;
  }, { block, floor });
  expect(point, `${block} floor ${floor}`).toBeTruthy();
  return point;
}

test('desktop 3d: the white elevation is gone and a floor tap opens that floor', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#isometry-view')).toBeHidden();
  await expect(page.locator('#viewport canvas')).toBeVisible();
  const point = await scenePoint(page, 'II', 20);
  await assertOnCanvas(page, point);
  await tapScene(page, point);
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 20');
  await expect(page.locator('#scene-range')).toBeHidden();
  await page.waitForFunction(() => {
    const s = window.__hisni.S.cutawayState();
    return s && s.id === 'II' && s.floor === 20 && s.roof === false && s.ghost === false && s.floorsAbove === 0 && s.apts > 0 && s.overhead;
  });
  await page.locator('#crumbs button[data-go="block"]').click();
  await page.waitForFunction(() => window.__hisni.S.cutawayState() == null);
});

test('phone render: first tap zooms a 10-floor range, second tap opens that floor', async ({ page }, info) => {
  test.skip(!phone(info), '768 and below');
  const block = info.project.name === '360' ? 'III' : 'II';
  await openRenderBlock(page, block);
  const overview = await page.locator(`#render-svg .floor-paint[data-floor="35"]`).evaluate(floorThickness);
  expect(overview).toBeLessThan(20);
  await clickFloor(page, '35');
  const label = page.locator('#floor-range');
  await expect(label).toBeVisible();
  await expect(label).toHaveAttribute('data-lo', '27');
  await expect(label).toHaveAttribute('data-hi', '36');
  await expect(label).toContainText('სართულები 27–36');
  await expect(page.locator('#explorer')).toBeHidden();
  const zoomed = await page.locator('#render-svg .floor-paint[data-floor="35"], #render-svg .floor-band[data-floor="35"]').first().evaluate(floorThickness);
  expect(zoomed).toBeGreaterThanOrEqual(22);
  expect(zoomed).toBeLessThanOrEqual(34);
  await clickFloor(page, '35');
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 35');
  await expect(page.locator('#explorer .eyebrow')).not.toContainText('სართული 36');
});

test('phone render: a downward swipe moves the range to lower floors', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await openRenderBlock(page, 'II');
  await clickFloor(page, '35');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '27');
  const start = await page.locator('#render-svg [data-floor="30"]').first().evaluate((el) => {
    const ctm = el.getScreenCTM();
    const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  });
  const x = start.x;
  const y = start.y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 160, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '22');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '31');
});

test('phone 3d: first tap frames a floor range, second tap opens that floor', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.waitForFunction(() => window.__hisni?.S?.fitBlock, null, { timeout: 50000 });
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="II"]').click();
  await page.waitForTimeout(1100);
  const point = await stableScenePoint(page, 'II', 35);
  await assertOnCanvas(page, point);
  await tapFloor(page, 'II', 35);
  const label = page.locator('#scene-range');
  await expect(label).toBeVisible();
  await expect(label).toHaveAttribute('data-lo', '27');
  await expect(label).toHaveAttribute('data-hi', '36');
  await expect(label).toContainText('სართულები 27–36');
  await expect(page.locator('#explorer')).toHaveClass(/is-collapsed/);
  await stableScenePoint(page, 'II', 35);
  await tapFloor(page, 'II', 35);
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 35');
  await page.waitForFunction(() => {
    const s = window.__hisni.S.cutawayState();
    return s && s.floor === 35 && s.roof === false && s.floorsAbove === 0 && s.apts > 0 && s.overhead;
  });
});

async function rangeFit(page, block, lo, hi) {
  return page.evaluate(({ block, lo, hi }) => {
    const points = [];
    for (let floor = lo; floor <= hi; floor++) points.push(window.__hisni.S.floorScreenPoint(block, floor));
    const explorer = document.querySelector('#explorer')?.getBoundingClientRect();
    const header = document.querySelector('.header')?.getBoundingClientRect();
    const label = document.querySelector('#scene-range');
    const legend = document.querySelector('#scene-legend');
    const labelBox = label && !label.hidden ? label.getBoundingClientRect() : null;
    const legendBox = legend && !legend.hidden ? legend.getBoundingClientRect() : null;
    const ys = points.filter(Boolean).map((p) => p.y);
    const gaps = [];
    for (let i = 1; i < ys.length; i++) gaps.push(Math.abs(ys[i - 1] - ys[i]));
    const overlap = !!(labelBox && legendBox && labelBox.right > legendBox.left && labelBox.left < legendBox.right && labelBox.bottom > legendBox.top && labelBox.top < legendBox.bottom);
    return {
      missing: points.filter((p) => !p).length,
      abovePanel: points.every((p) => p && (!explorer || explorer.height < 8 || p.y < explorer.top - 2)),
      belowHeader: points.every((p) => p && (!header || p.y > header.bottom + 2)),
      minGap: gaps.length ? Math.min(...gaps) : 0,
      overlap,
    };
  }, { block, lo, hi });
}

test('phone 3d: floors 27–36 stay above the bottom panel', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  for (const block of ['I', 'II']) {
    await page.goto('/?view=3d');
    await page.waitForFunction(() => window.__hisni?.S?.fitBlock, null, { timeout: 50000 });
    await page.locator('#block-btn').click();
    await page.locator(`#block-menu button[data-block="${block}"]`).click();
    await page.waitForTimeout(1100);
    const point = await stableScenePoint(page, block, 35);
    await assertOnCanvas(page, point);
    await tapFloor(page, block, 35);
    await expect(page.locator('#scene-range')).toHaveAttribute('data-lo', '27');
    await expect.poll(async () => {
      const fit = await rangeFit(page, block, 27, 36);
      return fit.missing === 0 && fit.abovePanel && fit.belowHeader && fit.minGap >= 24 && !fit.overlap;
    }, { timeout: 8000 }).toBe(true);
    await page.evaluate((id) => window.__hisni.S.focusFloorSpan(id, 6, 15), block);
    await expect.poll(async () => {
      const fit = await rangeFit(page, block, 6, 15);
      return fit.missing === 0 && fit.belowHeader;
    }, { timeout: 4000 }).toBe(true);
  }
});

test('apartment card shows every drone direction for that floor', async ({ page }) => {
  await page.goto('/?apt=B1-16-171');
  const view = page.locator('#apt-card .floor-view');
  await expect(view).toBeVisible({ timeout: 50000 });
  await expect(view).toContainText('ამ სართულის ყველა მხარე');
  await expect(view).not.toContainText('უახლოესი კადრი');
  const imgs = view.locator('img');
  expect(await imgs.count()).toBeGreaterThanOrEqual(8);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  const check = await page.evaluate(() => ({
    near: window.__hisni.droneFor('I', 3),
    exact: window.__hisni.droneFor('I', 16),
    none: window.__hisni.droneFor('IV', 16),
  }));
  expect(check.near.nearest).toBe(true);
  expect(check.near.floor).toBe(6);
  expect(check.exact.nearest).toBe(false);
  expect(check.exact.photos.length).toBeGreaterThanOrEqual(8);
  expect(check.none).toBeNull();
  await page.goto('/?apt=B1-36-511');
  await expect(page.locator('#apt-card .floor-view')).toContainText('უახლოესი კადრი, სართული 31', { timeout: 50000 });
});

test('apartment card links the official floor and apartment PDFs', async ({ page }) => {
  await page.goto('/?apt=B1-16-171');
  const floor = page.locator('#apt-card a.plan-pdf[data-kind="floor"]');
  const unit = page.locator('#apt-card a.plan-pdf[data-kind="unit"]');
  await expect(floor).toBeVisible({ timeout: 50000 });
  await expect(floor).toHaveAttribute('href', /plans\/sales\/I\/floor-16\.pdf/);
  await expect(unit).toHaveAttribute('href', /plans\/sales\/I\/unit-01\.pdf/);
  await page.goto('/?apt=B2-16-191');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toHaveAttribute('href', /plans\/sales\/II\/floor-16\.pdf/);
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="unit"]')).toHaveAttribute('href', /plans\/sales\/II\/t2-unit-01\.pdf/);
});

test('the apartment card does not show a combined plan', async ({ page }) => {
  await page.goto('/?apt=B1-06-004');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible({ timeout: 50000 });
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="unit"]')).toBeVisible();
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="combined"]')).toHaveCount(0);
  await expect(page.locator('#apt-card')).not.toContainText('გაერთიანებული გეგმა');
  await page.goto('/?lang=en&apt=B1-06-004');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible({ timeout: 50000 });
  await expect(page.locator('#apt-card')).not.toContainText('Combined plan');
  await page.goto('/?lang=ru&apt=B1-06-012');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible({ timeout: 50000 });
  await expect(page.locator('#apt-card')).not.toContainText('План объединения');
  await page.goto('/?apt=B2-16-191');
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="floor"]')).toBeVisible({ timeout: 50000 });
  await expect(page.locator('#apt-card a.plan-pdf[data-kind="combined"]')).toHaveCount(0);
});

test('apartment card shows illustrative interiors for the type', async ({ page }) => {
  await page.goto('/?apt=B3-06-001');
  const view = page.locator('#apt-card .interior-view');
  await expect(view).toBeVisible({ timeout: 50000 });
  await expect(view).toContainText('სამაგალითო');
  const imgs = view.locator('img');
  expect(await imgs.count()).toBeGreaterThan(0);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  await page.goto('/?apt=B1-06-001');
  await expect(page.locator('#apt-card .interior-view')).toBeVisible();
  await expect(page.locator('#apt-card .apt-price')).toHaveCount(0);
});

test('tapping an interior photo opens the lightbox', async ({ page }, info) => {
  await page.goto('/?apt=B3-06-001');
  const shot = page.locator('#apt-card .interior-view .floor-shot').first();
  await shot.scrollIntoViewIfNeeded();
  await shot.click();
  const box = page.locator('#shot-lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('.shot-lightbox-note')).toContainText('სამაგალითო');
  const close = box.locator('.shot-lightbox-x');
  const next = box.locator('.shot-lightbox-next');
  const prev = box.locator('.shot-lightbox-prev');
  for (const button of [close, next, prev]) {
    const size = await button.boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
  }
  const first = await box.locator('img').getAttribute('src');
  await next.click();
  await expect(box.locator('img')).not.toHaveAttribute('src', first);
  const stage = box.locator('.shot-lightbox-stage');
  const bounds = await stage.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 40);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 200, { steps: 8 });
  await page.mouse.up();
  await expect(box).toBeHidden();
  await shot.scrollIntoViewIfNeeded();
  await shot.click();
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&apt=B3-06-001');
    await page.locator('#apt-card .interior-view .floor-shot').first().click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toContainText('Illustrative');
    await page.keyboard.press('Escape');
    await page.goto('/?lang=ru&apt=B3-06-001');
    await page.locator('#apt-card .interior-view .floor-shot').first().click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toContainText('Иллюстрация');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

test('tapping a floor-view photo opens the lightbox', async ({ page }, info) => {
  await page.goto('/?apt=B2-31-477');
  const row = page.locator('#apt-card .floor-view .floor-view-row');
  const shot = row.locator('.floor-shot').first();
  await shot.scrollIntoViewIfNeeded();
  await expect(shot).toBeVisible({ timeout: 50000 });
  const wide = await row.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(wide).toBeGreaterThan(8);
  await row.evaluate((el) => { el.scrollLeft = 176; });
  expect(await row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(8);
  await row.evaluate((el) => { el.scrollLeft = 0; });
  const shotBox = () => row.evaluate((el) => {
    el.scrollLeft = 0;
    const photo = el.querySelector('.floor-shot');
    const img = photo && photo.querySelector('img');
    if (!photo || !img || !img.complete || img.naturalWidth < 1) return null;
    const rect = photo.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }).catch(() => null);
  let start = null;
  let previous = '';
  await expect.poll(async () => {
    const box = await shotBox();
    const key = box ? `${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.width)}` : '';
    const same = Boolean(key) && key === previous;
    previous = key;
    if (same) start = box;
    return same ? 1 : 0;
  }).toBe(1);
  await page.mouse.move(start.x + 40, start.y + 40);
  await page.mouse.down();
  await page.mouse.move(start.x - 120, start.y + 42, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('#shot-lightbox')).toBeHidden();
  const caption = (await shot.locator('span').innerText()).trim();
  await shot.click();
  const box = page.locator('#shot-lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('.shot-lightbox-note')).toHaveText(caption);
  for (const button of [box.locator('.shot-lightbox-x'), box.locator('.shot-lightbox-next'), box.locator('.shot-lightbox-prev')]) {
    let size = null;
    await expect.poll(async () => {
      size = await button.boundingBox();
      return size && size.width > 0 && size.height > 0 ? size.width : 0;
    }).toBeGreaterThan(0);
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
  }
  const first = await box.locator('img').getAttribute('src');
  await box.locator('.shot-lightbox-next').click();
  await expect(box.locator('img')).not.toHaveAttribute('src', first);
  await expect(box.locator('.shot-lightbox-note')).not.toHaveText(caption);
  await box.locator('.shot-lightbox-x').click();
  await expect(box).toBeHidden();
  const plan = await page.locator('#apt-card .plan img').getAttribute('src');
  expect(plan).not.toContain(first.split('/').pop());
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&apt=B2-31-477');
    const en = page.locator('#apt-card .floor-view .floor-shot').first();
    await expect(en.locator('span')).toHaveText(/North|East|South|West/, { timeout: 50000 });
    const enCaption = (await en.locator('span').innerText()).trim();
    await en.click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toHaveText(enCaption);
    await page.keyboard.press('Escape');
    await page.goto('/?lang=ru&apt=B2-31-477');
    const ru = page.locator('#apt-card .floor-view .floor-shot').first();
    await expect(ru.locator('span')).toHaveText(/Север|Восток|Юг|Запад/, { timeout: 50000 });
    const ruCaption = (await ru.locator('span').innerText()).trim();
    await ru.click();
    await expect(page.locator('#shot-lightbox .shot-lightbox-note')).toHaveText(ruCaption);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

async function pointerSwipe(page, dx, dy) {
  const bounds = await page.locator('#shot-lightbox .shot-lightbox-stage').boundingBox();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + Math.min(90, bounds.height / 2);
  await page.evaluate(({ x, y, dx, dy }) => {
    const el = document.elementFromPoint(x, y);
    const fire = (type, cx, cy) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId: 7, pointerType: 'touch',
    }));
    fire('pointerdown', x, y);
    fire('pointerup', x + dx, y + dy);
  }, { x, y, dx, dy });
}

test('a lightbox swipe does not swallow the next tap', async ({ page }) => {
  const check = async (url, shot) => {
    await page.goto(url);
    const thumb = page.locator(shot).first();
    await expect(thumb).toBeVisible({ timeout: 50000 });
    await thumb.click();
    const box = page.locator('#shot-lightbox');
    await expect(box).toBeVisible();
    const before = await box.locator('img').getAttribute('src');
    await pointerSwipe(page, -90, 0);
    const afterSwipe = await box.locator('img').getAttribute('src');
    expect(afterSwipe).not.toBe(before);
    await box.locator('.shot-lightbox-next').click();
    await expect(box.locator('img')).not.toHaveAttribute('src', afterSwipe);
    await pointerSwipe(page, -90, 0);
    await box.locator('.shot-lightbox-x').click();
    await expect(box).toBeHidden();
  };
  await check('/?apt=B3-06-001', '#apt-card .interior-view .floor-shot');
  await check('/?apt=B2-31-477', '#apt-card .floor-view .floor-shot');
});

test('768 touch: a lightbox swipe does not block the next tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'tablet', '768 touch');
  const client = await page.context().newCDPSession(page);
  const swipe = async () => {
    const bounds = await page.locator('#shot-lightbox .shot-lightbox-stage').boundingBox();
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height * 0.45;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 140, y, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const check = async (url, shot) => {
    await page.goto(url);
    const thumb = page.locator(shot).first();
    await expect(thumb).toBeVisible({ timeout: 50000 });
    await thumb.tap();
    const box = page.locator('#shot-lightbox');
    await expect(box).toBeVisible();
    const before = await box.locator('img').getAttribute('src');
    await swipe();
    await expect(box.locator('img')).not.toHaveAttribute('src', before);
    const mid = await box.locator('img').getAttribute('src');
    await box.locator('.shot-lightbox-next').tap();
    await expect(box.locator('img')).not.toHaveAttribute('src', mid);
    await swipe();
    await box.locator('.shot-lightbox-x').tap();
    await expect(box).toBeHidden();
  };
  await check('/?apt=B3-06-001', '#apt-card .interior-view .floor-shot');
  await check('/?apt=B2-31-477', '#apt-card .floor-view .floor-shot');
});

test('visible text and image alts do not say tower', async ({ page }) => {
  await page.goto('/?view=render');
  await page.locator('#render-img').waitFor();
  const hit = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const alts = [...document.images].map((img) => img.alt || '').join('\n');
    const re = /თაუერ|tower/i;
    return { text: re.test(text), alts: re.test(alts), altSample: alts.slice(0, 180) };
  });
  expect(hit.text).toBe(false);
  expect(hit.alts).toBe(false);
  await expect(page.locator('#render-frame-label')).toHaveText('4 ბლოკი');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'ჰისნი — საჰაერო ხედი დღისით, ისანი, თბილისი');
});

test('english and russian range labels', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=render');
  await expect(page.locator('#render-frame-label')).toHaveText('4 blocks');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'Hisni — daytime aerial view, Isani, Tbilisi');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="II"]').click();
  await page.locator('#render-svg [data-floor="35"]').first().waitFor();
  await clickFloor(page, '35');
  await expect(page.locator('#floor-range')).toHaveText('Floors 27–36');
  await page.goto('/?lang=ru&view=render');
  await expect(page.locator('#render-frame-label')).toHaveText('4 блока');
  await expect(page.locator('#render-img')).toHaveAttribute('alt', 'Хисни — дневной вид с воздуха, Исани, Тбилиси');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="II"]').click();
  await page.locator('#render-svg [data-floor="35"]').first().waitFor();
  await clickFloor(page, '35');
  await expect(page.locator('#floor-range')).toHaveText('Этажи 27–36');
});

test('phone: Hisni sits beside the burger and the overview starts closed', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await page.goto('/?view=3d');
  await page.locator('#viewport canvas').waitFor();
  const btn = page.locator('#hisni-panel');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('ჰისნი');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#intro')).toBeHidden();
  const place = await page.evaluate(() => {
    const burger = document.querySelector('#layers-toggle').getBoundingClientRect();
    const hisni = document.querySelector('#hisni-panel').getBoundingClientRect();
    const canvas = document.querySelector('#viewport canvas').getBoundingClientRect();
    const x = Math.round(canvas.left + canvas.width * 0.42);
    const y = Math.round(canvas.bottom - 120);
    const el = document.elementFromPoint(x, y);
    return {
      beside: hisni.left >= burger.right - 4 && Math.abs(hisni.top - burger.top) < 12,
      covered: !!el?.closest?.('#intro'),
    };
  });
  expect(place.beside).toBe(true);
  expect(place.covered).toBe(false);
  await btn.click();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro h1')).toContainText('ჰისნი');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await btn.click();
  await expect(page.locator('#intro')).toBeHidden();
  await page.locator('#layers-toggle').click();
  await expect(page.locator('#layer-options')).toBeVisible();
  await expect(page.locator('#intro')).toBeHidden();
});

test('phone: the Hisni button follows the language', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=3d');
  await expect(page.locator('#hisni-panel')).toHaveText('Hisni');
  await page.goto('/?lang=ru&view=3d');
  await expect(page.locator('#hisni-panel')).toHaveText('Хисни');
});

test('the project card closes with X and reopens from the bar', async ({ page }, info) => {
  await page.goto('/?view=3d');
  if (info.project.name !== 'desktop') await page.locator('#hisni-panel').click();
  const card = page.locator('#intro');
  const close = page.locator('#intro-close');
  await expect(card).toBeVisible();
  await expect(close).toBeVisible();
  const size = await close.boundingBox();
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size.height).toBeGreaterThanOrEqual(44);
  const overlap = await page.evaluate(() => {
    const x = document.querySelector('#intro-close').getBoundingClientRect();
    const intro = document.querySelector('#intro').getBoundingClientRect();
    const inside = x.left >= intro.left - 1 && x.right <= intro.right + 1 && x.top >= intro.top - 1 && x.bottom <= intro.bottom + 1;
    const hit = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      return x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top;
    };
    return { inside, legend: hit('#scene-legend'), tools: hit('.tools'), layers: hit('.layers'), zoom: hit('#zoom-in') };
  });
  expect(overlap.inside).toBe(true);
  expect(overlap.legend).toBe(false);
  expect(overlap.tools).toBe(false);
  expect(overlap.layers).toBe(false);
  expect(overlap.zoom).toBe(false);
  const before = await page.locator('#intro-toggle').getAttribute('aria-expanded');
  await page.locator('#intro-toggle').click();
  await expect(page.locator('#intro-toggle')).not.toHaveAttribute('aria-expanded', before);
  await expect(card).toBeVisible();
  await page.locator('#intro-toggle').click();
  await expect(card).toBeVisible();
  await close.click();
  await expect(card).toBeHidden();
  const bar = page.locator('#hisni-panel');
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(card).toBeVisible();
  await expect(close).toBeVisible();
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&view=3d');
    await page.locator('#hisni-panel').click();
    await expect(page.locator('#intro-close')).toHaveAttribute('aria-label', 'Close');
    await page.goto('/?lang=ru&view=3d');
    await page.locator('#hisni-panel').click();
    await expect(page.locator('#intro-close')).toHaveAttribute('aria-label', 'Закрыть');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

test('desktop: the overview stays open and the bar has no Hisni button', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#hisni-panel')).toBeHidden();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro h1')).toContainText('ჰისნი');
  await page.locator('#layers-toggle').click();
  await expect(page.locator('#layer-options')).toBeVisible();
});

async function openCallFab(page) {
  const links = page.locator('#call-fab-links');
  if (await links.isHidden()) await page.locator('#call-fab-btn').click();
  await expect(links).toBeVisible();
}

test('phone: the call circle sits above the caption and opens WhatsApp and the office number', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await page.goto('/?view=render');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="I"]').click();
  await page.locator('#render-svg [data-block="I"][data-floor="6"]').first().waitFor();
  await page.locator('#render-frame-label').waitFor();
  const fab = page.locator('#call-fab-btn');
  await expect(fab).toBeVisible();
  await expect(page.locator('#call-fab-links')).toBeHidden();
  const place = await page.evaluate(() => {
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const caption = document.querySelector('.render-spin').getBoundingClientRect();
    const zoom = document.querySelector('#zoom-in').getBoundingClientRect();
    const hit = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return circle.left < r.right && circle.right > r.left && circle.top < r.bottom && circle.bottom > r.top;
    };
    const floors = [...document.querySelectorAll('#render-svg [data-block="I"][data-floor]')].filter((el) => {
      const n = Number(el.dataset.floor);
      return n >= 6 && n <= 10;
    });
    return {
      above: circle.bottom <= caption.top + 8,
      clearZoom: circle.right < zoom.left - 4 || circle.left > zoom.right + 4 || circle.bottom < zoom.top - 4,
      clearFloors: floors.every((el) => !hit(el)),
      clearList: !hit(document.querySelector('#render-floors')),
    };
  });
  expect(place.above).toBe(true);
  expect(place.clearZoom).toBe(true);
  expect(place.clearFloors).toBe(true);
  expect(place.clearList).toBe(true);
  await fab.click();
  await expect(page.locator('#call-fab-wa')).toBeVisible();
  await expect(page.locator('#call-fab-wa')).toHaveAttribute('href', `https://api.whatsapp.com/send?phone=995577353581&text=${encodeURIComponent('გამარჯობა, Hisni 3D ტურიდან გწერთ. [HISNI-3D]')}`);
  await expect(page.locator('#call-fab-tel')).toHaveAttribute('href', 'tel:+995322500505');
  await expect(page.locator('#call-fab-tel')).toHaveText('0322 500 505');
  await expect(page.locator('#lead')).toBeHidden();
  await page.locator('#call-fab-wa').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }));
  await page.locator('#call-fab-wa').click();
  const events = await page.evaluate(() => (window.dataLayer || []).filter((e) => e.event === 'call_click'));
  expect(events.some((e) => e.via === 'whatsapp')).toBe(true);
});

test('render range: floors 7 and 8 are clear of the call circle', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  for (const block of ['I', 'II']) {
    await openRenderBlock(page, block);
    await clickFloor(page, '6');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '6');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '15');
    for (const floor of ['7', '8']) {
      const hit = await page.evaluate(({ block, floor }) => {
        const el = document.querySelector(`#render-svg .floor-paint[data-block="${block}"][data-floor="${floor}"]`)
          || document.querySelector(`#render-svg [data-block="${block}"][data-floor="${floor}"]`);
        if (!el?.getScreenCTM) return { missing: true };
        const ctm = el.getScreenCTM();
        const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
        const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        const node = document.elementFromPoint(x, y);
        return {
          missing: false,
          fab: !!node?.closest?.('#call-fab'),
          floor: node?.closest?.('[data-floor]')?.dataset?.floor || '',
          id: node?.id || '',
          range: document.querySelector('#app')?.classList.contains('is-render-range') || false,
        };
      }, { block, floor });
      expect(hit.missing, `${block} floor ${floor}`).toBe(false);
      expect(hit.range, `${block} floor ${floor}`).toBe(true);
      expect(hit.fab, `${block} floor ${floor} ${hit.id}`).toBe(false);
      expect(hit.floor, `${block} floor ${floor}`).toBe(floor);
    }
  }
});

test('render range: the second tap on floor 7 opens that floor', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  const blocks = info.project.name === '360' ? ['II', 'III'] : ['II'];
  for (const block of blocks) {
    await openRenderBlock(page, block);
    await clickFloor(page, '7');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '6');
    await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '15');
    const hit = await page.evaluate((block) => {
      const el = document.querySelector(`#render-svg .floor-paint[data-block="${block}"][data-floor="7"]`)
        || document.querySelector(`#render-svg [data-block="${block}"][data-floor="7"]`);
      const ctm = el.getScreenCTM();
      const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
      const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const node = document.elementFromPoint(x, y);
      return {
        x, y,
        fab: !!node?.closest?.('#call-fab'),
        list: node?.id === 'render-floors',
        floor: node?.closest?.('[data-floor]')?.dataset?.floor || '',
      };
    }, block);
    expect(hit.fab, `${block} call circle`).toBe(false);
    expect(hit.list, `${block} floor list`).toBe(false);
    expect(hit.floor, `${block} floor 7`).toBe('7');
    if (block === 'II') {
      const eight = await page.evaluate(() => {
        const el = document.querySelector('#render-svg .floor-paint[data-block="II"][data-floor="8"]')
          || document.querySelector('#render-svg [data-block="II"][data-floor="8"]');
        if (!el) return { missing: true, fab: false, floor: '' };
        const ctm = el.getScreenCTM();
        const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
        const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        const node = document.elementFromPoint(x, y);
        return { fab: !!node?.closest?.('#call-fab'), floor: node?.closest?.('[data-floor]')?.dataset?.floor || '' };
      });
      expect(eight.missing).not.toBe(true);
      expect(eight.fab).toBe(false);
      expect(eight.floor).toBe('8');
    }
    await page.mouse.click(hit.x, hit.y);
    await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 7');
  }
});

test('a render floor click opens the same floor plan as the 3D view', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet', 'desktop and the two phone widths');
  await openRenderBlock(page, 'I');
  await clickFloor(page, '19');
  if (info.project.name !== 'desktop') await clickFloor(page, '19');
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 19', { timeout: 20000 });
  await expect(page.locator('#app')).toHaveClass(/show-floor-plan/);
  await expect(page.locator('#viewport canvas')).toBeVisible();
  const apt = page.locator('#explorer .apt-list button').first();
  await expect(apt).toBeVisible();
  await apt.click();
  await expect(page.locator('#apt-card h2')).toBeVisible();
});

test('360 render: tapping block I floor 6 selects that floor', async ({ page }, info) => {
  test.skip(info.project.name !== '360', '360 only');
  await openRenderBlock(page, 'I');
  await clickFloor(page, '6');
  await expect(page.locator('#call-fab-links')).toBeHidden();
  await expect(page.locator('#floor-range')).toHaveAttribute('data-lo', '6');
  await expect(page.locator('#floor-range')).toHaveAttribute('data-hi', '15');
  await expect(page.locator('#explorer')).toBeHidden();
});

test('the call circle stays off open cards and panels', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  // An available apartment: only those show the call button in the card (B1-15-163 is reserved since 2026-12-05).
  await page.goto('/?apt=B1-19-234');
  const callBtn = page.locator('#apt-card .call-btn').first();
  await expect(page.locator('#apt-card h2')).toBeVisible({ timeout: 50000 });
  await callBtn.scrollIntoViewIfNeeded();
  const card = await page.evaluate(() => {
    const call = document.querySelector('#apt-card .call-btn').getBoundingClientRect();
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const x = call.left + call.width / 2;
    const y = call.top + call.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      covered: !!hit?.closest?.('#call-fab'),
      overlap: circle.left < call.right && circle.right > call.left && circle.top < call.bottom && circle.bottom > call.top,
      hit: hit?.closest?.('.call-btn') ? 'call-btn' : (hit?.id || hit?.className?.toString?.() || hit?.tagName || ''),
    };
  });
  expect(card.covered).toBe(false);
  expect(card.overlap).toBe(false);
  if (info.project.name === '390') expect(card.hit).toBe('call-btn');
  if (info.project.name === 'tablet') {
    await page.goto('/?view=3d');
    await page.locator('#hisni-panel').click();
    await expect(page.locator('#intro-about')).toBeVisible();
    await page.locator('#intro-about').scrollIntoViewIfNeeded();
    const about = await page.evaluate(() => {
      const link = document.querySelector('#intro-about').getBoundingClientRect();
      const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
      return circle.left < link.right && circle.right > link.left && circle.top < link.bottom && circle.bottom > link.top;
    });
    expect(about).toBe(false);
  }
});

test('phone 3d: floor 8 in a range is clear of the call circle', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.waitForFunction(() => window.__hisni?.S?.fitBlock, null, { timeout: 50000 });
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="I"]').click();
  await page.waitForTimeout(1100);
  await stableScenePoint(page, 'I', 8);
  await tapFloor(page, 'I', 8);
  await expect(page.locator('#scene-range')).toHaveAttribute('data-lo', '6');
  await expect(page.locator('#scene-range')).toHaveAttribute('data-hi', '15');
  await expect.poll(async () => page.evaluate(() => {
    const p = window.__hisni.S.floorScreenPoint('I', 8);
    if (!p) return '';
    const el = document.elementFromPoint(p.x, p.y);
    if (el?.closest?.('#call-fab')) return 'call';
    return el?.tagName || '';
  }), { timeout: 8000 }).toBe('CANVAS');
  await expect(page.locator('#call-fab-links')).toBeHidden();
});

test('phone 3d: the call circle stays clear of the bottom bar', async ({ page }, info) => {
  test.skip(!['390', '360'].includes(info.project.name), '390 and 360');
  await page.goto('/?view=3d');
  await page.locator('#viewport canvas').waitFor();
  const fab = page.locator('#call-fab-btn');
  await expect(fab).toBeVisible();
  const place = await page.evaluate(() => {
    const circle = document.querySelector('#call-fab-btn').getBoundingClientRect();
    const bar = document.querySelector('#layers').getBoundingClientRect();
    const zoom = document.querySelector('#zoom-in').getBoundingClientRect();
    return { above: circle.bottom <= bar.top + 4, left: circle.left <= bar.left + 8, clearZoom: circle.right < zoom.left - 8 };
  });
  expect(place.above).toBe(true);
  expect(place.left).toBe(true);
  expect(place.clearZoom).toBe(true);
});

test('WhatsApp links carry the tour source in the current language', async ({ page }) => {
  const base = 'https://api.whatsapp.com/send?phone=995577353581&text=';
  const intro = {
    ka: 'გამარჯობა, Hisni 3D ტურიდან გწერთ. [HISNI-3D]',
    en: "Hello, I'm writing from the Hisni 3D tour. [HISNI-3D]",
    ru: 'Здравствуйте, пишу из 3D-тура Hisni. [HISNI-3D]',
  };
  const apt = {
    ka: 'გამარჯობა, Hisni 3D ტურიდან გწერთ (ბლოკი II, სართული 6, ბინა 12). [HISNI-3D]',
    en: "Hello, I'm writing from the Hisni 3D tour (Block II, floor 6, apt 12). [HISNI-3D]",
    ru: 'Здравствуйте, пишу из 3D-тура Hisni (блок II, этаж 6, кв. 12). [HISNI-3D]',
  };
  const href = (text) => `${base}${encodeURIComponent(text)}`;
  await page.goto('/?view=render&apt=B2-06-012');
  await expect(page.locator('#apt-card .call-btn.wa')).toHaveAttribute('href', href(apt.ka));
  await expect(page.locator('#apt-card .call-btn[data-via="tel"]')).toHaveAttribute('href', 'tel:+995322500505');
  await page.locator('#apt-card [data-lead]').click();
  await expect(page.locator('#lead .call-btn.wa')).toHaveAttribute('href', href(apt.ka));
  await page.locator('#lead [data-close]').click();
  await expect(page.locator('#render-filters .call-btn.wa')).toHaveAttribute('href', href(apt.ka));
  await page.locator('#lang').click();
  await page.locator('#lang-menu [data-lang="en"]').click();
  await expect(page.locator('#call-fab-wa')).toHaveAttribute('href', href(intro.en));
  await expect(page.locator('#apt-card .call-btn.wa')).toHaveAttribute('href', href(apt.en));
  await page.goto('/?lang=ru&view=render&apt=B2-06-012');
  await expect(page.locator('#call-fab-wa')).toHaveAttribute('href', href(intro.ru));
  await expect(page.locator('#apt-card .call-btn.wa')).toHaveAttribute('href', href(apt.ru));
  const raw = await page.locator('#apt-card .call-btn.wa').getAttribute('href');
  expect(raw).not.toContain('$');
  expect(raw).not.toContain('B2-');
  expect(decodeURIComponent(raw)).toContain('[HISNI-3D]');
});

test('desktop: the call circle opens the same two links and leaves the overview', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#call-fab-btn')).toBeVisible();
  await page.locator('#call-fab-btn').click();
  await expect(page.locator('#call-fab-tel')).toHaveAttribute('href', 'tel:+995322500505');
  await expect(page.locator('#call-fab-wa')).toHaveAttribute('href', `https://api.whatsapp.com/send?phone=995577353581&text=${encodeURIComponent('გამარჯობა, Hisni 3D ტურიდან გწერთ. [HISNI-3D]')}`);
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#lead')).toBeHidden();
});

test('the Hisni panel has no call button and the 360 button fills the row', async ({ page }, info) => {
  const phoneView = info.project.name !== 'desktop';
  await page.goto('/?view=3d');
  if (phoneView) await page.locator('#hisni-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toBeVisible();
  await expect(page.locator('#call-fab-btn')).toBeVisible();
  const widths = await page.evaluate(() => {
    const start = document.querySelector('#start').getBoundingClientRect().width;
    const tour = document.querySelector('#intro-tour').getBoundingClientRect().width;
    return { start, tour, text: document.querySelector('#intro').innerText };
  });
  expect(Math.abs(widths.start - widths.tour)).toBeLessThanOrEqual(1);
  expect(widths.text).not.toMatch(/დარეკვა/);
});

test('closing the project dialog stops the exterior video', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const play = page.locator('#about .video-play');
  const video = page.locator('#about video');
  await play.scrollIntoViewIfNeeded();
  await expect(play).toBeVisible();
  const box = await play.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await play.click();
  await expect(video).toHaveJSProperty('paused', false);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => video.evaluate((node) => node.paused)).toBe(true);
  await expect.poll(() => video.evaluate((node) => node.currentTime)).toBe(0);
  await play.click();
  await expect(video).toHaveJSProperty('paused', false);
  await page.locator('#about [data-close]').click();
  await expect(page.locator('#about')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.querySelector('#about video').paused)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelector('#about video').currentTime)).toBe(0);
});

test('about dialog plays the exterior video only after a tap', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const video = page.locator('#about .exterior-video video');
  await expect(video).toBeVisible();
  await expect(page.locator('#about .exterior-video')).toContainText('ხმა ირთვება დაკვრისას');
  expect(await video.getAttribute('autoplay')).toBeNull();
  await expect(video).toHaveAttribute('poster', /video\/exterior-poster\.webp/);
  await expect(video.locator('source')).toHaveAttribute('src', /video\/exterior\.mp4/);
  await expect(video).toHaveJSProperty('paused', true);
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .exterior-video')).toContainText('Sound plays when you start it.');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .exterior-video')).toContainText('Звук включается при воспроизведении.');
});

test('about dialog shows the Block III lobby and hallway renders', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const view = page.locator('#about .lobby-view');
  await expect(view).toBeVisible();
  await expect(view).toContainText('ბლოკი III');
  await expect(view).toContainText('ლობი');
  const imgs = view.locator('img');
  await expect(imgs).toHaveCount(6);
  await expect(imgs.first()).toHaveAttribute('loading', 'lazy');
  await expect(imgs.first()).toHaveAttribute('src', /lobby\/01\.webp/);
  await expect(view.locator('a[href*=".webp"]')).toHaveCount(0);
  const here = page.url();
  await view.locator('[data-lobby-shot]').nth(4).click();
  const box = page.locator('#shot-lightbox');
  await expect(box).toBeVisible();
  await expect(box.locator('img')).toHaveAttribute('src', /lobby\/hallway\.webp/);
  await expect(box.locator('.shot-lightbox-note')).toHaveText('დერეფანი');
  await box.locator('.shot-lightbox-next').click();
  await expect(box.locator('img')).toHaveAttribute('src', /lobby\/lifts\.webp/);
  await expect(box.locator('.shot-lightbox-note')).toHaveText('ლიფტები');
  await box.locator('.shot-lightbox-x').click();
  await expect(box).toBeHidden();
  await expect(page.locator('#about')).toBeVisible();
  await expect(page).toHaveURL(here);
  await page.locator('#about .gallery [data-render-shot]').first().click();
  await expect(box).toBeVisible();
  await expect(box.locator('img')).toHaveAttribute('src', /renders\/aerial-day\.webp$/);
  await expect(box.locator('.shot-lightbox-note')).toHaveText('რენდერები 1');
  await box.locator('.shot-lightbox-next').click();
  await expect(box.locator('img')).toHaveAttribute('src', /renders\/ext-cam-04\.webp$/);
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(page.locator('#about')).toBeVisible();
  await expect(page).toHaveURL(here);
  await expect(page.locator('#about a[href$=".webp"]')).toHaveCount(0);
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .lobby-view')).toContainText('Lobby and hallway');
  await expect(page.locator('#about .lobby-view')).toContainText('Block III');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .lobby-view')).toContainText('Лобби и коридор');
});

test('about dialog shows official block facts and leaves out block IV', async ({ page }) => {
  await page.goto('/?view=3d');
  await page.locator('#about-open').click();
  const facts = page.locator('#about .block-facts');
  await expect(facts).toBeVisible();
  await expect(page.locator('#about .eyebrow')).toHaveText('ბიოგრაფი ლივინგ');
  await expect(facts.locator('[data-facts="IV"]')).toHaveCount(0);
  await expect(facts).toContainText('527');
  await expect(facts).toContainText('18467');
  await expect(facts).toContainText('2,95');
  await expect(facts).toContainText('ბლოკი IV არ შედის');
  await facts.locator('[data-facts="II"]').click();
  await expect(facts).toContainText('122.5');
  await expect(facts).toContainText('950.72');
  await expect(facts).toContainText('1 - 1');
  await expect(facts).not.toContainText('527');
  await facts.locator('[data-facts="III"]').click();
  await expect(facts).toContainText('589');
  await expect(facts).toContainText('32.000');
  await expect(facts).toContainText('9750');
  await expect(facts).toContainText('2,93');
  await expect(facts).not.toContainText('527');
  await page.goto('/?lang=en&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .block-facts')).toContainText('Total apartments 527');
  await expect(page.locator('#about .block-facts')).toContainText('Phase II');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#about-open').click();
  await expect(page.locator('#about .block-facts')).toContainText('Всего квартир 527');
  await expect(page.locator('#about .block-facts')).toContainText('II фаза');
});

test('english and russian Hisni panels have no call button', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=3d');
  await page.locator('#hisni-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toHaveText('360° View');
  await expect(page.locator('#intro')).not.toContainText('Call');
  await page.goto('/?lang=ru&view=3d');
  await page.locator('#hisni-panel').click();
  await expect(page.locator('#intro-call')).toHaveCount(0);
  await expect(page.locator('#intro-tour')).toHaveText('Вид 360°');
  await expect(page.locator('#intro')).not.toContainText('Позвонить');
});

test('a missing chunk reloads once, then explains', async ({ page }, info) => {
  await page.goto('/?view=3d&block=II');
  await page.waitForFunction(() => window.__hisni?.state, null, { timeout: 50000 });
  await page.evaluate(() => sessionStorage.removeItem('hisni-chunk-reload'));
  const reloaded = page.waitForURL(/view=block/);
  await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')));
  await reloaded;
  await expect(page).toHaveURL(/block=II/);
  await page.waitForFunction(() => window.__hisni?.state, null, { timeout: 50000 });
  await page.evaluate(() => {
    sessionStorage.setItem('hisni-chunk-reload', '1');
    window.dispatchEvent(new Event('vite:preloadError'));
  });
  const note = page.locator('#chunk-error');
  await expect(note).toBeVisible();
  await expect(note).toContainText('გვერდი ვერ ჩაიტვირთა');
  await expect(page).toHaveURL(/tower=II|block=II/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (info.project.name === '390' || info.project.name === '360') {
    await page.goto('/?lang=en&view=3d');
    await page.waitForFunction(() => window.__hisni?.state, null, { timeout: 50000 });
    await page.evaluate(() => {
      sessionStorage.setItem('hisni-chunk-reload', '1');
      window.dispatchEvent(new Event('vite:preloadError'));
    });
    await expect(page.locator('#chunk-error')).toContainText('could not load');
    await page.goto('/?lang=ru&view=3d');
    await page.waitForFunction(() => window.__hisni?.state, null, { timeout: 50000 });
    await page.evaluate(() => {
      sessionStorage.setItem('hisni-chunk-reload', '1');
      window.dispatchEvent(new Event('vite:preloadError'));
    });
    await expect(page.locator('#chunk-error')).toContainText('не загрузилась');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
});

test('card close stays clear of the map pin', async ({ page }, info) => {
  test.skip(info.project.name !== '390' && info.project.name !== '360', 'phone widths');
  await page.goto('/?lang=ka&apt=B3-23-338');
  await expect(page.locator('#apt-card h2')).toContainText('338', { timeout: 50000 });
  const box = await page.evaluate(() => {
    const x = document.querySelector('#apt-card [data-close]').getBoundingClientRect();
    const m = document.querySelector('#map-open').getBoundingClientRect();
    const ix = Math.max(0, Math.min(x.right, m.right) - Math.max(x.left, m.left));
    const iy = Math.max(0, Math.min(x.bottom, m.bottom) - Math.max(x.top, m.top));
    const hit = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
    return { area: ix * iy, w: x.width, h: x.height, top: hit?.closest?.('[data-close]') != null };
  });
  expect(box.area).toBe(0);
  expect(box.w).toBeCloseTo(44, 1);
  expect(box.h).toBeCloseTo(44, 1);
  expect(box.top).toBe(true);
});

test('russian intro uses russian price wording', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'wording does not depend on width');
  await page.goto('/?lang=ru&view=3d');
  const line = page.locator('#intro-avail');
  await expect(line).toBeVisible();
  await expect(line).toContainText('от $');
  await expect(line).not.toContainText('по состоянию на');
  await expect(line).not.toContainText('from');
  await expect(line).not.toContainText('as of');
  await expect(line).toHaveText(/^\d+ свободных квартир · от \$[\d,.]+$/);

  await page.goto('/?lang=en&view=3d');
  const en = page.locator('#intro-avail');
  await expect(en).toBeVisible();
  await expect(en).toContainText('from $');
  await expect(en).not.toContainText('as of');
  await expect(en).toHaveText(/^\d+ available apartments · from \$[\d,.]+$/);

  await page.goto('/?lang=ka&view=3d');
  const ka = page.locator('#intro-avail');
  await expect(ka).toBeVisible();
  await expect(ka).toContainText('-დან');
  await expect(ka).not.toContainText('მდგომარეობით');
  await expect(ka).toHaveText(/^\d+ თავისუფალი ბინა · \$[\d,.]+-დან$/);

  await page.goto('/?lang=ka&view=floor&tower=I&floor=19');
  await expect(page.locator('#explorer .apt-list')).toBeVisible();
  await expect(page.locator('#explorer')).not.toContainText('ინფორმაცია განახლებულია');
  await expect(page.locator('#explorer .note')).toHaveCount(0);

  await page.goto('/?lang=ka&view=block&tower=III');
  await expect(page.locator('#explorer .note a')).toHaveAttribute('href', /block3-typical-floor/);
  await expect(page.locator('#explorer')).not.toContainText('განახლებულია');

  await page.goto('/?lang=en&apt=B3-23-338');
  await expect(page.locator('#apt-card h2')).toContainText('338', { timeout: 50000 });
  await expect(page.locator('#apt-card')).not.toContainText('Information updated');
  await expect(page.locator('#apt-card .apt-body > .note')).toHaveCount(0);

  await page.goto('/?lang=ru&apt=B3-23-338');
  await expect(page.locator('#apt-card h2')).toContainText('338');
  await expect(page.locator('#apt-card')).not.toContainText('Информация обновлена');
});

test('render: floors are clear until hovered and the hover tip says how many are free', async ({ page }, info) => {
  test.skip(phone(info), 'desktop hover');
  const fs = await import('node:fs');
  const apts = JSON.parse(fs.readFileSync(new URL('../../public/data/apartments.json', import.meta.url), 'utf8')).apartments;
  const freeOn = (f) => apts.filter((a) => a.block === 'I' && Number(a.floor) === f && a.status === 'available').length;
  const empty = [...Array(31).keys()].map((i) => i + 6).find((f) => freeOn(f) === 0 && apts.some((a) => a.block === 'I' && Number(a.floor) === f));
  await openRenderBlock(page, 'I');
  const fills = await page.$$eval('#render-svg .is-neutral', (els) => [...new Set(els.map((e) => e.getAttribute('fill')))]);
  expect(fills).toEqual(['transparent']);
  await expect(page.locator('#floor-legend')).toBeHidden();
  for (const floor of [30, empty].filter(Boolean)) {
    const pt = await page.locator(`#render-svg .is-neutral[data-block="I"][data-floor="${floor}"]`).first().evaluate((el) => {
      const ctm = el.getScreenCTM();
      const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
      const half = pts.length / 2;
      const a = pts[Math.floor(half / 2)];
      const b = pts[pts.length - 1 - Math.floor(half / 2)];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    await page.mouse.move(pt.x, pt.y);
    await expect(page.locator('#render-tip')).toHaveText(`სართული ${floor} · ${freeOn(floor)} თავისუფალი`);
  }
});
