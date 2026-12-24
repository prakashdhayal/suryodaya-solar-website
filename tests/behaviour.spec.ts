/**
 * What the site does beyond showing pages: the phone menu and contact bar, the notice strip, the customers' table
 * (pages, filters, search), the photo viewer, the testimonials row and the enquiry form. Counts come from the site's
 * own records (src/installations/*.yaml), never typed in here.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FACTS, PAGES, entriesIn } from './support/site';
import { expect, open, test } from './support/test';
import type { Page } from '@playwright/test';

const CUSTOMERS = entriesIn('src/installations/customers.yaml').length;
const TESTIMONIALS = entriesIn('src/installations/testimonials.yaml').length;
const PER_PAGE = 20;
const at = (p: string) => `${FACTS.base}${p}`;
const NAV_LABELS = [
  ...fs
    .readFileSync(fileURLToPath(new URL('../src/data/site.ts', import.meta.url)), 'utf8')
    .split('export const NAV = [')[1]
    .split('] as const')[0]
    .matchAll(/label: '([^']+)'/g),
].map((m) => m[1]);

const rows = (page: Page) => page.locator('.inst-table tbody tr:visible');
const countLine = (page: Page) => page.locator('[data-count]');

test('the records the tests count from are there', () => {
  expect(CUSTOMERS, 'customers.yaml entries').toBeGreaterThan(0);
  expect(NAV_LABELS, 'the menu in site.ts').toContain('Contact');
});

test.describe('on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test('the menu opens with every page and the phone number, closes on Escape, a tap outside and a link', async ({ page }) => {
    await open(page, at('/about/'));
    const menu = page.locator('details.menu');
    const summary = menu.locator('summary');
    await expect(page.getByRole('navigation', { name: 'Main' }), 'the wide menu is hidden on a phone').toBeHidden();
    await expect(summary).toBeVisible();

    await summary.click();
    await expect(menu).toHaveAttribute('open', '');
    const panel = page.getByRole('navigation', { name: 'Menu' });
    for (const label of NAV_LABELS) await expect(panel.getByRole('link', { name: label, exact: true })).toBeVisible();
    await expect(panel.locator('a.menu-call')).toBeVisible();
    await expect(panel.locator('a.menu-call')).toHaveAttribute('href', FACTS.phoneHref);
    await expect(panel.getByRole('link', { name: 'About', exact: true }), 'the page open is marked').toHaveAttribute('aria-current', 'page');

    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open');
    await expect(summary).toBeFocused();

    await summary.click();
    await page.mouse.click(30, 560); // below the open panel, above the contact bar
    await expect(menu, 'a tap outside closes it').not.toHaveAttribute('open');

    await summary.click();
    await panel.getByRole('link', { name: 'Contact', exact: true }).click();
    await expect(page).toHaveURL(/\/contact\/$/);
    await expect(page.locator('details.menu')).not.toHaveAttribute('open');
  });

  test('the contact bar sits at the bottom: Call, WhatsApp, Free Quote', async ({ page }) => {
    await open(page, at('/'));
    const bar = page.getByRole('navigation', { name: 'Contact us' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Call' })).toHaveAttribute('href', FACTS.phoneHref);
    await expect(bar.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/${FACTS.whatsappDigits}\\?text=`));
    await expect(bar.getByRole('link', { name: 'Free Quote' }), 'the form on this page, or the contact page\'s').toHaveAttribute('href', /#enquiry$/);
    const box = (await bar.boundingBox())!;
    expect(Math.round(box.y + box.height), 'flush with the bottom of the screen').toBe(740);
    await expect(page.locator('a.wa-float'), 'the round WhatsApp button is for wider screens').toBeHidden();
  });

  test('the customers list: rows as cards, the brand as a list', async ({ page }) => {
    await open(page, at('/projects/'));
    await expect(page.locator('.list-tools .filters'), 'brand buttons are for wider screens').toBeHidden();
    const brand = page.locator('select[data-brand-select]');
    await expect(brand).toBeVisible();
    const choice = await brand.locator('option').nth(1).getAttribute('value');
    await brand.selectOption(choice!);
    await expect(rows(page).first()).toBeVisible();
    for (const b of await rows(page).evaluateAll((trs) => trs.map((tr) => (tr as HTMLElement).dataset.brand))) expect(b).toBe(choice);
    expect(await page.locator('.inst-table thead').isVisible(), 'no table header on a phone').toBe(false);
  });
});

test('on a laptop the menu is the header\'s links and the round WhatsApp button shows', async ({ page }) => {
  await open(page, at('/products/'));
  await expect(page.locator('details.menu summary')).toBeHidden();
  const main = page.getByRole('navigation', { name: 'Main' });
  for (const label of NAV_LABELS) await expect(main.getByRole('link', { name: label, exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Products', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Contact us' }), 'the phone contact bar').toBeHidden();
  await expect(page.locator('a.wa-float')).toBeVisible();
});

test('the notice strip closes and stays closed in this browser', async ({ page }) => {
  await open(page, at('/'));
  const strip = page.getByRole('complementary', { name: 'Notice' });
  test.skip((await strip.count()) === 0, 'no notice marked banner today');
  await expect(strip).toBeVisible();
  await expect(strip.locator('a.strip-text')).toHaveAttribute('href', /.+/);
  await strip.getByRole('button', { name: 'Close this notice' }).click();
  await expect(strip).toBeHidden();
  await page.reload();
  await expect(page.getByRole('complementary', { name: 'Notice' })).toBeHidden();
});

test.describe('the customers table (/projects/)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, at('/projects/'));
  });

  test('every customer is counted and shown 20 to a page; Next, a page number and Back move through them', async ({ page }) => {
    test.skip(CUSTOMERS <= PER_PAGE, 'one page only');
    const pages = Math.ceil(CUSTOMERS / PER_PAGE);
    await expect(page.locator('.inst-table tbody tr'), 'every customer is in the page').toHaveCount(CUSTOMERS);
    await expect(countLine(page)).toHaveText(`Showing 1–${PER_PAGE} of ${CUSTOMERS} installations`);
    await expect(rows(page)).toHaveCount(PER_PAGE);
    const pager = page.getByRole('navigation', { name: 'Pages of installations' });
    await expect(pager.locator('[data-page]')).toHaveCount(pages);
    await expect(pager.getByRole('button', { name: /Previous/ })).toBeDisabled();
    const firstOnPage1 = await rows(page).first().locator('th').textContent();

    await pager.getByRole('button', { name: /Next/ }).click();
    await expect(page).toHaveURL(/[?&]page=2\b/);
    await expect(countLine(page)).toHaveText(`Showing ${PER_PAGE + 1}–${Math.min(2 * PER_PAGE, CUSTOMERS)} of ${CUSTOMERS} installations`);
    await expect(pager.locator('[data-page="2"]')).toHaveAttribute('aria-current', 'page');
    await expect(rows(page).first().locator('th')).not.toHaveText(firstOnPage1!);

    await pager.locator(`[data-page="${pages}"]`).click();
    const last = CUSTOMERS - (pages - 1) * PER_PAGE;
    await expect(rows(page)).toHaveCount(last);
    await expect(pager.getByRole('button', { name: /Next/ })).toBeDisabled();

    await page.goBack();
    await expect(page).toHaveURL(/[?&]page=2\b/);
    await page.goBack();
    await expect(countLine(page)).toHaveText(`Showing 1–${PER_PAGE} of ${CUSTOMERS} installations`);
    await expect(rows(page).first().locator('th')).toHaveText(firstOnPage1!);
  });

  test('an address with ?page= opens on that page', async ({ page }) => {
    test.skip(CUSTOMERS <= PER_PAGE, 'one page only');
    await open(page, at('/projects/?page=2'));
    await expect(countLine(page)).toHaveText(`Showing ${PER_PAGE + 1}–${Math.min(2 * PER_PAGE, CUSTOMERS)} of ${CUSTOMERS} installations`);
  });

  test('a panel brand, a place and the search narrow the rows; Show all brings every row back', async ({ page }) => {
    const brandButton = page.locator('.filters button[data-brand]').nth(1);
    const brand = (await brandButton.getAttribute('data-brand'))!;
    const withBrand = await page.locator(`.inst-table tbody tr[data-brand="${brand}"]`).count();
    await brandButton.click();
    await expect(brandButton).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(Math.min(withBrand, PER_PAGE));
    expect(new Set(await rows(page).evaluateAll((trs) => trs.map((tr) => (tr as HTMLElement).dataset.brand)))).toEqual(new Set([brand]));
    await page.locator('.filters button[data-brand=""]').click();

    const place = page.locator('select[data-place]');
    const slug = (await place.locator('option').nth(1).getAttribute('value'))!;
    await place.selectOption(slug);
    const inPlace = await page.locator(`.inst-table tbody tr[data-place="${slug}"]`).count();
    await expect(rows(page)).toHaveCount(Math.min(inPlace, PER_PAGE));
    await place.selectOption('');

    const lastName = (await page.locator('.inst-table tbody tr').last().locator('th').textContent())!.trim();
    await page.locator('[data-search]').fill(lastName);
    await expect(rows(page).locator('th', { hasText: lastName })).toBeVisible();

    await page.locator('[data-search]').fill('zzqqxx-no-such-customer');
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByText('No installation matches.')).toBeVisible();
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(page.locator('[data-search]')).toHaveValue('');
    await expect(rows(page)).toHaveCount(Math.min(CUSTOMERS, PER_PAGE));
  });

  test('a photo opens large; the arrow keys go through the page\'s photos; Escape closes it', async ({ page }) => {
    const thumbs = page.locator('button.thumb:visible');
    const shown = await thumbs.count();
    test.skip(shown < 2, 'fewer than two photos on the first page');
    await thumbs.first().click();
    const viewer = page.locator('dialog.lightbox');
    await expect(viewer).toBeVisible();
    await expect(viewer.locator('.lb-count')).toHaveText(`1 / ${shown}`);
    await expect(viewer.locator('.lb-caption')).not.toBeEmpty();
    const photo = viewer.locator('.lb-stage img');
    await expect(photo).toHaveAttribute('alt', /\S/);
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

    await page.keyboard.press('ArrowRight');
    await expect(viewer.locator('.lb-count')).toHaveText(`2 / ${shown}`);
    await viewer.getByRole('button', { name: 'Previous' }).click();
    await expect(viewer.locator('.lb-count')).toHaveText(`1 / ${shown}`);
    await page.keyboard.press('ArrowLeft');
    await expect(viewer.locator('.lb-count'), 'from the first it wraps round to the last').toHaveText(`${shown} / ${shown}`);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
  });
});

test('each village or city page lists at least 3 customers and is linked from the table', async ({ page }) => {
  const places = PAGES.filter((p) => p.path.startsWith(at('/solar-installation/')));
  await open(page, at('/projects/'));
  for (const place of places) {
    await expect(page.locator(`.inst-table a[href="${place.path}"]`).first(), `/projects/ links to ${place.path}`).toBeAttached();
  }
  for (const place of places) {
    await open(page, place.path);
    expect(await page.locator('.inst-table tbody tr').count(), `${place.path} customers`).toBeGreaterThanOrEqual(3);
  }
});

test.describe('what our customers say (home page)', () => {
  // the row moves at once (no smooth scroll), so each arrow's state is read after its move has ended
  test.use({ reducedMotion: 'reduce' });

  test('a card per customer who agreed; the arrows move the row to its end and back', async ({ page }) => {
    await open(page, at('/'));
    const cards = page.locator('[data-slides] > li');
    await expect(cards).toHaveCount(TESTIMONIALS);
    test.skip(TESTIMONIALS < 4, 'the row fits on a laptop: no arrows');
    const track = page.locator('[data-slides]');
    await track.scrollIntoViewIfNeeded();
    const prev = page.getByRole('button', { name: 'Previous customers' });
    const next = page.getByRole('button', { name: 'More customers' });
    await expect(prev).toBeDisabled();
    await expect(next).toBeEnabled();

    const left = () => track.evaluate((el) => el.scrollLeft);
    await next.click();
    await expect.poll(left).toBeGreaterThan(0);
    await expect(prev).toBeEnabled();
    for (let i = 0; i < TESTIMONIALS && (await next.isEnabled()); i++) {
      const before = await left();
      await next.click();
      await expect.poll(left).toBeGreaterThan(before);
    }
    await expect(next, 'at the end the arrow rests').toBeDisabled();
    while (await prev.isEnabled()) {
      const before = await left();
      await prev.click();
      await expect.poll(left).toBeLessThan(before);
    }
    expect(await left()).toBeLessThanOrEqual(1);
  });
});

test.describe('the enquiry form (/contact/)', () => {
  test.beforeEach(async ({ page }) => {
    // WhatsApp is never opened: the address the form would open is kept for the test to read
    await page.addInitScript(() => {
      const w = window as unknown as { opened: string[] };
      w.opened = [];
      window.open = (url?: string | URL) => {
        w.opened.push(String(url));
        return {} as Window;
      };
    });
    await open(page, at('/contact/'));
  });

  const opened = (page: Page) => page.evaluate(() => (window as unknown as { opened: string[] }).opened);

  test('name, mobile, location and requirement are required; nothing opens until they are filled in', async ({ page }) => {
    const form = page.locator('form[data-enquiry]');
    for (const field of ['name', 'mobile', 'location', 'requirement']) {
      await expect(form.locator(`[name="${field}"]`).first(), field).toHaveAttribute('required', '');
    }
    await form.getByRole('button', { name: 'Send enquiry on WhatsApp' }).click();
    expect(await opened(page)).toEqual([]);
    expect(await form.locator('#enq-name').evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  });

  test('a number that is not a 10-digit mobile is refused; a good one opens WhatsApp with the enquiry written out', async ({ page }) => {
    const form = page.locator('form[data-enquiry]');
    await form.getByLabel('Your name').fill('Test Visitor');
    await form.getByLabel('Mobile number').fill('12345');
    await form.getByLabel('Location').fill('Lohagal, Ajmer');
    await form.getByRole('radio', { name: 'Residential' }).click();
    await expect(form.getByRole('radio', { name: 'Residential' })).toBeChecked();
    await form.getByRole('button', { name: 'Send enquiry on WhatsApp' }).click();
    expect(await opened(page)).toEqual([]);
    expect(await form.getByLabel('Mobile number').evaluate((el: HTMLInputElement) => el.validationMessage)).toBe('Please enter a 10-digit mobile number.');

    await form.getByLabel('Mobile number').fill('+91 90000 00001');
    await form.getByLabel('Message').fill('Monthly bill about 3000');
    await form.getByRole('button', { name: 'Send enquiry on WhatsApp' }).click();
    const urls = await opened(page);
    expect(urls).toHaveLength(1);
    const url = new URL(urls[0]);
    expect(`${url.origin}${url.pathname}`).toBe(`https://wa.me/${FACTS.whatsappDigits}`);
    expect(url.searchParams.get('text')?.split('\n')).toEqual([
      'Solar enquiry from the website',
      'Name: Test Visitor',
      'Mobile: 9000000001',
      'Location: Lohagal, Ajmer',
      'Requirement: Residential',
      'System type: Not sure',
      'Message: Monthly bill about 3000',
    ]);
    await expect(form.getByRole('status')).toHaveText(/WhatsApp has opened with your enquiry/);
  });
});

test('no page carries review markup for search engines (Google does not take a business\'s reviews of itself)', () => {
  const marked = PAGES.filter((p) => /"@type":\s*"(Review|AggregateRating)"|itemtype="https?:\/\/schema\.org\/(Review|AggregateRating)"/.test(p.html));
  expect(marked.map((p) => p.path)).toEqual([]);
});
