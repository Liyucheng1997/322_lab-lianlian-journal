import { create } from 'zustand'

export type ScanTarget = 'new' | 'append'
/** 手机版的上拉面板：素材 / 属性 */
export type Sheet = 'assets' | 'inspector' | null

interface Toast { id: number; text: string; kind: 'info' | 'success' | 'error' }

interface UiState {
  scan: ScanTarget | null
  sheet: Sheet
  toasts: Toast[]
  setSheet: (s: Sheet) => void
  openScan: (t: ScanTarget) => void
  closeScan: () => void
  toast: (text: string, kind?: Toast['kind']) => void
}

let seq = 0
export const useUi = create<UiState>()((set) => ({
  scan: null,
  sheet: null,
  toasts: [],
  setSheet: (sheet) => set({ sheet }),
  openScan: (scan) => set({ scan, sheet: null }),
  closeScan: () => set({ scan: null }),
  toast: (text, kind = 'info') => {
    const id = ++seq
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200)
  },
}))

export const toast = (text: string, kind?: Toast['kind']) => useUi.getState().toast(text, kind)
