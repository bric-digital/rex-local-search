import {
  DateString,
  REXGetIdentifierMessage,
  REXGetIdentifierMessageResponse,
  REXMessageResponse,
  REXPersistentEventMessage,
  REXWaitForConfigurationMessage,
  REXWaitForConfigurationMessageResponse
} from '@bric/rex-core/types'
import { REXClientModule, registerREXModule } from '@bric/rex-core/browser'

import {
  REXLocalSearchApplied,
  REXLocalSearchUntreatedReason,
  REXLocalSearchConfiguration,
  REXLocalSearchSiteConfiguration,
  REXLocalSearchSiteSelectorConfiguration,
  REXLocalSearchVariantConfiguration,
  LocalSearchSite,
  FoundElement
} from './types.mjs'
import { GoogleLocalSite } from './sites/google.mjs'
import { DEFAULT_WAIT_MS, findElements, handleFound, isValidSelector } from './actions.mjs'
import { RevealState, readRevealState, revealDateMs, whenRevealed } from './reveal-state.mjs'
import { assignVariant, validVariants } from './variant-assignment.mjs'
import { onCacheRestore, waitForPageViewId } from './page-view.mjs'

const PAGE_VIEW_WAIT_MS = 2000

const VARIANT_RECORD = 'local-search-variant'

const REVEAL_RECORD = 'local-search-reveal'

const ATTRIBUTE_NAME_KEY = 'place_id_attribute'

function invalidSelectorNames(selectors:REXLocalSearchSiteSelectorConfiguration|undefined):string[] {
  const names:string[] = []

  for (const [name, selector] of Object.entries(selectors ?? {})) {
    if (name === ATTRIBUTE_NAME_KEY) {
      continue
    }

    if (typeof selector !== 'string' || isValidSelector(selector) === false) {
      names.push(name)
    }
  }

  return names.sort()
}

function withoutSelectors(selectors:REXLocalSearchSiteSelectorConfiguration, names:string[]):REXLocalSearchSiteSelectorConfiguration {
  const kept:{[name:string]: string} = {}

  for (const [name, selector] of Object.entries(selectors)) {
    if (names.includes(name) === false) {
      kept[name] = selector
    }
  }

  return kept
}

export function normalizeQuery(query:string):string {
  return query.toLowerCase().trim().replace(/\s+/g, ' ')
}

type RecordPayload = {[key:string]: string|number|boolean|string[]|null}

interface KindedElement {
  element: HTMLElement
  kind: string
}

function comparePageOrder(first:KindedElement, second:KindedElement):number {
  if (first.element === second.element) {
    return 0
  }

  if ((first.element.compareDocumentPosition(second.element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
    return -1
  }

  return 1
}

function foundKinds(site:LocalSearchSite, found:FoundElement[]):string[] {
  const kinded:KindedElement[] = []

  for (const { element, action } of found) {
    if (kinded.some((entry) => entry.element === element) === false) {
      kinded.push({ element: element, kind: action.kind })
    }
  }

  for (const pack of document.querySelectorAll<HTMLElement>('.rex-local-search-widget')) {
    if (kinded.some((entry) => entry.element === pack) === false) {
      kinded.push({ element: pack, kind: site.packKind(pack) })
    }
  }

  kinded.sort(comparePageOrder)

  return kinded.map((entry) => entry.kind)
}

function whenPageParsed():Promise<number> {
  if (document.readyState !== 'loading') {
    return Promise.resolve(Date.now())
  }

  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(Date.now()), { once: true })
  })
}

class LocalSearchModule extends REXClientModule {
  configuration?:REXLocalSearchConfiguration
  configurationArrivedMs:number = 0
  pageParsed:Promise<number> = Promise.resolve(0)
  debug:boolean = false
  pageChanged:boolean = false
  invalidSelectors:string[] = []

  sites:LocalSearchSite[] = []

  constructor() {
    super()

    this.sites.push(new GoogleLocalSite())
  }

  toString():string {
    return 'LocalSearchModule'
  }

  setup() {
    this.pageParsed = whenPageParsed()

    for (const site of this.sites) {
      site.preparePage()
    }

    const waitMessage:REXWaitForConfigurationMessage = {
      messageType: 'waitForConfiguration',
      timeoutMs: 10000
    }

    chrome.runtime.sendMessage(waitMessage).then((responses:REXMessageResponse[]) => {
      const response = responses.find((entry) => entry.messageType === 'waitForConfiguration')

      if (response === undefined || response.outcome !== 'success') {
        this.markDone()

        return
      }

      const configuration = (response as REXWaitForConfigurationMessageResponse).configuration

      this.configurationArrivedMs = Date.now()
      this.configuration = ((configuration as any)['local_search'] as REXLocalSearchConfiguration) // eslint-disable-line @typescript-eslint/no-explicit-any

      if (this.debug) {
        console.log(`[rex-local-search] Got config...`)
        console.log(this.configuration)
      }

      if (this.configuration !== undefined && this.configuration.enabled === true) {
        const defaultConfig = this.configuration.sites['default']

        for (const site of this.sites) {
          const config:REXLocalSearchSiteConfiguration = {
            id: 'default'
          }
 
          if (defaultConfig !== undefined) {
            Object.assign(config, defaultConfig)
          }

          const siteConfig = this.configuration.sites[site.identifier()]

          if (siteConfig !== undefined) {
            Object.assign(config, siteConfig)
          }

          this.useDefaultsForInvalidSelectors(config)

          site.setup(config)

          this.recordRevealOn(site)

          this.processSite(site, config)
            .catch((error) => {
              console.error('[rex-local-search] Could not process the page.', error)

              this.markDone()
            })
       }
      } else {
        this.markDone()
      }
    }).catch((error) => {
      console.error('[rex-local-search] Could not get the configuration.', error)

      this.markDone()
    })


    // new MutationObserver((mutationList, observer) => { // eslint-disable-line @typescript-eslint/no-unused-vars
    //   // console.log(`[rex-local-search] Mutation: ${observer}`)
    //   // console.log(mutationList)
      
    //   if (this.refreshTimeout == 0) {
    //     this.refreshTimeout = window.setTimeout(() => {
    //       this.applyConfiguration()

    //       this.refreshTimeout = 0
    //     }, 250)
    //   }
    // }).observe(document, {subtree: true, childList: true})
  }

  useDefaultsForInvalidSelectors(config:REXLocalSearchSiteConfiguration) {
    const invalidNames = invalidSelectorNames(config.selectors)

    if (config.selectors === undefined || invalidNames.length === 0) {
      return
    }

    console.error(`[rex-local-search] These selectors are not valid, so their defaults are used: ${invalidNames.join(', ')}.`)

    config.selectors = withoutSelectors(config.selectors, invalidNames)

    this.invalidSelectors.push(...invalidNames)
  }

  processSite(site:LocalSearchSite, config:REXLocalSearchSiteConfiguration):Promise<void> {
    const assignment = config.variant_assignment

    if (assignment === undefined || assignment.enabled !== true || site.onLocalSite() === false) {
      return this.treatPageElements(site, config)
        .then(() => {
          this.markDone()
        })
    }

    if (validVariants(assignment.variants) === false && assignment.record_only === true) {
      console.error('[rex-local-search] variant_assignment.variants is not valid. Leaving the page unchanged.')

      const reveal = readRevealState()

      this.markDone()

      return this.recordUntreated('invalid_variants', reveal)
    }

    if (validVariants(assignment.variants) === false) {
      console.error('[rex-local-search] variant_assignment.variants is not valid. Using the site manipulations.')

      return this.treatPageElements(site, config)
        .then(() => {
          const reveal = readRevealState()

          this.markDone()

          return this.recordUntreated('invalid_variants', reveal)
        })
        .catch((error) => this.recordFailure(error))
    }

    const variants = assignment.variants as REXLocalSearchVariantConfiguration[]

    return this.fetchIdentifier().then((identifier) => {
      return this.chooseVariant(identifier, variants).then((variant) => {
        return this.findPageElements(site).then((found) => site.detectPack(config).then(() => found)).then((found) => {
          const kinds = foundKinds(site, found)

          if (assignment.record_only === true) {
            const reveal = readRevealState()

            handleFound(site, found, false)

            this.markDone()

            return this.recordVariant(identifier, kinds, variant, 'none', reveal)
          }

          const variantConfig:REXLocalSearchSiteConfiguration = Object.assign({}, config)

          if (variant !== undefined) {
            variantConfig.manipulations = variant.manipulations
          }

          const reveal = readRevealState()
          const applied = reveal.timed_out ? 'timed_out' : this.changePage(site, found, variantConfig, kinds.length > 0, variant)

          this.markDone()

          return this.recordVariant(identifier, kinds, variant, applied, reveal)
        })
      })
    })
      .catch((error) => this.recordFailure(error))
  }

  recordFailure(error:unknown):Promise<void> {
    console.error('[rex-local-search] Could not process the page.', error)

    const reveal = readRevealState()

    this.markDone()

    return this.recordUntreated('error', reveal)
  }

  remainingWaitMs(pageParsedMs:number):number {
    const waitMs = this.configuration?.wait_ms ?? DEFAULT_WAIT_MS

    const waitStartMs = Math.max(this.configurationArrivedMs, pageParsedMs)

    return waitStartMs + waitMs - Date.now()
  }

  treatPageElements(site:LocalSearchSite, config:REXLocalSearchSiteConfiguration):Promise<HTMLElement[]> {
    return this.findPageElements(site).then((found) => {
      return site.detectElements(config).then(() => {
        if (readRevealState().timed_out) {
          return []
        }

        this.pageChanged = true

        site.changeElements(config)

        return handleFound(site, found, true)
      })
    })
  }

  changePage(site:LocalSearchSite, found:FoundElement[], config:REXLocalSearchSiteConfiguration, packFound:boolean, variant:REXLocalSearchVariantConfiguration|undefined):REXLocalSearchApplied {
    this.pageChanged = true

    const packCollapses = site.changeElements(config)
    const collapsedElements = handleFound(site, found, true)

    const collapsesTried = packCollapses.length + found.length
    const collapsesWritten = packCollapses.filter((written) => written === true).length + collapsedElements.length

    if (collapsesTried > 0 && collapsesWritten === 0) {
      return 'not_collapsed'
    }

    return this.reorder(site, packFound, variant)
  }

  findPageElements(site:LocalSearchSite):Promise<FoundElement[]> {
    if (this.configuration === undefined || site.onLocalSite() === false) {
      return Promise.resolve([])
    }

    const rules = this.configuration.page_elements ?? []

    return this.pageParsed.then((pageParsedMs) => findElements(site, rules, this.remainingWaitMs(pageParsedMs)))
  }

  markDone() {
    document.documentElement.classList.add('rex-local-search-done')
  }

  fetchIdentifier():Promise<string> {
    const identifierMessage:REXGetIdentifierMessage = {
      messageType: 'getIdentifier'
    }

    return chrome.runtime.sendMessage(identifierMessage)
      .then((responses:REXMessageResponse[]) => {
        const response = responses.find((entry) => entry.messageType === 'getIdentifier')

        if (response === undefined || response.outcome !== 'success') {
          return ''
        }

        const identifier = (response as REXGetIdentifierMessageResponse).identifier

        if (identifier === undefined || identifier === null) {
          return ''
        }

        return identifier
      })
      .catch((error) => {
        console.error('[rex-local-search] Could not read the identifier:', error)

        return ''
      })
  }

  chooseVariant(identifier:string, variants:REXLocalSearchVariantConfiguration[]):Promise<REXLocalSearchVariantConfiguration|undefined> {
    if (identifier === '') {
      console.warn('[rex-local-search] No identifier, so no variant is assigned. Using the site manipulations.')

      return Promise.resolve(undefined)
    }

    const query = new URL(window.location.href).searchParams.get('q') ?? ''

    const key = identifier + '|' + normalizeQuery(query)

    return assignVariant(key, variants)
      .then((variantId) => {
        return variants.find((variant) => variant.id === variantId)
      })
      .catch((error) => {
        console.error('[rex-local-search] Could not assign a variant. Using the site manipulations.', error)

        return undefined
      })
  }

  reorder(site:LocalSearchSite, packFound:boolean, variant:REXLocalSearchVariantConfiguration|undefined):REXLocalSearchApplied {
    if (packFound === false || variant === undefined || variant.reorder === undefined) {
      return 'collapse'
    }

    if (site.swapWithTargetResult(variant.reorder.target_websites) === true) {
      return 'collapse_and_reorder'
    }

    return 'collapse_fallback'
  }

  recordVariant(identifier:string, kinds:string[], variant:REXLocalSearchVariantConfiguration|undefined, applied:REXLocalSearchApplied, reveal:RevealState):Promise<void> {
    const packFound = kinds.length > 0

    const payload:{[key:string]: string|number|boolean|string[]|null} = {
      url: window.location.href,
      pack_found: packFound,
      ...reveal
    }

    if (packFound === true) {
      if (variant !== undefined) {
        payload.variant = variant.id
      }

      payload.applied = applied
      payload.kinds = kinds
    }

    const consoleLine = variantConsoleLine(variant, applied, packFound)

    return this.sendPageRecord(identifier, payload, consoleLine)
  }

  recordUntreated(untreatedReason:REXLocalSearchUntreatedReason, reveal:RevealState):Promise<void> {
    return this.fetchIdentifier().then((identifier) => {
      const payload:{[key:string]: string|number|boolean|string[]|null} = {
        url: window.location.href,
        ...reveal,
        untreated_reason: untreatedReason,
        page_changed: this.pageChanged
      }

      return this.sendPageRecord(identifier, payload, `[rex-local-search] Untreated: ${untreatedReason}`)
    })
  }

  sendPageRecord(identifier:string, payload:{[key:string]: string|number|boolean|string[]|null}, consoleLine:string):Promise<void> {
    const nowMs = Date.now()

    if (this.invalidSelectors.length > 0) {
      payload.invalid_selectors = this.invalidSelectors
    }

    return waitForPageViewId(PAGE_VIEW_WAIT_MS)
      .then((pageViewId) => this.sendVariant(identifier, nowMs, { ...payload, page_view_id: pageViewId, reason: 'page_load' }, consoleLine))
      .then(() => {
        onCacheRestore(() => {
          const restoredMs = Date.now()

          waitForPageViewId(PAGE_VIEW_WAIT_MS)
            .then((pageViewId) => this.sendVariant(identifier, restoredMs, { ...payload, page_view_id: pageViewId, reason: 'page_view_start' }, consoleLine))
        })
      })
  }

  sendVariant(identifier:string, whenMs:number, payload:RecordPayload, consoleLine:string):Promise<void> {
    console.info(consoleLine)

    return this.sendRecord({
      messageType: 'persistEvent',
      name: VARIANT_RECORD,
      source: identifier,
      when: new DateString(new Date(whenMs)),
      payload: payload
    })
  }

  recordRevealOn(site:LocalSearchSite) {
    if (site.onLocalSite() === false) {
      return
    }

    this.recordReveal()
      .catch((error) => {
        console.error('[rex-local-search] Could not record the reveal:', error)
      })
  }

  recordReveal():Promise<void> {
    return whenRevealed().then((reveal) => {
      const revealedAtMs = revealDateMs(reveal)

      return this.fetchIdentifier()
        .then((identifier) => waitForPageViewId(PAGE_VIEW_WAIT_MS)
          .then((pageViewId) => this.sendRecord({
            messageType: 'persistEvent',
            name: REVEAL_RECORD,
            source: identifier,
            when: new DateString(new Date(revealedAtMs)),
            payload: {
              url: window.location.href,
              page_view_id: pageViewId,
              revealed_ms: reveal.revealed_ms,
              revealed_by: reveal.revealed_by
            }
          })))
    })
  }

  sendRecord(message:REXPersistentEventMessage):Promise<void> {
    return chrome.runtime.sendMessage(message)
      .then(() => {})
      .catch((error) => {
        console.error(`[rex-local-search] Could not send the ${message.name} record:`, error)
      })
  }
}

function variantConsoleLine(variant:REXLocalSearchVariantConfiguration|undefined, applied:REXLocalSearchApplied, packFound:boolean):string {
  const query = new URL(window.location.href).searchParams.get('q') ?? ''

  let assignment = 'no variant assigned'

  if (variant !== undefined && variant.reorder !== undefined) {
    assignment = `reorder assigned (${variant.id})`
  } else if (variant !== undefined) {
    assignment = `reorder not assigned (${variant.id})`
  }

  if (packFound === false) {
    return `[rex-local-search] "${query}": ${assignment}, pack found: false`
  }

  return `[rex-local-search] "${query}": ${assignment}, applied: ${applied}, pack found: true`
}

const plugin = new LocalSearchModule()

registerREXModule(plugin)

export default plugin
