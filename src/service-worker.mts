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
              location_line: 'CSS selector string. Finds the line that shows the searcher\'s location above the local pack. After collapsing, a container of the pack left with nothing visible but this line is removed. Google default: [data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role="contentinfo"], [role="contentinfo"] *).',
              navigation: 'CSS selector string. Finds the navigation bar; the first match\'s parent gets the class rex-local-search-navigation. Google default: div[role="navigation"].',
              filter_chips: 'CSS selector string. Finds a filter chip above the local pack; the list that holds it gets the class rex-local-search-filters. Google default: [role="listitem"] > a[aria-label^="Add "], [role="listitem"] > a[aria-label^="Remove "].',
              ad_markers: 'CSS selector string. An element that matches, or holds a match, marks a treated result as containing an ad. Google default: [data-is-ad], [data-text-ad], [data-travel-ad], [role="region"][aria-label="Ads"], a[href*="/aclk?"].',
              panel_name: 'CSS selector string. Finds a business panel\'s name, used to build its Google Maps link when the panel has no Places link. Google default: [data-attrid="title"].',
              place_id: 'CSS selector string. Finds the element that carries a business panel\'s place ID, used to build its Google Maps link. Google default: [data-fid^="0x"].',
              place_id_attribute: 'String. The attribute of the place_id element that holds the place ID. Google default: data-fid.',
              pack_container: 'CSS selector string, default none. Finds the block that is the local pack: the nearest match counting upward from the pack match and including it. When not set, the block is the second element with a data-hveid attribute, counted the same way. When set and nothing matches, the pack stays as it is.',
              result_to_copy: 'CSS selector string. Finds the result every treated result is copied from; the first match is copied with its parent. When it finds nothing, no element is treated. Google default: .rex-local-search-result:has(h3):has([data-sncf="1"]).',
              copy_title: 'CSS selector string. Finds the title inside the copied result. Google default: h3.',
              copy_snippet: 'CSS selector string. Finds the snippet inside the copied result. Google default: [data-sncf="1"].',
              copy_other_snippet_rows: 'CSS selector string. Finds other snippet rows inside the copied result; each is removed unless it holds the copy_snippet element. Google default: [data-sncf]:not([data-sncf="1"]).',
              copy_breadcrumb: 'CSS selector string. Finds the address line inside the copied result. The site name is found from it unless copy_site_name is set. Google default: cite.',
              copy_site_name: 'CSS selector string, default none. Finds the site name inside the copied result. When not set, the site name is the element before the block that holds the address line.',
              copy_thumbnails: 'CSS selector string. Finds page images inside the copied result, which are hidden or greyed until the icon or image replaces them. Google default: img[data-csiid].',
              copy_buttons: 'CSS selector string. Finds buttons and menus inside the copied result, which are hidden. Google default: svg.'
            },
            removed_link_attributes: 'Array of attribute name strings. Taken off every link in the copied result. Google default: ping, data-ved, jsname, jsaction.',
            web_results: {
              hosts: 'Array of host name strings, compared case-insensitively. The hosts whose pages can be web results pages. Google default: www.google.com, google.com.',
              path: 'String. The path of a web results page. Google default: /search.',
              excluded_parameters: 'Array of parameter name strings. A page with any of them is not a web results page. Google default: tbm.',
              filter_parameter: 'String. The parameter that names the results filter. Google default: udm.',
              filter_values: 'Array of strings. A page whose filter parameter is absent or one of these is a web results page. Google default: 14 (the Web filter).'
            },
            icon_max_width: 'Number of pixels greater than 0. An image in the copied result narrower than this is its site icon; any other is its preview image. Google default: 48.',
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
                  target_websites: 'Array of domain strings, default none. The first treated result in page order, of any kind, swaps places with the first result whose host equals a listed domain or is a subdomain of it, compared case-insensitively. Any other treated result stays where it is.'
                }
              }]
            }
          }
        },
        page_elements: [{
          base_url: 'String. The actions apply on pages whose URL contains this text, compared case-insensitively.',
          actions: [{
            action: 'String. collapse_local_serp replaces each element the selector finds with one treated result. Any other action is skipped with a warning.',
            kind: 'String. A label for the element, carried into the treated result as data-rex-local-search-kind and listed in the kinds field of the local-search-variant record. On Google, business_panel (the full-width single-business panel), business_panel_narrow (the single-business panel in the right column) and hotels (the main hotels pack) have defaults for every other parameter, which the action\'s own values replace; fields are replaced one name at a time.',
            selector: 'CSS selector string. Finds the elements to treat, usually a class added by a page_manipulation add_class rule. Used when selectors has no entry for the site.',
            selectors: 'Object of CSS selector strings keyed by site identifier, such as google. Takes the place of selector on that site.',
            placement: 'String, default in_place (top_of_results for business_panel_narrow). in_place puts the treated result where the element was; top_of_results puts it first in the results column.',
            title: 'Template string, default empty ({{name}} - {{subtitle}} for business_panel and business_panel_narrow). The treated result\'s title, with tokens such as {{query}} and {{<field>}}. Hotels in {{heading}} for hotels. A title that renders empty is replaced by the kind\'s default title, and if that is empty too, the copied result keeps its own title.',
            snippet: 'Array of template strings, default none ({{address}}. {{hours}} and {{rating}} for business_panel and business_panel_narrow). Each becomes one line of the treated result\'s snippet; a line that renders empty is left out. {{placelist:3}} for hotels.',
            breadcrumb: 'String, default empty (Maps for business_panel and business_panel_narrow, Hotels for hotels). The path shown after https://www.google.com › in the treated result\'s URL line.',
            link: 'CSS selector string, default none (the Places link, a[href^="/maps/place/"], for business_panel and business_panel_narrow, or a link made from the panel\'s name and place ID when it has no Places link; the See more link after the hotel rows for hotels). The first match inside the treated element, then inside each part, whose href is the treated result\'s destination.',
            fields: 'Object of CSS selector strings keyed by token name. {{<name>}} in a template is the text of the first element the selector finds inside the treated element, then inside each part, or nothing when none matches. The rating field is different: every element its selector matches in the first place that has a match is copied into the line as it is, so stars look as the page draws them. The heading field is different too: its text loses its first word and the separator after it, so a heading such as Hotels | New York, NY gives New York, NY. Google defaults for business_panel and business_panel_narrow: name, subtitle (category and location), address, hours and rating; for hotels: heading.',
            items: 'CSS selector string, default none (the hotel rows, a[data-lat][data-index], for hotels). Finds the rows inside the treated element that {{placelist:N}} lists.',
            image: 'String, default none (first for business_panel, business_panel_narrow and hotels). The treated result\'s image: first for the first image inside the element, then inside each part, an image URL, or extension:<name> for an image the module ships.',
            icon: 'String, default none. The treated result\'s site icon: an image URL, or extension:<name> for an image the module ships, such as extension:map-pin.',
            parts: 'Array of CSS selector strings, default none. Each finds, anywhere in the page, other pieces of the same element, such as the media block and right-column blocks of a business panel. Fields, link and image are looked up in the element first, then in each part in order. Parts are removed with the element when the treated result is written, and kept when it is not. A part selector should exclude a standalone sponsored tile, as the Google right-column defaults do by leaving out any block that holds an ad marker. Google defaults: the panel\'s media block and its right-column blocks for business_panel, the right-column blocks for business_panel_narrow.'
          }]
        }],
        wait_ms: 'Number, default 1000. The longest time, in milliseconds from when the page is parsed or the configuration reaches it, whichever is later, that the actions watch the page for their elements. An action stops waiting when it finds its elements, when the wait ends, or, once rex-page-manipulation has marked the page with rex-page-manipulation-done, when the page has gone 300 ms without a change. An element added after its action stops waiting stays as it is, even within wait_ms. The page is marked done, and its record sent, when every action has stopped waiting.'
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
