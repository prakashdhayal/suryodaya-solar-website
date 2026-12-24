# CLAUDE.md - suryodaya-solar-website

A client's website: **Suryodaya Solar Power**, a solar installer in Ajmer - https://suryodayasolarpower.in. Plain
static pages built with Astro and published by GitHub Pages from `main` (`.github/workflows/deploy.yml`), and rebuilt
every night just after midnight in India so a notice leaves the day after its `showUntil`. Read the workspace rules in
`..\CLAUDE.md` too; the README has the details (customers, notices, guides, domain, Google).

## Run, build, test

```bash
npm ci
npm run dev        # http://localhost:4321, changes show as you save
npm run build      # lists what the client still has to give (check-placeholders), then the site in dist/
npm run preview    # serve dist/
npm run check      # type-check every page (and the tests)
npm test           # build, then the Playwright tests against the built site (chromium, port 4332)
npm run test:ci    # the tests only, against the dist/ already built (what the deploy runs)
npm run add-customer -- ...   # a customer and their photo, GPS stamp blurred - see README
```

First time on a machine: `npx playwright install chromium`. A failed run leaves `playwright-report/` (open with
`npx playwright show-report`) and `test-results/` (screenshots, traces) - both ignored by git.

## The tests (`tests/`)

They read the page list from **dist/** (every `.html` the build wrote; the `/guides/` redirect page apart) and the
sitemap from `dist/sitemap-index.xml`, so a new notice, guide, solution or village page is covered by itself. Contact
details come from `src/data/site.ts` (read as text - it uses Astro's `import.meta.env`; `tests/support/site.ts` says
which value it could not find if site.ts changes shape), counts from `src/installations/*.yaml`.

- `pages.spec.ts` - per page: answers 200; `lang`, one `<h1>`, a title, a meta description, a canonical on
  suryodayasolarpower.in (the 404 page: noindex instead); every `<img>` has alt and loads (lazy ones scrolled into
  view), every `src`/`srcset` file answers 200; every link within the site answers 200 and its `#anchor` exists;
  new-tab links have `rel="noopener"`; `tel:` = +91 + 10 digits, `wa.me` = 91 + 10 digits, `mailto:` valid, all equal
  to site.ts; the company's number offered; **no phone number on the page but the company's** (customers' numbers are
  never published). Titles unique across pages.
- `sitemap.spec.ts` - robots.txt names the sitemap; every sitemap address is a built, indexable page and every
  indexable page is in the sitemap; the `/guides/` redirect sends on to `/news/` and is not listed.
- `layout.spec.ts` - every page at 375 / 768 / 1366 px: no sideways scroll, nothing past the right edge.
- `behaviour.spec.ts` - the phone menu and the bottom contact bar, the laptop menu and round WhatsApp button, the
  notice strip (closes, stays closed), the customers table (every customer counted, 20 to a page, Next / page number /
  Back / `?page=`, brand / place / search, Show all; brand as a list on a phone), the photo viewer (arrows, Escape),
  each village page (3+ customers, linked from the table), the testimonials row (a card per entry, arrows to the end and
  back), the enquiry form (required fields, a bad mobile refused, the WhatsApp message written out - WhatsApp is never
  opened), no review markup.
- `support/test.ts` watches every page a test opens: a console error, a script error or a file of the site answering
  4xx/5xx fails the test. Requests to other sites (the Google map, Google Analytics when switched on) are answered
  empty, never sent - the tests never need the internet.

A failing test means something broke: find the cause. Never loosen or skip a check to get green; if a check finds a
real defect in what the site says, ask the user before changing the words.

## Where things are

| What | Where |
|---|---|
| Name, address, phone / WhatsApp, email, hours, map, domain, menu | `src/data/site.ts` (`TBD` = still to come) |
| The five solutions | `src/data/solutions.ts`; brands `src/data/brands.ts` |
| Customers and their photos | `src/installations/customers.yaml` + `photos/` (`npm run add-customer`) |
| Testimonials (customers who agreed) | `src/installations/testimonials.yaml` |
| Notices and guides | `src/notices/`, `src/guides/` (fields in `src/content.config.ts`) |
| Every page's head, header, footer, menus, contact bar | `src/layouts/Base.astro` |
| Enquiry form (writes a WhatsApp message) | `src/components/EnquiryForm.astro` |
| Internal links | always `link('/...')` from `src/data/site.ts`, never a bare `href="/..."` |
| Look | `src/styles/global.css` |

## Rules

- Only what the client has told us: no prices or costs, savings figures, subsidy promises, warranties,
  certifications or "authorised dealer" claims until the client confirms them in writing. A subsidy or government date
  goes up only with its official source.
- No invented customers or testimonials. A customer's words, photo or name go up only with their consent (the
  testimonials came with consent through the client, with the day they agreed). Customers' photos only with the GPS
  stamp blurred - open the photo and look. No customer phone numbers (the tests check). No review markup.
- `main` is the live site. Work on `feature/<kebab>` or `fix/<kebab>` and open a PR into `main`; never push to `main`.
  Commit, push or open a PR only when the user asks. `gh` is not installed - give the compare link
  `https://github.com/prakashdhayal/suryodaya-solar-website/compare/main...<branch>?expand=1`.
- Check a change live at 375 / 768 / 1366 px with screenshots that are looked at, and **run `npm test` before a PR**.
  The deploy runs the tests too: a pull request into main runs build + tests, and a push to main (or the nightly
  rebuild) publishes only when they pass (the report is attached to the failed run).
- Scratch files go in the session scratchpad, never in the repo.
