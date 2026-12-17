import { test, expect } from './fixtures.js'
import { AD_MARKERS, FULL_WIDTH_PANEL, NARROW_PANEL, loadDeckPage, setConfiguration, untouchedSnapshot, waitForDone } from './deck-helpers.js'

const FULL_WIDTH_PAGE = { name: 'seaworld-san-diego', query: 'seaworld san diego' }

const FULL_WIDTH_PRICE_PAGE = { name: 'salernos-pizza-oak-park', query: 'salernos pizza oak park' }

const FULL_WIDTH_NO_HOURS_PAGE = { name: 'variants/seaworld-san-diego-no-hours', query: 'seaworld san diego' }

const FULL_WIDTH_NO_ADDRESS_NO_HOURS_PAGE = { name: 'variants/seaworld-san-diego-no-address-no-hours', query: 'seaworld san diego' }

const NARROW_PAGE = { name: 'joes-pizza-nyc-times-square', query: 'joes pizza nyc times square' }

const NARROW_AD_PAGES = [
  { name: 'variants/joes-pizza-nyc-times-square-ad-beside-panel', query: 'joes pizza nyc times square', where: 'beside the panel' },
  { name: 'variants/joes-pizza-nyc-times-square-ad-inside-panel', query: 'joes pizza nyc times square', where: 'inside the panel wrapper' },
  { name: 'variants/joes-pizza-nyc-times-square-ad-absolute-link', query: 'joes pizza nyc times square', where: 'with an absolute ad-click link' },
  { name: 'variants/joes-pizza-nyc-times-square-ad-text-ad-marker', query: 'joes pizza nyc times square', where: 'marked as a text ad, with no ad-click link' }
]

const NO_PANEL_PAGE = { name: 'things-to-do-in-nyc', query: 'things to do in nyc' }

const LATER_RESULT_BLOCK = '#rso > div:has([data-rpos="24"])'

const RIGHT_COLUMN_AD = `#rhs [data-rpos]:has(${AD_MARKERS})`

const RIGHT_COLUMN_BUSINESS_BLOCKS = `#rhs [data-rpos]:has([data-kpid]):not(:has(${AD_MARKERS}))`

const PLACES_LINK = 'a[href^="/maps/place/"]'

const CARD = '.rex-local-search-collapsed'

const SNIPPET = `${CARD} [data-sncf="1"]`

const TAG_PANELS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { selector: FULL_WIDTH_PANEL, action: 'add_class', class_name: 'rex-serp-business-panel' },
    { selector: NARROW_PANEL, action: 'add_class', class_name: 'rex-serp-business-panel-narrow' }
  ]
}

const TREAT_PANELS = {
  base_url: 'https://www.google.com/search',
  actions: [
    { action: 'collapse_local_serp', kind: 'business_panel', selector: '.rex-serp-business-panel' },
    { action: 'collapse_local_serp', kind: 'business_panel_narrow', selector: '.rex-serp-business-panel-narrow' }
  ]
}

function setTreatment(serviceWorker, enabled) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [TAG_PANELS]
    configuration.local_search.enabled = enabled
    configuration.local_search.page_elements = [TREAT_PANELS]
  })
}

function setLaterResultAsNarrowPanel(serviceWorker, placement) {
  const action = { action: 'collapse_local_serp', kind: 'business_panel_narrow', selector: '.rex-test-later-result' }

  if (placement !== undefined) {
    action.placement = placement
  }

  return setConfiguration(serviceWorker, (configuration) => {
    configuration.page_manipulation.page_elements = [{
      base_url: 'https://www.google.com/search',
      actions: [{ selector: LATER_RESULT_BLOCK, action: 'add_class', class_name: 'rex-test-later-result' }]
    }]
    configuration.local_search.enabled = true
    configuration.local_search.page_elements = [{ base_url: 'https://www.google.com/search', actions: [action] }]
  })
}

async function treatLaterResult(page, serviceWorker, placement) {
  await setLaterResultAsNarrowPanel(serviceWorker, placement)

  await loadDeckPage(page, serviceWorker, NO_PANEL_PAGE.name, NO_PANEL_PAGE.query)
  await waitForDone(page)

  await expect(page.locator(CARD)).toHaveCount(1)
}

function readPanelBeforeTreatment(page, panelSelector) {
  return page.evaluate(({ panelSelector, rightColumnBlocks, placesLink }) => {
    const panel = document.querySelector(panelSelector)
    const media = panel.nextElementSibling
    const scopes = [panel, media, ...document.querySelectorAll(rightColumnBlocks)]

    const find = (selector) => {
      for (const scope of scopes) {
        const match = scope?.querySelector(selector)

        if (match !== null && match !== undefined) {
          return match
        }
      }

      return null
    }

    const subtitle = panel.querySelector('[data-attrid="subtitle"]')
    const subtitleParts = [...subtitle.children].filter((child) => child.tagName === 'SPAN')

    return {
      name: panel.querySelector('[data-attrid="title"]').textContent.trim(),
      subtitleSpans: subtitleParts.map((span) => span.textContent.trim()),
      address: find('[data-md="1002"] [data-local-attribute] > span:last-child')?.textContent.trim() ?? null,
      reviewCount: subtitle.querySelector('a, [role="button"]').textContent.trim(),
      placesLink: find(placesLink).getAttribute('href'),
      firstImage: find('img').src
    }
  }, { panelSelector, rightColumnBlocks: RIGHT_COLUMN_BUSINESS_BLOCKS, placesLink: PLACES_LINK })
}

async function treatPage(page, serviceWorker, { name, query }, panelSelector) {
  await setTreatment(serviceWorker, false)

  await loadDeckPage(page, serviceWorker, name, query)

  const before = await readPanelBeforeTreatment(page, panelSelector)

  await setTreatment(serviceWorker, true)

  await page.reload()
  await waitForDone(page)

  await expect(page.locator(CARD)).toHaveCount(1)

  return before
}

function snippetLines(page) {
  return page.locator(SNIPPET).first().evaluate((snippet) => {
    const lines = [[]]

    for (const node of snippet.childNodes) {
      if (node.nodeName === 'BR') {
        lines.push([])
      } else {
        lines[lines.length - 1].push(node)
      }
    }

    return lines.map((nodes) => {
      return {
        text: nodes.map((node) => node.textContent).join(''),
        hasStars: nodes.some((node) => node.nodeType === Node.ELEMENT_NODE && (node.matches('[role="img"]') || node.querySelector('[role="img"]') !== null))
      }
    })
  })
}

function firstResultBlockIsCard(page, columnSelector) {
  return page.evaluate(({ columnSelector, card }) => {
    const first = document.querySelector(`${columnSelector} [data-rpos]`)

    return first !== null && first.closest(card) !== null
  }, { columnSelector, card: CARD })
}

test.describe('REX Local Search single-business panels', () => {
  test('the full-width panel becomes one result in its place', async ({ page, serviceWorker }) => {
    await treatPage(page, serviceWorker, FULL_WIDTH_PAGE, FULL_WIDTH_PANEL)

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="business_panel"]`)).toHaveCount(1)
    await expect(page.locator('[data-attrid="title"]')).toHaveCount(0)
    await expect(page.locator(`${PLACES_LINK}:not(${CARD} *)`)).toHaveCount(0)

    expect(await firstResultBlockIsCard(page, '#rcnt')).toBe(true)
  })

  test('its title joins name and subtitle', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_PAGE, FULL_WIDTH_PANEL)

    const categoryAndLocation = before.subtitleSpans[2]

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`${before.name} - ${categoryAndLocation}`)
  })

  test('its title names the category when the price comes before it', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_PRICE_PAGE, FULL_WIDTH_PANEL)

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`${before.name} - Italian restaurant`)
  })

  test('its snippet has two lines, the second with the rating', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_PAGE, FULL_WIDTH_PANEL)

    const lines = await snippetLines(page)

    expect(lines.length).toBe(2)
    expect(lines[0].text.startsWith(`${before.address}. `)).toBe(true)
    expect(lines[1].hasStars).toBe(true)
    expect(lines[1].text).toContain(before.reviewCount)
  })

  test('its link is the Places link', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_PAGE, FULL_WIDTH_PANEL)

    await expect(page.locator(`${CARD} a`).first()).toHaveAttribute('href', before.placesLink)
  })

  test('its image is the panel\'s first image', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_PAGE, FULL_WIDTH_PANEL)

    await expect(page.locator(`${CARD} img[src="${before.firstImage}"]`)).toHaveCount(1)
  })

  test('the full-width panel takes its right-column business blocks and leaves the sponsored tile', async ({ page, serviceWorker }) => {
    await setTreatment(serviceWorker, false)

    await loadDeckPage(page, serviceWorker, FULL_WIDTH_PAGE.name, FULL_WIDTH_PAGE.query)

    const adBefore = await untouchedSnapshot(page, RIGHT_COLUMN_AD)

    expect(adBefore.length).toBe(1)
    expect(adBefore[0].visible).toBe(true)

    await setTreatment(serviceWorker, true)

    await page.reload()
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator(RIGHT_COLUMN_BUSINESS_BLOCKS)).toHaveCount(0)
    await expect(page.locator('[data-md="1002"], [data-md="1005"]')).toHaveCount(0)

    expect(await untouchedSnapshot(page, RIGHT_COLUMN_AD)).toEqual(adBefore)
  })

  test('the narrow panel\'s result is first in the main column', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, NARROW_PAGE, NARROW_PANEL)

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="business_panel_narrow"]`)).toHaveCount(1)
    await expect(page.locator('[data-attrid="title"]')).toHaveCount(0)
    await expect(page.locator(RIGHT_COLUMN_BUSINESS_BLOCKS)).toHaveCount(0)

    expect(await firstResultBlockIsCard(page, '#center_col')).toBe(true)

    const categoryOnly = before.subtitleSpans[before.subtitleSpans.length - 1]

    await expect(page.locator(`${CARD} h3`).first()).toHaveText(`${before.name} - ${categoryOnly}`)
  })

  for (const adPage of NARROW_AD_PAGES) {
    test(`the narrow panel leaves a sponsored tile ${adPage.where}`, async ({ page, serviceWorker }) => {
      await setTreatment(serviceWorker, false)

      await loadDeckPage(page, serviceWorker, adPage.name, adPage.query)

      const adBefore = await untouchedSnapshot(page, RIGHT_COLUMN_AD)

      expect(adBefore.length).toBe(1)
      expect(adBefore[0].visible).toBe(true)

      await setTreatment(serviceWorker, true)

      await page.reload()
      await waitForDone(page)

      await expect(page.locator(`${CARD}[data-rex-local-search-kind="business_panel_narrow"]`)).toHaveCount(1)
      await expect(page.locator('#rhs [data-attrid="title"]')).toHaveCount(0)
      await expect(page.locator(RIGHT_COLUMN_BUSINESS_BLOCKS)).toHaveCount(0)
      await expect(page.locator(`${CARD}:not([data-rex-local-search-contains-ads])`)).toHaveCount(1)

      expect(await untouchedSnapshot(page, RIGHT_COLUMN_AD)).toEqual(adBefore)
    })
  }

  test('the narrow kind places its result at the top of the results by default', async ({ page, serviceWorker }) => {
    await treatLaterResult(page, serviceWorker, undefined)

    await expect(page.locator(`#rso > :first-child${CARD}`)).toHaveCount(1)
  })

  test('an action placement replaces the kind default', async ({ page, serviceWorker }) => {
    await treatLaterResult(page, serviceWorker, 'in_place')

    await expect(page.locator(`#rso > :first-child${CARD}`)).toHaveCount(0)
  })

  test('a panel without hours shows no stray separator', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_NO_HOURS_PAGE, FULL_WIDTH_PANEL)

    const lines = await snippetLines(page)

    expect(lines[0].text).toBe(before.address)
  })

  test('a panel without address and hours shows only the rating line, with no blank line', async ({ page, serviceWorker }) => {
    const before = await treatPage(page, serviceWorker, FULL_WIDTH_NO_ADDRESS_NO_HOURS_PAGE, FULL_WIDTH_PANEL)

    expect(before.address).toBeNull()

    const lines = await snippetLines(page)

    expect(lines.length).toBe(1)
    expect(lines[0].hasStars).toBe(true)
    expect(lines[0].text).toContain(before.reviewCount)
  })
})
