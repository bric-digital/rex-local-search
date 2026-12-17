import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'

const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

const DONE_CLASS = 'rex-local-search-done'

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function disableLocalSearch(serviceWorker) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async () => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    configuration.local_search.enabled = false

    await self.rexCorePlugin.updateConfiguration(configuration)
  })
}

async function setRecordOnly(serviceWorker) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async () => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    const google = configuration.local_search.sites.google

    google.variant_assignment = {
      enabled: true,
      record_only: true,
      variants: [{ id: 'collapse', weight: 1, manipulations: google.manipulations }]
    }

    await self.rexCorePlugin.updateConfiguration(configuration)
  })
}

function recordPageWhenDone() {
  window.pageWhenDone = null

  new MutationObserver((mutations, observer) => {
    const html = document.documentElement

    if (html !== null && html.classList.contains('rex-local-search-done')) {
      window.pageWhenDone = {
        collapsed: document.querySelector('.rex-local-search-collapsed') !== null
      }

      observer.disconnect()
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
}

async function loadPage(page, serviceWorker, url, fileName) {
  await waitForConfiguration(serviceWorker)

  await page.addInitScript(recordPageWhenDone)

  await page.route('https://www.google.com/**', (route) => route.fulfill({ path: path.join(staticDir, fileName) }))

  await page.goto(url)
}

async function waitForDone(page) {
  await expect(page.locator('html')).toHaveClass(new RegExp(DONE_CLASS), { timeout: 15000 })

  return page.evaluate(() => window.pageWhenDone)
}

const PACK_PAGE = 'google-results-people-also-ask-first.html'

const RESULTS_URL = 'https://www.google.com/search?q=pizza'

test.describe('REX Local Search done marker', () => {
  test('marks the page done after the pack is collapsed', async ({ page, serviceWorker }) => {
    await loadPage(page, serviceWorker, RESULTS_URL, PACK_PAGE)

    const pageWhenDone = await waitForDone(page)

    expect(pageWhenDone.collapsed).toBe(true)
  })

  test('marks a record-only page done without collapsing the pack', async ({ page, serviceWorker }) => {
    await setRecordOnly(serviceWorker)

    await loadPage(page, serviceWorker, RESULTS_URL, PACK_PAGE)

    const pageWhenDone = await waitForDone(page)

    expect(pageWhenDone.collapsed).toBe(false)
  })

  test('marks a page with no pack done', async ({ page, serviceWorker }) => {
    await loadPage(page, serviceWorker, RESULTS_URL, 'google-results-no-local-pack.html')

    await waitForDone(page)
  })

  test('marks the page done when the module is disabled', async ({ page, serviceWorker }) => {
    await disableLocalSearch(serviceWorker)

    await loadPage(page, serviceWorker, RESULTS_URL, PACK_PAGE)

    await waitForDone(page)
  })

  test('marks a Google page that is not a web results page done', async ({ page, serviceWorker }) => {
    await loadPage(page, serviceWorker, 'https://www.google.com/search?q=pizza&tbm=isch', PACK_PAGE)

    await waitForDone(page)
  })
})
