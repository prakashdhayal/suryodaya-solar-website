/**
 * What the tests check against, read from the built site (dist/) and from the site's own data files - never typed in
 * here. A new page is covered as soon as it is built; a changed phone number is checked as soon as site.ts has it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DIST = path.join(ROOT, 'dist');

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  throw new Error('dist/ has no built site - run `npm test` (it builds first) or `npm run build` before `npm run test:ci`.');
}

/**
 * src/data/site.ts is read as text: it reads Astro's import.meta.env, which only exists inside an Astro build. Each
 * value is found by its name; if site.ts changes shape, the error says which one to look at.
 */
const siteTs = fs.readFileSync(path.join(ROOT, 'src/data/site.ts'), 'utf8');
function valueOf(pattern: RegExp, what: string) {
  const m = siteTs.match(pattern);
  if (!m) throw new Error(`tests/support/site.ts could not find ${what} in src/data/site.ts - update its pattern.`);
  return m[1];
}

const SITE_URL = valueOf(/export const SITE_URL = '([^']+)'/, 'SITE_URL');

/** The site's live address and how to reach the company, as the data file says. */
export const FACTS = {
  /** The domain, e.g. https://suryodayasolarpower.in. */
  site: new URL(SITE_URL).origin,
  /** The live address with its sub-folder, if any (no trailing slash). */
  siteUrl: SITE_URL.replace(/\/$/, ''),
  /** '' on its own domain, '/suryodaya-solar-website' on GitHub's address. */
  base: new URL(SITE_URL).pathname.replace(/\/$/, ''),
  phoneHref: valueOf(/phoneHref: '([^']+)'/, 'CONTACT.phoneHref'),
  whatsappDigits: valueOf(/const whatsappDigits = '(\d+)'/, 'whatsappDigits'),
  email: valueOf(/email: '([^']+)'/, 'CONTACT.email'),
};

/** How many entries a YAML list of the site's records has (customers.yaml, testimonials.yaml). */
export function entriesIn(rel: string) {
  return [...fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/^- id: (\d+)/gm)].map((m) => Number(m[1]));
}

export interface BuiltPage {
  /** The address it is served at: '/', '/about/', '/404.html' (with the site's sub-folder, if any). */
  path: string;
  html: string;
  /** Kept out of search results (robots noindex). */
  noindex: boolean;
  /** The 404 page, served for any address that has no page. */
  notFound: boolean;
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

function urlPathOf(file: string) {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  if (rel === 'index.html') return `${FACTS.base}/`;
  if (rel.endsWith('/index.html')) return `${FACTS.base}/${rel.slice(0, -'index.html'.length)}`;
  return `${FACTS.base}/${rel}`;
}

const built = walk(DIST)
  .filter((f) => f.endsWith('.html'))
  .sort()
  .map((file) => ({ path: urlPathOf(file), html: fs.readFileSync(file, 'utf8') }));

const refreshTo = (html: string) => html.match(/<meta http-equiv="refresh" content="\d+;\s*url=([^"]+)"/i)?.[1];

/** Every page the build produced, read from dist/ (the redirects astro.config.mjs writes are REDIRECTS, below). */
export const PAGES: BuiltPage[] = built
  .filter((p) => !refreshTo(p.html))
  .map((p) => ({
    ...p,
    noindex: /<meta name="robots" content="[^"]*noindex/i.test(p.html),
    notFound: p.path === `${FACTS.base}/404.html`,
  }));

/** Old addresses kept working: the page the build wrote for each sends the visitor on (astro.config.mjs redirects). */
export const REDIRECTS = built.filter((p) => refreshTo(p.html)).map((p) => ({ path: p.path, to: refreshTo(p.html)!, html: p.html }));

/** Pages that should be in search results: everything but the 404 page and pages marked noindex. */
export const INDEXABLE = PAGES.filter((p) => !p.notFound && !p.noindex);

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());

/** The sitemap index the build wrote (sitemap-index.xml) and the sitemaps it names. */
export function sitemap() {
  const indexFile = path.join(DIST, 'sitemap-index.xml');
  const index = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8') : '';
  const maps = locs(index);
  const urls = maps.flatMap((loc) => {
    const file = path.join(DIST, new URL(loc).pathname.slice(FACTS.base.length));
    return fs.existsSync(file) ? locs(fs.readFileSync(file, 'utf8')) : [];
  });
  return { exists: index !== '', maps, urls };
}

/**
 * Requests to other sites (the Google map beside the enquiry form; Google Analytics when its setting is filled in) are
 * answered empty here, never sent: the tests never depend on the internet.
 */
export const THIRD_PARTY: 'forbidden' | 'stubbed' = 'stubbed';
