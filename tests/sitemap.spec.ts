/** The files search engines start from: robots.txt and the sitemap, and that they agree with the pages built. */
import { FACTS, INDEXABLE, PAGES, REDIRECTS, sitemap } from './support/site';
import { expect, test } from './support/test';

test('robots.txt is served and names the sitemap', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  const text = await robots.text();
  expect(text).toMatch(/^User-agent: \*/m);
  expect(text, 'nothing of the site is shut off from search engines').not.toMatch(/^Disallow: \/\s*$/m);
  expect(text).toContain(`Sitemap: ${FACTS.siteUrl}/sitemap-index.xml`);
});

test('the sitemap is served and lists only addresses on the site\'s own domain', async ({ request }) => {
  const map = sitemap();
  expect(map.exists, 'dist/sitemap-index.xml').toBe(true);
  expect(map.maps.length).toBeGreaterThan(0);
  for (const loc of [`${FACTS.siteUrl}/sitemap-index.xml`, ...map.maps]) {
    const r = await request.get(new URL(loc).pathname);
    expect(r.status(), loc).toBe(200);
    expect(r.headers()['content-type'], loc).toMatch(/xml/);
  }
  expect(map.urls.filter((u) => !u.startsWith(`${FACTS.siteUrl}/`)), 'addresses on another domain').toEqual([]);
  expect(new Set(map.urls).size, 'no address twice').toBe(map.urls.length);
});

test('every address in the sitemap is a page that was built, and may be indexed', () => {
  const built = new Map(PAGES.map((p) => [p.path, p]));
  const problems = sitemap().urls.flatMap((u) => {
    const page = built.get(new URL(u).pathname);
    if (!page) return [`${u}: no page built`];
    if (page.noindex || page.notFound) return [`${u}: the page says noindex`];
    return [];
  });
  expect(problems).toEqual([]);
});

test('every page that may be indexed is in the sitemap', () => {
  const listed = new Set(sitemap().urls.map((u) => new URL(u).pathname));
  expect(INDEXABLE.map((p) => p.path).filter((p) => !listed.has(p))).toEqual([]);
});

test('an old address kept by a redirect sends the visitor on, and is not in the sitemap', async ({ page }) => {
  const listed = new Set(sitemap().urls.map((u) => new URL(u).pathname));
  for (const redirect of REDIRECTS) {
    expect(listed.has(redirect.path), `${redirect.path} is in the sitemap`).toBe(false);
    expect(redirect.html, `${redirect.path} is kept out of search results`).toMatch(/<meta name="robots" content="noindex"/);
    expect(PAGES.some((p) => p.path === redirect.to), `${redirect.path} sends on to a page that was built (${redirect.to})`).toBe(true);
    await page.goto(redirect.path);
    await expect(page).toHaveURL(new URL(redirect.to, page.url()).href);
  }
});
