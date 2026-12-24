/**
 * The `test` every spec uses. Each page opened in a test is watched from the first request to the last: a console
 * error, an uncaught script error, or any file of this site that answers 4xx/5xx (or fails to load) fails the test.
 * Requests to other sites never go out (answered empty here, so a test never depends on the internet); where the site
 * promises to contact no other company, any such request is itself a failure (THIRD_PARTY in site.ts).
 */
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import { FACTS, THIRD_PARTY } from './site';

interface Watch {
  /** Everything that went wrong so far; checked (must be empty) when the test ends. */
  issues: string[];
  /** Requests that left the site (answered empty, never sent). */
  thirdParty: string[];
  /** An address this test asks for on purpose although it has no page (the 404 check). */
  allowMissing(pathname: string): void;
}

const STUB_TYPES: Record<string, string> = {
  document: 'text/html',
  script: 'text/javascript',
  stylesheet: 'text/css',
  image: 'image/gif',
  font: 'font/woff2',
};
/** A 1 x 1 transparent GIF: a stubbed picture still draws. */
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export const test = base.extend<{ watch: Watch }>({
  watch: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(baseURL!).origin;
      const missingOk = new Set<string>();
      const own = (url: string) => url.startsWith(origin);
      const allowed = (url: string) => own(url) && missingOk.has(new URL(url).pathname);
      const watch: Watch = { issues: [], thirdParty: [], allowMissing: (p) => missingOk.add(p) };

      await page.route(
        (url) => url.origin !== origin && (url.protocol === 'http:' || url.protocol === 'https:'),
        (route) => {
          const type = route.request().resourceType();
          watch.thirdParty.push(route.request().url());
          return route.fulfill({ status: 200, contentType: STUB_TYPES[type] ?? 'text/plain', body: type === 'image' ? PIXEL : '' });
        },
      );
      page.on('console', (m) => {
        if (m.type() === 'error' && !allowed(m.location().url)) watch.issues.push(`console error on ${page.url()}: ${m.text()} (${m.location().url})`);
      });
      page.on('pageerror', (e) => watch.issues.push(`script error on ${page.url()}: ${e.message}`));
      page.on('response', (r) => {
        if (own(r.url()) && r.status() >= 400 && !allowed(r.url())) watch.issues.push(`${r.status()} for ${r.url()} (on ${page.url()})`);
      });
      page.on('requestfailed', (r) => {
        const error = r.failure()?.errorText ?? '';
        // a navigation away cancels what the old page was still loading - not a fault of the site
        if (own(r.url()) && error !== 'net::ERR_ABORTED') watch.issues.push(`${r.url()} failed to load: ${error} (on ${page.url()})`);
      });

      await use(watch);

      if (THIRD_PARTY === 'forbidden') {
        expect.soft(watch.thirdParty, 'the site promises to contact no other company: no request may leave it').toEqual([]);
      }
      expect.soft(watch.issues, 'console errors, script errors and files of the site that failed to load').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Opens a page of the site and waits until it has drawn with its own fonts. */
export async function open(page: Page, pathname: string) {
  const response = await page.goto(pathname, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return response;
}

// one answer per address for the whole run of a worker: many pages link to the same few
const fetched = new Map<string, Promise<{ status: number; type: string; body: string }>>();
export function fetchOnce(request: APIRequestContext, url: string) {
  if (!fetched.has(url)) {
    fetched.set(
      url,
      request.get(url, { maxRedirects: 0 }).then(async (r) => ({ status: r.status(), type: r.headers()['content-type'] ?? '', body: (await r.text()) })),
    );
  }
  return fetched.get(url)!;
}

/**
 * Every <img> on the page: an alt attribute (an empty alt only for a picture whose link or button is named another
 * way), and loaded - each one shown is scrolled into view (lazy ones load then) and must have a real width. Every file
 * named in src / srcset / <source>, shown or not (a hidden table row, a narrower screen's copy), must answer 200 as an
 * image.
 */
export async function checkImages(page: Page, request: APIRequestContext) {
  const report = await page.evaluate(async () => {
    const problems: string[] = [];
    const sources = new Set<string>();
    const name = (img: HTMLImageElement) => img.getAttribute('src') ?? img.outerHTML.slice(0, 120);
    const candidates = (srcset: string | null) => (srcset ?? '').split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);

    for (const source of document.querySelectorAll('picture source')) {
      candidates(source.getAttribute('srcset')).forEach((s) => sources.add(new URL(s, location.href).href));
    }
    for (const img of document.querySelectorAll('img')) {
      if (img.getAttribute('src')) sources.add(new URL(img.getAttribute('src')!, location.href).href);
      candidates(img.getAttribute('srcset')).forEach((s) => sources.add(new URL(s, location.href).href));

      if (!img.hasAttribute('alt')) problems.push(`no alt attribute: ${name(img)}`);
      else if (img.alt.trim() === '') {
        const holder = img.closest('a, button');
        const named = holder && ((holder.getAttribute('aria-label') ?? '').trim() || (holder.textContent ?? '').trim());
        if (holder && !named) problems.push(`the only content of a link/button has an empty alt: ${name(img)}`);
      }

      if (img.getClientRects().length === 0) continue; // not shown at this width (its file is still checked)
      img.scrollIntoView({ block: 'center', inline: 'center' });
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 10_000);
        });
      }
      if (img.naturalWidth === 0) problems.push(`did not load (naturalWidth 0): ${img.currentSrc || name(img)}`);
    }
    window.scrollTo(0, 0);
    return { problems, sources: [...sources] };
  });

  const origin = new URL(page.url()).origin;
  for (const src of report.sources.filter((s) => s.startsWith(origin))) {
    const r = await fetchOnce(request, src);
    if (r.status !== 200 || !r.type.startsWith('image/')) report.problems.push(`${src} answers ${r.status} (${r.type})`);
  }
  return report.problems;
}

/** The address this site's own absolute links point at, served by the local preview. */
function local(href: string, pageUrl: string, origin: string) {
  const url = new URL(href, pageUrl);
  if (url.origin === FACTS.site) return new URL(url.pathname + url.search + url.hash, origin);
  return url;
}

/**
 * Links on the page: every link within the site answers 200 (no redirect, no 404) and its #anchor exists on the page it
 * names; a link that opens a new tab carries rel="noopener"; tel:, WhatsApp and mailto links are returned for checking.
 */
export async function checkLinks(page: Page, request: APIRequestContext) {
  const links = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>('a[href], area[href]')].map((a) => ({
      href: a.getAttribute('href')!,
      target: a.getAttribute('target'),
      rel: a.getAttribute('rel') ?? '',
      text: (a.getAttribute('aria-label') ?? a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
    })),
  );
  const origin = new URL(page.url()).origin;
  const problems: string[] = [];
  const contact: string[] = [];

  for (const link of links) {
    if (/^(tel|mailto):/i.test(link.href) || /^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(link.href)) contact.push(link.href);
    if (link.target === '_blank' && !/\bnoopener\b|\bnoreferrer\b/.test(link.rel)) problems.push(`opens a new tab without rel="noopener": ${link.href}`);
    if (link.href === '#' || link.href.trim() === '') {
      problems.push(`empty link "${link.text}"`);
      continue;
    }
    let url: URL;
    try {
      url = local(link.href, page.url(), origin);
    } catch {
      problems.push(`not a valid address: ${link.href}`);
      continue;
    }
    if (url.origin !== origin) continue; // another site: not fetched (tests never depend on the internet)

    const target = new URL(url.pathname + url.search, origin).href;
    const answer = await fetchOnce(request, target);
    if (answer.status !== 200) {
      problems.push(`"${link.text}" -> ${link.href} answers ${answer.status}`);
      continue;
    }
    const anchor = decodeURIComponent(url.hash.slice(1));
    if (anchor) {
      const samePage = new URL(page.url()).pathname === url.pathname;
      const found = samePage
        ? await page.evaluate((id) => document.getElementById(id) !== null || document.getElementsByName(id).length > 0, anchor)
        : new RegExp(`\\s(id|name)=["']?${anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'\\s>]`).test(answer.body);
      if (!found) problems.push(`"${link.text}" -> ${link.href}: no #${anchor} on that page`);
    }
  }
  return { problems, contact };
}

/** Each contact link is well-formed and is the number / address the data file gives. */
export function checkContactLinks(hrefs: string[]) {
  const problems: string[] = [];
  for (const href of hrefs) {
    if (/^tel:/i.test(href)) {
      if (!/^tel:\+91[6-9]\d{9}$/.test(href)) problems.push(`tel: link is not +91 and a 10-digit mobile: ${href}`);
      else if (href !== FACTS.phoneHref) problems.push(`tel: link is not the company's number (${FACTS.phoneHref}): ${href}`);
    } else if (/^mailto:/i.test(href)) {
      const address = href.slice('mailto:'.length).split('?')[0];
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(address)) problems.push(`mailto: link is not a valid address: ${href}`);
      else if (address !== FACTS.email) problems.push(`mailto: link is not the company's address (${FACTS.email}): ${href}`);
    } else {
      const m = href.match(/^https:\/\/wa\.me\/(\d+)\/?(\?text=[^#\s]*)?$/);
      if (!m || !/^91[6-9]\d{9}$/.test(m[1])) problems.push(`WhatsApp link is not wa.me/91 + a 10-digit mobile: ${href}`);
      else if (m[1] !== FACTS.whatsappDigits) problems.push(`WhatsApp link is not the company's number (${FACTS.whatsappDigits}): ${href}`);
    }
  }
  return problems;
}

/**
 * At the current width: the page itself never scrolls sideways, and no element that shows sticks out past the right
 * edge (unless a parent that clips or scrolls it holds it - a sliding row of cards).
 */
export async function overflow(page: Page) {
  return page.evaluate(() => {
    const width = window.innerWidth;
    const scrollWidth = document.scrollingElement!.scrollWidth;
    const sticking: string[] = [];
    const describe = (el: Element) =>
      `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}>`;
    for (const el of document.body.querySelectorAll('*')) {
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || box.right <= width + 1) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      let held = false;
      for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible' && p.getBoundingClientRect().right <= width + 1) {
          held = true;
          break;
        }
      }
      if (!held) sticking.push(`${describe(el)} in ${describe(el.parentElement!)} reaches ${Math.round(box.right)}px`);
    }
    return { width, scrollWidth, sticking };
  });
}
