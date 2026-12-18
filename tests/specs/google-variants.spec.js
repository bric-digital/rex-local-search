import path from 'path'
import { fileURLToPath } from 'url'

import { test, expect } from './fixtures.js'

const staticDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/express/static')

async function waitForConfiguration(serviceWorker) {
  await expect.poll(() => serviceWorker.evaluate(() => self.rexCorePlugin.fetchConfiguration().then((configuration) => configuration?.local_search !== undefined)), { timeout: 15000 }).toBe(true)
}

async function setLocalSearchSettings(serviceWorker, settings) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSettings) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    Object.assign(configuration.local_search, newSettings)

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, settings)
}

async function loadResultsPage(page, serviceWorker, fileName, query = 'pizza') {
  await waitForConfiguration(serviceWorker)

  await page.route('https://www.google.com/search?**', (route) => route.fulfill({ path: path.join(staticDir, fileName) }))

  await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
}

async function loadPackPageAt(page, serviceWorker, url) {
  await waitForConfiguration(serviceWorker)

  await page.route('https://www.google.com/**', (route) => route.fulfill({ path: path.join(staticDir, 'google-results-people-also-ask-first.html') }))

  await page.goto(url)
}

async function setVariantAssignment(serviceWorker, enabled, variantIds, recordOnly = false) {
  await waitForConfiguration(serviceWorker)

  return serviceWorker.evaluate(async ([assignmentEnabled, ids, assignmentRecordOnly]) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    const google = configuration.local_search.sites.google

    const variants = ids.map((id) => {
      return { id, weight: 1, manipulations: google.manipulations }
    })

    google.variant_assignment = { enabled: assignmentEnabled, variants }

    if (assignmentRecordOnly === true) {
      google.variant_assignment.record_only = true
    }

    await self.rexCorePlugin.updateConfiguration(configuration)

    return variants
  }, [enabled, variantIds, recordOnly])
}

async function setSiteSelectors(serviceWorker, selectors) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (newSelectors) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    configuration.local_search.sites.google.selectors = newSelectors

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, selectors)
}

function visiblePage(page) {
  return page.evaluate(() => {
    return {
      text: document.body.innerText,
      styleElements: document.querySelectorAll('style').length
    }
  })
}

async function setIdentifier(serviceWorker, identifier) {
  const outcome = await serviceWorker.evaluate((newIdentifier) => {
    return new Promise((resolve) => {
      self.rexCorePlugin.handleMessage({ messageType: 'setIdentifier', identifier: newIdentifier }, {}, (responses) => {
        resolve(responses[0]?.outcome)
      })
    })
  }, identifier)

  expect(outcome).toBe('success')
}

function variantRecords(serviceWorker) {
  return serviceWorker.evaluate(() => self.loggedEvents.filter((event) => event.name === 'local-search-variant'))
}

async function waitForVariantRecords(serviceWorker, count) {
  await expect.poll(() => variantRecords(serviceWorker).then((records) => records.length), { timeout: 15000 }).toBe(count)

  return variantRecords(serviceWorker)
}

async function setReorderVariant(serviceWorker, targetWebsites = TARGET_WEBSITES) {
  await waitForConfiguration(serviceWorker)

  await serviceWorker.evaluate(async (targetWebsites) => {
    const configuration = await self.rexCorePlugin.fetchConfiguration()

    const google = configuration.local_search.sites.google

    const variant = {
      id: 'collapse_and_reorder',
      weight: 1,
      manipulations: google.manipulations,
      reorder: { target_websites: targetWebsites }
    }

    google.variant_assignment = { enabled: true, variants: [variant] }

    await self.rexCorePlugin.updateConfiguration(configuration)
  }, targetWebsites)
}

// Stands in for rex-page-manipulation's hide rule waiting for html.rex-local-search-done: when the done marker
// appears, it reveals the page the way that module does.
function revealWhenDone() {
  new MutationObserver(() => {
    const html = document.documentElement

    if (html !== null && html.classList.contains('rex-local-search-done') && html.classList.contains('rex-page-revealed') === false) {
      html.classList.add('rex-page-revealed')
      html.setAttribute('data-rex-revealed-ms', '1')
      html.setAttribute('data-rex-revealed-by', 'match')
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true })
}

const TARGET_WEBSITES = ['example-reviews.com', 'example-guide.com']

const VARIANT_IDS = ['collapse', 'collapse_and_reorder']

const TEST_IDENTIFIER = 'rex-local-search-test'

test.describe('REX Local Search variants', () => {
  test('a page with a pack gets a variant and one record', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].pack_found).toBe(true)
    expect(records[0].source).toBe(TEST_IDENTIFIER)
    expect(records[0]).not.toHaveProperty('untreated_reason')
    expect(records[0].url).toBe('https://www.google.com/search?q=pizza')
    expect(VARIANT_IDS).toContain(records[0].variant)
    expect(records[0].applied).toBe('collapse')

    await expect(page.locator('[data-rpos="0"]')).toBeHidden()

    await page.waitForTimeout(2000)

    expect(await variantRecords(serviceWorker)).toHaveLength(1)
  })

  test('the variant matches assignVariant', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    const variants = await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    const expected = await serviceWorker.evaluate(([key, allVariants]) => self.assignVariant(key, allVariants), [`${TEST_IDENTIFIER}|pizza`, variants])

    expect(records[0].variant).toBe(expected)
  })

  test('case and spacing do not change the variant', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', 'pizza near me')

    await waitForVariantRecords(serviceWorker, 1)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', 'Pizza  near  ME')

    const records = await waitForVariantRecords(serviceWorker, 2)

    expect(VARIANT_IDS).toContain(records[0].variant)
    expect(records[1].variant).toBe(records[0].variant)
  })

  test('reloading gives the same variant', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await waitForVariantRecords(serviceWorker, 1)

    await page.reload()

    const records = await waitForVariantRecords(serviceWorker, 2)

    expect(VARIANT_IDS).toContain(records[0].variant)
    expect(records[1].variant).toBe(records[0].variant)
  })

  test('without an identifier the pack is collapsed and the record has no variant', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, '')
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].pack_found).toBe(true)
    expect(records[0].source).toBe('')
    expect(records[0]).not.toHaveProperty('variant')
    expect(records[0].applied).toBe('collapse')

    await expect(page.locator('[data-rpos="0"]')).toBeHidden()
  })

  test('a page without a pack records pack_found false', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-no-local-pack.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].pack_found).toBe(false)
    expect(records[0]).not.toHaveProperty('variant')
    expect(records[0]).not.toHaveProperty('applied')
  })

  test('an invalid block falls back to plain manipulations and records why', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, true, [])

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await expect(page.locator('[data-rpos="0"]')).toBeHidden({ timeout: 15000 })
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].untreated_reason).toBe('invalid_variants')
    expect(records[0].url).toBe('https://www.google.com/search?q=pizza')
    expect(records[0].reason).toBe('page_load')
    expect(records[0]).toHaveProperty('page_view_id')
    expect(records[0]).not.toHaveProperty('applied')
    expect(records[0]).not.toHaveProperty('variant')
    expect(records[0]).not.toHaveProperty('kinds')
    expect(records[0]).not.toHaveProperty('pack_found')
    expect(records[0].page_changed).toBe(true)
    await expect(page.locator('html.rex-local-search-done')).toHaveCount(1)
  })

  test('an untreated record reads the reveal state before the done marker reveals the page', async ({ page, serviceWorker }) => {
    await page.addInitScript(revealWhenDone)
    await setVariantAssignment(serviceWorker, true, [])

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    await expect(page.locator('html.rex-page-revealed[data-rex-revealed-by="match"]')).toHaveCount(1)
    expect(records[0].untreated_reason).toBe('invalid_variants')
    expect(records[0].timed_out).toBe(false)
    expect(records[0].revealed_by).toBeNull()
  })

  test('a page that fails records an error reason', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await serviceWorker.evaluate(async () => {
      const configuration = await self.rexCorePlugin.fetchConfiguration()

      configuration.local_search.page_elements = {}

      await self.rexCorePlugin.updateConfiguration(configuration)
    })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].untreated_reason).toBe('error')
    expect(records[0]).not.toHaveProperty('applied')
    expect(records[0].page_changed).toBe(false)
    await expect(page.locator('html.rex-local-search-done')).toHaveCount(1)

    await page.waitForTimeout(2000)

    expect(await variantRecords(serviceWorker)).toHaveLength(1)
  })

  test('a site selector that is not valid falls back to its default and the record names it', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)
    await setSiteSelectors(serviceWorker, { pack: '[[', results: '[[', navigation: '[[' })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].invalid_selectors).toEqual(['navigation', 'pack', 'results'])
    expect(records[0]).not.toHaveProperty('untreated_reason')
    expect(records[0].pack_found).toBe(true)
    expect(records[0].applied).toBe('collapse')
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
    await expect(page.locator('[data-rpos="0"]')).toBeHidden()
  })

  test('a site selector that is not valid falls back to its default when variant assignment is off', async ({ page, serviceWorker }) => {
    await setSiteSelectors(serviceWorker, { pack: '[[', results: '[[', navigation: '[[' })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await expect(page.locator('html.rex-local-search-done')).toHaveCount(1, { timeout: 15000 })
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)
    await expect(page.locator('[data-rpos="0"]')).toBeHidden()

    expect(await variantRecords(serviceWorker)).toHaveLength(0)
  })

  test('a record names no invalid selectors when every selector is valid', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)
    await setSiteSelectors(serviceWorker, { navigation: 'div[role="navigation"]', place_id_attribute: 'data-fid' })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0]).not.toHaveProperty('invalid_selectors')
    expect(records[0]).not.toHaveProperty('untreated_reason')
  })

  test('an error after the page started changing records page_changed true', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

    await serviceWorker.evaluate(async () => {
      const configuration = await self.rexCorePlugin.fetchConfiguration()

      const google = configuration.local_search.sites.google

      google.styles = { ...(google.styles ?? {}), 'rex-untreated-valid': 'color: inherit', 'rex-untreated-invalid': '} x {' }

      await self.rexCorePlugin.updateConfiguration(configuration)
    })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].untreated_reason).toBe('error')
    expect(records[0].page_changed).toBe(true)
  })

  test('a failing page with assignment off records nothing', async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false, VARIANT_IDS)

    await serviceWorker.evaluate(async () => {
      const configuration = await self.rexCorePlugin.fetchConfiguration()

      configuration.local_search.sites.google.selectors = { navigation: '[[' }

      await self.rexCorePlugin.updateConfiguration(configuration)
    })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await expect(page.locator('html.rex-local-search-done')).toHaveCount(1, { timeout: 15000 })

    await page.waitForTimeout(3000)

    expect(await variantRecords(serviceWorker)).toHaveLength(0)
  })

  test("assignment off keeps today's behavior", async ({ page, serviceWorker }) => {
    await setVariantAssignment(serviceWorker, false, VARIANT_IDS)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await expect(page.locator('[data-rpos="0"]')).toBeHidden({ timeout: 15000 })
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(1)

    await page.waitForTimeout(2000)

    expect(await variantRecords(serviceWorker)).toHaveLength(0)
  })

  test('reorder swaps the card and the target result', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    await loadResultsPage(page, serviceWorker, 'google-results-target-website.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].variant).toBe('collapse_and_reorder')
    expect(records[0].applied).toBe('collapse_and_reorder')

    const positions = await page.evaluate(() => {
      const card = document.querySelector('.rex-local-search-collapsed')
      const target = document.querySelector('[data-rpos="3"]')
      const resultAbove = document.querySelector('[data-rpos="2"]')

      return {
        targetWherePackWas: target.parentElement.id === 'local-pack-wrapper',
        cardWhereTargetWas: card.parentElement === resultAbove.parentElement.nextElementSibling
      }
    })

    expect(positions.targetWherePackWas).toBe(true)
    expect(positions.cardWhereTargetWas).toBe(true)
  })

  test('reorder swaps in the full-width layout', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    await loadResultsPage(page, serviceWorker, 'google-results-target-website-full-width.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const positions = await page.evaluate(() => {
      const card = document.querySelector('.rex-local-search-collapsed')
      const target = document.querySelector('#rso [data-rpos="0"]')
      const resultList = document.querySelector('#rso')

      return {
        targetFirst: resultList.firstElementChild === target,
        cardSecond: resultList.children[1].contains(card)
      }
    })

    expect(positions.targetFirst).toBe(true)
    expect(positions.cardSecond).toBe(true)
  })

  test('reorder swaps even when the target result ranks above the card', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    await loadResultsPage(page, serviceWorker, 'google-results-target-website-above.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const positions = await page.evaluate(() => {
      const card = document.querySelector('.rex-local-search-collapsed')
      const target = document.querySelector('[data-rpos="4"]')
      const resultList = document.querySelector('#rso')

      return {
        cardWhereTargetWas: card.parentElement === resultList.firstElementChild,
        targetWherePackWas: target.parentElement.id === 'local-pack-wrapper'
      }
    })

    expect(positions.cardWhereTargetWas).toBe(true)
    expect(positions.targetWherePackWas).toBe(true)
  })

  test('the host match ignores case and subdomains and skips lookalike hosts', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker, ['Example-Reviews.com'])

    await loadResultsPage(page, serviceWorker, 'google-results-target-website.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const positions = await page.evaluate(() => {
      const target = document.querySelector('[data-rpos="3"]')
      const lookalike = document.querySelector('[data-rpos="2"]')

      return {
        targetWherePackWas: target.parentElement.id === 'local-pack-wrapper',
        lookalikeWherePackWas: lookalike.parentElement.id === 'local-pack-wrapper'
      }
    })

    expect(positions.targetWherePackWas).toBe(true)
    expect(positions.lookalikeWherePackWas).toBe(false)
  })

  test('no target result falls back to collapse only', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].variant).toBe('collapse_and_reorder')
    expect(records[0].applied).toBe('collapse_fallback')

    const cardWherePackWas = await page.evaluate(() => {
      return document.querySelector('.rex-local-search-collapsed').parentElement.id === 'local-pack-wrapper'
    })

    expect(cardWherePackWas).toBe(true)
  })

  test('a result whose link goes through a redirect is found by its displayed address', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker, ['example-reviews.com'])

    await loadResultsPage(page, serviceWorker, 'google-results-redirect-links.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const targetWherePackWas = await page.evaluate(() => {
      return document.querySelector('[data-rpos="3"]').parentElement.id === 'local-pack-wrapper'
    })

    expect(targetWherePackWas).toBe(true)
  })

  test('a displayed address with more than one path step is found', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker, ['example-guide.com'])

    await loadResultsPage(page, serviceWorker, 'google-results-redirect-links.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const targetWherePackWas = await page.evaluate(() => {
      return document.querySelector('[data-rpos="4"]').parentElement.id === 'local-pack-wrapper'
    })

    expect(targetWherePackWas).toBe(true)
  })

  test('a result with no displayed address is found by its link', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker, ['example-reviews.com'])

    await loadResultsPage(page, serviceWorker, 'google-results-target-website-no-cite.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    const targetWherePackWas = await page.evaluate(() => {
      return document.querySelector('[data-rpos="3"]').parentElement.id === 'local-pack-wrapper'
    })

    expect(targetWherePackWas).toBe(true)
  })

  test('a target website inside the local pack is not a target result', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker, ['example-reviews.com'])

    await loadResultsPage(page, serviceWorker, 'google-results-target-website-in-pack.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_fallback')
  })

  test("the collapsed card's link still works after the swap", async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    await loadResultsPage(page, serviceWorker, 'google-results-target-website.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].applied).toBe('collapse_and_reorder')

    await expect(page.locator('.rex-local-search-collapsed a')).toHaveAttribute('href', '/search?q=deep+dish+pizza&udm=1')
  })

  test('record-only leaves the page as it is with the module off', async ({ page, serviceWorker }) => {
    await setLocalSearchSettings(serviceWorker, { enabled: false })
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')
    await page.waitForTimeout(2000)
    const pageWithModuleOff = await visiblePage(page)

    await setLocalSearchSettings(serviceWorker, { enabled: true })
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS, true)
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')
    await waitForVariantRecords(serviceWorker, 1)

    expect(await visiblePage(page)).toEqual(pageWithModuleOff)
    await expect(page.locator('[data-rpos="0"]')).toBeVisible()
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(0)
  })

  test('record-only leaves the pack and its container as they are', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS, true)
    await loadResultsPage(page, serviceWorker, 'google-results-pack-with-location-line.html', 'pizza near me')
    await waitForVariantRecords(serviceWorker, 1)

    await expect(page.locator('#pack-widget')).toBeVisible()
    await expect(page.locator('#location-line')).toBeVisible()
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(0)
  })

  test('record-only sends one record with applied none', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS, true)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].pack_found).toBe(true)
    expect(VARIANT_IDS).toContain(records[0].variant)
    expect(records[0].applied).toBe('none')

    await page.waitForTimeout(2000)

    expect(await variantRecords(serviceWorker)).toHaveLength(1)
  })

  test('record-only gives the same variant as normal mode', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)

    await setVariantAssignment(serviceWorker, true, VARIANT_IDS)
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', 'pizza near me')
    await waitForVariantRecords(serviceWorker, 1)

    await setVariantAssignment(serviceWorker, true, VARIANT_IDS, true)
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', 'pizza near me')
    const records = await waitForVariantRecords(serviceWorker, 2)

    expect(records[0].applied).toBe('collapse')
    expect(records[1].applied).toBe('none')
    expect(VARIANT_IDS).toContain(records[0].variant)
    expect(records[1].variant).toBe(records[0].variant)
  })

  test('record-only on a page without a pack records pack_found false', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, VARIANT_IDS, true)

    await loadResultsPage(page, serviceWorker, 'google-results-no-local-pack.html')

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].pack_found).toBe(false)
    expect(records[0]).not.toHaveProperty('variant')
    expect(records[0]).not.toHaveProperty('applied')
  })

  test('record-only with invalid variants leaves the page alone and records why', async ({ page, serviceWorker }) => {
    await setLocalSearchSettings(serviceWorker, { enabled: false })
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')
    await page.waitForTimeout(2000)
    const pageWithModuleOff = await visiblePage(page)

    await setLocalSearchSettings(serviceWorker, { enabled: true })
    await setVariantAssignment(serviceWorker, true, [], true)
    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')
    await page.waitForTimeout(3000)

    expect(await visiblePage(page)).toEqual(pageWithModuleOff)

    const records = await waitForVariantRecords(serviceWorker, 1)

    expect(records[0].untreated_reason).toBe('invalid_variants')
    expect(records[0]).not.toHaveProperty('applied')
    expect(records[0].page_changed).toBe(false)
  })

  test('A disabled module leaves the page unchanged.', async ({ page, serviceWorker }) => {
    await setLocalSearchSettings(serviceWorker, { enabled: false })

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html')

    await page.waitForTimeout(3000)

    await expect(page.locator('[data-rpos="0"]')).toBeVisible()
    await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(0)
  })
  const WEB_RESULTS_PAGES = [
    'https://www.google.com/search?q=pizza+near+me',
    'https://www.google.com/search?q=pizza+near+me&udm=14'
  ]

  for (const url of WEB_RESULTS_PAGES) {
    test(`a web results page is recorded: ${url}`, async ({ page, serviceWorker }) => {
      await setIdentifier(serviceWorker, TEST_IDENTIFIER)
      await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

      await loadPackPageAt(page, serviceWorker, url)

      const records = await waitForVariantRecords(serviceWorker, 1)

      expect(records[0].pack_found).toBe(true)
    })
  }

  const OTHER_GOOGLE_PAGES = [
    'https://www.google.com/search?q=pizza+near+me&udm=local',
    'https://www.google.com/search?q=pizza&udm=2',
    'https://www.google.com/search?q=pizza&tbm=isch',
    'https://www.google.com/sorry/index?continue=https://www.google.com/search%3Fq%3Dpizza'
  ]

  for (const url of OTHER_GOOGLE_PAGES) {
    test(`a page that is not web results is left alone and not recorded: ${url}`, async ({ page, serviceWorker }) => {
      await setIdentifier(serviceWorker, TEST_IDENTIFIER)
      await setVariantAssignment(serviceWorker, true, VARIANT_IDS)

      await loadPackPageAt(page, serviceWorker, url)

      await page.waitForTimeout(2000)

      expect(await variantRecords(serviceWorker)).toHaveLength(0)
      await expect(page.locator('[data-rpos="0"]')).toBeVisible()
      await expect(page.locator('.rex-local-search-collapsed')).toHaveCount(0)
    })
  }
})

const CONSOLE_QUERY = 'coffee near me'

function watchVariantConsoleLines(page) {
  const lines = []

  page.on('console', (message) => {
    const text = message.text()

    if (text.startsWith('[rex-local-search]') && text.includes(CONSOLE_QUERY)) {
      lines.push(text)
    }
  })

  return lines
}

async function expectOneLinePerRecord(page, serviceWorker, lines, recordCount) {
  await waitForVariantRecords(serviceWorker, recordCount)

  await expect.poll(() => lines.length, { timeout: 5000 }).toBe(recordCount)

  await page.waitForTimeout(2000)

  expect(lines).toHaveLength(recordCount)
}

test.describe('REX Local Search variant console line', () => {
  test('a reorder page prints its query, variant and applied value', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    const lines = watchVariantConsoleLines(page)

    await loadResultsPage(page, serviceWorker, 'google-results-target-website.html', CONSOLE_QUERY)

    await expectOneLinePerRecord(page, serviceWorker, lines, 1)

    expect(lines[0]).toContain(CONSOLE_QUERY)
    expect(lines[0].split('collapse_and_reorder')).toHaveLength(3)
    expect(lines[0]).toContain('true')
  })

  test('a fallback page prints the fallback applied value', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setReorderVariant(serviceWorker)

    const lines = watchVariantConsoleLines(page)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', CONSOLE_QUERY)

    await expectOneLinePerRecord(page, serviceWorker, lines, 1)

    expect(lines[0]).toContain(CONSOLE_QUERY)
    expect(lines[0]).toContain('collapse_and_reorder')
    expect(lines[0]).toContain('collapse_fallback')
  })

  test('a control page prints its variant and applied none', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, ['control_variant'], true)

    const lines = watchVariantConsoleLines(page)

    await loadResultsPage(page, serviceWorker, 'google-results-people-also-ask-first.html', CONSOLE_QUERY)

    await expectOneLinePerRecord(page, serviceWorker, lines, 1)

    expect(lines[0]).toContain(CONSOLE_QUERY)
    expect(lines[0]).toContain('control_variant')
    expect(lines[0]).toContain('none')
  })

  test('a page without a pack still prints its assigned variant', async ({ page, serviceWorker }) => {
    await setIdentifier(serviceWorker, TEST_IDENTIFIER)
    await setVariantAssignment(serviceWorker, true, ['only_variant'])

    const lines = watchVariantConsoleLines(page)

    await loadResultsPage(page, serviceWorker, 'google-results-no-local-pack.html', CONSOLE_QUERY)

    await expectOneLinePerRecord(page, serviceWorker, lines, 1)

    const records = await variantRecords(serviceWorker)

    expect(records[0]).not.toHaveProperty('variant')
    expect(lines[0]).toContain(CONSOLE_QUERY)
    expect(lines[0]).toContain('only_variant')
    expect(lines[0]).toContain('false')
  })
})
