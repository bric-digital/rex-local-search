import { REXConfiguration } from '@bric/rex-core/types'

import rexCorePlugin, { REXServiceWorkerModule, registerREXModule } from '@bric/rex-core/service-worker'
import { REXLocalSearchConfiguration } from './types.mjs'

class LocalSearchModule extends REXServiceWorkerModule {
  debug:boolean = false
  initialObscure:boolean = true

  constructor() {
    super()
  }

  moduleName() {
    return 'LocalSearchModule'
  }

  setup() {
    this.refreshConfiguration()
  }

  configurationDetails():any { // eslint-disable-line @typescript-eslint/no-explicit-any
    return {
      local_search: {
        sites: {
          '<site>': {
            selectors: {
              pack: 'CSS selector string. Finds the local pack. Google default: div[aria-label*=" Location results for "].',
              pack_rows: 'CSS selector string. Finds the places inside the local pack. Google default: [data-record-click-time].',
              results: 'CSS selector string. Finds the result blocks; every match that is not the local pack counts as a result. When the pack selector finds nothing, the match that contains a "Local Results" heading is the local pack. Google default: [data-rpos].',
              location_line: 'CSS selector string. Finds the line that shows the searcher\'s location above the local pack. After collapsing, a container of the pack left with nothing visible but this line is removed. Google default: [data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role="contentinfo"], [role="contentinfo"] *).'
            },
            manipulations: {
              '<css class>': {
                breadcrumb: 'String, default Places. With operation collapse, the path shown after https://www.google.com › in the treated result\'s URL line.'
              }
            },
            variant_assignment: {
              enabled: 'Boolean, default false. True assigns each participant and query one of the variants and records it. When false, the site manipulations apply to every page and nothing is recorded. The variants list defaults to none; with no valid variants the site manipulations apply and nothing is recorded.',
              record_only: 'Boolean, default false. Applies when enabled is true. True assigns and records the variant as usual but leaves the page unchanged: no styles, manipulations or reorder, and the record has applied set to none. With no valid variants nothing is recorded.',
              variants: [{
                id: 'String. The variant name stored in the local-search-variant record.',
                weight: 'Number greater than 0. Relative share of participant and query pairs that get this variant.',
                manipulations: 'Object keyed by CSS class, in the same form as the site manipulations. Applied in place of the site manipulations.',
                reorder: {
                  target_websites: 'Array of domain strings, default none. The collapsed card swaps places with the first result whose host equals a listed domain or is a subdomain of it, compared case-insensitively.'
                }
              }]
            }
          }
        },
        page_elements: [{
          base_url: 'String. The actions apply on pages whose URL contains this text, compared case-insensitively.',
          actions: [{
            action: 'String. collapse_local_serp replaces each element the selector finds with one treated result. Any other action is skipped with a warning.',
            kind: 'String. A label for the element, carried into the treated result as data-rex-local-search-kind.',
            selector: 'CSS selector string. Finds the elements to treat, usually a class added by a page_manipulation add_class rule. Used when selectors has no entry for the site.',
            selectors: 'Object of CSS selector strings keyed by site identifier, such as google. Takes the place of selector on that site.',
            placement: 'String, default in_place. in_place puts the treated result where the element was; top_of_results puts it first in the results column.',
            title: 'Template string, default empty. The treated result\'s title, with tokens such as {{query}} and {{<field>}}.',
            snippet: 'Array of template strings, default none. Each becomes one line of the treated result\'s snippet.',
            breadcrumb: 'String, default empty. The path shown after https://www.google.com › in the treated result\'s URL line.',
            link: 'CSS selector string, default none. The element inside the treated element whose href is the treated result\'s destination.',
            fields: 'Object of CSS selector strings keyed by token name. {{<name>}} in a template is the text of the element the selector finds inside the treated element, or nothing when none matches.',
            items: 'CSS selector string, default none. Finds the rows inside the treated element that {{placelist:N}} lists.',
            image: 'String, default none. The treated result\'s image: first for the first image inside the element, an image URL, or extension:<name> for an image the module ships.',
            icon: 'String, default none. The treated result\'s site icon: an image URL, or extension:<name> for an image the module ships, such as extension:map-pin.'
          }]
        }],
        wait_ms: 'Number, default 1000. How long, in milliseconds from when the configuration reaches the page, the actions watch the page for their elements. The page is marked done when every action has found its elements or the wait has ended.'
      }
    }
  }

  refreshConfiguration() {
    rexCorePlugin.fetchConfiguration()
      .then((configuration:REXConfiguration) => {
        if (configuration !== undefined) {
          const localSearchConfig = ((configuration as any)['local_search'] as REXLocalSearchConfiguration) // eslint-disable-line @typescript-eslint/no-explicit-any

          if (this.debug) {
            console.log(`[rex-local-search] Configuration:`)
            console.log(localSearchConfig)
          }

          if (localSearchConfig !== undefined) {
            this.updateConfiguration(localSearchConfig)

            return
          }
        }

        setTimeout(() => {
          this.refreshConfiguration()
        }, 1000)
      })
  }

  updateConfiguration(config:REXLocalSearchConfiguration) {
    if (config.debug === true) {
      this.debug = true
    } else {
      this.debug = false
    }
  }

  handleMessage(message:any, sender:any, sendResponse:(response:any) => void):boolean { // eslint-disable-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any
    return false
  }
}

const plugin = new LocalSearchModule()

registerREXModule(plugin)

export default plugin
