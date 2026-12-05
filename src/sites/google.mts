import { LocalSearchSite, REXLocalSearchSiteConfiguration, REXLocalSearchSiteManipulationConfiguration } from '../types.mjs'

const DEFAULT_PACK_SELECTOR = 'div[aria-label*=" Location results for "]'

const DEFAULT_PACK_ROWS_SELECTOR = '[data-record-click-time]'

const DEFAULT_RESULTS_SELECTOR = '[data-rpos]'

const DEFAULT_LOCATION_LINE_SELECTOR = '[data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role="contentinfo"], [role="contentinfo"] *)'

const WEB_RESULTS_HOSTS = ['www.google.com', 'google.com']

const WEB_FILTER = '14'

const DEFAULT_TITLE = 'Local results for {{query}}'

const PREVIEW_MIN_WIDTH = 48

const PREVIEW_SIZE = 92

const SITE_NAME = 'Google'

const BREADCRUMB_URL = 'https://www.google.com'

const BREADCRUMB_PATH = ' › Places'

const RATING_PATTERN = /^(\d(?:\.\d)?)\s*\(([^)]+)\)/

const DISTANCE_PATTERN = /^\d+(?:\.\d+)?\s*(?:mi|km|ft|m)$/

const YEARS_IN_BUSINESS_PATTERN = /years in business/i

interface LocalPlace {
  name:string
  rating?:string
  reviews?:string
  distance?:string
  address?:string
}

const MAP_PIN_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#ea4335"/><path fill="#ffffff" transform="translate(3.6 3.6) scale(0.7)" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>')

const BUILT_IN_IMAGES:{[name:string]: string} = {
  'map-pin': MAP_PIN_ICON
}

const DEFAULT_DESCRIPTION = '{{placelist:3}}'

const DEFAULT_ICON = 'extension:map-pin'

const DEFAULT_PREVIEW = 'pack:map|results.0.preview'

const PLACE_PREVIEW_PATTERN = /^results\.(\d+)\.preview$/

const IMAGE_URL_PATTERN = /^(?:https?:|data:image\/)/

function hostMatches(host:string, targetWebsites:string[]):boolean {
  const lowerHost = host.toLowerCase()

  for (const targetWebsite of targetWebsites) {
    const lowerTarget = targetWebsite.toLowerCase()

    if (lowerHost === lowerTarget || lowerHost.endsWith('.' + lowerTarget)) {
      return true
    }
  }

  return false
}

function linkHost(result:HTMLElement):string|null {
  const href = result.querySelector('a[href]')?.getAttribute('href')

  if (href === undefined || href === null) {
    return null
  }

  try {
    return new URL(href, window.location.href).hostname
  } catch {
    return null
  }
}

function citedHost(cite:HTMLElement):string|null {
  const address = (cite.textContent ?? '').split('›')[0].trim().split(' ')[0]

  if (address === '') {
    return null
  }

  try {
    return new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`).hostname
  } catch {
    return null
  }
}

function resultHost(result:HTMLElement):string|null {
  const cite = result.querySelector('cite')

  if (cite === null) {
    return linkHost(result)
  }

  return citedHost(cite)
}

export class GoogleLocalSite extends LocalSearchSite {
  name():string {
    return 'Google'
  }

  identifier():string {
    return 'google'
  }

  onLocalSite():boolean {
    if (window.top === null) {
      return false
    }

    const url = new URL(window.top.location.href)

    if (WEB_RESULTS_HOSTS.includes(url.hostname) === false || url.pathname !== '/search') {
      return false
    }

    if (url.searchParams.has('q') === false || url.searchParams.has('tbm') === true) {
      return false
    }

    const filter = url.searchParams.get('udm')

    return filter === null || filter === WEB_FILTER
  }

  preparePage() {

  }

  detectLocalWidgets(config:REXLocalSearchSiteConfiguration):Promise<void> {
    return new Promise((resolve) => {
      console.log('[rex-local-search:google] Detecting local search widgets...')

      const packSelector = config.selectors?.pack ?? DEFAULT_PACK_SELECTOR
      const packRowsSelector = config.selectors?.pack_rows ?? DEFAULT_PACK_ROWS_SELECTOR
      const resultsSelector = config.selectors?.results ?? DEFAULT_RESULTS_SELECTOR
      const locationLineSelector = config.selectors?.location_line ?? DEFAULT_LOCATION_LINE_SELECTOR

      // 0. Find rex-navigation

      let foundNavigation:boolean = false

      for (const element of document.querySelectorAll('div[role="navigation"]')) {
        if (foundNavigation === false) {
          element.parentElement?.classList.add('rex-local-search-navigation')
          element.parentElement?.setAttribute('title', 'rex-local-search-navigation')
          foundNavigation = true
        }
      }

      let widgetsFound:number = 0

      // 1. Find rex-local-search-widget

      for (const element of document.querySelectorAll(packSelector)) {
        let hveidCount = 2

        let containerElement:HTMLElement|null = (element as HTMLElement)

        while (hveidCount > 0 && containerElement !== null && containerElement.tagName.toLowerCase() !== 'body') {
          if (containerElement.getAttribute('data-hveid') !== null) {
            hveidCount -= 1
          }

          if (hveidCount === 0) {
            break
          } else {
            containerElement = containerElement.parentElement
          }
        }
      
        if (containerElement !== null && containerElement.tagName.toLowerCase() !== 'body') {
          console.log('[rex-local-search:google] Found Local Search element.')
          containerElement.classList.add('rex-local-search-widget')
          widgetsFound += 1
        }
      }

      if (widgetsFound === 0) {
        for (const element of document.getElementsByTagName('h2')) {
          if (['Local Search', 'Local Results'].includes(element.textContent)) {
            console.log('[rex-local-search:google] Found Local Search element.')

            let containerElement:HTMLElement|null = (element as HTMLElement)

            while (containerElement !== null && containerElement.tagName.toLowerCase() !== 'body') {
              if (containerElement.matches(resultsSelector)) {
                  containerElement.classList.add('rex-local-search-widget')
                  widgetsFound += 1

                  break
              }

              containerElement = containerElement.parentElement
            }
          }
        }
      }

      if (widgetsFound > 0) {
        this.detectFilterChips()
        this.detectLocationLine(locationLineSelector)
      }

      for (const widgetElement of document.querySelectorAll('.rex-local-search-widget')) {
        // 2. Find local-search-widget-map

        console.log('[rex-local-search:google] Detecting local search widget map...')

        for (const element of widgetElement.getElementsByTagName('h3')) {
          if (['Map'].includes(element.textContent.trim())) {
            console.log('[rex-local-search:google] Found Local Search Map element.')

            element.parentElement?.classList.add('rex-local-search-widget-map')
          }
        }

        // 3. Find rex-local-search-widget-row 

        console.log('[rex-local-search:google] Detecting local search widget rows...')

        for (const rowElement of widgetElement.querySelectorAll(packRowsSelector)) {
          rowElement.classList.add('rex-local-search-widget-row')
        }
      }

      for (const resultRowElement of document.querySelectorAll(resultsSelector)) {
        if (resultRowElement.classList.contains('rex-local-search-widget') === false) {
          resultRowElement.classList.add('rex-local-search-result')
        }
      }

      resolve()
    })
  }

  detectFilterChips() {
    const chip = document.querySelector('[role="listitem"] > a[aria-label^="Add "], [role="listitem"] > a[aria-label^="Remove "]')

    chip?.closest('[role="list"]')?.classList.add('rex-local-search-filters')
  }

  detectLocationLine(selector:string) {
    for (const element of document.querySelectorAll(selector)) {
      element.classList.add('rex-local-search-location-line')
    }
  }

  collapseElement(element:HTMLElement, manipulation:REXLocalSearchSiteManipulationConfiguration) {
    console.log('[rex-local-search:google] collapseElement')

    const matches = document.querySelectorAll('.rex-local-search-result:has(h3):has([data-sncf="1"])')

    console.log(`[rex-local-search:google] ${matches.length}`)

    if (matches.length > 0) {
      const firstParent = (matches[0] as HTMLElement).parentElement

      if (firstParent !== null) {
        console.log(`[rex-local-search:google] have first parent`)
        const clonedElement:HTMLElement = firstParent.cloneNode(true) as HTMLElement

        clonedElement.classList.add('rex-local-search-collapsed')

        const h3s = clonedElement.querySelectorAll('h3')
        const title = this.fillTemplate(manipulation.title ?? DEFAULT_TITLE, element)

        for (const h3 of h3s) {
          console.log(`[rex-local-search:google] Found title`)

          h3.innerText = title
        }

        const descs = clonedElement.querySelectorAll('[data-sncf="1"]')
        const description = this.fillTemplate(manipulation.descriptions ?? DEFAULT_DESCRIPTION, element)

        for (const desc of descs) {
          (desc as HTMLElement).innerText = description

          console.log(`[rex-local-search:google] Found description`)
        }

        const noTrans = clonedElement.querySelectorAll('.notranslate')

        for (const cite of clonedElement.querySelectorAll('cite')) {
          console.log(`[rex-local-search:google] Found breadcrumb`)

          this.replaceBreadcrumb(cite)
        }

        if (noTrans.length > 0) {
          const pageImgs = clonedElement.querySelectorAll('img[data-csiid]')

          for (const pageImg of pageImgs) { // TODO: Replace with generic site icon
            console.log(`[rex-local-search:google] Found page icon`)

            const imgElement = pageImg as HTMLElement

            imgElement.style.backgroundColor = '#808080'

            imgElement.removeAttribute('data-csiid')
          }
        }

        const svgs = clonedElement.querySelectorAll('svg')

        for (const svg of svgs) { // Hide any embedded SVG buttons...
          console.log(`[rex-local-search:google] Found button to hide`)
          svg.style.display = 'none'
        }

        const pageImgs = clonedElement.querySelectorAll('img[data-csiid]')

        for (const pageImg of pageImgs) {
          (pageImg as HTMLElement).style.display = 'none'

          console.log(`[rex-local-search:google] Found page thumbnail`)
        }

        this.replaceImages(firstParent, clonedElement, element, manipulation)
        this.replaceSiteName(clonedElement)

        let collapseUrl:string = ''


        for (const aHref of document.querySelectorAll('.rex-local-search-widget a')) {
          const href = aHref.getAttribute('href')

          if (collapseUrl === '' && href?.startsWith('/search?')) {
            collapseUrl = href
          }
        }

        for (const aHref of clonedElement.querySelectorAll('a')) {
          aHref.setAttribute('href', collapseUrl)
        }

        const resultList = firstParent.parentElement

        if (resultList !== null && resultList.contains(element) === false) {
          resultList.prepend(clonedElement)
        } else {
          element.before(clonedElement)
        }
      }
    }

    const container = element.parentElement

    element.remove()

    if (container !== null) {
      this.removeEmptyContainers(container)
    }
  }

  removeEmptyContainers(container:HTMLElement) {
    let emptyContainer:HTMLElement|null = null
    let candidate:HTMLElement|null = container

    while (candidate !== null && candidate !== document.body && this.showsMoreThanLocationLine(candidate) === false) {
      emptyContainer = candidate
      candidate = candidate.parentElement
    }

    emptyContainer?.remove()
  }

  showsMoreThanLocationLine(element:HTMLElement):boolean {
    for (const media of element.querySelectorAll('img, svg, video, canvas, iframe')) {
      if (this.isShownOutsideLocationLine(media)) {
        return true
      }
    }

    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)

    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement

      if (parent !== null && (node.nodeValue ?? '').trim() !== '' && this.isShownOutsideLocationLine(parent)) {
        return true
      }
    }

    return false
  }

  isShownOutsideLocationLine(element:Element):boolean {
    if (element.closest('.rex-local-search-location-line') !== null) {
      return false
    }

    return element.getClientRects().length > 0
  }

  findTargetResult(targetWebsites:string[]):HTMLElement|null {
    for (const result of document.querySelectorAll<HTMLElement>('.rex-local-search-result')) {
      if (result.closest('.rex-local-search-collapsed') !== null) {
        continue
      }

      if (result.closest('.rex-local-search-widget') !== null) {
        continue
      }

      const host = resultHost(result)

      if (host !== null && hostMatches(host, targetWebsites) === true) {
        return result
      }
    }

    return null
  }

  fillTemplate(template:string, localPack:HTMLElement):string {
    return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, token:string) => this.templateValue(token, localPack))
  }

  templateValue(token:string, localPack:HTMLElement):string {
    const [name, argument] = token.split(':')

    if (name === 'query') {
      return new URL(window.location.href).searchParams.get('q') ?? ''
    }

    if (name === 'placelist') {
      const limit = parseInt(argument, 10)

      return this.describePlaces(localPack, Number.isNaN(limit) ? undefined : limit)
    }

    return ''
  }

  resolveImage(sources:string, localPack:HTMLElement):string|null {
    for (const source of sources.split('|').map((part) => part.trim())) {
      const image = this.imageFromSource(source, localPack)

      if (image !== null) {
        return image
      }
    }

    return null
  }

  imageFromSource(source:string, localPack:HTMLElement):string|null {
    if (source.startsWith('extension:')) {
      return BUILT_IN_IMAGES[source.slice('extension:'.length)] ?? null
    }

    if (source === 'pack:map') {
      return localPack.querySelector<HTMLImageElement>('.rex-local-search-widget-map img')?.src || null
    }

    const placePreview = source.match(PLACE_PREVIEW_PATTERN)

    if (placePreview !== null) {
      return this.organicRows(localPack)[parseInt(placePreview[1], 10)]?.querySelector('img')?.src || null
    }

    if (IMAGE_URL_PATTERN.test(source)) {
      return source
    }

    return null
  }

  replaceImages(original:HTMLElement, copy:HTMLElement, localPack:HTMLElement, manipulation:REXLocalSearchSiteManipulationConfiguration) {
    const icon = this.resolveImage(manipulation.icon ?? DEFAULT_ICON, localPack) ?? this.resolveImage(DEFAULT_ICON, localPack)
    const preview = this.resolveImage(manipulation.preview ?? DEFAULT_PREVIEW, localPack) ?? this.resolveImage(DEFAULT_PREVIEW, localPack)
    const copiedImages = copy.querySelectorAll('img')
    let previewShown = false

    original.querySelectorAll('img').forEach((originalImage, index) => {
      const copiedImage = copiedImages[index]
      const isIcon = originalImage.getBoundingClientRect().width < PREVIEW_MIN_WIDTH
      const source = isIcon ? icon : preview

      copiedImage.removeAttribute('srcset')

      if (source === null) {
        copiedImage.style.display = 'none'

        return
      }

      copiedImage.src = source
      copiedImage.style.display = ''

      if (isIcon === false) {
        copiedImage.style.objectFit = 'cover'
        previewShown = true
      }
    })

    if (previewShown === false && preview !== null) {
      this.addPreview(copy, preview)
    }
  }

  addPreview(copy:HTMLElement, source:string) {
    const preview = document.createElement('img')

    preview.src = source
    preview.alt = ''
    preview.style.cssText = `position: absolute; top: 0; right: 0; width: ${PREVIEW_SIZE}px; height: ${PREVIEW_SIZE}px; object-fit: cover; border-radius: 8px;`

    copy.style.position = 'relative'
    copy.style.paddingRight = `${PREVIEW_SIZE + 16}px`
    copy.style.minHeight = `${PREVIEW_SIZE}px`

    copy.append(preview)
  }

  replaceSiteName(copy:HTMLElement) {
    for (const cite of copy.querySelectorAll('cite')) {
      let citeBlock:Element|null = cite

      while (citeBlock !== null && citeBlock !== copy && citeBlock.previousElementSibling === null) {
        citeBlock = citeBlock.parentElement
      }

      let siteName = citeBlock?.previousElementSibling ?? null

      while (siteName?.firstElementChild) {
        siteName = siteName.firstElementChild
      }

      if (siteName !== null && copy.contains(siteName)) {
        siteName.textContent = SITE_NAME
      }
    }
  }

  replaceBreadcrumb(cite:HTMLElement) {
    const path = cite.querySelector('span') ?? document.createElement('span')

    path.textContent = BREADCRUMB_PATH

    cite.replaceChildren(BREADCRUMB_URL, path)
  }

  describePlaces(localPack:HTMLElement, limit?:number):string {
    return this.organicRows(localPack)
      .map((row) => this.parsePlace(row))
      .filter((place):place is LocalPlace => place !== null)
      .slice(0, limit)
      .map((place, index) => this.formatPlace(place, index + 1))
      .join(' · ')
  }

  organicRows(localPack:HTMLElement):HTMLElement[] {
    return [...localPack.querySelectorAll<HTMLElement>('.rex-local-search-widget-row')]
      .filter((row) => this.rowLines(row).includes('Sponsored') === false)
  }

  rowLines(row:HTMLElement):string[] {
    return row.innerText.split('\n').map((line) => line.trim()).filter((line) => line !== '')
  }

  parsePlace(row:HTMLElement):LocalPlace|null {
    const lines = this.rowLines(row)
    const name = row.querySelector('[role="heading"]')?.textContent?.trim() ?? lines[0]

    if (name === undefined || name === '') {
      return null
    }

    const place:LocalPlace = { name }
    const ratingIndex = lines.findIndex((line) => RATING_PATTERN.test(line))
    const rating = ratingIndex === -1 ? null : lines[ratingIndex].match(RATING_PATTERN)

    if (rating !== null) {
      place.rating = rating[1]
      place.reviews = rating[2]

      const details = (lines[ratingIndex + 1] ?? '').startsWith('"') ? [] : (lines[ratingIndex + 1] ?? '').split('·').map((detail) => detail.trim()).filter((detail) => detail !== '' && YEARS_IN_BUSINESS_PATTERN.test(detail) === false)

      place.distance = details.find((detail) => DISTANCE_PATTERN.test(detail))

      const address = details.filter((detail) => DISTANCE_PATTERN.test(detail) === false).join(', ')

      if (address !== '') {
        place.address = address
      }
    }

    return place
  }

  formatPlace(place:LocalPlace, position:number):string {
    const parts = [`${position}. ${place.name}.`]

    if (place.rating !== undefined) {
      parts.push(`${place.rating} (${place.reviews} reviews).`)
    }

    if (place.distance !== undefined) {
      parts.push(`${place.distance}.`)
    }

    if (place.address !== undefined) {
      parts.push(place.address)
    }

    return parts.join(' ')
  }
}
