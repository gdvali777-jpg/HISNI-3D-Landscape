// First-touch campaign params survive reloads and still leave lang and apt deep links intact.
import { test, expect } from '@playwright/test';

const KEY = 'hisni-attribution';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'attribution does not depend on width');
  // The page's own tag would rewrite `_gcl_aw` from a landing gclid and hide the fallback under test.
  await page.route(/googletagmanager|google-analytics|googleadservices|doubleclick/, (route) => route.abort());
});

async function stored(page) {
  return page.evaluate((key) => ({
    local: JSON.parse(localStorage.getItem(key) || 'null'),
    session: JSON.parse(sessionStorage.getItem(key) || 'null'),
  }), KEY);
}

test('a first visit stores the landing campaign and keeps it on the URL', async ({ page }) => {
  await page.goto('/?view=render');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();

  const landing = {
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: 'hisni',
    utm_term: 'isani',
    utm_content: 'banner',
    gclid: 'CLICK1',
    gbraid: 'GB1',
    wbraid: 'WB1',
    fbclid: 'FB1',
  };
  const qs = new URLSearchParams({ ...landing, view: 'render' });
  await page.goto(`/?${qs}`);
  const saved = await stored(page);
  expect(saved.local.params).toEqual(landing);
  expect(saved.session).toEqual(saved.local);
  expect(Date.now() - saved.local.at).toBeLessThan(60_000);

  const url = new URL(page.url());
  for (const [key, value] of Object.entries(landing)) expect(url.searchParams.get(key)).toBe(value);
});

test('a return visit restores first-touch before the Bitrix form script loads', async ({ page }) => {
  const landing = {
    utm_source: 'newsletter',
    utm_medium: 'email',
    utm_campaign: 'spring',
    utm_term: 'hisni',
    utm_content: 'hero',
    gclid: 'G1',
    gbraid: 'GB',
    wbraid: 'WB',
    fbclid: 'FB',
  };
  await page.goto(`/?${new URLSearchParams({ ...landing, view: 'render' })}`);
  await page.goto('/');
  const bare = new URL(page.url());
  for (const [key, value] of Object.entries(landing)) expect(bare.searchParams.get(key)).toBe(value);
  expect(bare.searchParams.get('apt')).toBeNull();
  expect(bare.searchParams.get('lang')).toBeNull();

  let urlWhenScriptRequested = '';
  let scriptUrl = '';
  await page.route(/\/upload\/crm\/form\/loader_\d+_.*\.js/, async (route) => {
    urlWhenScriptRequested = page.url();
    scriptUrl = route.request().url();
    await route.abort();
  });
  await page.goto('/?view=render&apt=B2-06-012');
  await page.locator('#apt-card [data-lead]').click();
  await expect.poll(() => scriptUrl).toContain('/upload/crm/form/loader_');
  const atScript = new URL(urlWhenScriptRequested);
  for (const [key, value] of Object.entries(landing)) expect(atScript.searchParams.get(key)).toBe(value);
  expect(atScript.searchParams.get('apt')).toBe('B2-06-012');
});

test('a later visit with different params does not overwrite stored first-touch', async ({ page }) => {
  await page.goto('/?utm_source=google&utm_medium=cpc&gclid=FIRST&view=render');
  const first = await stored(page);
  await page.goto('/?utm_source=facebook&utm_medium=social&gclid=SECOND&fbclid=FBNEW&view=render');
  const second = await stored(page);
  expect(second.local.at).toBe(first.local.at);
  expect(second.local.params).toEqual(first.local.params);
  expect(second.local.params.utm_source).toBe('google');
  expect(second.local.params.gclid).toBe('FIRST');
  expect(second.local.params.fbclid).toBeUndefined();
  expect(second.session).toEqual(second.local);

  const url = new URL(page.url());
  expect(url.searchParams.get('utm_source')).toBe('facebook');
  expect(url.searchParams.get('utm_medium')).toBe('social');
  expect(url.searchParams.get('gclid')).toBe('SECOND');
  expect(url.searchParams.get('fbclid')).toBe('FBNEW');

  await page.route(/\/upload\/crm\/form\/loader_\d+_.*\.js/, (route) => route.abort());
  await page.goto('/?view=render&apt=B2-06-012&gclid=SECOND');
  await page.locator('#apt-card [data-lead]').click();
  await expect(page.locator('#lead')).toBeVisible();
  const passed = await page.evaluate(() => {
    let values = null;
    window.dispatchEvent(new CustomEvent('b24:form:init', {
      detail: { object: { setValues(next) { values = next; } } },
    }));
    return values;
  });
  expect(passed.gclid).toBe('FIRST');
  expect(passed.fbclid).toBeUndefined();
});

test('a missing gclid falls back to the _gcl_aw cookie', async ({ page, context }) => {
  await context.addCookies([{
    name: '_gcl_aw',
    value: 'GCL.1700000000.FROMCOOKIE',
    url: 'http://localhost:5199/',
  }]);
  await page.goto('/?gclid=FROMURL&utm_source=google&view=render');
  let saved = await stored(page);
  expect(saved.local.params.gclid).toBe('FROMURL');
  expect(saved.local.params.utm_source).toBe('google');

  await page.evaluate((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }, KEY);
  await context.addCookies([{
    name: '_gcl_aw',
    value: 'GCL.1700000000.FROMCOOKIE',
    url: 'http://localhost:5199/',
  }]);
  await page.goto('/?utm_source=google&utm_medium=cpc&view=render');
  saved = await stored(page);
  expect(saved.local.params.gclid).toBe('FROMCOOKIE');
  expect(saved.local.params.utm_source).toBe('google');
  expect(saved.local.params.utm_medium).toBe('cpc');
  expect(saved.session.params).toEqual(saved.local.params);
  expect(new URL(page.url()).searchParams.get('gclid')).toBe('FROMCOOKIE');

  await page.evaluate((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }, KEY);
  await context.clearCookies();
  await context.addCookies([{
    name: '_gcl_aw',
    value: 'not-a-gclid',
    url: 'http://localhost:5199/',
  }]);
  await page.goto('/?utm_source=newsletter&view=render');
  saved = await stored(page);
  expect(saved.local.params.utm_source).toBe('newsletter');
  expect(saved.local.params.gclid).toBeUndefined();
  expect(new URL(page.url()).searchParams.get('gclid')).toBeNull();
});

test('an expired first-touch record is replaced by the next landing', async ({ page }) => {
  const expired = {
    at: Date.now() - 91 * 24 * 60 * 60 * 1000,
    params: { utm_source: 'old', gclid: 'OLD' },
  };
  await page.addInitScript((record) => {
    localStorage.setItem('hisni-attribution', JSON.stringify(record));
    sessionStorage.setItem('hisni-attribution', JSON.stringify(record));
  }, expired);
  await page.goto('/?utm_source=new&gclid=NEW&view=render');
  const saved = await stored(page);
  expect(saved.local.params).toEqual({ utm_source: 'new', gclid: 'NEW' });
  expect(saved.session.params).toEqual(saved.local.params);
  expect(saved.local.at).toBeGreaterThan(expired.at);
});

test('lang and apt deep links still open with attribution restored beside them', async ({ page }) => {
  await page.goto('/?utm_source=google&gclid=G1&gbraid=GB&view=render');
  await page.goto('/?lang=en&apt=B2-06-012&view=render');
  await expect(page.locator('#apt-card')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const url = new URL(page.url());
  expect(url.searchParams.get('lang')).toBe('en');
  expect(url.searchParams.get('apt')).toBe('B2-06-012');
  expect(url.searchParams.get('utm_source')).toBe('google');
  expect(url.searchParams.get('gclid')).toBe('G1');
  expect(url.searchParams.get('gbraid')).toBe('GB');

  await page.evaluate((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }, KEY);
  await page.context().clearCookies();
  await page.goto('/?lang=ru&apt=B1-16-171&view=render');
  await expect(page.locator('#apt-card h2')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  const clean = new URL(page.url());
  expect(clean.searchParams.get('lang')).toBe('ru');
  expect(clean.searchParams.get('apt')).toBe('B1-16-171');
  expect(clean.searchParams.get('utm_source')).toBeNull();
  expect(clean.searchParams.get('gclid')).toBeNull();
});

test('form init receives click ids and ignores a form that cannot store them yet', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/\/upload\/crm\/form\/loader_\d+_.*\.js/, (route) => route.abort());
  await page.goto('/?gclid=G1&gbraid=GB&wbraid=WB&fbclid=FB&view=render&apt=B2-06-012');
  await page.locator('#apt-card [data-lead]').click();
  await expect(page.locator('#lead')).toBeVisible();
  const received = await page.evaluate(() => {
    let values = null;
    let throws = 0;
    window.dispatchEvent(new CustomEvent('b24:form:init', {
      detail: {
        object: {
          setValues(next) {
            values = { ...(values || {}), ...next };
            if (next.gclid) {
              throws += 1;
              throw new Error('unknown field');
            }
          },
        },
      },
    }));
    window.dispatchEvent(new CustomEvent('b24:form:init', { detail: { object: {} } }));
    window.dispatchEvent(new CustomEvent('b24:form:init', { detail: {} }));
    return { values, throws };
  });
  expect(received.values.gclid).toBe('G1');
  expect(received.values.gbraid).toBe('GB');
  expect(received.values.wbraid).toBe('WB');
  expect(received.values.fbclid).toBe('FB');
  expect(received.throws).toBe(1);
  expect(errors).toEqual([]);
});

test('a send records lead_open and lead_submit and does not post the form', async ({ page }) => {
  const posted = [];
  page.on('request', (req) => {
    const url = req.url();
    if (req.method() !== 'GET' && /crm\.biograpi\.ge|bitrix|b24-/i.test(url)) posted.push(url);
  });
  await page.route(/\/upload\/crm\/form\/loader_\d+_.*\.js/, (route) => route.abort());
  await page.goto('/?view=render&apt=B3-06-004');
  await page.locator('#apt-card [data-lead]').click();
  await expect(page.locator('#lead')).toBeVisible();
  await expect(page.locator('#b24-form-slot script[data-b24-form]')).toHaveAttribute('data-b24-form', 'inline/6/k7hgdm');
  await page.evaluate(() => {
    const form = { setValues() {} };
    window.__leadForm = form;
    window.dispatchEvent(new CustomEvent('b24:form:init', { detail: { object: form } }));
    window.dispatchEvent(new CustomEvent('b24:form:submit', { detail: { object: form } }));
  });
  await expect(page.locator('#lead-sending')).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('b24:form:send:success', { detail: { object: window.__leadForm } }));
  });
  await expect(page.locator('#lead-sending')).toBeHidden();
  const submit = await page.evaluate(() => (window.dataLayer || []).find((e) => e.event === 'lead_submit'));
  const opened = await page.evaluate(() => (window.dataLayer || []).find((e) => e.event === 'lead_open'));
  expect(opened).toMatchObject({ event: 'lead_open', apartment_id: 'B3-06-004' });
  expect(submit).toMatchObject({ event: 'lead_submit', result: 'ok', apartment_id: 'B3-06-004', form: 'bitrix6' });
  expect(posted).toEqual([]);
});
