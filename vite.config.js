import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { AR_ENABLED } from './src/lang-config.js';
import { STRINGS } from './src/i18n.js';

const LANG_PAGES = {
  en: { lang: 'en', dir: 'ltr', locale: 'en_US', path: 'https://hisni.biograpi.ge/en/', crumb: 'Hisni' },
  ru: { lang: 'ru', dir: 'ltr', locale: 'ru_RU', path: 'https://hisni.biograpi.ge/ru/', crumb: 'Хисни' },
  he: { lang: 'he', dir: 'rtl', locale: 'he_IL', path: 'https://hisni.biograpi.ge/he/', crumb: 'היסני' },
  ar: { lang: 'ar', dir: 'rtl', locale: 'ar_AR', path: 'https://hisni.biograpi.ge/ar/', crumb: 'هيسني' },
};
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function languagePage(html, code) {
  const page = LANG_PAGES[code];
  const dict = STRINGS[code];
  let out = html.replace('<html lang="ka">', `<html lang="${page.lang}" dir="${page.dir}">`);
  out = out.replace('href="https://hisni.biograpi.ge/" />', `href="${page.path}" />`);
  out = out.replace('content="https://hisni.biograpi.ge/" />', `content="${page.path}" />`);
  out = out.replace('content="ka_GE"', `content="${page.locale}"`);
  out = out.replaceAll(STRINGS.ka.docTitle, dict.docTitle);
  out = out.replaceAll('ჰისნი — საცხოვრებელი კომპლექსი ისანში | Biograpi Living', dict.docTitle);
  out = out.replaceAll(STRINGS.ka.docDesc, dict.docDesc);
  out = out.replaceAll('ისანი, ქეთევან დედოფლის გამზ. 69, მეტროს მოპირდაპირედ. ოთხი 36-სართულიანი ბლოკი, სავაჭრო და რეკრეაციული სივრცე.', dict.docDesc);
  out = out.replace(/property="og:locale:alternate" content="[^"]+"/g, (tag) => {
    const locale = tag.match(/content="([^"]+)"/)[1];
    return locale === page.locale ? 'property="og:locale:alternate" content="ka_GE"' : tag;
  });
  out = out.replace(/data-i18n="([\w]+)"([^>]*)>([^<]*)</g, (m, key, rest, text) => {
    if (dict[key] == null || text === '') return m;
    return `data-i18n="${key}"${rest}>${escHtml(dict[key])}<`;
  });
  const alts = {
    en: {
      long: 'Hisni — daytime aerial view, Isani, Tbilisi',
      short: 'Hisni — daytime aerial view',
      iso: 'Hisni, Isani — isometric view',
    },
    ru: {
      long: 'Хисни — дневной вид с воздуха, Исани, Тбилиси',
      short: 'Хисни — дневной вид с воздуха',
      iso: 'Хисни, Исани — изометрический вид',
    },
  };
  const heAr = {
    he: {
      long: 'היסני — מבט אווירי ביום, איסאני, טביליסי',
      short: 'היסני — מבט אווירי ביום',
      iso: 'היסני, איסאני — מבט איזומטרי',
    },
    ar: {
      long: 'هيسني — منظر جوي نهاري، إيساني، تبليسي',
      short: 'هيسني — منظر جوي نهاري',
      iso: 'هيسني، إيساني — منظر متساوي القياس',
    },
  };
  const alt = heAr[code] || alts[code] || alts.en;
  out = out.replaceAll('ჰისნი — საჰაერო ხედი დღისით, ისანი, თბილისი', alt.long);
  out = out.replaceAll('ჰისნი — საჰაერო ხედი დღისით', alt.short);
  out = out.replaceAll('ჰისნი, ისანი — იზომეტრიული ხედი', alt.iso);
  STRINGS.ka.aboutBody.forEach((paragraph, i) => {
    if (dict.aboutBody?.[i]) out = out.replaceAll(paragraph, dict.aboutBody[i]);
  });
  if (dict.aboutOffer) out = out.replaceAll(STRINGS.ka.aboutOffer, dict.aboutOffer);
  if (dict.aboutSchedule) out = out.replaceAll(STRINGS.ka.aboutSchedule, dict.aboutSchedule);
  const factsHeading = { en: 'Apartments and timelines', ru: 'Квартиры и сроки' };
  out = out.replaceAll('ბინები და ვადები', factsHeading[code] || factsHeading.en);
  if (dict.backListHref) out = out.replaceAll(STRINGS.ka.backListHref, dict.backListHref);
  const rawKeys = ['viewportAria', 'langToEn', 'floorList', 'floorLegendGreen', 'floorLegendRed', 'places', 'navLabel', 'about', 'layers', 'share', 'call', 'close', 'blocks', 'night', 'day', 'backList', 'residentialFloors'];
  const raw = rawKeys
    .map((key) => [STRINGS.ka[key], dict[key]])
    .filter(([from, to]) => from && to && from !== to)
    .sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of raw) out = out.replaceAll(from, escHtml(to));
  if (!out.includes('<base ')) out = out.replace('<head>', '<head>\n  <base href="/" />');
  out = out.replace(
    /("position":\s*2,\s*"name":\s*")ჰისნი(",\s*"item":\s*")https:\/\/hisni\.biograpi\.ge\/(")/,
    `$1${page.crumb}$2${page.path}$3`,
  );
  return out;
}

// GitHub Pages has no redirect rules. With Arabic off, /ar/ is not emitted, so the host
// serves the branded 404. Flip AR_ENABLED to publish the page again.
function hideArabic(html) {
  if (AR_ENABLED) return html;
  return html
    .replace(/\n\s*<meta property="og:locale:alternate" content="ar_AR" \/>/, '')
    .replace(/\n\s*<link rel="alternate" hreflang="ar" href="https:\/\/hisni\.biograpi\.ge\/ar\/" \/>/, '')
    .replace(/\n\s*<a href="\/ar\/" hreflang="ar" lang="ar">العربية<\/a>/, '')
    .replaceAll('(en|ru|he|ar)', '(en|ru|he)')
    .replaceAll('(ka|en|ru|he|ar)', '(ka|en|ru|he)')
    .replace(" || saved === 'ar'", '')
    .replace(" : /^ar\\b/i.test(nl) ? 'ar'", '')
    .replace(" || bl === 'ar'", '')
    .replace(" : document.documentElement.lang === 'ar' ? 'تصميم'", '')
    .replace(/\n\s*<script>\s*if \(document\.documentElement\.lang === 'ar'\) \{[\s\S]*?\n\s*<\/script>/, '');
}
function hideArabicSitemap(xml) {
  if (AR_ENABLED) return xml;
  return xml
    .replace(/\s*<xhtml:link rel="alternate" hreflang="ar" href="https:\/\/hisni\.biograpi\.ge\/ar\/"\/>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/hisni\.biograpi\.ge\/ar\/<\/loc>[\s\S]*?<\/url>/, '');
}
function publishArabicSitemap(xml) {
  if (!AR_ENABLED || xml.includes('hreflang="ar"')) return xml;
  const link = '    <xhtml:link rel="alternate" hreflang="ar" href="https://hisni.biograpi.ge/ar/"/>';
  const withLinks = xml.replace(
    /<xhtml:link rel="alternate" hreflang="x-default"/g,
    `${link}\n    <xhtml:link rel="alternate" hreflang="x-default"`,
  );
  const block = `  <url>
    <loc>https://hisni.biograpi.ge/ar/</loc>
    <lastmod>2026-12-14</lastmod>
    <xhtml:link rel="alternate" hreflang="ka" href="https://hisni.biograpi.ge/"/>
    <xhtml:link rel="alternate" hreflang="en" href="https://hisni.biograpi.ge/en/"/>
    <xhtml:link rel="alternate" hreflang="ru" href="https://hisni.biograpi.ge/ru/"/>
    <xhtml:link rel="alternate" hreflang="he" href="https://hisni.biograpi.ge/he/"/>
    <xhtml:link rel="alternate" hreflang="ar" href="https://hisni.biograpi.ge/ar/"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="https://hisni.biograpi.ge/"/>
  </url>
`;
  return withLinks.replace('</urlset>', `${block}</urlset>`);
}
// The render chunk is a dynamic import, so its hash is only known once the bundle exists.
const preloadRender = () => ({
  name: 'preload-render',
  enforce: 'post',
  generateBundle(_, bundle) {
    const chunk = Object.values(bundle).find((file) => {
      if (file.type !== 'chunk') return false;
      const ids = [file.facadeModuleId, ...(file.moduleIds || [])].filter(Boolean);
      return ids.some((id) => id.endsWith('/render-view.js') || id.endsWith('\\render-view.js'));
    });
    const html = bundle['index.html'];
    if (!chunk || !html) return;
    const href = `${PAGES_BASE}${chunk.fileName}`;
    const tags = [
      `<link rel="modulepreload" crossorigin href="${href}" />`,
      `<link rel="preload" href="${PAGES_BASE}data/render-frames.json" as="fetch" crossorigin />`,
    ].join('\n  ');
    html.source = String(html.source).replace('</head>', `  ${tags}\n</head>`);
  },
});
const emitLangPages = () => ({
  name: 'emit-lang-pages',
  enforce: 'post',
  transformIndexHtml(html) {
    return hideArabic(html);
  },
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    if (!html) return;
    for (const code of Object.keys(LANG_PAGES)) {
      if (code === 'ar' && !AR_ENABLED) continue;
      this.emitFile({ type: 'asset', fileName: `${code}/index.html`, source: languagePage(String(html.source), code) });
    }
  },
  writeBundle(options) {
    const file = path.join(options.dir, 'sitemap.xml');
    if (!fs.existsSync(file)) return;
    const xml = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, AR_ENABLED ? publishArabicSitemap(xml) : hideArabicSitemap(xml));
  },
});

// Pre-render the Georgian UI strings into index.html so text paints before JS runs.
const prefillI18n = () => ({
  name: 'prefill-i18n',
  transformIndexHtml(html) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return html.replace(/data-i18n="([\w]+)"([^>]*)><\/(\w+)>/g, (m, k, rest, tag) => `data-i18n="${k}"${rest}>${esc(STRINGS.ka[k] ?? '')}</${tag}>`);
  },
});

// Inline the (small) stylesheet into index.html to remove a render-blocking request.
const inlineCss = () => ({
  name: 'inline-css',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = Object.values(bundle).find((f) => f.fileName === 'index.html');
    if (!html) return;
    for (const [name, f] of Object.entries(bundle)) {
      if (!name.endsWith('.css')) continue;
      const tag = new RegExp(`<link rel="stylesheet"[^>]*href="[^"]*${name.split('/').pop()}"[^>]*>`);
      const css = String(f.source).replaceAll('../fonts/', './fonts/');
      html.source = String(html.source).replace(tag, `<style>${css}</style>`);
      delete bundle[name];
    }
  },
});

// The site is served from the domain root (https://hisni.biograpi.ge/).
// Vite prefixes public URLs and `import.meta.env.BASE_URL` with this.
const PAGES_BASE = '/';

export default defineConfig({
  base: PAGES_BASE,
  plugins: [prefillI18n(), inlineCss(), preloadRender(), emitLangPages()],
  build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
});
