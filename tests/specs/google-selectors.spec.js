import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'
import { TAG_ELEMENTS, TREAT_ELEMENTS, setConfiguration, waitForDone } from './deck-helpers.js'

const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function setSelectors(serviceWorker, selectors) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSelectors) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    configuration.local_search.sites.google.selectors = newSelectors

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, selectors)
}

// Serves a saved results page with its markup changed, standing in for a
// search engine that renamed what the default selectors look for.
async function loadChangedResultsPage(page, serviceWorker, fileName, replacements) {
  await waitForConfiguration(serviceWorker)

  let body = fs.readFileSync(path.join(staticDir, fileName), 'utf8')

  for (const [from, to] of replacements) {
    body = body.replaceAll(from, to)
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ body, contentType: 'text/html' }))

  await page.goto('https://www.google.com/search?q=pizza')
}

test.describe('REX Local Search selectors', () => {
  test('Configured pack and pack row selectors find a local pack the defaults miss.', async ({ page, serviceWorker }) => {
    await setSelectors(serviceWorker, {
      pack: 'div[aria-label*=" Ubicaciones para "]',
      pack_rows: '[data-place-row]'
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', [
      [' Location results for ', ' Ubicaciones para '],
      ['data-record-click-time', 'data-place-row']
    ])

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const description = page.locator('#rso > :first-child').locator('[data-sncf="1"]')

    await expect(description).toContainText(/Example Pizzeria.*Another Pizzeria/)
  })

  test('A configured results selector finds the results and the local pack under its heading.', async ({ page, serviceWorker }) => {
    await setSelectors(serviceWorker, {
      results: '[data-result-pos]'
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', [
      ['data-rpos=', 'data-result-pos=']
    ])

    await expect(page.locator('[data-result-pos="0"]')).toBeHidden({ timeout: 15000 })

    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
  })
})

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')

const CARD = '.rex-local-search-collapsed'

const CONTAINS_ADS = '[data-rex-local-search-contains-ads="true"]'

function setStudySelectors(serviceWorker, selectors, mutate = () => {}) {
  return setConfiguration(serviceWorker, (configuration) => {
    configuration.local_search.enabled = true
    configuration.local_search.sites.google.manipulations['rex-local-search-widget'] = { operation: 'collapse' }
    configuration.local_search.sites.google.selectors = selectors
    configuration.page_manipulation.page_elements = [TAG_ELEMENTS]
    configuration.local_search.page_elements = [TREAT_ELEMENTS]

    mutate(configuration)
  })
}

// Serves a saved results page with its markup changed, standing in for a
// search engine that renamed what a default selector looks for.
async function loadChangedSavedPage(page, serviceWorker, name, query, replacements) {
  await waitForConfiguration(serviceWorker)

  let body = fs.readFileSync(path.join(dataDir, `${name}.html`), 'utf8')

  for (const [from, to] of replacements) {
    expect(body).toContain(from)

    body = body.replaceAll(from, to)
  }

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
  await waitForDone(page)
}

test.describe('REX Local Search selectors for markup outside the local pack', () => {
  test('A configured pack selector also reads the pack\'s kind from its label.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { pack: 'div[aria-label*=" Ubicaciones para "]' })

    await loadChangedSavedPage(page, serviceWorker, 'coffee-near-me', 'coffee near me', [[' Location results for ', ' Ubicaciones para ']])

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="places"]`)).toHaveCount(1)
  })

  test('Configured ad markers mark a treated pack as holding an ad the default markers miss.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { ad_markers: 'a[href*="/sponsored-click?"]' })

    await loadChangedSavedPage(page, serviceWorker, 'variants/coffee-near-me-ad-inside-pack', 'coffee near me', [['/aclk?', '/sponsored-click?']])

    await expect(page.locator(`${CARD}[data-rex-local-search-kind="places"]${CONTAINS_ADS}`)).toHaveCount(1)
  })

  test('Configured panel name and place id selectors build the Places link of a panel with no Places link.', async ({ page, serviceWorker }) => {
    const renamed = (text) => text.replaceAll('data-attrid="title"', 'data-attrid="panel-title"').replaceAll('data-fid', 'data-place-ref')

    await setStudySelectors(serviceWorker, { panel_name: '[data-attrid="panel-title"]', place_id: '[data-place-ref^="0x"]', place_id_attribute: 'data-place-ref' }, (configuration) => {
      configuration.page_manipulation.page_elements = [{ ...TAG_ELEMENTS, actions: TAG_ELEMENTS.actions.map((action) => ({ ...action, selector: renamed(action.selector) })) }]
      configuration.local_search.page_elements = [{ ...TREAT_ELEMENTS, actions: [{ ...TREAT_ELEMENTS.actions[0], fields: { name: '[data-attrid="panel-title"]' } }] }]
    })

    const html = fs.readFileSync(path.join(dataDir, 'seaworld-san-diego.html'), 'utf8')
    const placeId = html.match(/data-fid="([^"]+)"/)[1]
    const linkStart = html.indexOf('<a href="/maps/place/')
    const linkEnd = html.indexOf('</a>', linkStart) + '</a>'.length

    expect(linkStart).toBeGreaterThan(-1)

    const body = renamed(html.slice(0, linkStart) + html.slice(linkEnd))

    await page.route('https://www.google.com/search?**', (route) => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
    await page.goto('https://www.google.com/search?q=seaworld+san+diego')
    await waitForDone(page)

    const link = await page.locator(`${CARD}[data-rex-local-search-kind="business_panel"] a`).first().getAttribute('href')

    expect(link).toMatch(/^\/maps\/place\/[^/]+\/data=/)
    expect(link.endsWith(`/data=!4m2!3m1!1s${placeId}`)).toBe(true)
  })

  test('A configured filter chips selector finds the chips a hide manipulation removes.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { filter_chips: '[role="listitem"] > a[aria-label^="Agregar "], [role="listitem"] > a[aria-label^="Quitar "]' }, (configuration) => {
      configuration.local_search.sites.google.manipulations['rex-local-search-filters'] = { operation: 'hide' }
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', [['aria-label="Add ', 'aria-label="Agregar '], ['aria-label="Remove ', 'aria-label="Quitar ']])

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })
    await expect(page.locator('#filter-chips [role="list"]')).toBeHidden()
  })

  test('A configured navigation selector finds the bar a hide manipulation removes.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { navigation: 'div[role="tablist"]' }, (configuration) => {
      configuration.local_search.sites.google.manipulations['rex-local-search-navigation'] = { operation: 'hide' }
    })

    await loadChangedResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', [['<div role="navigation">', '<div role="tablist">']])

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })
    await expect(page.locator('div[role="tablist"]')).toBeHidden()
  })
})
