import { test, expect } from './fixtures.js'
import { AD_MARKERS, HOTELS_BLOCK, HOTELS_IN_RESULTS_BLOCK, HOTELS_IN_RESULTS_PACK, HOTELS_PACK, loadDeckPage, setConfiguration, untouchedSnapshot, waitForDone } from './deck-helpers.js'

const HOTELS_PAGE = { name: 'hotels-in-new-york', query: 'hotels in new york' }

const IN_RESULTS_PAGE = { name: 'hotels-near-madison-square-garden', query: 'hotels new york city near madison square garden' }

const SPONSORED_BLOCK_PAGES = [
  { name: 'variants/hotels-in-new-york-sponsored-block', query: 'hotels in new york', marked: 'an ad-click link' },
  { name: 'variants/hotels-in-new-york-sponsored-block-absolute-link', query: 'hotels in new york', marked: 'an absolute ad-click link' },
  { name: 'variants/hotels-in-new-york-sponsored-block-travel-ad-marker', query: 'hotels in new york', marked: 'a travel ad marker and no ad-click link' }
]

const HOTEL_ROWS = 'a[data-lat][data-index]'

const HOTELS_LABEL = 'Hotels'

const SPONSORED_BLOCK = `[role="main"] > div:has(${AD_MARKERS})`

const MORE_HOTELS_BLOCK = '#rso div[data-rpos]:has(a[data-lat])'

const AI_OVERVIEW = 'section:has(strong:text-is("AI Overview"))'

const CARD = '.rex-local-search-collapsed'

const COPIED_RESULT = `.rex-local-search-result:not(${CARD} *):has(h3):has([data-sncf="1"])`

const MISSING = '.rex-test-missing'

const SNIPPET = `${CARD} [data-sncf="1"]`

function setTreatment(serviceWorker, enabled, actionValues) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [{
      base_url: 'https://www.google.com/search',
      actions: [
        { selector: HOTELS_PACK, action: 'add_class', class_name: 'rex-serp-hotel-pack' },
        { selector: HOTELS_IN_RESULTS_PACK, action: 'add_class', class_name: 'rex-serp-hotel-pack' }
      ]
    }]
    configuration.local_search.enabled = enabled
    configuration.local_search.page_elements = [{
      base_url: 'https://www.google.com/search',
      actions: [{ action: 'collapse_local_serp', kind: 'hotels', selector: '.rex-serp-hotel-pack', ...actionValues }]
    }]
  })
}

function readPackBeforeTreatment(page, packSelector) {
  return page.evaluate(({ packSelector, rowsSelector }) => {
    const pack = document.querySelector(packSelector)
    const seeMore = [...pack.querySelectorAll('a')].find((link) => link.textContent.trim() === 'See more')

    return {
      heading: pack.querySelector('[role="heading"]').textContent.trim(),
      firstRowName: pack.querySelector(rowsSelector).innerText.split('\n')[0].trim(),
      seeMoreLink: seeMore.getAttribute('href')
    }
  }, { packSelector: packSelector, rowsSelector: HOTEL_ROWS })
}

async function treatPage(page, serviceWorker, { name, query }, actionValues, packSelector = HOTELS_BLOCK) {
  await setTreatment(serviceWorker, false, actionValues)

  await loadDeckPage(page, serviceWorker, name, query)

  const before = await readPackBeforeTreatment(page, packSelector)

  await setTreatment(serviceWorker, true, actionValues)

  await page.reload()
  await waitForDone(page)

  await expect(page.locator(CARD)).toHaveCount(1)

  return before
}

async function snapshotsBeforeAndAfter(page, serviceWorker, { name, query }, selectors) {
  await setTreatment(serviceWorker, false, {})

  await loadDeckPage(page, serviceWorker, name, query)

  const before = []

  for (const selector of selectors) {
    before.push(await untouchedSnapshot(page, selector))
  }

  await setTreatment(serviceWorker, true, {})

  await page.reload()
  await waitForDone(page)

  await expect(page.locator(`${CARD}[data-rex-local-search-kind="hotels"]`)).toHaveCount(1)

  const after = []

  for (const selector of selectors) {
    after.push(await untouchedSnapshot(page, selector))
  }

  return { before, after }
}

async function comesBefore(page, firstSelector, secondSelector) {
  const second = await page.locator(secondSelector).first().elementHandle()

  return page.locator(firstSelector).first().evaluate((first, secondElement) => {
    return (first.compareDocumentPosition(secondElement) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  }, second)
}

test.describe('REX Local Search hotels pack', () => {
  test('the hotels pack becomes one result in its place', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, HOTELS_PAGE, {})

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="hotels"]`)).toHaveCount(1)
    await expect(page.locator(HOTELS_BLOCK)).toHaveCount(0)
    await expect(page.locator(`${HOTEL_ROWS}:not(#rso *)`)).toHaveCount(0)
    await expect(page.locator(`#rso > :first-child${CARD}`)).toHaveCount(1)
  })

  test('only the main pack is treated', async ({ page, serviceWorker }) => {
    const { before, after } = await snapshotsBeforeAndAfter(page, serviceWorker, HOTELS_PAGE, [AI_OVERVIEW, MORE_HOTELS_BLOCK])

    for (const snapshot of before) {
      expect(snapshot.length).toBe(1)
      expect(snapshot[0].visible).toBe(true)
    }

    expect(after).toEqual(before)
    expect(await comesBefore(page, AI_OVERVIEW, MORE_HOTELS_BLOCK)).toBe(true)
  })

  for (const sponsoredPage of SPONSORED_BLOCK_PAGES) {
    test(`the Sponsored Hotels carousel marked with ${sponsoredPage.marked} stays as it is`, async ({ page, serviceWorker }) => {
      const { before, after } = await snapshotsBeforeAndAfter(page, serviceWorker, sponsoredPage, [SPONSORED_BLOCK])

      expect(before[0].length).toBe(1)
      expect(before[0][0].visible).toBe(true)

      expect(after).toEqual(before)
      expect(await comesBefore(page, SPONSORED_BLOCK, CARD)).toBe(true)
      await expect(page.locator(`${CARD}:not([data-rex-local-search-contains-ads])`)).toHaveCount(1)
    })
  }

  test('the title uses the heading location as printed', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, HOTELS_PAGE, { title: 'X {{heading}}' })

    expect(before.heading.startsWith(HOTELS_LABEL)).toBe(true)

    const location = before.heading.slice(HOTELS_LABEL.length).replace(/^[\s|]+/, '')

    expect(location).not.toBe('')

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`X ${location}`)
  })

  const HEADING_VARIANTS = [
    { name: 'variants/hotels-in-new-york-zip-code-heading', printed: 'Hotels | 60304, Oak Park, IL', location: 'Oak Park, IL' },
    { name: 'variants/hotels-in-new-york-two-word-label', printed: 'Best Hotels | New York, NY', location: 'New York, NY' }
  ]

  for (const variant of HEADING_VARIANTS) {
    test(`the title keeps only the location, without a ZIP code, from "${variant.printed}"`, async ({ page, serviceWorker }) => {
      const before = await treatPage(page, serviceWorker, { name: variant.name, query: HOTELS_PAGE.query }, { title: 'X {{heading}}' })

      expect(before.heading).toBe(variant.printed)

      await expect(page.locator(`${CARD} h3`).first()).toHaveText(`X ${variant.location}`)
    })
  }

  test('a title whose tokens are all empty falls back to the kind\'s title', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, HOTELS_PAGE, { title: 'X {{nothing}}', fields: { nothing: MISSING } })

    const location = before.heading.slice(HOTELS_LABEL.length).replace(/^[\s|]+/, '')

    expect(location).not.toBe('')

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`Hotels in ${location}`)
  })

  test('a title that is empty with the kind\'s title too keeps the copied result\'s title', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, HOTELS_PAGE, { title: 'X {{heading}}', fields: { heading: MISSING } })

    const copiedTitle = await page.locator(`${COPIED_RESULT} h3`).first().innerText()

    expect(copiedTitle.trim()).not.toBe('')

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(copiedTitle)
  })

  test('the snippet lists hotels with the first bold', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, HOTELS_PAGE, {})

    const bold = page.locator(`${SNIPPET} b`)

    await expect(bold).toHaveCount(1)
    await expect(bold).toHaveText(before.firstRowName)
  })

  test('the link is See more', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, HOTELS_PAGE, {})

    await expect(page.locator(`${CARD} a`).first()).toHaveAttribute('href', before.seeMoreLink)
  })

  test('a hotels pack inside the results list is treated when it is the only hotels pack', async ({ page, serviceWorker }) => {
    await setTreatment(serviceWorker, false, {})

    await loadDeckPage(page, serviceWorker, IN_RESULTS_PAGE.name, IN_RESULTS_PAGE.query)

    await expect(page.locator(HOTELS_BLOCK)).toHaveCount(0)
    await expect(page.locator(HOTELS_IN_RESULTS_BLOCK)).toHaveCount(1)

    const moreHotelsBefore = await untouchedSnapshot(page, `${MORE_HOTELS_BLOCK}:not(${HOTELS_IN_RESULTS_BLOCK})`)

    expect(moreHotelsBefore.length).toBeGreaterThan(0)

    const before = await treatPage(page, serviceWorker, IN_RESULTS_PAGE, {}, HOTELS_IN_RESULTS_BLOCK)
    const location = before.heading.slice(HOTELS_LABEL.length).replace(/^[\s|]+/, '')

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="hotels"]`)).toHaveCount(1)
    await expect(page.locator(HOTELS_IN_RESULTS_BLOCK)).toHaveCount(0)
    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`Hotels in ${location}`)
    await expect(page.locator(`${CARD} a`).first()).toHaveAttribute('href', before.seeMoreLink)

    expect(await untouchedSnapshot(page, `${MORE_HOTELS_BLOCK}:not(${HOTELS_IN_RESULTS_BLOCK})`)).toEqual(moreHotelsBefore)
  })

  test('a hotels pack inside the results list is not treated when a main pack sits above the results', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, HOTELS_PAGE, {})

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="hotels"]`)).toHaveCount(1)
  })
})
