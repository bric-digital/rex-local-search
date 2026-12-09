import { test, expect } from './fixtures.js'
import { TAG_ELEMENTS, TREAT_ELEMENTS, loadDeckPage, setConfiguration, untouchedSnapshot, waitForDone, localSearchRecords } from './deck-helpers.js'

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const TEST_IDENTIFIER = 'rex-local-search-test'

const AI_OVERVIEW = 'section:has(strong:text-is("AI Overview"))'

const PACK_LABEL = 'div[aria-label*=" Location results for "]'

const EXCLUDED_ELEMENTS = [
  {
    title: 'top sights and top experiences stay',
    name: 'things-to-do-in-nyc',
    elementKinds: [],
    query: 'things to do in nyc',
    selector: 'div[data-rpos]:has([role="heading"]:has-text("Top sights"))'
  },
  {
    title: 'the directions panel stays',
    name: 'boston-to-cambridge-directions',
    elementKinds: [],
    query: 'boston to cambridge directions',
    selector: '#rso > div:has(div[aria-label^="Directions"])'
  },
  {
    title: 'the standalone AI Overview stays',
    name: 'restaurants-near-me',
    elementKinds: [],
    query: 'restaurants near me',
    selector: AI_OVERVIEW
  },
  {
    title: 'the AI Overview after People also ask stays',
    name: 'joes-pizza-nyc-times-square',
    elementKinds: ['business_panel_narrow'],
    query: 'joes pizza nyc times square',
    selector: `#rso ${AI_OVERVIEW}`
  },
  {
    title: 'People also ask stays',
    name: 'starbucks-near-me',
    elementKinds: [],
    query: 'starbucks near me',
    selector: 'div[data-rpos]:has(span[role="heading"]:has-text("People also ask"))'
  },
  {
    title: 'the standalone sponsored tile stays',
    name: 'plumber-near-me',
    elementKinds: [],
    query: 'plumber near me',
    selector: 'div[role="region"][aria-label="Ads"]'
  },
  {
    title: 'the hotels page AI Overview stays',
    name: 'hotels-in-new-york',
    elementKinds: ['hotels'],
    query: 'hotels in new york',
    selector: AI_OVERVIEW
  },
  {
    title: 'a full-width panel with no sign of a business stays',
    name: 'variants/seaworld-san-diego-no-business-signs',
    elementKinds: [],
    query: 'seaworld san diego',
    selector: '[role="main"] > div:has([data-attrid="title"])'
  },
  {
    title: 'a right-column panel with no sign of a business stays',
    name: 'variants/joes-pizza-nyc-times-square-no-business-signs',
    elementKinds: [],
    query: 'joes pizza nyc times square',
    selector: '#rhs [data-rpos]:has([data-attrid="title"])'
  }
]

async function setIdentifier(serviceWorker, identifier) {
  const outcome = await serviceWorker.evaluate((newIdentifier) => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: newIdentifier }, {}, (responses) => {
        resolve(responses[0]?.outcome)
      })
    })
  }, identifier)

  expect(outcome).toBe('success')
}

function activateSwapVariant(serviceWorker) {
  return setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    const variant = {
      id: 'collapse_and_reorder',
      weight: 1,
      manipulations: google.manipulations,
      reorder: { target_websites: TARGET_WEBSITES }
    }

    google.variant_assignment = { enabled: true, variants: [variant] }

    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
  })
}

function packKindsOnPage(page) {
  return page.locator(PACK_LABEL).evaluateAll((packs) => {
    return packs.map((pack) => pack.getAttribute('aria-label').split(':')[0].trim().toLowerCase())
  })
}

function setModuleEnabled(serviceWorker, enabled) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = enabled
  })
}

test.describe('REX Local Search excluded elements', () => {
  for (const { title, name, query, selector, elementKinds } of EXCLUDED_ELEMENTS) {
    test(title, async ({ page, serviceWorker }) => {
      await setIdentifier(serviceWorker, TEST_IDENTIFIER)
      await setModuleEnabled(serviceWorker, false)

      await loadDeckPage(page, serviceWorker, name, query)

      const before = await untouchedSnapshot(page, selector)

      expect(before.length).toBeGreaterThan(0)
      expect(before.every((element) => element.visible)).toBe(true)

      const packKinds = await packKindsOnPage(page)

      await setModuleEnabled(serviceWorker, true)
      await activateSwapVariant(serviceWorker)

      await page.reload()
      await waitForDone(page)

      await expect.poll(() => localSearchRecords(serviceWorker).then((records) => records.filter((record) => record.name === 'local-search-variant').length), { timeout: 15000 }).toBe(1)

      const records = await localSearchRecords(serviceWorker)
      const record = records.find((entry) => entry.name === 'local-search-variant')

      expect(record.kinds ?? []).toEqual([...packKinds, ...elementKinds])

      const after = await untouchedSnapshot(page, selector)

      expect(after).toEqual(before)
    })
  }
})
