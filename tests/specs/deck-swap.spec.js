import { test, expect } from './fixtures.js'
import { loadDeckPage, localSearchRecords, setConfiguration, waitForDone } from './deck-helpers.js'

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const TEST_IDENTIFIER = 'rex-local-search-test'

const CARD = '.rex-local-search-collapsed'

const TARGET_RESULT = '[data-rpos="10"]'

const PANEL_AND_PACK_PAGE = { name: 'target/seaworld-san-diego-with-pack', query: 'seaworld san diego' }

const PANEL_ONLY_PAGE = { name: 'seaworld-san-diego', query: 'seaworld san diego' }

const SWAP_PAGES = [
  { kind: 'places', name: 'target/coffee-near-me', query: 'coffee near me' },
  { kind: 'business_panel', name: 'target/seaworld-san-diego', query: 'seaworld san diego' },
  { kind: 'business_panel_narrow', name: 'target/joes-pizza-nyc-times-square', query: 'joes pizza nyc times square' },
  { kind: 'hotels', name: 'target/hotels-in-new-york', query: 'hotels in new york' }
]

const TAG_ELEMENTS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { selector: '[role="main"] > div:has([data-attrid="title"])', action: 'add_class', class_name: 'rex-serp-business-panel' },
    { selector: '#rhs [data-rpos]:has([data-attrid="title"])', action: 'add_class', class_name: 'rex-serp-business-panel-narrow' },
    { selector: '[role="main"] > div:has([role="heading"]):has(a[data-lat][href^="/travel/search"]):not(:has(#rso)):not(:has(a[href^="/aclk"]))', action: 'add_class', class_name: 'rex-serp-hotel-pack' }
  ]
}

const TREAT_ELEMENTS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { action: 'collapse_local_serp', kind: 'business_panel', selector: '.rex-serp-business-panel' },
    { action: 'collapse_local_serp', kind: 'business_panel_narrow', selector: '.rex-serp-business-panel-narrow' },
    { action: 'collapse_local_serp', kind: 'hotels', selector: '.rex-serp-hotel-pack' }
  ]
}

function setIdentifier(serviceWorker, identifier) {
  return serviceWorker.evaluate((newIdentifier) => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: newIdentifier }, {}, (responses) => {
        resolve(responses[0]?.outcome)
      })
    })
  }, identifier)
}

function setTreatment(serviceWorker, { enabled = true, swap = false, recordOnly = false } = {}) {
  return setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    const variant = { id: swap ? 'collapse_and_reorder' : 'collapse', weight: 1, manipulations: google.manipulations }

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
})
