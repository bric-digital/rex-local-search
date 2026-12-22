import { test, expect } from './fixtures.js'
import { loadDeckPage, localSearchRecords, setConfiguration, waitForDone } from './deck-helpers.js'

const PANEL_PAGE = { name: 'seaworld-san-diego', query: 'seaworld san diego' }

const LATE_PANEL_PAGE = { name: 'late/seaworld-san-diego', query: 'seaworld san diego' }

const NO_PANEL_PAGE = { name: 'things-to-do-in-nyc', query: 'things to do in nyc' }

const TARGET = '.rex-test-target'

const TEST_CARD = '.rex-local-search-collapsed[data-rex-local-search-kind="test"]'

const TAG_FIRST_RESULT_BLOCK = {
  base_url: 'https://www.google.com/search',
  actions: [{ selector: 'div:has(> [data-rpos="1"])', action: 'add_class', class_name: 'rex-test-target' }]
}

const TEST_ACTION = {
  action: 'collapse_local_serp',
  kind: 'test',
  selector: TARGET,
  title: 'T',
  snippet: ['S'],
  breadcrumb: 'Maps',
  link: 'a'
}

const VALID_RULE = { base_url: 'https://www.google.com/search', actions: [TEST_ACTION] }

function setRules(serviceWorker, rules, changeLocalSearch = () => {}) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [TAG_FIRST_RESULT_BLOCK]
    configuration.local_search.enabled = true
    configuration.local_search.page_elements = rules

    changeLocalSearch(configuration.local_search)
  })
}

function setActions(serviceWorker, actions, changeLocalSearch = () => {}) {
  return setRules(serviceWorker, [{ base_url: 'https://www.google.com/search', actions }], changeLocalSearch)
}

function assignOneVariant(localSearch) {
  localSearch.sites.google.variant_assignment = {
    enabled: true,
    variants: [{ id: 'collapse', weight: 1 }]
  }
}

async function loadAndWait(page, serviceWorker, { name, query }) {
  await loadDeckPage(page, serviceWorker, name, query)
  await waitForDone(page)
}

async function expectTreated(page) {
  await expect(page.locator(TEST_CARD)).toHaveCount(1)
  await expect(page.locator(TARGET)).toHaveCount(0)
  await expect(page.locator('[data-rpos="1"]')).toHaveCount(0)
}

async function expectUntouched(page) {
  await expect(page.locator(TARGET)).toHaveCount(1)
  await expect(page.locator(TEST_CARD)).toHaveCount(0)
}

test.describe('REX Local Search collapse actions on tagged elements', () => {
  test('an action replaces its tagged element with a treated result', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION])

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectTreated(page)
  })

  test('an action selector per engine is used', async ({ page, serviceWorker }) => {
    const action = Object.assign({}, TEST_ACTION, { selectors: { google: TARGET, bing: '.nothing' } })

    delete action.selector

    await setActions(serviceWorker, [action])

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectTreated(page)
  })

  test('an unknown action is skipped', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [Object.assign({}, TEST_ACTION, { action: 'other' })])

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectUntouched(page)
  })

  test('a page without the tagged element is done within the wait', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION], (localSearch) => {
      localSearch.wait_ms = 1000
    })

    const startMs = Date.now()

    await loadAndWait(page, serviceWorker, NO_PANEL_PAGE)

    const elapsedMs = Date.now() - startMs

    console.log(`[deck-actions] done marker ${elapsedMs} ms after goto`)

    expect(elapsedMs).toBeLessThan(1500 + 1500)
  })

  test('a page without the tagged element is done once the tagging has run, well before the wait ends', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION], (localSearch) => {
      localSearch.wait_ms = 8000
    })

    const startMs = Date.now()

    await loadAndWait(page, serviceWorker, NO_PANEL_PAGE)

    expect(Date.now() - startMs).toBeLessThan(3000)
  })

  test('an element added after the tagging has run stays as it is', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION])

    await loadAndWait(page, serviceWorker, LATE_PANEL_PAGE)

    await expect(page.locator(TARGET)).toHaveCount(1)
    await page.waitForTimeout(1000)

    await expectUntouched(page)
  })

  test('an element matched by two actions is treated once', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION, TEST_ACTION])

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectTreated(page)
  })

  test('rules without base_url or actions are skipped and the page keeps its record', async ({ page, serviceWorker }) => {
    const ruleWithoutBaseUrl = { actions: [TEST_ACTION] }
    const ruleWithoutActions = { base_url: 'https://www.google.com/search' }

    await setRules(serviceWorker, [ruleWithoutBaseUrl, ruleWithoutActions, VALID_RULE], assignOneVariant)

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectTreated(page)

    await expect.poll(async () => (await localSearchRecords(serviceWorker)).length).toBe(1)

    const records = await localSearchRecords(serviceWorker)

    expect(records.map((record) => record.name)).toEqual(['local-search-variant'])
  })

  test('a disabled module leaves tagged elements alone', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION], (localSearch) => {
      localSearch.enabled = false
    })

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectUntouched(page)
  })

  test('record-only finds but does not change', async ({ page, serviceWorker }) => {
    await setActions(serviceWorker, [TEST_ACTION], (localSearch) => {
      localSearch.sites.google.variant_assignment = {
        enabled: true,
        record_only: true,
        variants: [{ id: 'collapse', weight: 1 }]
      }
    })

    await loadAndWait(page, serviceWorker, PANEL_PAGE)

    await expectUntouched(page)
    await expect(page.locator(`${TARGET}[data-rex-local-search-treated]`)).toHaveCount(1)
  })
})
