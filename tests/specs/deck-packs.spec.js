import { test, expect } from './fixtures.js'
import { loadDeckPage, setConfiguration, waitForDone } from './deck-helpers.js'

const PACK_LABEL_SELECTOR = 'div[aria-label*=" Location results for "]'

const CARD = '.rex-local-search-collapsed'

const SNIPPET = `${CARD} [data-sncf="1"]`

const GOOGLE_LINK_ATTRIBUTES = ['ping', 'data-ved', 'jsname', 'jsaction']

const COFFEE = { name: 'coffee-near-me', query: 'coffee near me', kind: 'places' }

const PLUMBERS = { name: 'plumbers-near-me', query: 'plumbers near me', kind: 'businesses' }

const STARBUCKS = { name: 'starbucks-near-me', query: 'starbucks near me', kind: 'locations' }

const PACK_PAGES = [COFFEE, PLUMBERS, STARBUCKS]

const DECK_COLLAPSE = {
  operation: 'collapse',
  title: 'T {{query:upper}}',
  descriptions: '{{placelist:3}}',
  preview: 'results.0.preview'
}

function setModuleEnabled(serviceWorker, enabled) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = enabled
  })
}

function setCollapse(serviceWorker, extraSettings) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = true
    configuration.local_search.sites.google.manipulations['rex-local-search-widget'] = Object.assign({}, DECK_COLLAPSE, extraSettings)
  })
}

function readPackBeforeTreatment(page) {
  return page.evaluate((packSelector) => {
    const pack = document.querySelector(packSelector)

    let container = pack

    while (container !== null && container.querySelector('[data-record-click-time]') === null) {
      container = container.parentElement
    }

    let moreContainer = pack

    while (moreContainer !== null && [...moreContainer.querySelectorAll('a')].some((link) => link.innerText.startsWith('More ')) === false) {
      moreContainer = moreContainer.parentElement
    }

    const moreLink = [...moreContainer.querySelectorAll('a')].find((link) => link.innerText.startsWith('More '))

    return {
      rowCount: container.querySelectorAll('[data-record-click-time]').length,
      names: [...container.querySelectorAll('[data-record-click-time] [role="heading"]')].map((heading) => heading.textContent.trim()),
      moreHref: moreLink.getAttribute('href')
    }
  }, PACK_LABEL_SELECTOR)
}

async function treatPage(page, serviceWorker, { name, query }, extraSettings = {}) {
  await setModuleEnabled(serviceWorker, false)

  await loadDeckPage(page, serviceWorker, name, query)

  const before = await readPackBeforeTreatment(page)

  await setCollapse(serviceWorker, extraSettings)

  await page.reload()
  await waitForDone(page)

  await expect(page.locator(CARD)).toHaveCount(1)

  return before
}

function snippetEntries(snippetText) {
  return snippetText.split(/ · (?=\d+\. )/)
}

test.describe('REX Local Search deck design for local packs', () => {
  test('the title uppercases the query', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, COFFEE)

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(/COFFEE NEAR ME$/)
  })

  for (const pack of PACK_PAGES) {
    test(`the first place is bold, and only it (${pack.name})`, async ({ page, serviceWorker }) => {
      const before = await treatPage(page, serviceWorker, pack)

      const bold = page.locator(`${SNIPPET} b`)

      await expect(bold).toHaveCount(1)
      await expect(bold).toHaveText(before.names[0])
    })

    test(`the list is numbered (${pack.name})`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, pack)

      await expect(page.locator(SNIPPET).first()).toHaveText(/^1\. .* · 2\. .* · 3\. /)
    })

    test(`the link goes to the More page (${pack.name})`, async ({ page, serviceWorker }) => {
      const before = await treatPage(page, serviceWorker, pack)

      const hrefs = await page.locator(`${CARD} a`).evaluateAll((links) => links.map((link) => link.getAttribute('href')))

      expect(hrefs.length).toBeGreaterThan(0)
      expect(hrefs.every((href) => href === before.moreHref)).toBe(true)
    })

    test(`the card links keep none of Google's click attributes from the result it copies (${pack.name})`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, pack)

      const kept = await page.locator(`${CARD} a`).evaluateAll((links, names) => links.flatMap((link) => names.filter((name) => link.hasAttribute(name))), GOOGLE_LINK_ATTRIBUTES)

      expect(kept).toEqual([])
    })

    test(`the card keeps no other snippet rows from the result it copies (${pack.name})`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, pack)

      await expect(page.locator(`${CARD} [data-sncf]:not([data-sncf="1"])`)).toHaveCount(0)
    })

    test(`the card shows a preview image (${pack.name})`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, pack)

      const previews = await page.locator(`${CARD} img`).evaluateAll((images) => images.filter((image) => image.style.objectFit === 'cover' && getComputedStyle(image).display !== 'none').length)

      expect(previews).toBe(1)
    })

    test(`the card records its kind (${pack.name})`, async ({ page, serviceWorker }) => {
      await treatPage(page, serviceWorker, pack)

      await expect(page.locator(CARD)).toHaveAttribute('data-rex-local-search-kind', pack.kind)
    })
  }

  test('locations show their addresses', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, STARBUCKS)

    const entries = snippetEntries(await page.locator(SNIPPET).first().innerText())

    expect(entries.length).toBe(3)

    entries.forEach((entry, index) => {
      const prefix = `${index + 1}. ${before.names[index]}.`

      expect(entry.startsWith(prefix)).toBe(true)
      expect(entry.slice(prefix.length).trim()).not.toBe('')
    })
  })

  test('the breadcrumb path is configurable', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, COFFEE, { breadcrumb: 'X' })

    await expect(page.locator(`${CARD} cite`).first()).toHaveText(/› X$/)
  })

  test('sponsored rows stay in the list', async ({ page, serviceWorker }) => {
    test.skip(true, 'needs tests/data/pack-with-sponsored-row.html, not captured yet')

    const before = await treatPage(page, serviceWorker, { name: 'pack-with-sponsored-row', query: 'plumbers near me' })

    const entries = snippetEntries(await page.locator(SNIPPET).first().innerText())

    expect(entries.length).toBe(Math.min(before.rowCount, 3))
  })
})
