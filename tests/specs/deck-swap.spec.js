import { test, expect } from './fixtures.js'
import { loadDeckPage, localSearchRecords, setConfiguration, waitForDone } from './deck-helpers.js'

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const TEST_IDENTIFIER = 'rex-local-search-test'

const CARD = '.rex-local-search-collapsed'

const TARGET_RESULT = '[data-rpos="10"]'

const PACK_ONLY_PAGE = { name: 'coffee-near-me', query: 'coffee near me' }

const NO_PACK_PAGE = { name: 'things-to-do-in-nyc', query: 'things to do in nyc' }

const HIDE_PACK = { 'rex-local-search-widget': { operation: 'hide' } }

const COLLAPSE_RESULTS = { 'rex-local-search-result': { operation: 'collapse' } }

const SWAP_PAGES = [
  { kind: 'places', name: 'target/coffee-near-me', query: 'coffee near me' }
]

function setIdentifier(serviceWorker, identifier) {
  return serviceWorker.evaluate((newIdentifier) => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: newIdentifier }, {}, (responses) => {
        resolve(responses[0]?.outcome)
      })
    })
  }, identifier)
}

function setTreatment(serviceWorker, { enabled = true, swap = false, recordOnly = false, manipulations } = {}) {
  return setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    const variant = { id: swap ? 'collapse_and_reorder' : 'collapse', weight: 1, manipulations: manipulations ?? google.manipulations }

    if (swap) {
      variant.reorder = { target_websites: TARGET_WEBSITES }
    }

    google.variant_assignment = { enabled: true, record_only: recordOnly, variants: [variant] }

    configuration.local_search.enabled = enabled
  })
}

async function waitForVariantRecord(serviceWorker, count) {
  await expect.poll(() => localSearchRecords(serviceWorker).then((records) => records.filter((record) => record.name === 'local-search-variant').length), { timeout: 15000 }).toBe(count)

  const records = await localSearchRecords(serviceWorker)

  return records.filter((record) => record.name === 'local-search-variant')[count - 1]
}

async function treatPage(page, serviceWorker, { name, query }, settings, recordCount) {
  await setTreatment(serviceWorker, settings)

  await loadDeckPage(page, serviceWorker, name, query)
  await waitForDone(page)

  return waitForVariantRecord(serviceWorker, recordCount)
}

function pathFromBody(locator) {
  return locator.evaluate((element) => {
    const path = []

    let current = element

    while (current !== document.body) {
      path.unshift([...current.parentElement.children].indexOf(current))

      current = current.parentElement
    }

    return path
  })
}

test.describe('REX Local Search swap across kinds', () => {
  test.beforeEach(async ({ serviceWorker }) => {
    expect(await setIdentifier(serviceWorker, TEST_IDENTIFIER)).toBe('success')
  })

  for (const { kind, name, query } of SWAP_PAGES) {
    test(`the swap moves the ${kind} card`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, { name, query }, { swap: false }, 1)

      await expect(page.locator(CARD)).toHaveCount(1)

      const cardBefore = await pathFromBody(page.locator(CARD))
      const targetBefore = await pathFromBody(page.locator(TARGET_RESULT))

      const record = await treatPage(page, serviceWorker, { name, query }, { swap: true }, 2)

      expect(record.applied).toBe('collapse_and_reorder')
      expect(record.pack_found).toBe(true)
      expect(record.kinds).toEqual([kind])

      expect(await pathFromBody(page.locator(CARD))).toEqual(targetBefore)
      expect(await pathFromBody(page.locator(TARGET_RESULT))).toEqual(cardBefore)
    })
  }

  test('a variant that hides the pack records the pack and the variant', async ({ page, serviceWorker }) => {
    const record = await treatPage(page, serviceWorker, PACK_ONLY_PAGE, { manipulations: HIDE_PACK }, 1)

    expect(record.pack_found).toBe(true)
    expect(record.variant).toBe('collapse')
    expect(record.applied).toBe('collapse')
    expect(record.kinds).toEqual(['places'])
  })

  test('a variant that collapses results on a page without a pack records no pack', async ({ page, serviceWorker }) => {
    const record = await treatPage(page, serviceWorker, NO_PACK_PAGE, { manipulations: COLLAPSE_RESULTS }, 1)

    expect(record.pack_found).toBe(false)
    expect(record.kinds).toBeUndefined()
    expect(record.variant).toBeUndefined()
  })
})
