import { existsSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { HOTELS_BLOCK, setConfiguration, waitForDone } from './deck-helpers.js'

const specsDir = path.dirname(fileURLToPath(import.meta.url))

const SMALL_PAGE = path.join(specsDir, '../scripts/express/static/google-results-pack-with-page-styles.html')

const CURRENT_HOTELS_PAGE = path.join(specsDir, '../data/current/hotels-in-new-york.html')

const STYLES_ONLY = "default-src 'none'; style-src 'unsafe-inline'"

const MORE_HOTELS = '#rso div[data-rpos]:has(a[data-lat])'

const CARD = '.rex-local-search-collapsed'

const PANEL_ACTION = {
  action: 'collapse_local_serp',
  kind: 'test',
  selector: '#panel',
  parts: ['#panel-part'],
  title: 'T',
  snippet: ['S'],
  link: 'a'
}

const HOTELS_ACTION = { action: 'collapse_local_serp', kind: 'hotels', selector: HOTELS_BLOCK }

const ARROW_SIZE = { width: 24, height: 24 }

function setActions(serviceWorker, actions) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = true
    configuration.local_search.page_elements = [{ base_url: 'https://www.google.com/search', actions }]
  })
}

async function treatSmallPage(page, serviceWorker) {
  await setActions(serviceWorker, [PANEL_ACTION])

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: SMALL_PAGE }))
  await page.goto('https://www.google.com/search?q=pizza+near+me')
  await waitForDone(page)

  await expect(page.locator(CARD)).toHaveCount(2)
}

async function sizeOf(page, selector) {
  const { width, height } = await page.locator(selector).boundingBox()

  return { width, height }
}

function layoutInside(page, selector) {
  return page.locator(selector).evaluateAll((blocks) => {
    return blocks.flatMap((block) => [...block.querySelectorAll('*')]).map((element) => {
      const { display, position, width, height } = getComputedStyle(element)

      return `${element.tagName} ${display} ${position} ${width} ${height}`
    })
  })
}

test.describe('REX Local Search keeps the page styles held by what it removes', () => {
  test('an arrow sized by a style inside the local pack keeps its size', async ({ page, serviceWorker }) => {
    await treatSmallPage(page, serviceWorker)

    await expect(page.locator('#pack-widget')).toHaveCount(0)
    expect(await sizeOf(page, 'svg.sized-by-pack')).toEqual(ARROW_SIZE)
  })

  test('an arrow sized by a style in the pack\'s emptied container keeps its size', async ({ page, serviceWorker }) => {
    await treatSmallPage(page, serviceWorker)

    await expect(page.locator('#pack-container')).toHaveCount(0)
    expect(await sizeOf(page, 'svg.sized-by-container')).toEqual(ARROW_SIZE)
  })

  test('an arrow sized by a style inside another part of a panel keeps its size', async ({ page, serviceWorker }) => {
    await treatSmallPage(page, serviceWorker)

    await expect(page.locator('#panel-part')).toHaveCount(0)
    expect(await sizeOf(page, 'svg.sized-by-panel-part')).toEqual(ARROW_SIZE)
  })

  test('on a current hotels page, "More hotels" keeps its layout after the hotels pack is replaced', async ({ page, serviceWorker }) => {
    test.skip(existsSync(CURRENT_HOTELS_PAGE) === false, 'Save a current page first: see tests/data/README.md')

    await setActions(serviceWorker, [])

    await page.route('https://www.google.com/search?**', (route) => route.fulfill({
      path: CURRENT_HOTELS_PAGE,
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': STYLES_ONLY }
    }))
    await page.goto('https://www.google.com/search?q=hotels+in+new+york')
    await waitForDone(page)

    await expect(page.locator(`${HOTELS_BLOCK} style`)).toHaveCount(1)

    const before = await layoutInside(page, MORE_HOTELS)

    await setActions(serviceWorker, [HOTELS_ACTION])
    await page.reload()
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator(HOTELS_BLOCK)).toHaveCount(0)

    expect(before.length).toBeGreaterThan(0)
    expect(await layoutInside(page, MORE_HOTELS)).toEqual(before)
  })
})
