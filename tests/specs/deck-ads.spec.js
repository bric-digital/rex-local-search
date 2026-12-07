import { test, expect } from './fixtures.js'
import { FULL_WIDTH_PANEL, HOTELS_BLOCK, NARROW_PANEL, TAG_ELEMENTS, TREAT_ELEMENTS, loadDeckPage, setConfiguration, waitForDone } from './deck-helpers.js'

const CARD = '.rex-local-search-collapsed'

const CONTAINS_ADS = '[data-rex-local-search-contains-ads="true"]'

const TEST_AD = '[data-rex-test-ad]'

const ELEMENTS = [
  { title: 'a local pack', page: 'coffee-near-me', query: 'coffee near me', element: 'div[aria-label*=" Location results for "]', kind: 'places' },
  { title: 'a full-width business panel', page: 'seaworld-san-diego', query: 'seaworld san diego', element: FULL_WIDTH_PANEL, kind: 'business_panel' },
  { title: 'a narrow business panel', page: 'joes-pizza-nyc-times-square', query: 'joes pizza nyc times square', element: NARROW_PANEL, kind: 'business_panel_narrow' },
  { title: 'the hotels pack', page: 'hotels-in-new-york', query: 'hotels in new york', element: HOTELS_BLOCK, kind: 'hotels' }
]

const AD_VARIANTS = {
  'coffee-near-me': 'variants/coffee-near-me-ad-inside-pack',
  'seaworld-san-diego': 'variants/seaworld-san-diego-ad-inside-panel',
  'joes-pizza-nyc-times-square': 'variants/joes-pizza-nyc-times-square-ad-in-panel-block',
  'hotels-in-new-york': 'variants/hotels-in-new-york-ad-inside-pack'
}

const SAVED_PAGES_WITH_SPONSORED_ROW = [
  { name: 'plumbers-naperville', query: 'plumbers naperville' },
  { name: 'personal-injury-attorney-chicago', query: 'personal injury attorney chicago' }
]

const LOCAL_PACK_BLOCK = '[role="main"] > div:has(div[aria-label*=" Location results for "])'

function setTreatment(serviceWorker, enabled) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = enabled
    configuration.local_search.sites.google.manipulations['rex-local-search-widget'] = { operation: 'collapse' }
    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
  })
}

async function loadTreated(page, serviceWorker, name, query) {
  await setTreatment(serviceWorker, true)

  await loadDeckPage(page, serviceWorker, name, query)
  await waitForDone(page)
}

test.describe('REX Local Search elements that hold an ad', () => {
  for (const { title, page: pageName, query, element, kind } of ELEMENTS) {
    test(`${title} that holds an ad is treated, and its result is marked as holding ads`, async ({ page, serviceWorker }) => {
      await setTreatment(serviceWorker, false)

      await loadDeckPage(page, serviceWorker, AD_VARIANTS[pageName], query)

      await expect(page.locator(`${element} ${TEST_AD}`)).toHaveCount(1)

      await setTreatment(serviceWorker, true)

      await page.reload()
      await waitForDone(page)

      await expect(page.locator(`${CARD}[data-rex-local-search-kind="${kind}"]${CONTAINS_ADS}`)).toHaveCount(1)
      await expect(page.locator(TEST_AD)).toHaveCount(0)
    })

    test(`${title} with no ad inside gives a result not marked as holding ads`, async ({ page, serviceWorker }) => {
      await loadTreated(page, serviceWorker, pageName, query)

      await expect(page.locator(`${CARD}[data-rex-local-search-kind="${kind}"]`)).toHaveCount(1)
      await expect(page.locator(`${CARD}${CONTAINS_ADS}`)).toHaveCount(0)
    })
  }

  for (const { name, query } of SAVED_PAGES_WITH_SPONSORED_ROW) {
    test(`the saved ${query} pack with a sponsored row is treated, and its result is marked as holding ads`, async ({ page, serviceWorker }) => {
      await setTreatment(serviceWorker, false)

      await loadDeckPage(page, serviceWorker, name, query)

      await expect(page.locator(`${LOCAL_PACK_BLOCK} [data-is-ad]`)).toHaveCount(1)

      await setTreatment(serviceWorker, true)

      await page.reload()
      await waitForDone(page)

      await expect(page.locator(`${CARD}[data-rex-local-search-kind="businesses"]${CONTAINS_ADS}`)).toHaveCount(1)
      await expect(page.locator('[data-is-ad]')).toHaveCount(0)
    })
  }
})
