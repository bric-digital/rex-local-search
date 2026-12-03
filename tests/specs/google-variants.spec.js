import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'

const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function setLocalSearchSettings(serviceWorker, settings) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSettings) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    Object.assign(configuration.local_search, newSettings)

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, settings)
}

async function loadResultsPage(page, serviceWorker, fileName, query = 'pizza') {
  await waitForConfiguration(serviceWorker)

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, fileName) }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
}

test.describe('REX Local Search variants', () => {
  test('A disabled module leaves the page unchanged.', async ({ page, serviceWorker }) => {
    await setLocalSearchSettings(serviceWorker, { enabled: false })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await page.waitForTimeout(3000)

    await expect(page.locator('[data-rpos="0"]')).toBeVisible()
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(0)
  })
})
