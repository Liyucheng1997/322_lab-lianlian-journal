import { create } from 'zustand'
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware'
import type { InkStroke, Journal, JournalElement, JournalPage } from '../types'
import { deleteAssets, isAssetRef, kvGet, kvSet, listAssetIds, ASSET_PREFIX } from '../lib/db'

export const uid = () => Math.random().toString(36).slice(2, 10)

export function makePage(): JournalPage {
  return { id: uid(), elements: [] }
}

function makeJournal(templateId: string, title = '我的恋恋手账', pages?: JournalPage[]): Journal {
  const now = Date.now()
  return { id: uid(), title, templateId, pages: pages ?? [makePage(), makePage(), makePage(), makePage()], createdAt: now, updatedAt: now }
}

export type Tool = 'select' | 'pen' | 'marker' | 'tape' | 'eraser'
export interface PenPrefs { color: string; size: number }

interface Persisted {
  journals: Journal[]
  currentId: string
  view: 'library' | 'editor'
  pen: PenPrefs
  marker: PenPrefs
  tapeSize: number
  showLeft: boolean
  showRight: boolean
}

interface State extends Persisted {
  pageIndex: number
  selectedId: string | null
  mode: 'edit' | 'read'
  tool: Tool
  past: Journal[][]
  future: Journal[][]
  hydrated: boolean
  // ── 视图 ──
  openJournal: (id: string, pageIndex?: number) => void
  goLibrary: () => void
  togglePanel: (side: 'left' | 'right') => void
  // ── 手账本 ──
  createJournal: (templateId: string, title?: string, pages?: JournalPage[]) => string
  deleteJournal: (id: string) => void
  addJournal: (j: Journal) => void
  renameJournal: (title: string) => void
  setTemplate: (templateId: string, scope: 'all' | 'page') => void
  // ── 页 ──
  addPage: () => void
  removePage: () => void
  setPageIndex: (i: number) => void
  appendPages: (pages: JournalPage[], alignLeft: boolean) => void
  patchPage: (pageId: string, fn: (p: JournalPage) => JournalPage, key?: string) => void
  // ── 元素 ──
  addElement: (el: Omit<JournalElement, 'id' | 'z'>, pageIndex?: number) => string
  updateElement: (id: string, patch: Partial<JournalElement>) => void
  replaceElement: (id: string, el: Omit<JournalElement, 'id' | 'z'>) => void
  removeElement: (id: string) => void
  duplicateElement: (id: string) => void
  reorderElement: (id: string, dir: 'front' | 'back') => void
  select: (id: string | null) => void
  setMode: (m: 'edit' | 'read') => void
  // ── 手写 ──
  setTool: (t: Tool) => void
  setPen: (which: 'pen' | 'marker', patch: Partial<PenPrefs>) => void
  setTapeSize: (n: number) => void
  addStroke: (pageIndex: number, s: InkStroke) => void
  eraseStrokes: (pageIndex: number, ids: string[], gesture: string) => void
  clearStrokes: (pageIndex: number) => void
  // ── 撤销 ──
  undo: () => void
  redo: () => void
}

const first = makeJournal('classic-grid')
const HISTORY_LIMIT = 60

// ───────── 持久化：IndexedDB，写入防抖；首次启动从旧版 localStorage 迁移 ─────────
const STORE_KEY = 'lianlian-journal-v1'
let pendingValue: StorageValue<Persisted> | null = null
let writeTimer: number | undefined
const flush = () => {
  if (writeTimer) { window.clearTimeout(writeTimer); writeTimer = undefined }
  if (!pendingValue) return
  const v = pendingValue
  pendingValue = null
  kvSet(STORE_KEY, JSON.stringify(v)).catch((e) => console.error('保存失败', e))
}
window.addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })

const storage: PersistStorage<Persisted> = {
  getItem: async (name) => {
    let raw = await kvGet(name).catch(() => undefined)
    if (raw == null) {
      const legacy = localStorage.getItem(name)
      if (legacy) { raw = legacy; await kvSet(name, legacy).catch(() => {}) }
    }
    return raw ? (JSON.parse(raw) as StorageValue<Persisted>) : null
  },
  setItem: (_name, value) => {
    pendingValue = value
    if (writeTimer) window.clearTimeout(writeTimer)
    writeTimer = window.setTimeout(flush, 400)
  },
  removeItem: () => {},
}

/** 收集所有被引用的图片资源 id */
export function referencedAssets(journals: Journal[]): Set<string> {
  const set = new Set<string>()
  const add = (ref?: string) => { if (isAssetRef(ref)) set.add(ref.slice(ASSET_PREFIX.length)) }
  for (const j of journals) for (const p of j.pages) {
    add(p.background); add(p.scan?.original)
    for (const e of p.elements) add(e.src)
  }
  return set
}

async function collectGarbage(journals: Journal[]) {
  const used = referencedAssets(journals)
  const all = await listAssetIds()
  await deleteAssets(all.filter((id) => !used.has(id)))
}

let lastKey = ''
let lastTime = 0

export const useJournal = create<State>()(
  persist(
    (set, get) => {
      /** 记录一步撤销历史。同一 key 在 1.2 秒内的连续修改（拖动、输入）合并为一步 */
      const record = (key?: string) => {
        const now = Date.now()
        if (key && key === lastKey && now - lastTime < 1200) { lastTime = now; return }
        lastKey = key ?? ''
        lastTime = now
        set((s) => ({ past: [...s.past.slice(-(HISTORY_LIMIT - 1)), s.journals], future: [] }))
      }
      const current = () => get().journals.find((x) => x.id === get().currentId) ?? get().journals[0]
      const patchJournal = (fn: (j: Journal) => Journal, key?: string) => {
        record(key)
        set((s) => ({ journals: s.journals.map((j) => (j.id === s.currentId ? { ...fn(j), updatedAt: Date.now() } : j)) }))
      }
      const patchPage = (pageId: string, fn: (p: JournalPage) => JournalPage, key?: string) =>
        patchJournal((j) => ({ ...j, pages: j.pages.map((p) => (p.id === pageId ? fn(p) : p)) }), key)
      const findPageOf = (elId: string) => current()?.pages.find((p) => p.elements.some((e) => e.id === elId))
      const restore = (journals: Journal[]) => {
        const s = get()
        const currentId = journals.some((j) => j.id === s.currentId) ? s.currentId : journals[0].id
        const j = journals.find((x) => x.id === currentId)!
        return { journals, currentId, selectedId: null, pageIndex: Math.min(s.pageIndex, j.pages.length - 1) }
      }

      return {
        journals: [first],
        currentId: first.id,
        view: 'library',
        pen: { color: '#2b2b2b', size: 2.4 },
        marker: { color: '#ffd84d', size: 14 },
        tapeSize: 14,
        showLeft: true,
        showRight: true,
        pageIndex: 0,
        selectedId: null,
        mode: 'edit',
        tool: 'select',
        past: [],
        future: [],
        hydrated: false,

        openJournal: (id, pageIndex = 0) => set({ currentId: id, pageIndex, selectedId: null, view: 'editor', tool: 'select' }),
        goLibrary: () => set({ view: 'library', selectedId: null, tool: 'select' }),
        togglePanel: (side) => set((s) => (side === 'left' ? { showLeft: !s.showLeft } : { showRight: !s.showRight })),

        createJournal: (templateId, title, pages) => {
          record()
          const j = makeJournal(templateId, title, pages)
          set((s) => ({ journals: [...s.journals, j], currentId: j.id, pageIndex: 0, selectedId: null }))
          return j.id
        },
        addJournal: (j) => {
          record()
          set((s) => ({ journals: [...s.journals, j] }))
        },
        deleteJournal: (id) => {
          record()
          set((s) => {
            const rest = s.journals.filter((j) => j.id !== id)
            const list = rest.length ? rest : [makeJournal('classic-grid')]
            return { journals: list, currentId: s.currentId === id ? list[0].id : s.currentId, pageIndex: 0, selectedId: null }
          })
        },
        renameJournal: (title) => patchJournal((j) => ({ ...j, title }), 'rename'),
        setTemplate: (templateId, scope) => {
          if (scope === 'all') patchJournal((j) => ({ ...j, templateId, pages: j.pages.map((p) => ({ ...p, templateId: undefined })) }))
          else {
            const page = current()?.pages[get().pageIndex]
            if (page) patchPage(page.id, (p) => ({ ...p, templateId }))
          }
        },

        addPage: () => {
          patchJournal((j) => ({ ...j, pages: [...j.pages, makePage(), makePage()] }))
          set({ pageIndex: current().pages.length - 2 })
        },
        removePage: () => {
          const j = current()
          if (j.pages.length <= 2) return
          const idx = get().pageIndex
          patchJournal((jj) => ({ ...jj, pages: jj.pages.filter((_, i) => i !== idx) }))
          set({ pageIndex: Math.max(0, Math.min(idx, j.pages.length - 2)), selectedId: null })
        },
        setPageIndex: (i) => set({ pageIndex: i, selectedId: null }),
        appendPages: (pages, alignLeft) => {
          const j = current()
          const pad = alignLeft && j.pages.length % 2 === 1 ? [makePage()] : []
          const start = j.pages.length + pad.length
          patchJournal((jj) => ({ ...jj, pages: [...jj.pages, ...pad, ...pages] }))
          set({ pageIndex: start, selectedId: null })
        },
        patchPage,

        addElement: (el, pageIndex) => {
          const page = current().pages[pageIndex ?? get().pageIndex]
          if (!page) return ''
          const id = uid()
          const z = page.elements.reduce((m, e) => Math.max(m, e.z), 0) + 1
          patchPage(page.id, (p) => ({ ...p, elements: [...p.elements, { ...el, id, z }] }))
          set({ selectedId: id })
          return id
        },
        updateElement: (id, patch) => {
          const page = findPageOf(id)
          if (page) patchPage(page.id, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) }), `upd:${id}:${Object.keys(patch).sort().join(',')}`)
        },
        replaceElement: (id, el) => {
          const page = findPageOf(id)
          if (page) patchPage(page.id, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? { ...el, id, z: e.z } : e)) }))
        },
        removeElement: (id) => {
          const page = findPageOf(id)
          if (page) patchPage(page.id, (p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) }))
          if (get().selectedId === id) set({ selectedId: null })
        },
        duplicateElement: (id) => {
          const page = findPageOf(id)
          const el = page?.elements.find((e) => e.id === id)
          if (!page || !el) return
          const nid = uid()
          const z = page.elements.reduce((m, e) => Math.max(m, e.z), 0) + 1
          patchPage(page.id, (p) => ({ ...p, elements: [...p.elements, { ...el, id: nid, z, x: Math.min(95, el.x + 6), y: Math.min(95, el.y + 6) }] }))
          set({ selectedId: nid })
        },
        reorderElement: (id, dir) => {
          const page = findPageOf(id)
          if (!page) return
          const zs = page.elements.map((e) => e.z)
          const z = dir === 'front' ? Math.max(...zs) + 1 : Math.min(...zs) - 1
          patchPage(page.id, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? { ...e, z } : e)) }))
        },
        select: (id) => set({ selectedId: id }),
        setMode: (mode) => set({ mode, selectedId: null, tool: 'select' }),

        setTool: (tool) => set({ tool, selectedId: tool === 'select' ? get().selectedId : null }),
        setPen: (which, patch) => set((s) => (which === 'pen' ? { pen: { ...s.pen, ...patch } } : { marker: { ...s.marker, ...patch } })),
        setTapeSize: (tapeSize) => set({ tapeSize }),
        addStroke: (pageIndex, stroke) => {
          const page = current().pages[pageIndex]
          if (page) patchPage(page.id, (p) => ({ ...p, strokes: [...(p.strokes ?? []), stroke] }))
        },
        eraseStrokes: (pageIndex, ids, gesture) => {
          const page = current().pages[pageIndex]
          if (!page || !ids.length) return
          const drop = new Set(ids)
          patchPage(page.id, (p) => ({ ...p, strokes: (p.strokes ?? []).filter((s) => !drop.has(s.id)) }), `erase:${gesture}`)
        },
        clearStrokes: (pageIndex) => {
          const page = current().pages[pageIndex]
          if (page?.strokes?.length) patchPage(page.id, (p) => ({ ...p, strokes: [] }))
        },

        undo: () => {
          const s = get()
          if (!s.past.length) return
          lastKey = ''
          const prev = s.past[s.past.length - 1]
          set({ past: s.past.slice(0, -1), future: [...s.future, s.journals], ...restore(prev) })
        },
        redo: () => {
          const s = get()
          if (!s.future.length) return
          lastKey = ''
          const next = s.future[s.future.length - 1]
          set({ future: s.future.slice(0, -1), past: [...s.past, s.journals], ...restore(next) })
        },
      }
    },
    {
      name: STORE_KEY,
      version: 2,
      storage,
      partialize: (s) => ({
        journals: s.journals, currentId: s.currentId, view: s.view,
        pen: s.pen, marker: s.marker, tapeSize: s.tapeSize, showLeft: s.showLeft, showRight: s.showRight,
      }),
      migrate: (persisted) => persisted as Persisted,
      onRehydrateStorage: () => (state) => {
        useJournal.setState({ hydrated: true })
        if (state) collectGarbage(state.journals).catch(() => {})
      },
    },
  ),
)

export const useCurrentJournal = () => useJournal((s) => s.journals.find((j) => j.id === s.currentId) ?? s.journals[0])
