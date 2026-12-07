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
  REXLocalSearchConfiguration,
  REXLocalSearchSiteConfiguration,
  REXLocalSearchVariantConfiguration,
  LocalSearchSite
} from './types.mjs'
import { GoogleLocalSite } from './sites/google.mjs'
import { DEFAULT_WAIT_MS, TREATED_ATTRIBUTE, runActions } from './actions.mjs'
import { assignVariant, validVariants } from './variant-assignment.mjs'

export function normalizeQuery(query:string):string {
  return query.toLowerCase().trim().replace(/\s+/g, ' ')
}

function cardKinds():string[] {
  const cards = document.querySelectorAll<HTMLElement>('.rex-local-search-collapsed')

  return [...cards].map((card) => card.getAttribute('data-rex-local-search-kind') ?? '')
}

function foundKinds(site:LocalSearchSite):string[] {
  const found = document.querySelectorAll<HTMLElement>(`.rex-local-search-widget, [${TREATED_ATTRIBUTE}]`)

  return [...found].map((element) => element.getAttribute(TREATED_ATTRIBUTE) ?? site.packKind(element))
}

class LocalSearchModule extends REXClientModule {
  configuration?:REXLocalSearchConfiguration
  configurationArrivedMs:number = 0
  debug:boolean = false

  sites:LocalSearchSite[] = []

  constructor() {
    super()

    this.sites.push(new GoogleLocalSite())
  }

  toString():string {
    return 'LocalSearchModule'
  }

  setup() {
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

  processSite(site:LocalSearchSite, config:REXLocalSearchSiteConfiguration):Promise<void> {
    const assignment = config.variant_assignment

    if (assignment === undefined || assignment.enabled !== true || site.onLocalSite() === false) {
      return site.detectElements(config)
        .then(() => this.runPageActions(site, true))
        .then(() => {
          this.markDone()
        })
    }

    if (validVariants(assignment.variants) === false && assignment.record_only === true) {
      console.error('[rex-local-search] variant_assignment.variants is not valid. Recording nothing.')

      this.markDone()

      return Promise.resolve()
    }

    if (validVariants(assignment.variants) === false) {
      console.error('[rex-local-search] variant_assignment.variants is not valid. Using the site manipulations.')

      return site.detectElements(config)
        .then(() => this.runPageActions(site, true))
        .then(() => {
          this.markDone()
        })
    }

    const variants = assignment.variants as REXLocalSearchVariantConfiguration[]

    return this.fetchIdentifier().then((identifier) => {
      return this.chooseVariant(identifier, variants).then((variant) => {
        if (assignment.record_only === true) {
          return site.detectPack(config).then(() => {
            return this.runPageActions(site, false).then(() => {
              this.markDone()

              return this.recordVariant(identifier, foundKinds(site), variant, 'none')
            })
          })
        }

        const variantConfig:REXLocalSearchSiteConfiguration = Object.assign({}, config)

        if (variant !== undefined) {
          variantConfig.manipulations = variant.manipulations
        }

        return site.detectElements(variantConfig).then(() => {
          return this.runPageActions(site, true).then(() => {
            const kinds = cardKinds()

            const applied = this.reorder(site, kinds.length > 0, variant)

            this.markDone()

            return this.recordVariant(identifier, kinds, variant, applied)
          })
        })
      })
    })
  }

  runPageActions(site:LocalSearchSite, change:boolean):Promise<HTMLElement[]> {
    if (this.configuration === undefined || site.onLocalSite() === false) {
      return Promise.resolve([])
    }

    const rules = this.configuration.page_elements ?? []
    const waitMs = this.configuration.wait_ms ?? DEFAULT_WAIT_MS
    const remainingMs = this.configurationArrivedMs + waitMs - Date.now()

    return runActions(site, rules, remainingMs, change)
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

  recordVariant(identifier:string, kinds:string[], variant:REXLocalSearchVariantConfiguration|undefined, applied:REXLocalSearchApplied):Promise<void> {
    const nowMs = Date.now()

    const packFound = kinds.length > 0

    const payload:{[key:string]: string|boolean|string[]} = {
      url: window.location.href,
      pack_found: packFound
    }

    if (packFound === true) {
      if (variant !== undefined) {
        payload.variant = variant.id
      }

      payload.applied = applied
      payload.kinds = kinds
    }

    const persistMessage:REXPersistentEventMessage = {
      messageType: 'persistEvent',
      name: 'local-search-variant',
      source: identifier,
      when: new DateString(new Date(nowMs)),
      payload: payload
    }

    return chrome.runtime.sendMessage(persistMessage)
      .then(() => {})
      .catch((error) => {
        console.error('[rex-local-search] Could not send the variant record:', error)
      })
  }
}

const plugin = new LocalSearchModule()

registerREXModule(plugin)

export default plugin
