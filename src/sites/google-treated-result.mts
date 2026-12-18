import { SnippetLine, TreatedPlacement, TreatedResult } from '../types.mjs'
import { runsText } from '../templates.mjs'

const PREVIEW_MIN_WIDTH = 48

const PREVIEW_SIZE = 92

const SITE_NAME = 'Google'

const BREADCRUMB_URL = 'https://www.google.com'

const RESULT_TO_COPY_SELECTOR = '.rex-local-search-result:has(h3):has([data-sncf="1"])'

const GOOGLE_LINK_ATTRIBUTES = ['ping', 'data-ved', 'jsname', 'jsaction']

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

function replaceSiteName(copy:HTMLElement) {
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

function replaceImages(original:HTMLElement, copy:HTMLElement, icon:string|null, preview:string|null) {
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

function removeOtherSnippetRows(copy:HTMLElement) {
  for (const row of copy.querySelectorAll('[data-sncf]:not([data-sncf="1"])')) {
    if (row.querySelector('[data-sncf="1"]') === null) {
      row.remove()
    }
  }
}

function copyFirstResult(result:TreatedResult, firstParent:HTMLElement):HTMLElement {
  const clonedElement:HTMLElement = firstParent.cloneNode(true) as HTMLElement

  clonedElement.classList.add('rex-local-search-collapsed')
  clonedElement.setAttribute('data-rex-local-search-kind', result.kind)

  if (result.containsAds) {
    clonedElement.setAttribute('data-rex-local-search-contains-ads', 'true')
  }

  const h3s = result.title.trim() === '' ? [] : clonedElement.querySelectorAll('h3')

  for (const h3 of h3s) {
    console.log(`[rex-local-search:google] Found title`)

    h3.innerText = result.title
  }

  const descs = clonedElement.querySelectorAll('[data-sncf="1"]')

  for (const desc of descs) {
    desc.replaceChildren(...snippetNodes(result.snippet))

    console.log(`[rex-local-search:google] Found description`)
  }

  const noTrans = clonedElement.querySelectorAll('.notranslate')

  for (const cite of clonedElement.querySelectorAll('cite')) {
    console.log(`[rex-local-search:google] Found breadcrumb`)

    replaceBreadcrumb(cite, result.breadcrumbPath)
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

  replaceImages(firstParent, clonedElement, result.icon, result.image)
  removeOtherSnippetRows(clonedElement)

  if (result.image !== null && showsPreview(clonedElement) === false) {
    addPreview(clonedElement, result.image)
  }

  replaceSiteName(clonedElement)

  for (const aHref of clonedElement.querySelectorAll('a')) {
    aHref.setAttribute('href', result.link)

    for (const attribute of GOOGLE_LINK_ATTRIBUTES) {
      aHref.removeAttribute(attribute)
    }
  }

  return clonedElement
}

export function hasResultToCopy():boolean {
  return document.querySelector(RESULT_TO_COPY_SELECTOR) !== null
}

export function writeTreatedResult(result:TreatedResult, replaced:HTMLElement, placement:TreatedPlacement):HTMLElement|null {
  const matches = document.querySelectorAll(RESULT_TO_COPY_SELECTOR)

  console.log(`[rex-local-search:google] ${matches.length}`)

  let card:HTMLElement|null = null

  if (matches.length > 0) {
    const firstParent = (matches[0] as HTMLElement).parentElement

    if (firstParent !== null) {
      console.log(`[rex-local-search:google] have first parent`)

      card = copyFirstResult(result, firstParent)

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
