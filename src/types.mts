import { REXWeightedVariant } from './variant-assignment.mjs'

// "local_search": {
//   "enabled": true,
//   "debug": true,
//   "sites": {
//     "google": {
//       "id": "google",
//       "initial_obscure": true,
//       "styles": {
//         "rex-local-search-result": "border: solid red 2px;",
//         "rex-local-search-widget": "border: solid orange 2px;",
//         "rex-local-search-widget-row": "border: solid blue 2px;",
//         "rex-local-search-widget-map": "border: solid black 2px;",
//         "rex-local-search-detail-widget": "border: dashed red 2px;",
//         "rex-local-search-ai-widget": "border: dotted red 2px;",
//         "rex-local-search-ai-widget-row": "border: dotted red 2px;",
//         "rex-local-search-ai-widget-map": "border: dotted red 2px;"
//       },
//       "manipulations": {
//         "rex-local-search-result": {
//           "operation": "collapse"
//         }, "rex-local-search-ai-widget": {
//           "operation": "hide"
//         }
//       }
//     }
//   }
// },

export interface REXLocalSearchSiteManipulationConfiguration {
  operation:'collapse'|'hide'
  title?:string
  descriptions?:string
  icon?:string
  preview?:string
  breadcrumb?:string
}

export interface REXLocalSearchReorderConfiguration {
  target_websites: string[]
}

export type REXLocalSearchApplied = 'collapse' | 'collapse_and_reorder' | 'collapse_fallback' | 'not_collapsed' | 'none' | 'timed_out'

export type REXLocalSearchUntreatedReason = 'invalid_variants' | 'error'

export interface REXLocalSearchVariantConfiguration extends REXWeightedVariant {
  manipulations?:{[cssClass:string]: REXLocalSearchSiteManipulationConfiguration},
  reorder?: REXLocalSearchReorderConfiguration,
}

export interface REXLocalSearchVariantAssignmentConfiguration {
  enabled?: boolean,
  record_only?: boolean,
  variants?: REXLocalSearchVariantConfiguration[],
}

export interface REXLocalSearchSiteStyleConfiguration {
  [cssClass:string]: string;
}

export interface REXLocalSearchSiteSelectorConfiguration {
  pack?: string,
  pack_rows?: string,
  results?: string,
  location_line?: string,
  navigation?: string,
  filter_chips?: string,
  ad_markers?: string,
  panel_name?: string,
  place_id?: string,
  place_id_attribute?: string,
  pack_container?: string,
  result_to_copy?: string,
  copy_title?: string,
  copy_snippet?: string,
  copy_other_snippet_rows?: string,
  copy_breadcrumb?: string,
  copy_thumbnails?: string,
  copy_buttons?: string,
  copy_site_name?: string,
}

export interface REXLocalSearchWebResultsConfiguration {
  hosts?: string[],
  path?: string,
  excluded_parameters?: string[],
  filter_parameter?: string,
  filter_values?: string[],
}

export interface REXLocalSearchSiteConfiguration {
  id: string,
  initial_obscure?: boolean,
  selectors?: REXLocalSearchSiteSelectorConfiguration,
  removed_link_attributes?: string[],
  icon_max_width?: number,
  web_results?: REXLocalSearchWebResultsConfiguration,
  styles?: REXLocalSearchSiteStyleConfiguration,
  manipulations?:{[cssClass:string]: REXLocalSearchSiteManipulationConfiguration},
  variant_assignment?: REXLocalSearchVariantAssignmentConfiguration,
}

export interface REXLocalSearchCollapseAction {
  action: string,
  kind: string,
  selector?: string,
  selectors?: {[engine:string]: string},
  placement?: TreatedPlacement,
  title?: string,
  snippet?: string[],
  breadcrumb?: string,
  link?: string,
  fields?: {[name:string]: string},
  items?: string,
  image?: string,
  icon?: string,
  parts?: string[],
}

export interface FoundElement {
  element: HTMLElement,
  action: REXLocalSearchCollapseAction,
}

export interface REXLocalSearchPageElementRule {
  base_url: string,
  actions: REXLocalSearchCollapseAction[],
}

export interface REXLocalSearchConfiguration {
  enabled: boolean,
  debug?: boolean,
  sites: {[key: string]: REXLocalSearchSiteConfiguration},
  page_elements?: REXLocalSearchPageElementRule[],
  wait_ms?: number,
}

export function isListOfStrings(value:unknown):value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

export class LocalSearchSite {
  config:REXLocalSearchSiteConfiguration|undefined = undefined

  constructor() {
    if (new.target === LocalSearchSite) {
      throw new Error('Cannot be instantiated')
    }
  }

  setup(config:REXLocalSearchSiteConfiguration) {
    this.config = config
  }

  name():string {
    return 'LocalSearchSite'
  }

  identifier():string {
    return 'implement-in-subclasses'
  }

  onLocalSite():boolean {
    return false
  }

  detectElements(config:REXLocalSearchSiteConfiguration|undefined):Promise<boolean> {
    if (this.onLocalSite() === false) {
      // Undo any obscuring or other pre-manipulation

      return Promise.resolve(false)
    }

    if (config !== undefined) {
      return this.detectPack(config)
    }

    return Promise.resolve(false)
  }

  changeElements(config:REXLocalSearchSiteConfiguration):boolean[] {
    if (this.onLocalSite() === false) {
      return []
    }

    this.injectStyles(config)

    const collapses = this.applyManipulations(config)

    console.log(`[rex-local-search] Manipulations applied.`)

    return collapses
  }

  injectStyles(config:REXLocalSearchSiteConfiguration) {
    if (config.styles === undefined) {
      return
    }

    const newStyleElement = document.createElement("style")
    document.head.appendChild(newStyleElement)

    const styleSheet = newStyleElement.sheet

    if (styleSheet !== null) {
      for (const className of Object.keys(config.styles)) {
        styleSheet.insertRule(`.${className} { ${config.styles[className]} }`)
      }
    }
  }

  detectPack(config:REXLocalSearchSiteConfiguration):Promise<boolean> {
    return this.detectLocalWidgets(config).then(() => {
      console.log(`[rex-local-search] Widgets detected.`)

      return document.querySelector('.rex-local-search-widget') !== null
    })
  }

  preparePage() {
    throw new Error('Implement preparePage in subclasses.')
  }

  detectLocalWidgets(config:REXLocalSearchSiteConfiguration):Promise<void> { // eslint-disable-line @typescript-eslint/no-unused-vars
    return new Promise((resolve) => {
      resolve()
    })
  }

  applyManipulations(config:REXLocalSearchSiteConfiguration|undefined):boolean[] {
    const collapses:boolean[] = []

    if (config !== undefined && config.manipulations !== undefined) {
      for (const cssClass of Object.keys(config.manipulations)) {
        console.log(`[rex-local-search] manipulating = ${cssClass}`)

        const manipulation = config.manipulations[cssClass]

        console.log(`[rex-local-search] manipulation.operation = ${manipulation.operation}`)

        if (manipulation.operation === 'hide') {
          console.log(`[rex-local-search] hiding ${cssClass}`)

          const matches = document.querySelectorAll(`.${cssClass}`)

          for (const match of matches) {
            (match as HTMLElement).style.display = 'none'
          }
        } else if (manipulation.operation === 'collapse') {
          console.log(`[rex-local-search] collapsing ${cssClass}`)

          const matches = document.querySelectorAll(`.${cssClass}`)

          for (const match of matches) {
            collapses.push(this.collapseElement(match as HTMLElement, manipulation))
          }
        }
      }
    }

    return collapses
  }

  collapseElement(element:HTMLElement, manipulation:REXLocalSearchSiteManipulationConfiguration):boolean { // eslint-disable-line @typescript-eslint/no-unused-vars
    element.style.display = 'none'

    return true
  }

  findTargetResult(targetWebsites:string[]):HTMLElement|null { // eslint-disable-line @typescript-eslint/no-unused-vars
    return null
  }

  treatedResultFor(element:HTMLElement, action:REXLocalSearchCollapseAction):TreatedResult|null { // eslint-disable-line @typescript-eslint/no-unused-vars
    return null
  }

  packKind(pack:HTMLElement):string { // eslint-disable-line @typescript-eslint/no-unused-vars
    return 'local_pack'
  }

  swapWithTargetResult(targetWebsites:string[]):boolean {
    const card = document.querySelector<HTMLElement>('.rex-local-search-collapsed')

    if (card === null) {
      return false
    }

    const target = this.findTargetResult(targetWebsites)

    if (target === null) {
      return false
    }

    const placeholder = document.createElement('div')

    card.before(placeholder)
    target.replaceWith(card)
    placeholder.replaceWith(target)

    return true
  }
}
export interface TextRun {
  text: string
  bold: boolean
  node?: Node
}

export type SnippetLine = TextRun[]

export interface TreatedResult {
  kind: string
  title: string
  snippet: SnippetLine[]
  breadcrumbPath: string
  link: string
  image: string|null
  icon: string|null
  parts: HTMLElement[]
  placement: TreatedPlacement
  containsAds: boolean
}

export type TreatedPlacement = 'in_place' | 'top_of_results'
