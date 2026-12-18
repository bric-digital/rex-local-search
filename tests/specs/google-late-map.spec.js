import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { setConfiguration, TAG_ELEMENTS, TREAT_ELEMENTS, waitForDone } from './deck-helpers.js'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')

const PANEL_PAGE = 'seaworld-san-diego'

const PANEL_QUERY = 'seaworld san diego'

const PLACES_LINK_START = '<a href="/maps/place/'

const CARD = '.rex-local-search-collapsed'

const PANEL_TITLE = '[data-attrid="title"]'

const PANEL_BLOCKS = '[role="main"] > div:has([data-kpid]):not(:has(#rso))'

function pageWithoutMap() {
  const html = fs.readFileSync(path.join(dataDir, `${PANEL_PAGE}.html`), 'utf8')

  const linkStart = html.indexOf(PLACES_LINK_START)
  const linkEnd = html.indexOf('</a>', linkStart) + '</a>'.length

  const withoutMap = html.slice(0, linkStart) + html.slice(linkEnd)

  expect(linkStart).toBeGreaterThan(-1)
  expect(withoutMap).not.toContain(PLACES_LINK_START)

  return withoutMap
}

function placeIdOnPage(html) {
  return html.match(/data-fid="([^"]+)"/)[1]
}

async function setIdentifier(serviceWorker) {
  await serviceWorker.evaluate(() => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: 'late-map-tester' }, {}, resolve)
    })
  })
}

function setStudy(serviceWorker, { recordOnly }) {
  return setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    google.manipulations = {}
    google.variant_assignment = { enabled: true, record_only: recordOnly, variants: [{ id: 'collapse', weight: 1, manipulations: {} }] }

    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.enabled = true
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
  })
}

async function loadPage(page, html) {
  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(PANEL_QUERY)}`)

  await waitForDone(page)
}

function variantRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-variant'))
}

test.describe('REX Local Search full-width panel before Google adds its map', () => {
  test('the panel is recorded when nothing on the page is changed', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker)
    await setStudy(serviceWorker, { recordOnly: true })

    await loadPage(page, pageWithoutMap())

    await expect.poll(() => variantRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(1)

    const [record] = await variantRecords(serviceWorker)

    expect(record.pack_found).toBe(true)
    expect(record.kinds).toEqual(['business_panel'])
    await expect(page.locator(PANEL_TITLE)).toHaveCount(1)
  })

  test('the whole panel becomes one result', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker)
    await setStudy(serviceWorker, { recordOnly: false })

    await loadPage(page, pageWithoutMap())

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="business_panel"]`)).toHaveCount(1)
    await expect(page.locator(PANEL_TITLE)).toHaveCount(0)
    await expect(page.locator(PANEL_BLOCKS)).toHaveCount(0)
  })

  test('the result opens the Places page of the panel\'s business', async ({ page, serviceWorker }) => {
    const html = pageWithoutMap()

    await setIdentifier(serviceWorker)
    await setStudy(serviceWorker, { recordOnly: false })

    await loadPage(page, html)

    const link = await page.locator(`${CARD} a`).first().getAttribute('href')

    expect(link.startsWith('/maps/place/')).toBe(true)
    expect(link.endsWith(`/data=!4m2!3m1!1s${placeIdOnPage(html)}`)).toBe(true)
  })
})
