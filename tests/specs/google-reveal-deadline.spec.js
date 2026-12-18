import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { setConfiguration, TAG_ELEMENTS, TREAT_ELEMENTS, waitForDone } from './deck-helpers.js'

const specDir = path.dirname(fileURLToPath(import.meta.url))
const staticDir = path.join(specDir, '../scripts/express/static')
const dataDir = path.join(specDir, '../data')

const PACK_PAGE = 'google-results-people-also-ask-first.html'
const NO_PACK_PAGE = 'google-results-no-local-pack.html'

const CARD = '.rex-local-search-collapsed'

function setIdentifier(serviceWorker) {
  return serviceWorker.evaluate(() => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: 'reveal-deadline-tester' }, {}, resolve)
    })
  })
}

async function setVariantAssignment(serviceWorker, recordOnly) {
  await setIdentifier(serviceWorker)

  await setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    google.variant_assignment = {
      enabled: true,
      record_only: recordOnly,
      variants: [{ id: 'collapse', weight: 1, manipulations: google.manipulations }]
    }
  })
}

function setPageElementTreatment(serviceWorker) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.enabled = true
    configuration.local_search.sites.google.manipulations = {}
    configuration.local_search.page_elements = [TREAT_ELEMENTS]
  })
}

function markRevealedAfter(delayMs) {
  const mark = () => {
    const html = document.documentElement

    html.classList.add('rex-page-revealed')
    html.setAttribute('data-rex-revealed-ms', '1')
    html.setAttribute('data-rex-revealed-by', 'deadline')
  }

  if (delayMs === 0) {
    if (document.documentElement !== null) {
      mark()
    } else {
      new MutationObserver((mutations, observer) => {
        observer.disconnect()
        mark()
      }).observe(document, { childList: true })
    }
  } else {
    setTimeout(mark, delayMs)
  }
}

function pageWithBodyAfter(name, delayMs) {
  const html = fs.readFileSync(path.join(dataDir, `${name}.html`), 'utf8')

  const bodyStart = html.indexOf('>', html.indexOf('<body')) + 1
  const bodyEnd = html.lastIndexOf('</body>')

  const body = html.slice(bodyStart, bodyEnd)

  const insertLater = `<script>setTimeout(() => { document.body.append(document.getElementById('late').content.cloneNode(true)) }, ${delayMs})</script>`

  return `${html.slice(0, bodyStart)}<template id="late">${body}</template>${insertLater}</body></html>`
}

async function loadStaticPage(page, fileName, revealAfterMs) {
  if (revealAfterMs !== undefined) {
    await page.addInitScript(markRevealedAfter, revealAfterMs)
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, fileName) }))

  await page.goto('https://www.google.com/search?q=pizza')
}

async function loadLateBodyPage(page, bodyAfterMs, revealAfterMs) {
  if (revealAfterMs !== undefined) {
    await page.addInitScript(markRevealedAfter, revealAfterMs)
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ contentType: 'text/html', body: pageWithBodyAfter('hotels-in-new-york', bodyAfterMs) }))

  await page.goto('https://www.google.com/search?q=hotels%20in%20new%20york')
}

function visibleChanges(page) {
  return page.evaluate(() => {
    const localSearchRules = [...document.styleSheets].some((sheet) => {
      try {
        return [...sheet.cssRules].some((rule) => (rule.selectorText ?? '').startsWith('.rex-local-search'))
      } catch {
        return false
      }
    })

    const hiddenWidgets = [...document.querySelectorAll('.rex-local-search-widget')].filter((element) => element.style.display === 'none')

    return {
      cards: document.querySelectorAll('.rex-local-search-collapsed').length,
      hiddenWidgets: hiddenWidgets.length,
      navigationTitles: document.querySelectorAll('[title="rex-local-search-navigation"]').length,
      localSearchRules
    }
  })
}

const UNCHANGED = { cards: 0, hiddenWidgets: 0, navigationTitles: 0, localSearchRules: false }

function variantRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-variant'))
}

async function onlyVariantRecord(serviceWorker) {
  await expect.poll(() => variantRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(1)

  await new Promise((resolve) => setTimeout(resolve, 1000))

  const records = await variantRecords(serviceWorker)

  expect(records).toHaveLength(1)

  return records[0]
}

test.describe('REX Local Search never changes a revealed page', () => {
  test('treatment, revealed before ready: page untouched and recorded as timed out', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false)

    await loadStaticPage(page, PACK_PAGE, 0)

    await waitForDone(page)

    expect(await visibleChanges(page)).toEqual(UNCHANGED)
    expect(await page.locator('.rex-local-search-widget').count()).toBeGreaterThan(0)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.timed_out).toBe(true)
    expect(record.applied).toBe('timed_out')
    expect(record.pack_found).toBe(true)
    expect(record.variant).toBe('collapse')
    expect(record.kinds.length).toBeGreaterThan(0)
    expect(record.revealed_by).toBe('deadline')
    expect(record.revealed_ms).toBe(1)
    expect(typeof record.ready_ms).toBe('number')
  })

  test('control case: treatment, not revealed: page treated and not timed out', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false)

    await loadStaticPage(page, PACK_PAGE)

    await waitForDone(page)

    expect(await visibleChanges(page)).not.toEqual(UNCHANGED)
    expect(await page.locator(CARD).count()).toBe(1)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.timed_out).toBe(false)
    expect(record.applied).toBe('collapse')
    expect(record.revealed_ms).toBeNull()
    expect(record.revealed_by).toBeNull()
    expect(typeof record.ready_ms).toBe('number')
  })

  test('a treated page carries no navigation tooltip', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false)

    await loadStaticPage(page, PACK_PAGE)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(1)
    expect(await page.locator('[title="rex-local-search-navigation"]').count()).toBe(0)
  })

  test('treatment, revealed while waiting for a late pack: page untouched and timed out', async ({ page, serviceWorker }) => {
    await setPageElementTreatment(serviceWorker)
    await setVariantAssignment(serviceWorker, false)

    await loadLateBodyPage(page, 300, 100)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(0)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.timed_out).toBe(true)
    expect(record.applied).toBe('timed_out')
    expect(record.pack_found).toBe(true)
  })

  test('control case: treatment, late pack, not revealed: page treated', async ({ page, serviceWorker }) => {
    await setPageElementTreatment(serviceWorker)
    await setVariantAssignment(serviceWorker, false)

    await loadLateBodyPage(page, 300)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(1)
  })

  test('control arm, revealed before ready: page untouched and timed out', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, true)

    await loadStaticPage(page, PACK_PAGE, 0)

    await waitForDone(page)

    expect(await visibleChanges(page)).toEqual(UNCHANGED)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.timed_out).toBe(true)
    expect(record.applied).toBe('none')
  })

  test('control arm, not revealed: not timed out', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, true)

    await loadStaticPage(page, PACK_PAGE)

    await waitForDone(page)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.timed_out).toBe(false)
    expect(record.applied).toBe('none')
  })

  test('without variant assignment, a revealed page is not changed', async ({ page, serviceWorker }) => {
    await setPageElementTreatment(serviceWorker)

    await loadLateBodyPage(page, 150, 0)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(0)
  })

  test('control case: without variant assignment, a page that is not revealed is changed', async ({ page, serviceWorker }) => {
    await setPageElementTreatment(serviceWorker)

    await loadLateBodyPage(page, 150)

    await waitForDone(page)

    expect(await page.locator(CARD).count()).toBe(1)
  })

  test('a revealed page without a pack records the timing fields', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false)

    await loadStaticPage(page, NO_PACK_PAGE, 0)

    await waitForDone(page)

    const record = await onlyVariantRecord(serviceWorker)

    expect(record.pack_found).toBe(false)
    expect(record.timed_out).toBe(true)
    expect(record.revealed_by).toBe('deadline')
    expect(record.revealed_ms).toBe(1)
    expect(typeof record.ready_ms).toBe('number')
  })
})
