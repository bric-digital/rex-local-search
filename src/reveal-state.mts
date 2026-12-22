export type RevealState = {
  ready_ms: number,
  revealed_ms: number|null,
  revealed_by: string|null,
  timed_out: boolean
}

const REVEALED_CLASS = 'rex-page-revealed'

function msSinceResponseStart():number {
  const navigation = window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined

  return window.performance.now() - (navigation?.responseStart ?? 0)
}

export function readRevealState():RevealState {
  const html = document.documentElement

  const revealed = html.classList.contains(REVEALED_CLASS)
  const revealedMs = html.getAttribute('data-rex-revealed-ms')

  return {
    ready_ms: Math.round(msSinceResponseStart()),
    revealed_ms: revealed && revealedMs !== null ? Number(revealedMs) : null,
    revealed_by: revealed ? html.getAttribute('data-rex-revealed-by') : null,
    timed_out: revealed
  }
}

// Resolves once, as soon as the page is marked as shown. ready_ms in the state is the moment the mark was seen.
export function whenRevealed():Promise<RevealState> {
  const html = document.documentElement

  if (html.classList.contains(REVEALED_CLASS)) {
    return Promise.resolve(readRevealState())
  }

  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (html.classList.contains(REVEALED_CLASS)) {
        observer.disconnect()

        resolve(readRevealState())
      }
    })

    observer.observe(html, { attributes: true, attributeFilter: ['class'] })
  })
}

// The computer clock at the reveal, for a state read just now by whenRevealed.
export function revealDateMs(reveal:RevealState):number {
  const msSinceReveal = reveal.revealed_ms === null ? 0 : reveal.ready_ms - reveal.revealed_ms

  return Date.now() - msSinceReveal
}
