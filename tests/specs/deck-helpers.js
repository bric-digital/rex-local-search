import path from 'path'
import { fileURLToPath } from 'url'

import { expect } from './fixtures.js'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')

const DONE_CLASS = 'rex-local-search-done'

export async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

export async function setConfiguration(serviceWorker, mutate) {
  await waitForConfiguration(serviceWorker)

  const configuration = await serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration())

  mutate(configuration)

  await serviceWorker.evaluate((newConfiguration) => self.rexCorePlugin.updateConfiguration(newConfiguration), configuration)
}

export async function loadDeckPage(page, serviceWorker, name, query) {
  await waitForConfiguration(serviceWorker)

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(dataDir, `${name}.html`) }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
}

export async function waitForDone(page) {
  await expect(page.locator('html')).toHaveClass(new RegExp(DONE_CLASS), { timeout: 15000 })
}

export function localSearchRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name.startsWith('local-search')))
}

export function untouchedSnapshot(page, selector) {
  return page.locator(selector).evaluateAll((elements) => {
    return elements.map((element) => {
      return { text: element.innerText, visible: element.getClientRects().length > 0 }
    })
  })
}
