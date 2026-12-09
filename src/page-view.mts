const PAGE_VIEW_ID_ATTRIBUTE = 'data-rex-search-page-view-id'
const PAGE_VIEW_EVENT = 'rex-search-page-view'

export function waitForPageViewId(waitMs:number):Promise<string|null> {
  const current = document.documentElement.getAttribute(PAGE_VIEW_ID_ATTRIBUTE)

  if (current !== null) {
    return Promise.resolve(current)
  }

  return new Promise((resolve) => {
    let deadline = 0

    const finish = (pageViewId:string|null) => {
      document.removeEventListener(PAGE_VIEW_EVENT, onPageView)
      window.clearTimeout(deadline)

      resolve(pageViewId)
    }

    const onPageView = () => {
      finish(document.documentElement.getAttribute(PAGE_VIEW_ID_ATTRIBUTE))
    }

    document.addEventListener(PAGE_VIEW_EVENT, onPageView)

    whenShown(() => {
      deadline = window.setTimeout(() => {
        finish(null)
      }, waitMs)
    })
  })
}

export function onCacheRestore(listener:() => void):void {
  window.addEventListener('pageshow', (event:PageTransitionEvent) => {
    if (event.persisted === true) {
      listener()
    }
  })
}

function whenShown(start:() => void):void {
  if ((document as Document & { prerendering?: boolean }).prerendering === true) {
    document.addEventListener('prerenderingchange', () => start(), { once: true })
  } else {
    start()
  }
}
