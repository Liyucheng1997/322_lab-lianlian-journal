import { useEffect } from 'react'
import { Toolbar } from './components/Toolbar'
import { Sidebar } from './components/Sidebar'
import { Book } from './components/Book'
import { Library } from './components/Library'
import { RightPanel } from './components/PagePanel'
import { ScanImport } from './components/ScanImport'
import { useJournal, type Tool } from './store/journal'
import { useUi } from './store/ui'
import { useIsMobile } from './lib/useMobile'
import { MobileDock, MobileSheets } from './components/MobileDock'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', p: 'pen', h: 'marker', c: 'tape', e: 'eraser' }

function Toasts() {
  const toasts = useUi((s) => s.toasts)
  return (
    <div className="toast-host">
      {toasts.map((t) => <div key={t.id} className={`toast show toast-${t.kind}`}>{t.text}</div>)}
    </div>
  )
}

function Editor() {
  const mode = useJournal((s) => s.mode)
  const tool = useJournal((s) => s.tool)
  const showLeft = useJournal((s) => s.showLeft)
  const showRight = useJournal((s) => s.showRight)
  const mobile = useIsMobile()
  const edit = mode === 'edit'
  if (mobile) {
    return (
      <div className={`app mobile ${edit ? 'is-edit' : 'is-read'}`}>
        <Toolbar />
        <main className="stage" onPointerDown={(e) => { if (e.target === e.currentTarget) useJournal.getState().select(null) }}>
          <Book />
        </main>
        {edit && <MobileDock />}
        {edit && <MobileSheets />}
      </div>
    )
  }
  const tip = !edit
    ? '拖动页角或点击页面翻页 · ← → 键翻页'
    : tool === 'select'
      ? '点击选中 · 拖动排版 · 双击文字修改 · Ctrl+Z 撤销'
      : tool === 'eraser' ? '在手写笔迹上划过即可擦除' : tool === 'tape' ? '修正带会用纸色盖住原稿上的字' : '直接在页面上书写，支持数位板压感'
  return (
    <div className={`app ${edit ? 'is-edit' : 'is-read'}`}>
      <Toolbar />
      <div className="workspace">
        {edit && showLeft && <Sidebar />}
        <main className="stage" onPointerDown={(e) => { if (e.target === e.currentTarget) useJournal.getState().select(null) }}>
          <Book />
          <div className="stage-tip">{tip}</div>
        </main>
        {edit && showRight && <RightPanel />}
      </div>
    </div>
  )
}

export default function App() {
  const hydrated = useJournal((s) => s.hydrated)
  const view = useJournal((s) => s.view)
  const scan = useUi((s) => s.scan)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (useUi.getState().scan) return
      const s = useJournal.getState()
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') { if (e.shiftKey) s.redo(); else s.undo(); e.preventDefault(); return }
      if (mod && k === 'y') { s.redo(); e.preventDefault(); return }
      if (s.view !== 'editor' || s.mode !== 'edit') return
      if (!mod && !e.altKey && TOOL_KEYS[k]) { s.setTool(TOOL_KEYS[k]); return }
      if (e.key === 'Escape') { if (s.tool !== 'select') s.setTool('select'); else s.select(null); return }
      if (!s.selectedId) return
      const j = s.journals.find((x) => x.id === s.currentId)
      const el = j?.pages.flatMap((p) => p.elements).find((x) => x.id === s.selectedId)
      if (!el) return
      if (e.key === 'Delete' || e.key === 'Backspace') { s.removeElement(el.id); e.preventDefault() }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = e.shiftKey ? 2 : 0.5
        const d = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] }[e.key]!
        s.updateElement(el.id, { x: el.x + d[0], y: el.y + d[1] })
        e.preventDefault(); e.stopImmediatePropagation()
      } else if (mod && k === 'd') { s.duplicateElement(el.id); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // 离开编辑器或切换编辑/翻阅时，收起手机版的上拉面板
  const mode = useJournal((s) => s.mode)
  useEffect(() => { useUi.getState().setSheet(null) }, [view, mode])

  if (!hydrated) return <div className="boot"><div className="spinner" /></div>
  return (
    <>
      {view === 'library' ? <Library /> : <Editor />}
      {scan && <ScanImport />}
      <Toasts />
    </>
  )
}
