import { test, expect } from './fixtures.js'
import { loadDeckPage, waitForDone } from './deck-helpers.js'

const PACK_LABEL_SELECTOR = 'div[aria-label*=" Location results for "]'

const MULTI_BUSINESS_PAGES = [
  { name: 'coffee-near-me', query: 'coffee near me' },
  { name: 'plumbers-near-me', query: 'plumbers near me' },
  { name: 'starbucks-near-me', query: 'starbucks near me' }
]

const OTHER_PAGES = [
  { name: 'seaworld-san-diego', query: 'seaworld san diego' },
  { name: 'joes-pizza-nyc-times-square', query: 'joes pizza nyc times square' },
  { name: 'hotels-in-new-york', query: 'hotels in new york' },
  { name: 'things-to-do-in-nyc', query: 'things to do in nyc' },
  { name: 'boston-to-cambridge-directions', query: 'boston to cambridge directions' },
  { name: 'plumber-near-me', query: 'plumber near me' },
  { name: 'restaurants-near-me', query: 'restaurants near me' }
]

test.describe('REX Local Search saved deck pages', () => {
  for (const { name, query } of [...MULTI_BUSINESS_PAGES, ...OTHER_PAGES]) {
    test(`${name} is marked done`, async ({ page, serviceWorker }) => {
      await loadDeckPage(page, serviceWorker, name, query)

      await waitForDone(page)
    })
  }

  for (const { name, query } of MULTI_BUSINESS_PAGES) {
    test(`${name} is collapsed into one result`, async ({ page, serviceWorker }) => {
      await loadDeckPage(page, serviceWorker, name, query)

      await waitForDone(page)

      await expect(page.locator(PACK_LABEL_SELECTOR)).toHaveCount(0)
      await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
    })
  }
})
