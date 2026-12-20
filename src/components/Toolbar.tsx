import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, Download, Ellipsis, Moon, PanelLeft, PanelRight, PencilRuler, Redo2, ScanLine, Sun, Trash2, Undo2, Upload } from 'lucide-react'
import { useCurrentJournal, useJournal } from '../store/journal'
import { useUi, toast } from '../store/ui'
import { templateById } from '../data/templates'
import { exportJournal, importJournal } from '../lib/backup'
import { ToolPalette } from './ToolPalette'
import { useTheme } from '../lib/theme'
import { useIsMobile } from '../lib/useMobile'

export function Logo({ sub }: { sub?: string }) {
  return (
    <div className="brand">
      <div className="logo-mark">恋</div>
      <div className="brand-text">
        <div className="brand-name">恋恋手账本</div>
        <div className="brand-sub">{sub ?? 'LIANLIAN JOURNAL'}</div>
      </div>
    </div>
  )
}

export function ThemeButton() {
  const [theme, toggle] = useTheme()
  return (
    <button className="icon-btn" onClick={toggle} title={theme === 'dark' ? '浅色模式' : '深色模式'}>
      {theme === 'dark' ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={17} strokeWidth={1.75} />}
    </button>
  )
}

function MoreMenu({ mobile }: { mobile: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const journal = useCurrentJournal()
  const mode = useJournal((s) => s.mode)
  const [theme, toggleTheme] = useTheme()
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const item = (icon: React.ReactNode, label: string, fn: () => void, danger = false) => (
    <div className={`menu-item ${danger ? 'danger' : ''}`} onClick={() => { setOpen(false); fn() }}>
      <span className="menu-icon">{icon}</span><span className="menu-label">{label}</span>
    </div>
  )
  return (
    <div className="menu-anchor" ref={ref}>
      <button className={`icon-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} title="更多"><Ellipsis size={18} strokeWidth={1.75} /></button>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try {
          const j = await importJournal(f)
          useJournal.getState().addJournal(j)
          useJournal.getState().openJournal(j.id)
          toast(`已导入《${j.title}》`, 'success')
        } catch (err) { toast(`导入失败：${(err as Error).message}`, 'error') }
      }} />
      {open && (
        <div className="popover menu menu-right">
          {mobile && mode === 'edit' && item(<ScanLine size={15} />, '扫描纸质页，加到末尾', () => useUi.getState().openScan('append'))}
          {mobile && item(theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />, theme === 'dark' ? '浅色模式' : '深色模式', toggleTheme)}
          {mobile && <div className="menu-sep" />}
          {item(<Download size={15} />, '导出备份（含扫描图）', () => exportJournal(journal).then(() => toast('备份已导出', 'success')))}
          {item(<Upload size={15} />, '导入备份…', () => fileRef.current?.click())}
          <div className="menu-sep" />
          {item(<Trash2 size={15} />, '删除这本手账', () => {
            if (confirm(`删除手账《${journal.title}》？删除后可以按 Ctrl+Z 撤销。`)) { useJournal.getState().deleteJournal(journal.id); useJournal.getState().goLibrary() }
          }, true)}
        </div>
      )}
    </div>
  )
}

export function Toolbar() {
  const journal = useCurrentJournal()
  const mode = useJournal((s) => s.mode)
  const canUndo = useJournal((s) => s.past.length > 0)
  const canRedo = useJournal((s) => s.future.length > 0)
  const showLeft = useJournal((s) => s.showLeft)
  const showRight = useJournal((s) => s.showRight)
  const { renameJournal, setMode, goLibrary, undo, redo, togglePanel } = useJournal.getState()
  const openScan = useUi((s) => s.openScan)
  const mobile = useIsMobile()
  const scanned = journal.pages.some((p) => p.scan)

  const undoRedo = mode === 'edit' && (
    <>
      <button className="icon-btn" disabled={!canUndo} onClick={undo} title="撤销（Ctrl+Z）"><Undo2 size={mobile ? 19 : 17} strokeWidth={1.75} /></button>
      <button className="icon-btn" disabled={!canRedo} onClick={redo} title="重做（Ctrl+Shift+Z）"><Redo2 size={mobile ? 19 : 17} strokeWidth={1.75} /></button>
    </>
  )
  const modeSeg = (
    <div className="seg">
      <button className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')} title="编辑"><PencilRuler size={14} strokeWidth={1.75} />{!mobile && ' 编辑'}</button>
      <button className={mode === 'read' ? 'active' : ''} onClick={() => setMode('read')} title="翻阅"><BookOpen size={14} strokeWidth={1.75} />{!mobile && ' 翻阅'}</button>
    </div>
  )

  if (mobile) {
    return (
      <header className="titlebar titlebar-mobile">
        <button className="icon-btn" onClick={goLibrary} title="回到书架"><ChevronLeft size={22} strokeWidth={1.75} /></button>
        <div className="title-block">
          <input className="title-input" value={journal.title} onChange={(e) => renameJournal(e.target.value)} placeholder="手账标题" />
          <div className="title-sub">{scanned ? '纸质手账扫描' : templateById(journal.templateId).name} · {journal.pages.length} 页</div>
        </div>
        {undoRedo}
        {modeSeg}
        <MoreMenu mobile />
      </header>
    )
  }

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <button className="icon-btn" onClick={goLibrary} title="回到书架"><ChevronLeft size={20} strokeWidth={1.75} /></button>
        <div className="logo-mark small">恋</div>
        <div className="title-block">
          <input className="title-input" value={journal.title} onChange={(e) => renameJournal(e.target.value)} placeholder="手账标题" />
          <div className="title-sub">{scanned ? '纸质手账扫描' : templateById(journal.templateId).name} · {journal.pages.length} 页</div>
        </div>
      </div>

      <div className="titlebar-center">{mode === 'edit' && <ToolPalette />}</div>

      <div className="titlebar-right">
        {undoRedo}
        {mode === 'edit' && <span className="bar-sep" />}
        {modeSeg}
        {mode === 'edit' && (
          <>
            <button className="btn btn-primary btn-sm" onClick={() => openScan('append')} title="扫描纸质手账，加到这本的末尾"><ScanLine size={15} strokeWidth={1.75} /> 扫描添加</button>
            <span className="bar-sep" />
            <button className={`icon-btn ${showLeft ? 'on' : ''}`} onClick={() => togglePanel('left')} title="素材面板"><PanelLeft size={17} strokeWidth={1.75} /></button>
            <button className={`icon-btn ${showRight ? 'on' : ''}`} onClick={() => togglePanel('right')} title="属性面板"><PanelRight size={17} strokeWidth={1.75} /></button>
          </>
        )}
        <ThemeButton />
        <MoreMenu mobile={false} />
      </div>
    </header>
  )
}
