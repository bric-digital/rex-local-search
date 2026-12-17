import { test, expect } from './fixtures.js'
import { loadDeckPage, setConfiguration, waitForDone } from './deck-helpers.js'

const CARD = '.rex-local-search-collapsed'

const ELEMENTS = [
  { title: 'a local pack', page: 'variants/coffee-near-me-no-result-to-copy', query: 'coffee near me', element: 'div[aria-label*=" Location results for "]' }
]

function setTreatment(serviceWorker) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = true
    configuration.local_search.sites.google.manipulations['rex-local-search-widget'] = { operation: 'collapse' }
  })
}

test.describe('REX Local Search when no card can be made', () => {
  for (const { title, page: pageName, query, element } of ELEMENTS) {
    test(`${title} stays shown in full when the page has no result to copy`, async ({ page, serviceWorker }) => {
      await setTreatment(serviceWorker)

      await loadDeckPage(page, serviceWorker, pageName, query)
      await waitForDone(page)

      await expect(page.locator(CARD)).toHaveCount(0)
      await expect(page.locator(element)).toHaveCount(1)
      await expect(page.locator(element)).toBeVisible()
    })
  }
})
