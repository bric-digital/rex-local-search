import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { setConfiguration, TAG_ELEMENTS, TREAT_ELEMENTS, waitForDone } from './deck-helpers.js'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')

const CARD = '.rex-local-search-collapsed'

function setTreatment(serviceWorker) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.enabled = true
    configuration.local_search.sites.google.manipulations = {}
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
  })
}

function setVariantTreatment(serviceWorker) {
  return serviceWorker.evaluate(() => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: 'late-pack-tester' }, {}, resolve)
    })
  }).then(() => setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    google.manipulations = {}
    google.variant_assignment = { enabled: true, variants: [{ id: 'collapse', weight: 1, manipulations: {} }] }
  }))
}

function variantRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-variant'))
}

function pageWithBodyAfter(name, delayMs) {
  const html = fs.readFileSync(path.join(dataDir, `${name}.html`), 'utf8')

  const bodyStart = html.indexOf('>', html.indexOf('<body')) + 1
  const bodyEnd = html.lastIndexOf('</body>')

  const body = html.slice(bodyStart, bodyEnd)

  const insertLater = `<script>setTimeout(() => { document.body.append(document.getElementById('late').content.cloneNode(true)) }, ${delayMs})</script>`

  return `${html.slice(0, bodyStart)}<template id="late">${body}</template>${insertLater}</body></html>`
}

async function loadPageWithBodyAfter(page, serviceWorker, name, query, delayMs) {
  await setTreatment(serviceWorker)

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ contentType: 'text/html', body: pageWithBodyAfter(name, delayMs) }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
}

test.describe('REX Local Search elements added after the page is parsed', () => {
  test('treats a hotels pack that Google adds after the page is parsed', async ({ page, serviceWorker }) => {
    await loadPageWithBodyAfter(page, serviceWorker, 'hotels-in-new-york', 'hotels in new york', 150)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(1)
  })

  test('records the variant for a hotels pack that Google adds after the page is parsed', async ({ page, serviceWorker }) => {
    await setTreatment(serviceWorker)
    await setVariantTreatment(serviceWorker)

    await loadPageWithBodyAfter(page, serviceWorker, 'hotels-in-new-york', 'hotels in new york', 300)

    await waitForDone(page)

    await expect.poll(() => variantRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(1)

    const [record] = await variantRecords(serviceWorker)

    expect(record.pack_found).toBe(true)
    expect(record.kinds).toEqual(['hotels'])
    expect(record.applied).not.toBe('none')
    expect(await page.locator(CARD).count()).toBe(1)
  })

  test('marks a page done when no element to treat arrives', async ({ page, serviceWorker }) => {
    await loadPageWithBodyAfter(page, serviceWorker, 'plumbers-near-me', 'plumbers near me', 150)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(0)
  })
})
