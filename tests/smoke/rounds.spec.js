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

async function clickFloor(page, floor) {
  const point = await page.locator(`#render-svg .floor-paint[data-floor="${floor}"], #render-svg .floor-band[data-floor="${floor}"]`).first().evaluate((el) => {
    const ctm = el.getScreenCTM();
    const pts = [...el.points].map((p) => new DOMPoint(p.x, p.y).matrixTransform(ctm));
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
  await expect(page.locator('#render-img')).toHaveAttribute('src', /aerial-day/);
});

test('maps link, places name, and block wording stay', async ({ page }) => {
  await page.goto('/?view=3d');
  const map = page.locator('#map-share a[href="https://maps.app.goo.gl/FuXM3omkpV5rqm5J7"]');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', /noopener/);
  await expect(page.locator('#places-btn')).toHaveText('სოციალური ინფრასტრუქტურა');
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
});

test('phone render: first tap zooms a 10-floor range, second tap opens that floor', async ({ page }, info) => {
  test.skip(!phone(info), '768 and below');
  const block = info.project.name === '360' ? 'III' : 'II';
  await openRenderBlock(page, block);
  const overview = await page.locator(`#render-svg .floor-paint[data-floor="35"]`).evaluate((el) => el.getBoundingClientRect().height);
  expect(overview).toBeLessThan(20);
  await clickFloor(page, '35');
  const label = page.locator('#floor-range');
  await expect(label).toBeVisible();
  await expect(label).toHaveAttribute('data-lo', '27');
  await expect(label).toHaveAttribute('data-hi', '36');
  await expect(label).toContainText('სართულები 27–36');
  await expect(page.locator('#explorer')).toBeHidden();
  const zoomed = await page.locator('#render-svg [data-floor="35"]').first().evaluate((el) => el.getBoundingClientRect().height);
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
  await page.waitForTimeout(900);
  const point = await scenePoint(page, 'II', 35);
  await assertOnCanvas(page, point);
  await tapScene(page, point);
  const label = page.locator('#scene-range');
  await expect(label).toBeVisible();
  await expect(label).toHaveAttribute('data-lo', '27');
  await expect(label).toHaveAttribute('data-hi', '36');
  await expect(label).toContainText('სართულები 27–36');
  await expect(page.locator('#explorer')).toHaveClass(/is-collapsed/);
  await page.waitForTimeout(800);
  const again = await scenePoint(page, 'II', 35);
  await assertOnCanvas(page, again);
  await tapScene(page, again);
  await expect(page.locator('#explorer .eyebrow')).toContainText('სართული 35');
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
});

test('english and russian range labels', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await page.goto('/?lang=en&view=render');
  await page.locator('#block-btn').click();
  await page.locator('#block-menu button[data-block="II"]').click();
  await page.locator('#render-svg [data-floor="35"]').first().waitFor();
  await clickFloor(page, '35');
  await expect(page.locator('#floor-range')).toHaveText('Floors 27–36');
  await page.goto('/?lang=ru&view=render');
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
    const call = document.querySelector('#call-bar').getBoundingClientRect();
    const hisni = document.querySelector('#hisni-panel').getBoundingClientRect();
    const canvas = document.querySelector('#viewport canvas').getBoundingClientRect();
    const x = Math.round(canvas.left + canvas.width * 0.42);
    const y = Math.round(canvas.bottom - 120);
    const el = document.elementFromPoint(x, y);
    return {
      beside: call.left >= burger.right - 4 && hisni.left >= call.right - 4 && Math.abs(call.top - burger.top) < 12 && Math.abs(hisni.top - burger.top) < 12,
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

test('desktop: the overview stays open and the bar has no Hisni button', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await page.goto('/?view=3d');
  await expect(page.locator('#hisni-panel')).toBeHidden();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro h1')).toContainText('ჰისნი');
  await page.locator('#layers-toggle').click();
  await expect(page.locator('#layer-options')).toBeVisible();
});

async function blockBitrix(page) {
  await page.route('**://crm.biograpi.ge/**', (route) => route.abort());
}

test('phone: the call icon sits by the burger and opens the request form', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '768 and below');
  await blockBitrix(page);
  await page.goto('/?view=3d&utm_source=gd&utm_medium=cpc');
  const call = page.locator('#call-bar');
  await expect(call).toBeVisible();
  await expect(call).toHaveAttribute('aria-label', 'დარეკვა');
  await call.click();
  const lead = page.locator('#lead');
  await expect(lead).toBeVisible();
  await expect(lead.locator('script[data-b24-form]')).toHaveAttribute('data-b24-form', 'inline/6/k7hgdm');
  await expect(page).toHaveURL(/utm_source=gd/);
  await expect(page).toHaveURL(/utm_medium=cpc/);
  const events = await page.evaluate(() => (window.dataLayer || []).map((e) => e.event));
  expect(events).toContain('lead_open');
  expect(events).not.toContain('lead_submit');
  await page.locator('#lead [data-close]').click();
  await page.locator('#hisni-panel').click();
  await page.locator('#intro-call').click();
  await expect(lead).toBeVisible();
  await expect(page).not.toHaveURL(/^tel:/);
});

test('phone: a call keeps the floor and follows the language', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'one phone width');
  await blockBitrix(page);
  await page.goto('/?lang=en&view=3d');
  await expect(page.locator('#call-bar')).toHaveAttribute('aria-label', 'Request a call');
  await page.locator('#call-bar').click();
  await expect(page.locator('#lead script[data-b24-form]')).toHaveAttribute('data-b24-form', 'inline/7/u63o72');
  await page.goto('/?lang=ru&view=3d');
  await expect(page.locator('#call-bar')).toHaveAttribute('aria-label', 'Заказать звонок');
  await page.goto('/?lang=ka&view=floor&tower=II&floor=20&utm_source=gd');
  await page.locator('#call-bar').click();
  await expect(page.locator('#lead')).toHaveAttribute('data-lead-comment', /ბლოკი II/);
  await expect(page.locator('#lead')).toHaveAttribute('data-lead-comment', /სართული 20/);
  await expect(page.locator('#lead script[data-b24-form]')).toHaveAttribute('data-b24-form', 'inline/6/k7hgdm');
  await expect(page).toHaveURL(/utm_source=gd/);
  const events = await page.evaluate(() => (window.dataLayer || []).map((e) => e.event));
  expect(events).not.toContain('lead_submit');
});

test('desktop: the call icon sits beside the burger and opens the same form', async ({ page }, info) => {
  test.skip(phone(info), 'desktop only');
  await blockBitrix(page);
  await page.goto('/?view=3d');
  await expect(page.locator('#intro')).toBeVisible();
  const order = await page.evaluate(() => {
    const burger = document.querySelector('#layers-toggle').getBoundingClientRect();
    const call = document.querySelector('#call-bar').getBoundingClientRect();
    return call.left >= burger.right - 4 && Math.abs(call.top - burger.top) < 12;
  });
  expect(order).toBe(true);
  await page.locator('#call-bar').click();
  await expect(page.locator('#lead')).toBeVisible();
  await expect(page.locator('#intro')).toBeVisible();
  await page.locator('#lead [data-close]').click();
  await page.locator('#intro-call').click();
  await expect(page.locator('#lead')).toBeVisible();
});
