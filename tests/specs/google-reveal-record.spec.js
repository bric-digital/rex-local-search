import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { setConfiguration, waitForDone } from './deck-helpers.js'

// The test extension's rex-page-manipulation does not mark the page as shown. These pages stand in for it,
// marking <html> the way the reveal does: the class, then the two attributes.

const specDir = path.dirname(fileURLToPath(import.meta.url))
const staticDir = path.join(specDir, '../scripts/express/static')

const PACK_PAGE = 'google-results-people-also-ask-first.html'
const PAGE_ADDRESS = 'https://www.google.com/search?q=pizza'

function setIdentifier(serviceWorker) {
  return serviceWorker.evaluate(() => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: 'reveal-record-tester' }, {}, resolve)
    })
  })
}

async function setVariantAssignment(serviceWorker) {
  await setIdentifier(serviceWorker)

  await setConfiguration(serviceWorker, (configuration) => {
    const google = configuration.local_search.sites.google

    google.variant_assignment = {
      enabled: true,
      record_only: false,
      variants: [{ id: 'collapse', weight: 1, manipulations: google.manipulations }]
    }
  })
}

// Runs in the page before its scripts. "when" is 'start' or 'done' (as the hide rule does, once the module is done).
function markShown({ when, revealedBy, revealedMs, pageViewId }) {
  const sinceResponseStart = () => Math.round(performance.now() - (performance.getEntriesByType('navigation')[0]?.responseStart ?? 0))

  const mark = () => {
    const html = document.documentElement

    if (pageViewId !== null) {
      html.setAttribute('data-rex-search-page-view-id', pageViewId)
    }

    html.classList.add('rex-page-revealed')
    html.setAttribute('data-rex-revealed-ms', `${revealedMs ?? sinceResponseStart()}`)
    html.setAttribute('data-rex-revealed-by', revealedBy)
  }

  const isReady = () => {
    const html = document.documentElement

    if (html === null) {
      return false
    }

    return when === 'start' || html.classList.contains('rex-local-search-done')
  }

  if (isReady()) {
    mark()

    return
  }

  new MutationObserver((mutations, observer) => {
    if (isReady()) {
      observer.disconnect()
      mark()
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
}

async function loadPackPage(page, shown) {
  if (shown !== undefined) {
    await page.addInitScript(markShown, { revealedMs: null, pageViewId: null, ...shown })
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, PACK_PAGE) }))

  await page.goto(PAGE_ADDRESS)
}

function recordsNamed(serviceWorker, name) {
  return serviceWorker.evaluate((recordName) => self.loggedEvents.filter((event) => event.name === recordName), name)
}

function revealRecords(serviceWorker) {
  return recordsNamed(serviceWorker, 'local-search-reveal')
}

async function settledRevealRecords(serviceWorker, expectedCount) {
  if (expectedCount > 0) {
    await expect.poll(() => revealRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(expectedCount)
  }

  await new Promise((resolve) => setTimeout(resolve, 1000))

  const records = await revealRecords(serviceWorker)

  expect(records).toHaveLength(expectedCount)

  return records
}

function recordDateMs(record) {
  return Date.parse(record.when.value ?? record.when)
}

test.describe('REX Local Search records when a results page is shown', () => {
  test('a page shown once the module is done gets one reveal record', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page, { when: 'done', revealedBy: 'match' })

    await waitForDone(page)

    const [record] = await settledRevealRecords(serviceWorker, 1)
    const markedMs = await page.evaluate(() => Number(document.documentElement.getAttribute('data-rex-revealed-ms')))

    expect(record.source).toBe('reveal-record-tester')
    expect(record.url).toBe(PAGE_ADDRESS)
    expect(record.revealed_by).toBe('match')
    expect(record.revealed_ms).toBe(markedMs)
    expect(record.page_view_id).toBeNull()
  })

  test('the variant record of a page shown after the treatment check is unchanged', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page, { when: 'done', revealedBy: 'match' })

    await waitForDone(page)
    await settledRevealRecords(serviceWorker, 1)

    const variantRecords = await recordsNamed(serviceWorker, 'local-search-variant')

    expect(variantRecords).toHaveLength(1)
    expect(variantRecords[0].revealed_ms).toBeNull()
    expect(variantRecords[0].revealed_by).toBeNull()
    expect(variantRecords[0].timed_out).toBe(false)
    expect(variantRecords[0].applied).toBe('collapse')
  })

  test('a page shown before the configuration arrives gets a reveal record', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page, { when: 'start', revealedBy: 'fallback', revealedMs: 1, pageViewId: 'view-1' })

    await waitForDone(page)
    await page.waitForTimeout(1500)

    const [record] = await settledRevealRecords(serviceWorker, 1)

    expect(record.revealed_by).toBe('fallback')
    expect(record.revealed_ms).toBe(1)
    expect(record.page_view_id).toBe('view-1')
  })

  test('a reveal record is dated at the reveal, not at the time it is written', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page)

    await waitForDone(page)
    await page.waitForTimeout(1500)

    // Marked now as shown 1 ms after the response started, which is more than a second ago.
    await page.evaluate(markShown, { when: 'start', revealedBy: 'deadline', revealedMs: 1, pageViewId: null })

    const [record] = await settledRevealRecords(serviceWorker, 1)
    const revealAtMs = await page.evaluate(() => performance.timeOrigin + performance.getEntriesByType('navigation')[0].responseStart + 1)

    expect(Math.abs(recordDateMs(record) - revealAtMs)).toBeLessThan(100)
  })

  test('a page that is never marked as shown gets no reveal record, until it is marked', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page)

    await waitForDone(page)
    await settledRevealRecords(serviceWorker, 0)

    await page.evaluate(markShown, { when: 'start', revealedBy: 'deadline', revealedMs: 4000, pageViewId: null })

    const [record] = await settledRevealRecords(serviceWorker, 1)

    expect(record.revealed_by).toBe('deadline')
    expect(record.revealed_ms).toBe(4000)
  })

  test('marks that change again still give one reveal record', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker)

    await loadPackPage(page, { when: 'done', revealedBy: 'match' })

    await waitForDone(page)
    await settledRevealRecords(serviceWorker, 1)

    await page.evaluate(() => {
      document.documentElement.classList.remove('rex-page-revealed')
      document.documentElement.classList.add('rex-page-revealed')
    })

    await settledRevealRecords(serviceWorker, 1)
  })
})
