import { create } from 'zustand'

export type ScanTarget = 'new' | 'append'

interface Toast { id: number; text: string; kind: 'info' | 'success' | 'error' }

interface UiState {
  scan: ScanTarget | null
  toasts: Toast[]
  openScan: (t: ScanTarget) => void
  closeScan: () => void
  toast: (text: string, kind?: Toast['kind']) => void
}

let seq = 0
export const useUi = create<UiState>()((set) => ({
  scan: null,
  toasts: [],
  openScan: (scan) => set({ scan }),
  closeScan: () => set({ scan: null }),
  toast: (text, kind = 'info') => {
    const id = ++seq
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200)
  },
}))

export const toast = (text: string, kind?: Toast['kind']) => useUi.getState().toast(text, kind)
