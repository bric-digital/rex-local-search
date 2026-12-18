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

const PACK_PAGE = 'google-results-full-width-local-pack.html'

const SOURCE_RESULT = '<a href="https://example.com/pizza"><h3>Top 10 best pizza near you</h3></a>'

const SOURCE_SNIPPET = '<div data-sncf="1">The best pizza nearby.</div>'

const SOURCE_SITE_BLOCK = '<div><span>Example Site</span></div>\n                        <div><cite>https://example.com<span> › Pizza</span></cite></div>'

function setSite(serviceWorker, mutate) {
  return setStudySelectors(serviceWorker, {}, (configuration) => mutate(configuration.local_search.sites.google))
}

test.describe('REX Local Search selectors for the copied result', () => {
  test('Configured result to copy and snippet selectors write a card the defaults cannot.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, {
      result_to_copy: '.rex-local-search-result:has(h3):has([data-snippet="1"])',
      copy_snippet: '[data-snippet="1"]'
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['data-sncf="1"', 'data-snippet="1"']])
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator(`${CARD} [data-snippet="1"]`)).toContainText(/Example Pizzeria.*Another Pizzeria/)
  })

  test('A configured title selector replaces the copied result\'s title.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, {
      result_to_copy: '.rex-local-search-result:has(h4):has([data-sncf="1"])',
      copy_title: 'h4'
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [[SOURCE_RESULT, SOURCE_RESULT.replaceAll('h3>', 'h4>')]])
    await waitForDone(page)

    await expect(page.locator(`${CARD} h4`)).toHaveCount(1)
    await expect(page.locator(`${CARD} h4`)).not.toContainText('Top 10 best pizza near you')
  })

  test('A configured other snippet rows selector removes the copied result\'s extra rows.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, {
      result_to_copy: '.rex-local-search-result:has(h3):has([data-row="1"])',
      copy_snippet: '[data-row="1"]',
      copy_other_snippet_rows: '[data-row]:not([data-row="1"])'
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [[SOURCE_SNIPPET, '<div data-row="1">The best pizza nearby.</div><div data-row="2">Rated by readers.</div>']])
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator(CARD)).not.toContainText('Rated by readers.')
  })

  test('A configured breadcrumb selector replaces the copied result\'s address line and site name.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { copy_breadcrumb: '[data-crumb]' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['<cite>https://example.com<span> › Pizza</span></cite>', '<em data-crumb>https://example.com<span> › Pizza</span></em>']])
    await waitForDone(page)

    await expect(page.locator(`${CARD} [data-crumb]`)).toHaveCount(1)
    await expect(page.locator(`${CARD} [data-crumb]`)).not.toContainText('example.com')
    await expect(page.locator(CARD)).not.toContainText('Example Site')
  })

  test('A configured site name selector replaces a site name the address line does not lead to.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { copy_site_name: '[data-site] span' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [[SOURCE_SITE_BLOCK, '<div><cite>https://example.com<span> › Pizza</span></cite></div>\n                        <div data-site><span>Example Site</span></div>']])
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator(CARD)).not.toContainText('Example Site')
  })

  test('A configured buttons selector hides the copied result\'s buttons.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { copy_buttons: '[data-more]' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['<svg width="10" height="10"></svg>', '<button data-more>More</button>']])
    await waitForDone(page)

    await expect(page.locator(`${CARD} [data-more]`)).toHaveCount(1)
    await expect(page.locator(`${CARD} [data-more]`)).toBeHidden()
  })

  test('A configured thumbnails selector finds the copied result\'s page images.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { copy_thumbnails: 'img[data-thumb]' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['<img alt="Thumbnail"', '<img data-thumb alt="Thumbnail"']])
    await waitForDone(page)

    await expect(page.locator(`${CARD} img[data-thumb]`)).toHaveCSS('background-color', 'rgb(128, 128, 128)')
  })

  test('Configured link attributes are removed from the copied result\'s links.', async ({ page, serviceWorker }) => {
    await setSite(serviceWorker, (google) => {
      google.removed_link_attributes = ['data-click-token']
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['<a href="https://example.com/pizza">', '<a data-click-token="abc" href="https://example.com/pizza">']])
    await waitForDone(page)

    await expect(page.locator(`${CARD} a`)).not.toHaveCount(0)
    await expect(page.locator(`${CARD} a[data-click-token]`)).toHaveCount(0)
  })

  test('A configured icon width decides which copied image is the site icon.', async ({ page, serviceWorker }) => {
    await setSite(serviceWorker, (google) => {
      google.icon_max_width = 20
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [])
    await waitForDone(page)

    await expect(page.locator(`${CARD} img[alt="Site icon"]`)).toHaveCSS('object-fit', 'cover')
  })

  test('Settings for the copied result that are not usable fall back to their defaults.', async ({ page, serviceWorker }) => {
    await setSite(serviceWorker, (google) => {
      google.removed_link_attributes = 'ping'
      google.icon_max_width = 'wide'
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [['<a href="https://example.com/pizza">', '<a ping="/url?x" href="https://example.com/pizza">']])
    await waitForDone(page)

    await expect(page.locator(`${CARD} a`)).not.toHaveCount(0)
    await expect(page.locator(`${CARD} a[ping]`)).toHaveCount(0)
    await expect(page.locator(`${CARD} img[alt="Site icon"]`)).not.toHaveCSS('object-fit', 'cover')
  })
})

async function loadPackPageAt(page, serviceWorker, url) {
  await waitForConfiguration(serviceWorker)

  const body = fs.readFileSync(path.join(staticDir, PACK_PAGE), 'utf8')

  await page.route(`${new URL(url).origin}/**`, (route) => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))

  await page.goto(url)
  await waitForDone(page)
}

function setWebResults(serviceWorker, webResults) {
  return setSite(serviceWorker, (google) => {
    google.web_results = webResults
  })
}

test.describe('REX Local Search web results page check', () => {
  test('A configured path treats results pages at another address.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { path: '/find' })

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/find?q=pizza')

    await expect(page.locator(CARD)).toHaveCount(1)
  })

  test('Configured hosts treat results pages on another host, whatever its letter case.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { hosts: ['Search.Example.com'] })

    await loadPackPageAt(page, serviceWorker, 'https://search.example.com/search?q=pizza')

    await expect(page.locator(CARD)).toHaveCount(1)
  })

  test('Configured excluded parameters decide which pages are left alone.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { excluded_parameters: ['view'] })

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&tbm=isch')

    await expect(page.locator(CARD)).toHaveCount(1)

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&view=images')

    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator('img[alt="Map"]')).toBeVisible()
  })

  test('Configured filter values treat pages with another web filter.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { filter_values: ['14', '99'] })

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&udm=99')

    await expect(page.locator(CARD)).toHaveCount(1)
  })

  test('A configured filter parameter is the one whose values are checked.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { filter_parameter: 'view' })

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&view=2')

    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator('img[alt="Map"]')).toBeVisible()
  })

  test('Web results settings that are not usable fall back to their defaults.', async ({ page, serviceWorker }) => {
    await setWebResults(serviceWorker, { hosts: 'www.google.com', path: 5, excluded_parameters: 'tbm', filter_parameter: 7, filter_values: '14' })

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&udm=14')

    await expect(page.locator(CARD)).toHaveCount(1)

    await loadPackPageAt(page, serviceWorker, 'https://www.google.com/search?q=pizza&tbm=isch')

    await expect(page.locator(CARD)).toHaveCount(0)
  })
})

const PACK_WIDGET = '.rex-local-search-widget'

test.describe('REX Local Search pack container', () => {
  test('A configured pack container selector names the block that is the local pack.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { pack_container: '[data-hveid="CAEQAB"]' }, (configuration) => {
      configuration.local_search.sites.google.manipulations = {}
    })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [])
    await waitForDone(page)

    await expect(page.locator(PACK_WIDGET)).toHaveCount(1)
    await expect(page.locator(PACK_WIDGET)).toHaveAttribute('data-hveid', 'CAEQAB')
  })

  test('A local pack in the configured container is collapsed with it.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { pack_container: '[data-hveid="CAEQAB"]' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [])
    await waitForDone(page)

    await expect(page.locator(CARD)).toHaveCount(1)
    await expect(page.locator('[data-hveid="CAEQAB"]')).toHaveCount(0)
  })

  test('A configured pack container selector that finds nothing leaves the pack as it is.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { pack_container: '.no-such-container' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [])
    await waitForDone(page)

    await expect(page.locator(PACK_WIDGET)).toHaveCount(0)
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator('img[alt="Map"]')).toBeVisible()
  })

  test('A configured pack container selector never names the whole page.', async ({ page, serviceWorker }) => {
    await setStudySelectors(serviceWorker, { pack_container: 'html, body' })

    await loadChangedResultsPage(page, serviceWorker, PACK_PAGE, [])
    await waitForDone(page)

    await expect(page.locator(PACK_WIDGET)).toHaveCount(0)
    await expect(page.locator('img[alt="Map"]')).toBeVisible()
  })
})
