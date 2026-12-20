import { useSyncExternalStore } from 'react'

/** 手机竖屏、平板竖屏（触屏且不宽）、手机横屏（触屏且很矮）都用手机布局 */
const QUERY = '(max-width: 760px), (pointer: coarse) and (max-width: 1100px), (pointer: coarse) and (max-height: 500px)'
const mql = typeof window !== 'undefined' ? window.matchMedia(QUERY) : null

const subscribe = (cb: () => void) => {
  mql?.addEventListener('change', cb)
  return () => mql?.removeEventListener('change', cb)
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => !!mql?.matches, () => false)
}
