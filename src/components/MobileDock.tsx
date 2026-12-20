import { useEffect } from 'react'
import { ArrowUpToLine, Check, Copy, Shapes, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { useCurrentJournal, useJournal } from '../store/journal'
import { useUi } from '../store/ui'
import { ToolButtons, ToolOptions } from './ToolPalette'
import { Sidebar } from './Sidebar'
import { RightPanel } from './PagePanel'

/** 手机版的上拉面板 */
function Sheet({ title, label, onClose, children }: { title: string; label?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet" role="dialog" aria-label={label ?? title}>
        <div className="sheet-grip" />
        <div className={`sheet-head ${title ? '' : 'sheet-head-bare'}`}>
          <span>{title}</span>
          <button className="modal-x" onClick={onClose} aria-label="关闭"><X size={16} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

export function MobileSheets() {
  const sheet = useUi((s) => s.sheet)
  const setSheet = useUi((s) => s.setSheet)
  const selected = useJournal((s) => s.selectedId)
  const close = () => setSheet(null)
  if (sheet === 'assets') return <Sheet title="添加素材" onClose={close}><Sidebar className="sheet-panel" /></Sheet>
  // 属性面板自带"第 N 页 / 文字 / 贴画"标题，这里不再重复
  if (sheet === 'inspector') return <Sheet title="" label={selected ? '属性' : '本页'} onClose={close}><RightPanel className="sheet-panel" /></Sheet>
  return null
}

/** 选中元素后浮在底栏上方的快捷操作 */
function SelectionBar() {
  const journal = useCurrentJournal()
  const selectedId = useJournal((s) => s.selectedId)
  const el = selectedId ? journal.pages.flatMap((p) => p.elements).find((e) => e.id === selectedId) : undefined
  if (!el) return null
  const { duplicateElement, reorderElement, removeElement, select } = useJournal.getState()
  return (
    <div className="tool-group dock-selection">
      <button className="pill-btn" onClick={() => useUi.getState().setSheet('inspector')}><SlidersHorizontal size={16} /> 属性</button>
      <button className="pill-btn" onClick={() => duplicateElement(el.id)}><Copy size={16} /> 复制</button>
      <button className="pill-btn" onClick={() => reorderElement(el.id, 'front')}><ArrowUpToLine size={16} /> 置顶</button>
      <button className="pill-btn danger" onClick={() => removeElement(el.id)}><Trash2 size={16} /> 删除</button>
      <button className="pill-btn" onClick={() => select(null)} aria-label="完成"><Check size={16} /></button>
    </div>
  )
}

/** 手机版编辑模式的底栏：素材 · 书写工具 · 属性 */
export function MobileDock() {
  const tool = useJournal((s) => s.tool)
  const sheet = useUi((s) => s.sheet)
  const setSheet = useUi((s) => s.setSheet)
  return (
    <div className="dock">
      <div className="dock-float">
        {tool === 'select' ? <SelectionBar /> : <ToolOptions />}
      </div>
      <div className="dock-bar">
        <button className={`dock-btn ${sheet === 'assets' ? 'active' : ''}`} onClick={() => setSheet(sheet === 'assets' ? null : 'assets')}>
          <Shapes size={20} strokeWidth={1.75} /><span>素材</span>
        </button>
        <span className="dock-sep" />
        <ToolButtons dock />
        <span className="dock-sep" />
        <button className={`dock-btn ${sheet === 'inspector' ? 'active' : ''}`} onClick={() => setSheet(sheet === 'inspector' ? null : 'inspector')}>
          <SlidersHorizontal size={20} strokeWidth={1.75} /><span>本页</span>
        </button>
      </div>
    </div>
  )
}
