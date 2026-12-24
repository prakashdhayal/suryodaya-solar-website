/**
 * Every page at a phone's, a tablet's and a laptop's width: the page never scrolls sideways and nothing that shows
 * sticks out past the right edge. Console errors at these widths fail too (support/test.ts).
 */
import { PAGES } from './support/site';
import { expect, open, overflow, test } from './support/test';

const WIDTHS = [
  { name: 'phone', width: 375, height: 740 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1366, height: 800 },
];

for (const screen of WIDTHS) {
  test.describe(`${screen.width}px (${screen.name})`, () => {
    test.use({ viewport: { width: screen.width, height: screen.height } });

    for (const built of PAGES) {
      test(`${built.path} fits the width`, async ({ page }) => {
        await open(page, built.path);
        const result = await overflow(page);
        expect.soft(result.scrollWidth, 'the page scrolls sideways').toBeLessThanOrEqual(result.width + 1);
        expect.soft(result.sticking, 'elements past the right edge').toEqual([]);
      });
    }
  });
}
