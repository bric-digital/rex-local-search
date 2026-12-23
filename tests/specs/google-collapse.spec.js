import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'

// Each results page is a hand-built stand-in for Google's markup, served at
// Google's search URL so the module treats it as a search page without any
// request reaching Google.
const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

const CONFIGURED_ICON = 'data:image/gif;base64,R0lGODlhAQABAIAAAP8A/wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='

const PACK_MAP_SOURCE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAA/wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='

const PLACE_PHOTO_SOURCE = 'data:image/gif;base64,R0lGODlhAQABAIAAAP//AAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='

// The page script reads the configuration once, so a search loaded before
// rex-core has stored it is never processed.
async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function setCollapseSettings(serviceWorker, settings) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSettings) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    Object.assign(configuration.local_search.sites.google.manipulations['rex-local-search-widget'], newSettings)

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, settings)
}

async function addManipulation(serviceWorker, cssClass, manipulation) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async ([newClass, newManipulation]) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    configuration.local_search.sites.google.manipulations[newClass] = newManipulation

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, [cssClass, manipulation])
}

async function loadResultsPage(page, serviceWorker, fileName, query = 'pizza') {
  await waitForConfiguration(serviceWorker)

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, fileName) }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
}

test.describe('REX Local Search', () => {
  // "People also ask" is the first result block after a local pack that sits
  // inside the results column.
  test('Collapse puts a copy of the first web result where the local pack was.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const localPack = page.locator('[data-rpos="0"]')

    await expect(localPack).toHaveCount(0, { timeout: 15000 })

    const copiedBlock = await page.locator('#local-pack-wrapper').evaluate((wrapper) => wrapper.querySelector('.rex-local-search-collapsed [data-rpos]')?.getAttribute('data-rpos'))

    expect(copiedBlock).toBe('2')
    await expect(page.locator('[data-rpos="1"]')).toHaveCount(1)
  })

  // The local pack sits in a full-width band above the results column.
  test('Collapse puts the copy at the top of the results column when the local pack is outside it.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('#local-pack')).toBeHidden({ timeout: 15000 })

    const blocksInColumn = await page.locator('#rso > *').evaluateAll((blocks) => blocks.map((block) => block.querySelector('[data-rpos]')?.getAttribute('data-rpos')))

    expect(blocksInColumn).toEqual(['0', '0', '1'])
  })

  const layouts = [
    { name: 'local pack in the results column', fileName: 'google-results-people-also-ask-first.html', copySelector: '#local-pack-wrapper > :first-child', siteNameSelector: '.notranslate > div' },
    { name: 'full-width local pack', fileName: 'google-results-full-width-local-pack.html', copySelector: '#rso > :first-child', siteNameSelector: '.notranslate > div' },
    { name: 'result without a notranslate block', fileName: 'google-results-no-notranslate.html', copySelector: '#rso > :first-child', siteNameSelector: '.CA5RN > div' },
  ]

  for (const layout of layouts) {
    test(`Collapse shows the local pack's map as the thumbnail and a map pin as the site icon (${layout.name}).`, async ({ page, serviceWorker }) => {
      await loadResultsPage(page, serviceWorker, layout.fileName)

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      const mapSource = PACK_MAP_SOURCE
      const copy = page.locator(layout.copySelector)

      await expect(copy.locator('img[alt="Thumbnail"]')).toHaveAttribute('src', mapSource)
      await expect(copy.locator(`img[src="${mapSource}"]`)).toHaveCount(1)
      await expect(copy.locator('img[alt="Site icon"]')).toHaveAttribute('src', /^data:image\/svg\+xml/)
      await expect(copy.locator('img[alt="Site icon"]')).toBeVisible()
      await expect(copy.locator('img[alt="Thumbnail"]')).toBeVisible()

      await expect(page.locator('img[alt="Thumbnail"]').last()).not.toHaveAttribute('src', mapSource)
      await expect(page.locator('img[alt="Site icon"]').last()).not.toHaveAttribute('src', /^data:image\/svg\+xml/)
    })

    test(`Collapse marks only the copy so it can be styled (${layout.name}).`, async ({ page, serviceWorker }) => {
      await loadResultsPage(page, serviceWorker, layout.fileName)

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      await expect(page.locator(layout.copySelector)).toHaveClass(/\brex-local-search-collapsed\b/)
      await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
    })

    test(`Collapse replaces the copied site's name (${layout.name}).`, async ({ page, serviceWorker }) => {
      await loadResultsPage(page, serviceWorker, layout.fileName)

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      const siteName = page.locator(layout.copySelector).locator(layout.siteNameSelector).first()

      await expect(siteName).not.toContainText('Example Site')
      await expect(siteName).not.toHaveText('')
      await expect(page.getByText('Example Site')).toHaveCount(1)
    })

    test(`Collapse replaces the copied URL line and keeps its path styling (${layout.name}).`, async ({ page, serviceWorker }) => {
      await loadResultsPage(page, serviceWorker, layout.fileName)

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      const copiedCite = page.locator(layout.copySelector).locator('cite')

      await expect(copiedCite).not.toContainText('example.com')
      await expect(copiedCite).not.toContainText('Pizza')
      await expect(copiedCite.locator('span')).not.toHaveText('')
      await expect(page.locator('cite').filter({ hasText: 'example.com' })).toHaveCount(1)
    })

    test(`Collapse describes the local pack's organic places (${layout.name}).`, async ({ page, serviceWorker }) => {
      await loadResultsPage(page, serviceWorker, layout.fileName)

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      const description = page.locator(layout.copySelector).locator('[data-sncf="1"]')

      await expect(description).toContainText(/Example Pizzeria.*4\.5.*27K.*130 E Example St.*Another Pizzeria.*4\.7.*21K.*162 E Example St/)
      await expect(description).not.toContainText('Great crust')
    })
  }

  test('Collapse describes a service business by its city, without its years in business.', async ({ page, serviceWorker }) => {
    await setCollapseSettings(serviceWorker, { descriptions: '{{placelist:4}}' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const description = page.locator('#rso > :first-child').locator('[data-sncf="1"]')

    await expect(description).toContainText(/Example Plumbing.*5\.0.*476.*Chicago, IL/)
    await expect(description).not.toContainText('years in business')
  })

  test('Collapse fills the configured title template with the search query.', async ({ page, serviceWorker }) => {
    // A template unlike the module's default, so only a title read from the
    // configuration can pass.
    await setCollapseSettings(serviceWorker, { title: 'Configured {{query}} title' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', 'calzone')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    await expect(page.locator('#rso > :first-child h3')).toHaveText('Configured calzone title')
  })

  test('Collapse fills the configured description template, limiting the place list.', async ({ page, serviceWorker }) => {
    await setCollapseSettings(serviceWorker, { descriptions: 'Configured {{query}}: {{placelist:1}}' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html', 'calzone')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const description = page.locator('#rso > :first-child [data-sncf="1"]')

    await expect(description).toHaveText(/^Configured calzone: 1\. Sponsored Pizza Co\./)
    await expect(description).not.toContainText('Example Pizzeria')
  })

  // Google's ad menu for a sponsored place, a button and a hidden dialog with a
  // heading of its own, sits inside the place's heading or just before it.
  const AD_MENU = '<span><div aria-label="Why this ad?" role="button"></div><g-dialog><div aria-label="My Ad Center" role="dialog"><span role="heading">My Ad Center</span></div></g-dialog></span>'

  const AD_MENU_LAYOUTS = {
    'inside its heading': `<div role="heading"><span>Sponsored Pizza Co</span>${AD_MENU}</div>`,
    'before its heading': `${AD_MENU}<div role="heading">Sponsored Pizza Co</div>`,
    'before its heading, in a row Google makes a button': `<div role="button">${AD_MENU}<div role="heading">Sponsored Pizza Co</div></div>`
  }

  for (const [layout, sponsoredRow] of Object.entries(AD_MENU_LAYOUTS)) {
    test(`Collapse names a sponsored place by its own heading, with the ad menu ${layout}.`, async ({ page, serviceWorker }) => {
      await setCollapseSettings(serviceWorker, { descriptions: '{{placelist:1}}' })
      await waitForConfiguration(serviceWorker)

      const html = fs.readFileSync(path.join(staticDir, 'google-results-full-width-local-pack.html'), 'utf8')
      const body = html.replace('<div role="heading">Sponsored Pizza Co</div>', sponsoredRow)

      expect(body).not.toBe(html)

      await page.route('https://www.google.com/search?**', (route) => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
      await page.goto('https://www.google.com/search?q=pizza')

      await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

      const description = page.locator('#rso > :first-child [data-sncf="1"]')

      await expect(description).toHaveText(/^1\. Sponsored Pizza Co\./)
      await expect(description).not.toContainText('My Ad Center')
    })
  }

  test('Collapse uses the first configured icon source that exists.', async ({ page, serviceWorker }) => {
    await setCollapseSettings(serviceWorker, { icon: `extension:not-built-in|${CONFIGURED_ICON}` })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    await expect(page.locator('#rso > :first-child img[alt="Site icon"]')).toHaveAttribute('src', CONFIGURED_ICON)
  })

  test('Collapse falls back to the default images when no configured source exists.', async ({ page, serviceWorker }) => {
    await setCollapseSettings(serviceWorker, { icon: 'extension:google-logo', preview: 'extension:google-static-map' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const mapSource = PACK_MAP_SOURCE
    const copy = page.locator('#rso > :first-child')

    await expect(copy.locator('img[alt="Site icon"]')).toHaveAttribute('src', /^data:image\/svg\+xml/)
    await expect(copy.locator('img[alt="Site icon"]')).toBeVisible()
    await expect(copy.locator('img[alt="Thumbnail"]')).toHaveAttribute('src', mapSource)
    await expect(copy.locator('img[alt="Thumbnail"]')).toBeVisible()
  })

  test('Collapse can preview a place\'s own photo, counting organic places only.', async ({ page, serviceWorker }) => {
    await setCollapseSettings(serviceWorker, { preview: 'results.1.preview|pack:map' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const placePhoto = PLACE_PHOTO_SOURCE

    await expect(page.locator('#rso > :first-child img[alt="Thumbnail"]')).toHaveAttribute('src', placePhoto)
  })

  test('A hide manipulation removes the filter chips above a local pack.', async ({ page, serviceWorker }) => {
    await addManipulation(serviceWorker, 'rex-local-search-filters', { operation: 'hide' })

    await loadResultsPage(page, serviceWorker, 'google-results-full-width-local-pack.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    await expect(page.locator('#filter-chips [role="list"]')).toBeHidden()
  })

  test('Filter chips stay when the page has no local pack.', async ({ page, serviceWorker }) => {
    await addManipulation(serviceWorker, 'rex-local-search-filters', { operation: 'hide' })

    await loadResultsPage(page, serviceWorker, 'google-results-no-local-pack.html')

    await expect(page.locator('.rex-local-search-result').first()).toBeAttached({ timeout: 15000 })

    await expect(page.locator('#filter-chips [role="list"]')).toBeVisible()
  })

  test('Collapse adds the local pack\'s map as a thumbnail when the copied result has none.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-no-thumbnail.html')

    await expect(page.locator('img[alt="Map"]')).toBeHidden({ timeout: 15000 })

    const mapSource = PACK_MAP_SOURCE
    const copy = page.locator('#rso > :first-child')

    await expect(copy.locator(`img[src="${mapSource}"]`)).toBeVisible()
    await expect(page.locator('#rso > :nth-child(2) img')).toHaveCount(1)
  })

  test('After collapsing, the only link to the local results is in the copy.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-pack-with-location-line.html', 'pizza near me')

    await expect(page.locator('.rex-local-search-collapsed')).toBeVisible({ timeout: 15000 })

    const localLinks = await page.evaluate(() => {
      const links = [...document.querySelectorAll('a[href*="udm=local"]')]

      return {
        total: links.length,
        outsideCopy: links.filter((link) => link.closest('.rex-local-search-collapsed') === null).length
      }
    })

    expect(localLinks.total).toBeGreaterThan(0)
    expect(localLinks.outsideCopy).toBe(0)
  })

  test('A pack container left with only the location line is removed after collapsing.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-pack-with-location-line.html', 'pizza near me')

    await expect(page.locator('.rex-local-search-collapsed')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('#pack-container')).toHaveCount(0)
    await expect(page.locator('#location-line')).toHaveCount(0)
    await expect(page.locator('#rso [data-rpos="1"]')).toBeVisible()
    await expect(page.locator('#footer-location')).toBeVisible()
    await expect(page.locator('#footer-location')).not.toHaveClass(/rex-local-search-location-line/)
  })

  test('Ads that share the pack container stay visible after collapsing.', async ({ page, serviceWorker }) => {
    await loadResultsPage(page, serviceWorker, 'google-results-pack-with-ads.html', 'plumbers near me')

    await expect(page.locator('.rex-local-search-collapsed')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('#pack-widget')).toHaveCount(0)
    await expect(page.locator('#sponsored-listings')).toBeVisible()
    await expect(page.locator('#location-line')).toBeVisible()
  })
})
