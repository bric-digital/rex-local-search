import path from 'path'
import { fileURLToPath } from 'url'

import { chromium } from '@playwright/test'

import { test, expect } from './fixtures.js'

// rex-page-events-search is not in the test extension. These pages stand in for it, publishing a page view
// the way its README describes: the attribute on <html>, then the event on document.

const specDir = path.dirname(fileURLToPath(import.meta.url))
const staticDir = path.join(specDir, '../scripts/express/static')
const extensionDir = path.join(specDir, '../extension')

// Playwright starts Chromium with the back and forward cache turned off.
const cacheTest = test.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    })

    await use(context)
    await context.close()
  },
})

const TEST_IDENTIFIER = 'rex-local-search-test'
const VARIANT_IDS = ['collapse', 'collapse_and_reorder']

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function prepareVariants(serviceWorker, variantIds = VARIANT_IDS) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(([identifier, ids]) => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier }, {}, resolve)
    }).then(async () => {
      const configuration = await self.rexCorePlugin.fetchConfiguration()
      const google = configuration.local_search.sites.google

      google.variant_assignment = { enabled: true, variants: ids.map((id) => ({ id, weight: 1, manipulations: google.manipulations })) }

      await self.rexCorePlugin.updateConfiguration(configuration)
    })
  }, [TEST_IDENTIFIER, variantIds])
}

async function loadResultsPage(page) {
  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, 'google-results-people-also-ask-first.html') }))
  await page.route('https://www.example.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Elsewhere</p>' }))

  await page.goto('https://www.google.com/search?q=pizza')
}

function variantRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-variant'))
}

async function waitForVariantRecords(serviceWorker, count) {
  await expect.poll(() => variantRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(count)

  return variantRecords(serviceWorker)
}

// Init scripts run before the page has an <html> element, so each publisher waits for DOMContentLoaded.

function publishOnLoad(pageViewId) {
  document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.setAttribute('data-rex-search-page-view-id', pageViewId)
  })
}

function publishAfterLocalSearch(pageViewId) {
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver((changes, observer) => {
      if (document.documentElement.classList.contains('rex-local-search-done')) {
        observer.disconnect()

        setTimeout(() => {
          document.documentElement.setAttribute('data-rex-search-page-view-id', pageViewId)
          document.dispatchEvent(new CustomEvent('rex-search-page-view'))
        }, 300)
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  })
}

function publishOnLoadAndRestore([loadId, restoreId]) {
  document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.setAttribute('data-rex-search-page-view-id', loadId)
  })
  window.addEventListener('pagehide', () => {
    document.documentElement.removeAttribute('data-rex-search-page-view-id')
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted === true) {
      window.restoredFromCache = true
      document.documentElement.setAttribute('data-rex-search-page-view-id', restoreId)
      document.dispatchEvent(new CustomEvent('rex-search-page-view'))
    }
  })
}

function markShownOnLoad() {
  document.addEventListener('DOMContentLoaded', () => {
    const html = document.documentElement

    html.classList.add('rex-page-revealed')
    html.setAttribute('data-rex-revealed-ms', '1')
    html.setAttribute('data-rex-revealed-by', 'deadline')
  })
}

function revealRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-reveal'))
}

test.describe('REX Local Search page view id', () => {
  test('the variant record carries the page view id published before local search finished', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker)
    await page.addInitScript(publishOnLoad, 'view-on-load')
    await loadResultsPage(page)

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].page_view_id).toBe('view-on-load')
    expect(records[0].reason).toBe('page_load')
  })

  test('the variant record carries a page view id published after local search finished', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker)
    await page.addInitScript(publishAfterLocalSearch, 'view-after-done')
    await loadResultsPage(page)

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].page_view_id).toBe('view-after-done')
  })

  test('without a published page view the variant record has page_view_id null', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker)
    await loadResultsPage(page)

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].page_view_id).toBeNull()
    expect(VARIANT_IDS).toContain(records[0].variant)
  })

  cacheTest('a return through the back and forward cache writes a second record for the restored page view', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker)
    await page.addInitScript(publishOnLoadAndRestore, ['view-on-load', 'view-restored'])
    await loadResultsPage(page)
    await waitForVariantRecords(serviceWorker, 1)

    await page.goto('https://www.example.com/elsewhere')
    await page.evaluate(() => {
      setTimeout(() => history.back(), 0)
    })
    await expect.poll(() => page.evaluate(() => window.restoredFromCache === true).catch(() => false)).toBe(true)

    const records = await waitForVariantRecords(serviceWorker, 2)

    expect(records.map((record) => [record.page_view_id, record.reason])).toEqual([
      ['view-on-load', 'page_load'],
      ['view-restored', 'page_view_start'],
    ])
    expect(records[1].variant).toBe(records[0].variant)
    expect(records[1].applied).toBe(records[0].applied)
    expect(records[1].kinds).toEqual(records[0].kinds)
    expect(records[1].url).toBe(records[0].url)
  })

  cacheTest('a return through the back and forward cache writes no second reveal record', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker)
    await page.addInitScript(publishOnLoadAndRestore, ['view-on-load', 'view-restored'])
    await page.addInitScript(markShownOnLoad)
    await loadResultsPage(page)
    await waitForVariantRecords(serviceWorker, 1)

    await page.goto('https://www.example.com/elsewhere')
    await page.evaluate(() => {
      setTimeout(() => history.back(), 0)
    })
    await expect.poll(() => page.evaluate(() => window.restoredFromCache === true).catch(() => false)).toBe(true)

    await waitForVariantRecords(serviceWorker, 2)
    await new Promise((resolve) => setTimeout(resolve, 1000))

    const records = await revealRecords(serviceWorker)

    expect(records.map((record) => [record.page_view_id, record.revealed_by])).toEqual([['view-on-load', 'deadline']])
  })

  cacheTest('an untreated page records its reason again after a back and forward cache return', async ({ page, serviceWorker }) => {
    await prepareVariants(serviceWorker, [])
    await page.addInitScript(publishOnLoadAndRestore, ['view-on-load', 'view-restored'])
    await loadResultsPage(page)
    await waitForVariantRecords(serviceWorker, 1)

    await page.goto('https://www.example.com/elsewhere')
    await page.evaluate(() => {
      setTimeout(() => history.back(), 0)
    })
    await expect.poll(() => page.evaluate(() => window.restoredFromCache === true).catch(() => false)).toBe(true)

    const records = await waitForVariantRecords(serviceWorker, 2)

    expect(records.map((record) => [record.reason, record.untreated_reason])).toEqual([
      ['page_load', 'invalid_variants'],
      ['page_view_start', 'invalid_variants'],
    ])
  })
})
