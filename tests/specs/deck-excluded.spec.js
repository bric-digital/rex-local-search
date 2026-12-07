import { test, expect } from './fixtures.js'
import { loadDeckPage, setConfiguration, untouchedSnapshot, waitForDone, localSearchRecords } from './deck-helpers.js'

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const TEST_IDENTIFIER = 'rex-local-search-test'

const AI_OVERVIEW = 'section:has(strong:text-is("AI Overview"))'

const EXCLUDED_ELEMENTS = [
  {
    title: 'top sights and top experiences stay',
    name: 'things-to-do-in-nyc',
    query: 'things to do in nyc',
    selector: 'div[data-rpos]:has([role="heading"]:has-text("Top sights"))',
    kindNames: ['top_sights', 'top_experiences']
  },
  {
    title: 'the directions panel stays',
    name: 'boston-to-cambridge-directions',
    query: 'boston to cambridge directions',
    selector: '#rso > div:has(div[aria-label^="Directions"])',
    kindNames: ['directions']
  },
  {
    title: 'the standalone AI Overview stays',
    name: 'restaurants-near-me',
    query: 'restaurants near me',
    selector: AI_OVERVIEW,
    kindNames: ['ai_overview']
  },
  {
    title: 'the AI Overview after People also ask stays',
    name: 'joes-pizza-nyc-times-square',
    query: 'joes pizza nyc times square',
    selector: `#rso ${AI_OVERVIEW}`,
    kindNames: ['ai_overview']
  },
  {
    title: 'People also ask stays',
    name: 'starbucks-near-me',
    query: 'starbucks near me',
    selector: 'div[data-rpos]:has(span[role="heading"]:has-text("People also ask"))',
    kindNames: ['people_also_ask']
  },
  {
    title: 'the standalone sponsored tile stays',
    name: 'plumber-near-me',
    query: 'plumber near me',
    selector: 'div[role="region"][aria-label="Ads"]',
    kindNames: ['sponsored']
  },
  {
    title: 'the hotels page AI Overview stays',
    name: 'hotels-in-new-york',
    query: 'hotels in new york',
    selector: AI_OVERVIEW,
    kindNames: ['ai_overview']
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
  })
}

function setModuleEnabled(serviceWorker, enabled) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = enabled
  })
}

test.describe('REX Local Search excluded elements', () => {
  for (const { title, name, query, selector, kindNames } of EXCLUDED_ELEMENTS) {
    test(title, async ({ page, serviceWorker }) => {
      await setIdentifier(serviceWorker, TEST_IDENTIFIER)
      await setModuleEnabled(serviceWorker, false)

      await loadDeckPage(page, serviceWorker, name, query)

      const before = await untouchedSnapshot(page, selector)

      expect(before.length).toBeGreaterThan(0)
      expect(before.every((element) => element.visible)).toBe(true)

      await setModuleEnabled(serviceWorker, true)
      await activateSwapVariant(serviceWorker)

      await page.reload()
      await waitForDone(page)

      await expect.poll(() => localSearchRecords(serviceWorker).then((records) => records.filter((record) => record.name === 'local-search-variant').length), { timeout: 15000 }).toBe(1)

      const after = await untouchedSnapshot(page, selector)

      expect(after).toEqual(before)

      const records = await localSearchRecords(serviceWorker)

      for (const record of records.filter((entry) => entry.name === 'local-search-variant')) {
        for (const kindName of kindNames) {
          expect(record.kinds ?? []).not.toContain(kindName)
        }
      }
    })
  }
})
