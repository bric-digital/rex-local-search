import { LocalSearchSite, REXLocalSearchCollapseAction, REXLocalSearchSiteConfiguration, REXLocalSearchSiteManipulationConfiguration, TextRun, TreatedResult, isListOfStrings } from '../types.mjs'
import { renderTemplate, runsText, TemplateValueSource } from '../templates.mjs'
import { writeTreatedResult } from './google-treated-result.mjs'
import { AD_MARKERS, PANEL_NAME, PLACE_ID, googleActionDefaults } from './google-action-defaults.mjs'

const DEFAULT_PACK_SELECTOR = 'div[aria-label*=" Location results for "]'

const DEFAULT_PACK_ROWS_SELECTOR = '[data-record-click-time]'

const DEFAULT_RESULTS_SELECTOR = '[data-rpos]'

const DEFAULT_NAVIGATION_SELECTOR = 'div[role="navigation"]'

const DEFAULT_FILTER_CHIPS_SELECTOR = '[role="listitem"] > a[aria-label^="Add "], [role="listitem"] > a[aria-label^="Remove "]'

const DEFAULT_PLACE_ID_ATTRIBUTE = 'data-fid'

const DEFAULT_LOCATION_LINE_SELECTOR = '[data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role="contentinfo"], [role="contentinfo"] *)'

const DEFAULT_WEB_RESULTS_HOSTS = ['www.google.com', 'google.com']

const DEFAULT_WEB_RESULTS_PATH = '/search'

const DEFAULT_EXCLUDED_PARAMETERS = ['tbm']

const DEFAULT_FILTER_PARAMETER = 'udm'

const DEFAULT_FILTER_VALUES = ['14']

const QUERY_PARAMETER = 'q'

interface WebResultsCheck {
  hosts: string[]
  path: string
  excludedParameters: string[]
  filterParameter: string
  filterValues: string[]
}

function webResultsCheck(config:REXLocalSearchSiteConfiguration|undefined):WebResultsCheck {
  const webResults = config?.web_results

  const hosts = isListOfStrings(webResults?.hosts) ? webResults.hosts : DEFAULT_WEB_RESULTS_HOSTS

  return {
    hosts: hosts.map((host) => host.toLowerCase()),
    path: typeof webResults?.path === 'string' ? webResults.path : DEFAULT_WEB_RESULTS_PATH,
    excludedParameters: isListOfStrings(webResults?.excluded_parameters) ? webResults.excluded_parameters : DEFAULT_EXCLUDED_PARAMETERS,
    filterParameter: typeof webResults?.filter_parameter === 'string' ? webResults.filter_parameter : DEFAULT_FILTER_PARAMETER,
    filterValues: isListOfStrings(webResults?.filter_values) ? webResults.filter_values : DEFAULT_FILTER_VALUES
  }
}

const DEFAULT_TITLE = 'Local results for {{query}}'

const DEFAULT_BREADCRUMB = 'Places'

const DEFAULT_KIND = 'local_pack'

const RATING_PATTERN = /^(\d(?:\.\d)?)\s*\(([^)]+)\)/

const DISTANCE_PATTERN = /^\d+(?:\.\d+)?\s*(?:mi|km|ft|m)$/

const YEARS_IN_BUSINESS_PATTERN = /years in business/i

const PHONE_PATTERN = /^\+?[\d\s().-]{7,}$/

interface LocalPlace {
  name:string
  rating?:string
  reviews?:string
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

const FIRST_IMAGE = 'first'

const COPIED_FIELD = 'rating'

const HEADING_FIELD = 'heading'

const HEADING_LABEL_PATTERN = /^\S+[\s|:·-]*/

const ZIP_CODE_PATTERN = /\b\d{5}(?:-\d{4})?\b/g

// The hidden dialog of Google's ad menu for a sponsored place has a heading of its own, and sits inside the place's heading or just before it. Only the dialog: a whole place row is often inside a button.
const AD_DIALOG_SELECTOR = 'g-dialog, [role="dialog"]'

function inAdDialog(element:Element, row:HTMLElement):boolean {
  const dialog = element.closest(AD_DIALOG_SELECTOR)

  return dialog !== null && row.contains(dialog)
}

// The name of the place a pack row lists: its first heading outside an ad dialog, without the text of an ad dialog inside it.
function placeName(row:HTMLElement):string|null {
  const heading = [...row.querySelectorAll('[role="heading"]')].find((candidate) => inAdDialog(candidate, row) === false)

  if (heading === undefined) {
    return null
  }

  const name = heading.cloneNode(true) as HTMLElement

  name.querySelectorAll(AD_DIALOG_SELECTOR).forEach((dialog) => dialog.remove())

  return name.textContent?.trim() ?? ''
}

// "60304, Oak Park, IL" and "Oak Park, IL 60304" both become "Oak Park, IL".
function withoutZipCodes(location:string):string {
  return location.split(',')
    .map((part) => part.replace(ZIP_CODE_PATTERN, '').trim())
    .filter((part) => part !== '')
    .join(', ')
}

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

    const check = webResultsCheck(this.config)
    const url = new URL(window.top.location.href)

    if (check.hosts.includes(url.hostname.toLowerCase()) === false || url.pathname !== check.path) {
      return false
    }

    if (url.searchParams.has(QUERY_PARAMETER) === false) {
      return false
    }

    if (check.excludedParameters.some((parameter) => url.searchParams.has(parameter))) {
      return false
    }

    const filter = url.searchParams.get(check.filterParameter)

    return filter === null || check.filterValues.includes(filter)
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
      const navigationSelector = config.selectors?.navigation ?? DEFAULT_NAVIGATION_SELECTOR
      const filterChipsSelector = config.selectors?.filter_chips ?? DEFAULT_FILTER_CHIPS_SELECTOR
      const packContainerSelector = config.selectors?.pack_container

      // 0. Find rex-navigation

      let foundNavigation:boolean = false

      for (const element of document.querySelectorAll(navigationSelector)) {
        if (foundNavigation === false) {
          element.parentElement?.classList.add('rex-local-search-navigation')
          foundNavigation = true
        }
      }

      let widgetsFound:number = 0

      // 1. Find rex-local-search-widget

      for (const element of document.querySelectorAll(packSelector)) {
        let hveidCount = 2

        let containerElement:HTMLElement|null = (element as HTMLElement)

        if (packContainerSelector !== undefined) {
          hveidCount = 0

          containerElement = this.configuredPackContainer(containerElement, packContainerSelector)
        }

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
        this.detectFilterChips(filterChipsSelector)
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

  configuredPackContainer(pack:HTMLElement, selector:string):HTMLElement|null {
    const container = pack.closest<HTMLElement>(selector)

    if (container === document.documentElement || container === document.body) {
      return null
    }

    return container
  }

  detectFilterChips(selector:string) {
    const chip = document.querySelector(selector)

    chip?.closest('[role="list"]')?.classList.add('rex-local-search-filters')
  }

  detectLocationLine(selector:string) {
    for (const element of document.querySelectorAll(selector)) {
      element.classList.add('rex-local-search-location-line')
    }
  }

  collapseElement(element:HTMLElement, manipulation:REXLocalSearchSiteManipulationConfiguration):boolean {
    console.log('[rex-local-search:google] collapseElement')

    const valueOf = (name:string, argument:string|undefined) => this.templateValue(name, argument, element)
    const title = renderTemplate(manipulation.title ?? DEFAULT_TITLE, valueOf)
    const snippet = renderTemplate(manipulation.descriptions ?? DEFAULT_DESCRIPTION, valueOf)

    const card = writeTreatedResult({
      kind: this.packKind(element),
      title: runsText(title),
      snippet: [snippet],
      breadcrumbPath: manipulation.breadcrumb ?? DEFAULT_BREADCRUMB,
      link: this.moreLink(element),
      image: this.resolveImage(manipulation.preview ?? DEFAULT_PREVIEW, element) ?? this.resolveImage(DEFAULT_PREVIEW, element),
      icon: this.resolveImage(manipulation.icon ?? DEFAULT_ICON, element) ?? this.resolveImage(DEFAULT_ICON, element),
      parts: [],
      placement: 'in_place',
      containsAds: this.holdsAd([element])
    }, element, 'in_place', this.config)

    return card !== null
  }

  treatedResultFor(element:HTMLElement, action:REXLocalSearchCollapseAction):TreatedResult|null {
    const parameters = this.actionParameters(action)
    const parts = this.panelParts(element, parameters.parts ?? [])
    const scopes = [element, ...parts]

    const valueOf = (name:string, argument:string|undefined) => this.actionTemplateValue(name, argument, element, scopes, parameters)
    const snippet = (parameters.snippet ?? []).map((line) => renderTemplate(line, valueOf))

    return {
      kind: parameters.kind,
      title: this.actionTitle(parameters, valueOf),
      snippet: snippet,
      breadcrumbPath: parameters.breadcrumb ?? '',
      link: this.actionLink(scopes, parameters.link) || this.placeLink(element),
      image: this.actionImage(element, scopes, parameters.image),
      icon: this.actionImage(element, scopes, parameters.icon),
      parts: parts,
      placement: parameters.placement ?? 'in_place',
      containsAds: this.holdsAd(scopes)
    }
  }

  actionTitle(parameters:REXLocalSearchCollapseAction, valueOf:TemplateValueSource):string {
    const title = runsText(renderTemplate(parameters.title ?? '', valueOf))

    if (title.trim() !== '') {
      return title
    }

    return runsText(renderTemplate(googleActionDefaults(parameters.kind).title ?? '', valueOf))
  }

  actionParameters(action:REXLocalSearchCollapseAction):REXLocalSearchCollapseAction {
    const defaults = googleActionDefaults(action.kind)

    return {
      ...defaults,
      ...action,
      fields: {
        ...defaults.fields,
        ...action.fields
      }
    }
  }

  panelParts(element:HTMLElement, partSelectors:string[]):HTMLElement[] {
    const parts:HTMLElement[] = []

    for (const selector of partSelectors) {
      for (const part of document.querySelectorAll<HTMLElement>(selector)) {
        const overlaps = [element, ...parts].some((taken) => taken.contains(part) || part.contains(taken))

        if (overlaps === false) {
          parts.push(part)
        }
      }
    }

    return parts
  }

  holdsAd(scopes:HTMLElement[]):boolean {
    const adMarkers = this.config?.selectors?.ad_markers ?? AD_MARKERS

    return scopes.some((scope) => scope.matches(adMarkers) || scope.querySelector(adMarkers) !== null)
  }

  firstMatch(scopes:HTMLElement[], selector:string):HTMLElement|null {
    for (const scope of scopes) {
      const match = scope.querySelector<HTMLElement>(selector)

      if (match !== null) {
        return match
      }
    }

    return null
  }

  firstImage(scopes:HTMLElement[]):string|null {
    for (const scope of scopes) {
      const image = scope.querySelector('img')

      if (image !== null) {
        return image.src || null
      }
    }

    return null
  }

  copiedElements(scopes:HTMLElement[], selector:string):TextRun[] {
    for (const scope of scopes) {
      const matches = [...scope.querySelectorAll(selector)]

      if (matches.length > 0) {
        return matches.map((match) => {
          return { text: match.textContent ?? '', bold: false, node: match.cloneNode(true) }
        })
      }
    }

    return []
  }

  actionTemplateValue(name:string, argument:string|undefined, element:HTMLElement, scopes:HTMLElement[], parameters:REXLocalSearchCollapseAction):TextRun[] {
    if (name === 'placelist' && parameters.items !== undefined) {
      const limit = parseInt(argument ?? '', 10)
      const rows = [...element.querySelectorAll<HTMLElement>(parameters.items)]

      return this.describeRows(rows, Number.isNaN(limit) ? undefined : limit)
    }

    const fieldSelector = parameters.fields?.[name]

    if (fieldSelector !== undefined && name === COPIED_FIELD) {
      return this.copiedElements(scopes, fieldSelector)
    }

    if (fieldSelector !== undefined) {
      const text = this.firstMatch(scopes, fieldSelector)?.textContent?.trim() ?? ''

      if (name === HEADING_FIELD) {
        return [{ text: this.textAfterLabel(text), bold: false }]
      }

      return [{ text: text, bold: false }]
    }

    return this.templateValue(name, argument, element)
  }

  textAfterLabel(heading:string):string {
    const separatorIndex = heading.lastIndexOf('|')
    const location = separatorIndex === -1 ? heading.replace(HEADING_LABEL_PATTERN, '') : heading.slice(separatorIndex + 1)

    return withoutZipCodes(location)
  }

  actionLink(scopes:HTMLElement[], linkSelector:string|undefined):string {
    if (linkSelector === undefined) {
      return ''
    }

    return this.firstMatch(scopes, linkSelector)?.getAttribute('href') ?? ''
  }

  placeLink(panel:HTMLElement):string {
    const selectors = this.config?.selectors
    const placeIdAttribute = selectors?.place_id_attribute ?? DEFAULT_PLACE_ID_ATTRIBUTE

    const name = panel.querySelector(selectors?.panel_name ?? PANEL_NAME)?.textContent?.trim() ?? ''
    const placeId = panel.querySelector(selectors?.place_id ?? PLACE_ID)?.getAttribute(placeIdAttribute) ?? ''

    if (name === '' || placeId === '') {
      return ''
    }

    return `/maps/place/${encodeURIComponent(name)}/data=!4m2!3m1!1s${placeId}`
  }

  actionImage(element:HTMLElement, scopes:HTMLElement[], source:string|undefined):string|null {
    if (source === undefined) {
      return null
    }

    if (source === FIRST_IMAGE) {
      return this.firstImage(scopes)
    }

    return this.resolveImage(source, element)
  }

  packKind(pack:HTMLElement):string {
    const packSelector = this.config?.selectors?.pack ?? DEFAULT_PACK_SELECTOR
    const labelled = pack.matches(packSelector) ? pack : pack.querySelector(packSelector)
    const label = labelled?.getAttribute('aria-label') ?? ''
    const separatorIndex = label.indexOf(':')

    if (separatorIndex === -1) {
      return DEFAULT_KIND
    }

    const kind = label.slice(0, separatorIndex).trim().toLowerCase()

    if (kind === '') {
      return DEFAULT_KIND
    }

    return kind
  }

  moreLink(pack:HTMLElement):string {
    const placeNames = this.placeRows(pack).map((row) => placeName(row) ?? '')

    for (const link of pack.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') ?? ''
      const text = (link.textContent ?? '').trim()

      if (this.hasFilterParameter(href) && placeNames.includes(text) === false) {
        return href
      }
    }

    for (const link of pack.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') ?? ''

      if (href.startsWith('/search?')) {
        return href
      }
    }

    return ''
  }

  hasFilterParameter(href:string):boolean {
    try {
      return new URL(href, window.location.href).searchParams.has('udm')
    } catch {
      return false
    }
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

  templateValue(name:string, argument:string|undefined, localPack:HTMLElement):TextRun[] {
    if (name === 'query') {
      const query = new URL(window.location.href).searchParams.get('q') ?? ''

      if (argument === 'upper') {
        return [{ text: query.toUpperCase(), bold: false }]
      }

      return [{ text: query, bold: false }]
    }

    if (name === 'placelist') {
      const limit = parseInt(argument ?? '', 10)

      return this.describePlaces(localPack, Number.isNaN(limit) ? undefined : limit)
    }

    return []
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

  describePlaces(localPack:HTMLElement, limit?:number):TextRun[] {
    return this.describeRows(this.placeRows(localPack), limit)
  }

  describeRows(rows:HTMLElement[], limit?:number):TextRun[] {
    const places = rows
      .map((row) => this.parsePlace(row))
      .filter((place):place is LocalPlace => place !== null)
      .slice(0, limit)

    const runs:TextRun[] = []

    places.forEach((place, index) => {
      if (index > 0) {
        runs.push({ text: ' · ', bold: false })
      }

      runs.push(...this.formatPlace(place, index + 1))
    })

    return runs
  }

  placeRows(localPack:HTMLElement):HTMLElement[] {
    return [...localPack.querySelectorAll<HTMLElement>('.rex-local-search-widget-row')]
  }

  organicRows(localPack:HTMLElement):HTMLElement[] {
    return this.placeRows(localPack)
      .filter((row) => this.rowLines(row).includes('Sponsored') === false)
  }

  rowLines(row:HTMLElement):string[] {
    return row.innerText.split('\n').map((line) => line.trim()).filter((line) => line !== '')
  }

  parsePlace(row:HTMLElement):LocalPlace|null {
    const lines = this.rowLines(row)
    const name = placeName(row) ?? lines[0]

    if (name === undefined || name === '') {
      return null
    }

    const place:LocalPlace = { name }
    const ratingIndex = lines.findIndex((line) => RATING_PATTERN.test(line))
    const rating = ratingIndex === -1 ? null : lines[ratingIndex].match(RATING_PATTERN)

    if (rating !== null) {
      place.rating = rating[1]
      place.reviews = rating[2]
    }

    const detailIndex = rating !== null ? ratingIndex : lines.indexOf(name)
    const address = detailIndex === -1 ? '' : this.addressFromDetails(lines[detailIndex + 1] ?? '')

    if (address !== '') {
      place.address = address
    }

    return place
  }

  addressFromDetails(detailLine:string):string {
    if (detailLine.startsWith('"')) {
      return ''
    }

    return detailLine.split('·')
      .map((detail) => detail.trim())
      .filter((detail) => detail !== '')
      .filter((detail) => YEARS_IN_BUSINESS_PATTERN.test(detail) === false)
      .filter((detail) => DISTANCE_PATTERN.test(detail) === false)
      .filter((detail) => PHONE_PATTERN.test(detail) === false)
      .join(', ')
  }

  formatPlace(place:LocalPlace, position:number):TextRun[] {
    let details = '.'

    if (place.rating !== undefined) {
      details += ` ${place.rating} (${place.reviews} reviews).`
    }

    if (place.address !== undefined) {
      details += ` ${place.address}`
    }

    return [
      { text: `${position}. `, bold: false },
      { text: place.name, bold: position === 1 },
      { text: details, bold: false }
    ]
  }
}
