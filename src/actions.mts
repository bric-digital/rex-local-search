import { FoundElement, LocalSearchSite, REXLocalSearchCollapseAction, REXLocalSearchPageElementRule, TreatedResult } from './types.mjs'
import { hasResultToCopy, writeTreatedResult } from './sites/google-treated-result.mjs'

export const DEFAULT_WAIT_MS = 1000

const COLLAPSE_ACTION = 'collapse_local_serp'

const TREATED_ATTRIBUTE = 'data-rex-local-search-treated'

const TAGGING_DONE_CLASS = 'rex-page-manipulation-done'

const TAGGING_SETTLE_MS = 300

export function actionSelector(action:REXLocalSearchCollapseAction, engine:string):string|null {
  if (action.selectors !== undefined && action.selectors[engine] !== undefined) {
    return action.selectors[engine]
  }

  if (action.selector !== undefined) {
    return action.selector
  }

  return null
}

function matchingElements(selector:string):HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)]
}

function taggingIsDone():boolean {
  return document.documentElement.classList.contains(TAGGING_DONE_CLASS)
}

export function isValidSelector(selector:string):boolean {
  try {
    document.createDocumentFragment().querySelector(selector)

    return true
  } catch {
    return false
  }
}

export function waitForElements(selector:string, deadlineMs:number):Promise<HTMLElement[]> {
  return new Promise((resolve) => {
    if (isValidSelector(selector) === false) {
      console.warn(`[rex-local-search] Invalid selector: ${selector}`)

      resolve([])

      return
    }

    const currentMatches = matchingElements(selector)

    if (currentMatches.length > 0) {
      resolve(currentMatches)

      return
    }

    const remainingMs = deadlineMs - Date.now()

    if (remainingMs <= 0) {
      resolve([])

      return
    }

    let deadlineTimeout = 0
    let settleTimeout = 0

    const finish = (matches:HTMLElement[]) => {
      observer.disconnect()
      window.clearTimeout(deadlineTimeout)
      window.clearTimeout(settleTimeout)

      resolve(matches)
    }

    const finishWhenTaggingSettles = () => {
      if (taggingIsDone() === false) {
        return
      }

      window.clearTimeout(settleTimeout)

      settleTimeout = window.setTimeout(() => finish(matchingElements(selector)), TAGGING_SETTLE_MS)
    }

    const observer = new MutationObserver(() => {
      const matches = matchingElements(selector)

      if (matches.length > 0) {
        finish(matches)

        return
      }

      finishWhenTaggingSettles()
    })

    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })

    deadlineTimeout = window.setTimeout(() => finish([]), remainingMs)

    finishWhenTaggingSettles()
  })
}

function describeElement(site:LocalSearchSite, element:HTMLElement, action:REXLocalSearchCollapseAction):TreatedResult|null {
  try {
    return site.treatedResultFor(element, action)
  } catch (error) {
    console.warn(`[rex-local-search] Could not read the ${action.kind} element.`, error)

    return null
  }
}

function treatElement(site:LocalSearchSite, element:HTMLElement, action:REXLocalSearchCollapseAction):boolean {
  if (hasResultToCopy(site.config) === false) {
    console.warn(`[rex-local-search] No result to copy, so the ${action.kind} element stays as it is.`)

    return false
  }

  const result = describeElement(site, element, action)

  if (result === null) {
    console.warn(`[rex-local-search] ${site.name()} cannot describe the ${action.kind} element, so it stays as it is.`)

    return false
  }

  element.setAttribute(TREATED_ATTRIBUTE, action.kind)

  writeTreatedResult(result, element, result.placement, site.config)

  return true
}

function handleElement(site:LocalSearchSite, element:HTMLElement, action:REXLocalSearchCollapseAction, change:boolean):boolean {
  if (element.hasAttribute(TREATED_ATTRIBUTE)) {
    return false
  }

  if (change === false) {
    element.setAttribute(TREATED_ATTRIBUTE, action.kind)

    return true
  }

  return treatElement(site, element, action)
}

export function handleFound(site:LocalSearchSite, found:FoundElement[], change:boolean):HTMLElement[] {
  const handled:HTMLElement[] = []

  for (const { element, action } of found) {
    try {
      if (handleElement(site, element, action, change)) {
        handled.push(element)
      }
    } catch (error) {
      console.warn('[rex-local-search] An action failed, so its elements stay as they are.', error)
    }
  }

  return handled
}

function startAction(site:LocalSearchSite, action:REXLocalSearchCollapseAction, deadlineMs:number):Promise<FoundElement[]> {
  if (action.action !== COLLAPSE_ACTION) {
    console.warn(`[rex-local-search] Unknown action skipped: ${action.action}`)

    return Promise.resolve([])
  }

  const selector = actionSelector(action, site.identifier())

  if (selector === null) {
    console.warn(`[rex-local-search] The ${action.kind} action has no selector for ${site.identifier()}.`)

    return Promise.resolve([])
  }

  return waitForElements(selector, deadlineMs).then((elements) => {
    return elements.map((element) => {
      return { element: element, action: action }
    })
  })
}

function findForAction(site:LocalSearchSite, action:REXLocalSearchCollapseAction, deadlineMs:number):Promise<FoundElement[]> {
  return Promise.resolve()
    .then(() => startAction(site, action, deadlineMs))
    .catch((error) => {
      console.warn('[rex-local-search] An action failed, so its elements stay as they are.', error)

      return []
    })
}

function isUsableRule(rule:REXLocalSearchPageElementRule):boolean {
  if (typeof rule.base_url !== 'string') {
    console.warn('[rex-local-search] A page_elements rule without base_url is skipped.')

    return false
  }

  if (Array.isArray(rule.actions) === false) {
    console.warn(`[rex-local-search] The page_elements rule for ${rule.base_url} has no actions and is skipped.`)

    return false
  }

  return true
}

function ruleApplies(rule:REXLocalSearchPageElementRule):boolean {
  return window.location.href.toLowerCase().includes(rule.base_url.toLowerCase())
}

function applicableActions(rules:REXLocalSearchPageElementRule[]):REXLocalSearchCollapseAction[] {
  const actions:REXLocalSearchCollapseAction[] = []

  for (const rule of rules) {
    if (isUsableRule(rule) === false || ruleApplies(rule) === false) {
      continue
    }

    actions.push(...rule.actions)
  }

  return actions
}

function flatten<T>(lists:T[][]):T[] {
  const items:T[] = []

  for (const list of lists) {
    items.push(...list)
  }

  return items
}

export function findElements(site:LocalSearchSite, rules:REXLocalSearchPageElementRule[], waitMs:number):Promise<FoundElement[]> {
  const deadlineMs = Date.now() + waitMs

  const finds = applicableActions(rules).map((action) => findForAction(site, action, deadlineMs))

  return Promise.all(finds).then(flatten)
}
