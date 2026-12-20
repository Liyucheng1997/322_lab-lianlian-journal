import { useState } from 'react'
import { Plus } from 'lucide-react'
import { TEMPLATES } from '../data/templates'
import { CATEGORY_NAMES, STICKERS, type StickerCategory, type StickerDef } from '../data/stickers'
import { useCurrentJournal, useJournal } from '../store/journal'
import { setDragPayload } from '../lib/dnd'
import { CustomStickerPanel } from './CustomStickerPanel'
import { FONTS } from './Inspector'
import { useUi } from '../store/ui'

/** 手机版：加完素材就收起面板，好看到效果 */
const closeSheet = () => useUi.getState().setSheet(null)

type Tab = 'templates' | 'stickers' | 'animated' | 'custom' | 'text'

const TABS: { id: Tab; name: string }[] = [
  { id: 'templates', name: '模板' },
  { id: 'stickers', name: '贴画' },
  { id: 'animated', name: '动态' },
  { id: 'custom', name: 'AI 贴画' },
  { id: 'text', name: '文字' },
]

function StickerCell({ def }: { def: StickerDef }) {
  const addElement = useJournal((s) => s.addElement)
  const w = def.aspect && def.aspect < 0.5 ? 45 : 22
  const add = () => {
    useJournal.getState().setTool('select')
    closeSheet()
    addElement({ kind: 'sticker', stickerId: def.id, x: 30 + Math.random() * 40, y: 30 + Math.random() * 40, w, rotation: Math.round(Math.random() * 20 - 10), animation: 'none' })
  }
  return (
    <div
      className="sticker-cell"
      title={`${def.name}（点击添加，或拖到页面上）`}
      draggable
      onDragStart={(e) => setDragPayload(e.dataTransfer, { kind: 'sticker', stickerId: def.id, w, animation: 'none' })}
      onClick={add}
    >
      {def.render()}
    </div>
  )
}

function TemplatesTab() {
  const journal = useCurrentJournal()
  const pageIndex = useJournal((s) => s.pageIndex)
  const setTemplate = useJournal((s) => s.setTemplate)
  const [scope, setScope] = useState<'all' | 'page'>('all')
  const currentPageTpl = journal.pages[pageIndex]?.templateId ?? journal.templateId
  const activeId = scope === 'all' ? journal.templateId : currentPageTpl
  return (
    <>
      <div className="seg seg-full" style={{ marginBottom: 14 }}>
        <button className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>整本手账</button>
        <button className={scope === 'page' ? 'active' : ''} onClick={() => setScope('page')}>仅第 {pageIndex + 1} 页</button>
      </div>
      <div className="template-grid">
        {TEMPLATES.map((t) => (
          <button key={t.id} className={`template-card ${activeId === t.id ? 'active' : ''}`} onClick={() => setTemplate(t.id, scope)}>
            <div className="thumb">
              <div className="thumb-cover" style={{ ...t.cover, fontFamily: t.titleFont }}>{t.name.slice(0, 2)}</div>
              <div className="paper" style={{ ...t.page, color: (t.page.color as string) ?? t.ink }}>{t.decor?.()}</div>
            </div>
            <div className="name">{t.name}</div>
            <div className="desc">{t.desc}</div>
          </button>
        ))}
      </div>
      <p className="field-hint" style={{ marginTop: 12 }}>扫描的纸质页保留原稿底图，不受模板影响；封面会跟着换。</p>
    </>
  )
}

function StickersTab() {
  const [cat, setCat] = useState<StickerCategory | 'all'>('all')
  const cats = (Object.keys(CATEGORY_NAMES) as StickerCategory[]).filter((c) => c !== 'animated')
  const list = STICKERS.filter((s) => s.category !== 'animated' && (cat === 'all' || s.category === cat))
  return (
    <>
      <div className="chips">
        <button className={`chip ${cat === 'all' ? 'active' : ''}`} onClick={() => setCat('all')}>全部</button>
        {cats.map((c) => <button key={c} className={`chip ${cat === c ? 'active' : ''}`} onClick={() => setCat(c)}>{CATEGORY_NAMES[c]}</button>)}
      </div>
      <div className="sticker-grid">{list.map((s) => <StickerCell key={s.id} def={s} />)}</div>
      <p className="field-hint" style={{ marginTop: 12 }}>点击添加到当前页，或直接拖到想要的位置。选中后拖动右下角缩放、顶部圆点旋转。</p>
    </>
  )
}

function AnimatedTab() {
  const list = STICKERS.filter((s) => s.category === 'animated')
  return (
    <>
      <div className="sticker-grid">{list.map((s) => <StickerCell key={s.id} def={s} />)}</div>
      <p className="field-hint" style={{ marginTop: 12 }}>任何贴画或文字，选中后都能在右侧“动效”里加上弹跳、漂浮、心跳等效果，可以和自带动画叠加。</p>
    </>
  )
}

function TextTab() {
  const addElement = useJournal((s) => s.addElement)
  const [text, setText] = useState('今天也是恋恋的一天 ♡')
  const [font, setFont] = useState(FONTS[0].id)
  const [color, setColor] = useState('#5a3a26')
  const [size, setSize] = useState(22)
  const add = () => {
    useJournal.getState().setTool('select')
    closeSheet()
    addElement({ kind: 'text', text, font, color, fontSize: size, align: 'left', x: 50, y: 30 + Math.random() * 30, w: 60, rotation: 0, animation: 'none' })
  }
  return (
    <div className="form-stack">
      <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <select className="input" value={font} onChange={(e) => setFont(e.target.value)}>
        {FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <div className="field-row">
        <div className="field-label">颜色</div>
        <input type="color" className="color-input" value={color} onChange={(e) => setColor(e.target.value)} />
        <input type="range" min={10} max={64} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        <span className="field-value tabular">{size}</span>
      </div>
      <div className="text-preview" style={{ fontFamily: font, color, fontSize: size }}>{text}</div>
      <button className="btn btn-primary btn-block" onClick={add}><Plus size={15} /> 添加到当前页</button>
      <p className="field-hint">添加后双击文字可以直接在页面上改。</p>
    </div>
  )
}

export function Sidebar({ className = 'side-card left-card', initialTab = 'templates' }: { className?: string; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  return (
    <aside className={className}>
      <div className="side-tabs">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.name}</button>)}
      </div>
      <div className="side-scroll">
        {tab === 'templates' && <TemplatesTab />}
        {tab === 'stickers' && <StickersTab />}
        {tab === 'animated' && <AnimatedTab />}
        {tab === 'custom' && <CustomStickerPanel />}
        {tab === 'text' && <TextTab />}
      </div>
    </aside>
  )
}
