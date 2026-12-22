import { test, expect } from './fixtures.js'
import { TAG_ELEMENTS, TREAT_ELEMENTS, loadDeckPage, localSearchRecords, setConfiguration, waitForDone } from './deck-helpers.js'

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const TEST_IDENTIFIER = 'rex-local-search-test'

const CARD = '.rex-local-search-collapsed'

const TARGET_RESULT = '[data-rpos="10"]'

const PANEL_AND_PACK_PAGE = { name: 'target/seaworld-san-diego-with-pack', query: 'seaworld san diego' }

const PANEL_ONLY_PAGE = { name: 'seaworld-san-diego', query: 'seaworld san diego' }

const PACK_ONLY_PAGE = { name: 'coffee-near-me', query: 'coffee near me' }

const NO_PACK_PAGE = { name: 'things-to-do-in-nyc', query: 'things to do in nyc' }

const NARROW_PANEL_AND_PACK_PAGE = { name: 'variants/joes-pizza-nyc-times-square-with-pack', query: 'joes pizza nyc times square' }

const HIDE_PACK = { 'rex-local-search-widget': { operation: 'hide' } }

const COLLAPSE_RESULTS = { 'rex-local-search-result': { operation: 'collapse' } }

const NO_RESULTS_SELECTOR = '.rex-test-no-results'

const NO_RESULT_TO_COPY_PAGES = [
  { kind: 'places', name: 'variants/coffee-near-me-no-result-to-copy', query: 'coffee near me' },
  { kind: 'business_panel', name: 'variants/seaworld-san-diego-no-result-to-copy', query: 'seaworld san diego' }
]

const SWAP_PAGES = [
  { kind: 'places', name: 'target/coffee-near-me', query: 'coffee near me' },
  { kind: 'business_panel', name: 'target/seaworld-san-diego', query: 'seaworld san diego' },
  { kind: 'business_panel_narrow', name: 'target/joes-pizza-nyc-times-square', query: 'joes pizza nyc times square' },
  { kind: 'hotels', name: 'target/hotels-in-new-york', query: 'hotels in new york' }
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

function setTreatment(serviceWorker, { enabled = true, swap = false, recordOnly = false, manipulations, resultsSelector } = {}) {
  return setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    const variant = { id: swap ? 'collapse_and_reorder' : 'collapse', weight: 1, manipulations: manipulations ?? google.manipulations }

    if (resultsSelector !== undefined) {
      google.selectors = { results: resultsSelector }
    }

    if (swap) {
      variant.reorder = { target_websites: TARGET_WEBSITES }
    }

    google.variant_assignment = { enabled: true, record_only: recordOnly, variants: [variant] }

    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.enabled = enabled
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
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

function cardKindsOnPage(page) {
  return page.locator(CARD).evaluateAll((cards) => cards.map((card) => card.getAttribute('data-rex-local-search-kind')))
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

  test('the swap moves the highest-ranked card when there are two', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, PANEL_AND_PACK_PAGE, { swap: false }, 1)

    await expect(page.locator(CARD)).toHaveCount(2)

    const firstCardBefore = await pathFromBody(page.locator(CARD).nth(0))
    const secondCardBefore = await pathFromBody(page.locator(CARD).nth(1))
    const secondKind = await page.locator(CARD).nth(1).getAttribute('data-rex-local-search-kind')
    const targetBefore = await pathFromBody(page.locator(TARGET_RESULT))

    const record = await treatPage(page, serviceWorker, PANEL_AND_PACK_PAGE, { swap: true }, 2)

    expect(record.applied).toBe('collapse_and_reorder')

    expect(await pathFromBody(page.locator(TARGET_RESULT))).toEqual(firstCardBefore)
    expect(await pathFromBody(page.locator(`${CARD}[data-rex-local-search-kind="${secondKind}"]`))).toEqual(secondCardBefore)
    expect(await pathFromBody(page.locator(`${CARD}:not([data-rex-local-search-kind="${secondKind}"])`))).toEqual(targetBefore)
  })

  test('kinds lists every treated element in page order', async ({ page, serviceWorker }) => {
    const record = await treatPage(page, serviceWorker, PANEL_AND_PACK_PAGE, { swap: false }, 1)

    expect(record.pack_found).toBe(true)
    expect(record.kinds).toEqual(['business_panel', 'places'])
    expect(await cardKindsOnPage(page)).toEqual(record.kinds)
  })

  test('kinds lists a pack before an element that comes after it, in both modes', async ({ page, serviceWorker }) => {
    const treated = await treatPage(page, serviceWorker, NARROW_PANEL_AND_PACK_PAGE, {}, 1)
    const recorded = await treatPage(page, serviceWorker, NARROW_PANEL_AND_PACK_PAGE, { recordOnly: true }, 2)

    expect(treated.kinds).toEqual(['places', 'business_panel_narrow'])
    expect(recorded.kinds).toEqual(['places', 'business_panel_narrow'])
  })

  test('record-only fills kinds without changing the page', async ({ page, serviceWorker }) => {
    await setTreatment(serviceWorker, { enabled: false })

    await loadDeckPage(page, serviceWorker, PANEL_AND_PACK_PAGE.name, PANEL_AND_PACK_PAGE.query)
    await waitForDone(page)

    const textWithModuleOff = await page.evaluate(() => document.body.innerText)

    const record = await treatPage(page, serviceWorker, PANEL_AND_PACK_PAGE, { recordOnly: true }, 1)

    expect(record.applied).toBe('none')
    expect(record.pack_found).toBe(true)
    expect(record.kinds).toEqual(['business_panel', 'places'])

    await expect(page.locator(CARD)).toHaveCount(0)
    expect(await page.evaluate(() => document.body.innerText)).toBe(textWithModuleOff)
  })

  test('a page with only a panel records pack_found true', async ({ page, serviceWorker }) => {
    const record = await treatPage(page, serviceWorker, PANEL_ONLY_PAGE, { swap: false }, 1)

    expect(record.pack_found).toBe(true)
    expect(record.applied).toBe('collapse')
    expect(record.kinds).toEqual(['business_panel'])
  })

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

  for (const pageToLoad of [NARROW_PANEL_AND_PACK_PAGE, PANEL_AND_PACK_PAGE]) {
    test(`record-only and the treatment give the same kinds: ${pageToLoad.name}`, async ({ page, serviceWorker }) => {
      const treated = await treatPage(page, serviceWorker, pageToLoad, {}, 1)
      const recorded = await treatPage(page, serviceWorker, pageToLoad, { recordOnly: true }, 2)

      expect(treated.kinds.length).toBeGreaterThan(1)
      expect(treated.kinds).toEqual(recorded.kinds)
    })
  }

  test('an element that cannot be treated is still listed in both modes', async ({ page, serviceWorker }) => {
    const treated = await treatPage(page, serviceWorker, PANEL_ONLY_PAGE, { resultsSelector: NO_RESULTS_SELECTOR }, 1)

    await expect(page.locator(CARD)).toHaveCount(0)

    const recorded = await treatPage(page, serviceWorker, PANEL_ONLY_PAGE, { resultsSelector: NO_RESULTS_SELECTOR, recordOnly: true }, 2)

    expect(treated.pack_found).toBe(true)
    expect(treated.kinds).toEqual(['business_panel'])
    expect(recorded.kinds).toEqual(['business_panel'])
  })

  for (const { kind, name, query } of NO_RESULT_TO_COPY_PAGES) {
    test(`a ${kind} page with no result to copy records not_collapsed`, async ({ page, serviceWorker }) => {
      const record = await treatPage(page, serviceWorker, { name, query }, { swap: false }, 1)

      await expect(page.locator(CARD)).toHaveCount(0)

      expect(record.applied).toBe('not_collapsed')
      expect(record.pack_found).toBe(true)
      expect(record.kinds).toEqual([kind])
    })

    test(`a reorder variant on a ${kind} page with no result to copy records not_collapsed`, async ({ page, serviceWorker }) => {
      const record = await treatPage(page, serviceWorker, { name, query }, { swap: true }, 1)

      expect(record.applied).toBe('not_collapsed')
      expect(record.variant).toBe('collapse_and_reorder')
    })
  }
})
