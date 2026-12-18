export type RevealState = {
  ready_ms: number,
  revealed_ms: number|null,
  revealed_by: string|null,
  timed_out: boolean
}

function msSinceResponseStart():number {
  const navigation = window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined

  return window.performance.now() - (navigation?.responseStart ?? 0)
}

export function readRevealState():RevealState {
  const html = document.documentElement

  const revealed = html.classList.contains('rex-page-revealed')
  const revealedMs = html.getAttribute('data-rex-revealed-ms')

  return {
    ready_ms: Math.round(msSinceResponseStart()),
    revealed_ms: revealed && revealedMs !== null ? Number(revealedMs) : null,
    revealed_by: revealed ? html.getAttribute('data-rex-revealed-by') : null,
    timed_out: revealed
  }
}
