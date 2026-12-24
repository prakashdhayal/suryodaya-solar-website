/**
 * Every page the build produced (read from dist/, so a new page is covered by itself), opened in the browser:
 * what search engines read, its pictures, its links and its contact links. Any console error, script error or file of
 * the site that fails to load fails the page's test too (support/test.ts).
 */
import { FACTS, PAGES } from './support/site';
import { checkContactLinks, checkImages, checkLinks, expect, open, test } from './support/test';

for (const built of PAGES) {
  test(`page ${built.path}`, async ({ page, request }) => {
    const response = await open(page, built.path);
    expect(response?.status(), 'the page answers 200').toBe(200);

    await test.step('what search engines read', async () => {
      const head = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        title: document.title.trim(),
        descriptions: [...document.querySelectorAll('meta[name="description"]')].map((m) => m.getAttribute('content')?.trim() ?? ''),
        canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href') ?? ''),
        h1: [...document.querySelectorAll('h1')].map((h) => h.textContent?.trim() ?? ''),
      }));
      expect.soft(head.lang, '<html lang> is set').toMatch(/^[a-z]{2}(-[A-Z]{2})?$/);
      expect.soft(head.title, 'a <title>').not.toBe('');
      expect.soft(head.descriptions, 'exactly one meta description').toHaveLength(1);
      expect.soft(head.descriptions[0] ?? '', 'the meta description has words').not.toBe('');
      expect.soft(head.h1, 'exactly one <h1>').toHaveLength(1);
      expect.soft(head.h1[0] ?? '', 'the <h1> has words').not.toBe('');
      if (built.notFound || built.noindex) {
        expect.soft(built.noindex, 'the 404 page is kept out of search results').toBe(true);
      } else {
        expect.soft(head.canonicals, 'one canonical link: this page on the site\'s own domain').toEqual([new URL(built.path, FACTS.site).href]);
      }
    });

    await test.step('pictures: alt text, loaded', async () => {
      expect.soft(await checkImages(page, request)).toEqual([]);
    });

    await test.step('links within the site and their anchors, new tabs', async () => {
      const links = await checkLinks(page, request);
      expect.soft(links.problems).toEqual([]);
      expect.soft(checkContactLinks(links.contact), 'tel:, WhatsApp and mailto links').toEqual([]);
      expect.soft(links.contact, 'the page offers the company\'s phone number').toContain(FACTS.phoneHref);
    });

    await test.step('no phone number on the page but the company\'s', async () => {
      // every word of the page, shown or not (a hidden table row too): a customer's number must never be published
      const text = await page.evaluate(() => document.body.textContent ?? '');
      const own = FACTS.phoneHref.slice(-10);
      const others = [...text.matchAll(/(?<!\d)(?:\+?91[\s-]?|0)?([6-9]\d{4})[\s-]?(\d{5})(?!\d)/g)].map((m) => m[1] + m[2]).filter((n) => n !== own);
      expect.soft(others).toEqual([]);
    });
  });
}

test('every page has its own title', async () => {
  const titleOf = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1].trim() ?? '';
  const byTitle = new Map<string, string[]>();
  for (const p of PAGES) byTitle.set(titleOf(p.html), [...(byTitle.get(titleOf(p.html)) ?? []), p.path]);
  const shared = [...byTitle].filter(([, paths]) => paths.length > 1).map(([title, paths]) => `"${title}": ${paths.join(', ')}`);
  expect(shared, 'titles used by more than one page').toEqual([]);
});

test('the data file\'s own contact details are well-formed', () => {
  expect(checkContactLinks([FACTS.phoneHref, `mailto:${FACTS.email}`, `https://wa.me/${FACTS.whatsappDigits}`])).toEqual([]);
});
