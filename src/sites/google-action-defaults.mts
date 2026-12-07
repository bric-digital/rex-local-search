import { REXLocalSearchCollapseAction } from '../types.mjs'

const WITHOUT_AD = ':not(:has(a[href^="/aclk"]))'

const PANEL_HEADER = '[role="main"] > div:has([data-attrid="title"])'

const PANEL_MEDIA = `${PANEL_HEADER} + div:has(a[href^="/maps/place/"])${WITHOUT_AD}`

const RIGHT_COLUMN_PANEL_BLOCKS = `#rhs [data-rpos]:has([data-kpid])${WITHOUT_AD}`

const PANEL_FIELDS = {
  name: '[data-attrid="title"]',
  address: '[data-md="1002"] [data-local-attribute] > span:last-child',
  hours: '[data-md="1005"] > div > div > [role="button"][aria-expanded="false"]'
}

const HOTEL_ROWS = 'a[data-lat][data-index]'

const PANEL_TEMPLATES:Partial<REXLocalSearchCollapseAction> = {
  title: '{{name}} - {{subtitle}}',
  snippet: ['{{address}}. {{hours}}', '{{rating}}'],
  breadcrumb: 'Maps',
  link: 'a[href^="/maps/place/"]',
  image: 'first'
}

const GOOGLE_ACTION_DEFAULTS:{[kind:string]: Partial<REXLocalSearchCollapseAction>} = {
  business_panel: {
    ...PANEL_TEMPLATES,
    placement: 'in_place',
    fields: {
      ...PANEL_FIELDS,
      subtitle: '[data-attrid="subtitle"] > span:nth-child(4)',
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
