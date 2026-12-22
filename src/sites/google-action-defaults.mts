import { REXLocalSearchCollapseAction } from '../types.mjs'

export const AD_MARKERS = '[data-is-ad], [data-text-ad], [data-travel-ad], [role="region"][aria-label="Ads"], a[href*="/aclk?"]'

const WITHOUT_AD = `:not(:has(${AD_MARKERS}))`

const PLACES_LINK = 'a[href^="/maps/place/"]'

export const PANEL_NAME = '[data-attrid="title"]'

export const PLACE_ID = '[data-fid^="0x"]'

const PANEL_HEADER = `[role="main"] > div:has(${PANEL_NAME}):is(:has(${PLACE_ID}), :has(+ div ${PLACES_LINK}))`

const PANEL_MEDIA = `${PANEL_HEADER} + div:is(:has(${PLACES_LINK}), :has([data-kpid])):not(:has(#rso))`

const RIGHT_COLUMN_PANEL_BLOCKS = `#rhs [data-rpos]:has([data-kpid])${WITHOUT_AD}`

const PLAIN_TEXT = 'span:not(:empty):not(:has(*))'

const PANEL_CATEGORY = `[data-attrid="subtitle"] > ${PLAIN_TEXT} + ${PLAIN_TEXT}`

const PANEL_FIELDS = {
  name: PANEL_NAME,
  address: '[data-md="1002"] [data-local-attribute] > span:last-child',
  hours: '[data-md="1005"] > div > div > [role="button"][aria-expanded="false"]'
}

const HOTEL_ROWS = 'a[data-lat][data-index]'

const PANEL_TEMPLATES:Partial<REXLocalSearchCollapseAction> = {
  title: '{{name}} - {{subtitle}}',
  snippet: ['{{address}}. {{hours}}', '{{rating}}'],
  breadcrumb: 'Maps',
  link: PLACES_LINK,
  image: 'first'
}

const GOOGLE_ACTION_DEFAULTS:{[kind:string]: Partial<REXLocalSearchCollapseAction>} = {
  business_panel: {
    ...PANEL_TEMPLATES,
    placement: 'in_place',
    fields: {
      ...PANEL_FIELDS,
      subtitle: PANEL_CATEGORY,
      rating: '[data-attrid="subtitle"] > :nth-child(-n+2)'
    },
    parts: [PANEL_MEDIA, RIGHT_COLUMN_PANEL_BLOCKS]
  },
  business_panel_narrow: {
    ...PANEL_TEMPLATES,
    placement: 'top_of_results',
    fields: {
      ...PANEL_FIELDS,
      subtitle: '[data-attrid="subtitle"] > span:last-child',
      rating: '[data-attrid="subtitle"] > :nth-child(-n+3)'
    },
    parts: [RIGHT_COLUMN_PANEL_BLOCKS]
  },
  hotels: {
    placement: 'in_place',
    title: 'Hotels in {{heading}}',
    snippet: ['{{placelist:3}}'],
    items: HOTEL_ROWS,
    fields: {
      heading: '[role="heading"]'
    },
    breadcrumb: 'Hotels',
    link: `div:has(> div ${HOTEL_ROWS}) + div > a[href^="/travel/search"]`,
    image: 'first'
  }
}

export function googleActionDefaults(kind:string):Partial<REXLocalSearchCollapseAction> {
  return GOOGLE_ACTION_DEFAULTS[kind] ?? {}
}
