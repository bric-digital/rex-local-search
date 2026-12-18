import { REXLocalSearchSiteConfiguration, SnippetLine, TreatedPlacement, TreatedResult } from '../types.mjs'
import { runsText } from '../templates.mjs'

const DEFAULT_ICON_MAX_WIDTH = 48

const PREVIEW_SIZE = 92

const SITE_NAME = 'Google'

const BREADCRUMB_URL = 'https://www.google.com'

const DEFAULT_RESULT_TO_COPY_SELECTOR = '.rex-local-search-result:has(h3):has([data-sncf="1"])'

const DEFAULT_TITLE_SELECTOR = 'h3'

const DEFAULT_SNIPPET_SELECTOR = '[data-sncf="1"]'

const DEFAULT_OTHER_SNIPPET_ROWS_SELECTOR = '[data-sncf]:not([data-sncf="1"])'

const DEFAULT_BREADCRUMB_SELECTOR = 'cite'

const DEFAULT_THUMBNAILS_SELECTOR = 'img[data-csiid]'

const DEFAULT_BUTTONS_SELECTOR = 'svg'

const DEFAULT_REMOVED_LINK_ATTRIBUTES = ['ping', 'data-ved', 'jsname', 'jsaction']

interface CopiedResultSettings {
  resultToCopy: string
  title: string
  snippet: string
  otherSnippetRows: string
  breadcrumb: string
  thumbnails: string
  buttons: string
  siteName: string|undefined
  removedLinkAttributes: string[]
  iconMaxWidth: number
}

function isListOfStrings(value:unknown):value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function isWidth(value:unknown):value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function copiedResultSettings(config:REXLocalSearchSiteConfiguration|undefined):CopiedResultSettings {
  const selectors = config?.selectors

  return {
    resultToCopy: selectors?.result_to_copy ?? DEFAULT_RESULT_TO_COPY_SELECTOR,
    title: selectors?.copy_title ?? DEFAULT_TITLE_SELECTOR,
    snippet: selectors?.copy_snippet ?? DEFAULT_SNIPPET_SELECTOR,
    otherSnippetRows: selectors?.copy_other_snippet_rows ?? DEFAULT_OTHER_SNIPPET_ROWS_SELECTOR,
    breadcrumb: selectors?.copy_breadcrumb ?? DEFAULT_BREADCRUMB_SELECTOR,
    thumbnails: selectors?.copy_thumbnails ?? DEFAULT_THUMBNAILS_SELECTOR,
    buttons: selectors?.copy_buttons ?? DEFAULT_BUTTONS_SELECTOR,
    siteName: selectors?.copy_site_name,
    removedLinkAttributes: isListOfStrings(config?.removed_link_attributes) ? config.removed_link_attributes : DEFAULT_REMOVED_LINK_ATTRIBUTES,
    iconMaxWidth: isWidth(config?.icon_max_width) ? config.icon_max_width : DEFAULT_ICON_MAX_WIDTH
  }
}

function snippetNodes(snippet:SnippetLine[]):Node[] {
  const nodes:Node[] = []
  const shownLines = snippet.filter((line) => runsText(line).trim() !== '')

  shownLines.forEach((line, index) => {
    if (index > 0) {
      nodes.push(document.createElement('br'))
    }

    for (const run of line) {
      if (run.node !== undefined) {
        nodes.push(run.node.cloneNode(true))
      } else if (run.bold) {
        const bold = document.createElement('b')

        bold.textContent = run.text

        nodes.push(bold)
      } else {
        nodes.push(document.createTextNode(run.text))
      }
    }
  })

  return nodes
}

function replaceBreadcrumb(cite:HTMLElement, breadcrumbPath:string) {
  const path = cite.querySelector('span') ?? document.createElement('span')

  path.textContent = ` › ${breadcrumbPath}`

  cite.replaceChildren(BREADCRUMB_URL, path)
}

function replaceSiteName(copy:HTMLElement, settings:CopiedResultSettings) {
  if (settings.siteName !== undefined) {
    for (const siteName of copy.querySelectorAll(settings.siteName)) {
      siteName.textContent = SITE_NAME
    }

    return
  }

  for (const cite of copy.querySelectorAll(settings.breadcrumb)) {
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

function addPreview(copy:HTMLElement, source:string) {
  const preview = document.createElement('img')

  preview.src = source
  preview.alt = ''
  preview.style.cssText = `position: absolute; top: 0; right: 0; width: ${PREVIEW_SIZE}px; height: ${PREVIEW_SIZE}px; object-fit: cover; border-radius: 8px;`

  copy.style.position = 'relative'
  copy.style.paddingRight = `${PREVIEW_SIZE + 16}px`
  copy.style.minHeight = `${PREVIEW_SIZE}px`

  copy.append(preview)
}

function replaceImages(original:HTMLElement, copy:HTMLElement, icon:string|null, preview:string|null, iconMaxWidth:number) {
  const copiedImages = copy.querySelectorAll('img')
  let previewShown = false

  original.querySelectorAll('img').forEach((originalImage, index) => {
    const copiedImage = copiedImages[index]
    const isIcon = originalImage.getBoundingClientRect().width < iconMaxWidth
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
    addPreview(copy, preview)
  }
}

function isShownOutsideLocationLine(element:Element):boolean {
  if (element.closest('.rex-local-search-location-line') !== null) {
    return false
  }

  return element.getClientRects().length > 0
}

function showsMoreThanLocationLine(element:HTMLElement):boolean {
  for (const media of element.querySelectorAll('img, svg, video, canvas, iframe')) {
    if (isShownOutsideLocationLine(media)) {
      return true
    }
  }

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement

    if (parent !== null && (node.nodeValue ?? '').trim() !== '' && isShownOutsideLocationLine(parent)) {
      return true
    }
  }

  return false
}

function removeKeepingStyles(element:HTMLElement) {
  element.replaceWith(...element.querySelectorAll('style'))
}

function removeEmptyContainers(container:HTMLElement) {
  let emptyContainer:HTMLElement|null = null
  let candidate:HTMLElement|null = container

  while (candidate !== null && candidate !== document.body && showsMoreThanLocationLine(candidate) === false) {
    emptyContainer = candidate
    candidate = candidate.parentElement
  }

  if (emptyContainer !== null) {
    removeKeepingStyles(emptyContainer)
  }
}

function removeReplaced(replaced:HTMLElement) {
  const container = replaced.parentElement

  removeKeepingStyles(replaced)

  if (container !== null) {
    removeEmptyContainers(container)
  }
}

function placeCard(card:HTMLElement, firstParent:HTMLElement, replaced:HTMLElement, placement:TreatedPlacement) {
  const resultList = firstParent.parentElement

  if (resultList === null) {
    replaced.before(card)

    return
  }

  if (placement === 'top_of_results' || resultList.contains(replaced) === false) {
    resultList.prepend(card)
  } else {
    replaced.before(card)
  }
}

function showsPreview(copy:HTMLElement):boolean {
  return [...copy.querySelectorAll('img')].some((image) => image.style.objectFit === 'cover' && image.style.display !== 'none')
}

function removeOtherSnippetRows(copy:HTMLElement, settings:CopiedResultSettings) {
  for (const row of copy.querySelectorAll(settings.otherSnippetRows)) {
    if (row.querySelector(settings.snippet) === null) {
      row.remove()
    }
  }
}

function copyFirstResult(result:TreatedResult, firstParent:HTMLElement, settings:CopiedResultSettings):HTMLElement {
  const clonedElement:HTMLElement = firstParent.cloneNode(true) as HTMLElement

  clonedElement.classList.add('rex-local-search-collapsed')
  clonedElement.setAttribute('data-rex-local-search-kind', result.kind)

  if (result.containsAds) {
    clonedElement.setAttribute('data-rex-local-search-contains-ads', 'true')
  }

  const h3s = result.title.trim() === '' ? [] : clonedElement.querySelectorAll<HTMLElement>(settings.title)

  for (const h3 of h3s) {
    console.log(`[rex-local-search:google] Found title`)

    h3.innerText = result.title
  }

  const descs = clonedElement.querySelectorAll(settings.snippet)

  for (const desc of descs) {
    desc.replaceChildren(...snippetNodes(result.snippet))

    console.log(`[rex-local-search:google] Found description`)
  }

  const noTrans = clonedElement.querySelectorAll('.notranslate')

  for (const cite of clonedElement.querySelectorAll<HTMLElement>(settings.breadcrumb)) {
    console.log(`[rex-local-search:google] Found breadcrumb`)

    replaceBreadcrumb(cite, result.breadcrumbPath)
  }

  const pageImgs = clonedElement.querySelectorAll(settings.thumbnails)

  if (noTrans.length > 0) {
    for (const pageImg of pageImgs) { // TODO: Replace with generic site icon
      console.log(`[rex-local-search:google] Found page icon`)

      const imgElement = pageImg as HTMLElement

      imgElement.style.backgroundColor = '#808080'

      imgElement.removeAttribute('data-csiid')
    }
  }

  const svgs = clonedElement.querySelectorAll<HTMLElement>(settings.buttons)

  for (const svg of svgs) { // Hide any embedded SVG buttons...
    console.log(`[rex-local-search:google] Found button to hide`)
    svg.style.display = 'none'
  }

  if (noTrans.length === 0) {
    for (const pageImg of pageImgs) {
      (pageImg as HTMLElement).style.display = 'none'

      console.log(`[rex-local-search:google] Found page thumbnail`)
    }
  }

  replaceImages(firstParent, clonedElement, result.icon, result.image, settings.iconMaxWidth)
  removeOtherSnippetRows(clonedElement, settings)

  if (result.image !== null && showsPreview(clonedElement) === false) {
    addPreview(clonedElement, result.image)
  }

  replaceSiteName(clonedElement, settings)

  for (const aHref of clonedElement.querySelectorAll('a')) {
    aHref.setAttribute('href', result.link)

    for (const attribute of settings.removedLinkAttributes) {
      aHref.removeAttribute(attribute)
    }
  }

  return clonedElement
}

export function hasResultToCopy(config:REXLocalSearchSiteConfiguration|undefined):boolean {
  return document.querySelector(copiedResultSettings(config).resultToCopy) !== null
}

export function writeTreatedResult(result:TreatedResult, replaced:HTMLElement, placement:TreatedPlacement, config:REXLocalSearchSiteConfiguration|undefined):HTMLElement|null {
  const settings = copiedResultSettings(config)
  const matches = document.querySelectorAll(settings.resultToCopy)

  console.log(`[rex-local-search:google] ${matches.length}`)

  let card:HTMLElement|null = null

  if (matches.length > 0) {
    const firstParent = (matches[0] as HTMLElement).parentElement

    if (firstParent !== null) {
      console.log(`[rex-local-search:google] have first parent`)

      card = copyFirstResult(result, firstParent, settings)

      placeCard(card, firstParent, replaced, placement)
    }
  }

  if (card === null) {
    console.warn('[rex-local-search:google] No card was made, so the element stays as it is.')

    return null
  }

  removeReplaced(replaced)

  for (const part of result.parts) {
    removeReplaced(part)
  }

  return card
}
