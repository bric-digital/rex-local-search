import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'

const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function setSelectors(serviceWorker, selectors) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSelectors) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    configuration.local_search.sites.google.selectors = newSelectors

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, selectors)
}

// Serves a saved results page with its markup changed, standing in for a
// search engine that renamed what the default selectors look for.
async function loadChangedResultsPage(page, serviceWorker, fileName, replacements) {
  await waitForConfiguration(serviceWorker)

  let body = fs.readFileSync(path.join(staticDir, fileName), 'utf8')

  for (const [from, to] of replacements) {
    body = body.replaceAll(from, to)
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ body, contentType: 'text/html' }))

  await page.goto('https://www.google.com/search?q=pizza')
}

test.describe('REX Local Search selectors', () => {
  test('Configured pack and pack row selectors find a local pack the defaults miss.', async ({ page, serviceWorker }) => {
    await setSelectors(serviceWorker, {
      pack: 'div[aria-label*=" Ubicaciones para "]',
      pack_rows: '[data-place-row]'
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', [
      [' Location results for ', ' Ubicaciones para '],
      ['data-record-click-time', 'data-place-row']
    ])

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const description = page.locator('#rso > :first-child').locator('[data-sncf="1"]')

    await expect(description).toContainText(/Example Pizzeria.*Another Pizzeria/)
  })

  test('A configured results selector finds the results and the local pack under its heading.', async ({ page, serviceWorker }) => {
    await setSelectors(serviceWorker, {
      results: '[data-result-pos]'
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', [
      ['data-rpos=', 'data-result-pos=']
    ])

    await expect(page.locator('[data-result-pos="0"]')).toBeHidden({ timeout: 15000 })

    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
  })
})
