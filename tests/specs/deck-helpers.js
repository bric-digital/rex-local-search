import path from 'path'
import { fileURLToPath } from 'url'

import { expect } from './fixtures.js'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')

const DONE_CLASS = 'rex-local-search-done'

export const AD_MARKERS = '[data-is-ad], [data-text-ad], [data-travel-ad], [role="region"][aria-label="Ads"], a[href*="/aclk?"]'

export const FULL_WIDTH_PANEL = '[role="main"] > div:has([data-attrid="title"]):is(:has([data-fid^="0x"]), :has(+ div a[href^="/maps/place/"]))'

export const NARROW_PANEL = '#rhs [data-rpos]:has([data-attrid="title"]):has(a[href^="/maps/place/"])'

const HOTELS_TOP_BLOCK = 'div:has([role="heading"]):has(a[data-lat][href^="/travel/search"]):not(:has(#rso))'

const HOTELS_TOP_PACK = `${HOTELS_TOP_BLOCK}:not(:has([role="heading"]:containsInsensitive("Sponsored")))`

export const HOTELS_BLOCK = `[role="main"] > ${HOTELS_TOP_BLOCK}`

export const HOTELS_PACK = `[role="main"] > ${HOTELS_TOP_PACK}`

export const HOTELS_IN_RESULTS_BLOCK = '#rso [data-rpos]:has([role="heading"]):has(a[data-lat][data-index]):has(a[href^="/travel/search"]:not([data-lat]))'

export const HOTELS_IN_RESULTS_PACK = `[role="main"]:not(:has(> ${HOTELS_TOP_PACK})) ${HOTELS_IN_RESULTS_BLOCK}`

export const TAG_ELEMENTS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { selector: FULL_WIDTH_PANEL, action: 'add_class', class_name: 'rex-serp-business-panel' },
    { selector: NARROW_PANEL, action: 'add_class', class_name: 'rex-serp-business-panel-narrow' },
    { selector: HOTELS_PACK, action: 'add_class', class_name: 'rex-serp-hotel-pack' },
    { selector: HOTELS_IN_RESULTS_PACK, action: 'add_class', class_name: 'rex-serp-hotel-pack' }
  ]
}

export const TREAT_ELEMENTS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { action: 'collapse_local_serp', kind: 'business_panel', selector: '.rex-serp-business-panel' },
    { action: 'collapse_local_serp', kind: 'business_panel_narrow', selector: '.rex-serp-business-panel-narrow' },
    { action: 'collapse_local_serp', kind: 'hotels', selector: '.rex-serp-hotel-pack' }
  ]
}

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

  await page.route(/^https?:\/\//, (route) => route.abort())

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
