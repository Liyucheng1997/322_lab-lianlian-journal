import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Columns2, FilePlus2, Maximize, RotateCw, ScanLine, ShieldCheck, Sparkles, Trash2, Wand2, X } from 'lucide-react'
import { useUi, toast } from '../store/ui'
import { useCurrentJournal, useJournal, uid } from '../store/journal'
import { ENHANCE_MODES, FIT_PREFS, FULL_QUAD, GRANULARITY, canvasToBlob, detectQuad, loadImageFile, makeCanvas, quadRatio, rotateCanvas, rotateQuad, type FitPref, type Granularity, type Pt, type Quad } from '../lib/scan'
import { buildScanPages, renderPreview, type ScanSource } from '../lib/scanPages'
import { pdfToCanvases } from '../lib/pdf'
import type { ScanEnhance } from '../types'
import { useIsMobile } from '../lib/useMobile'

interface Item extends ScanSource { url: string }

async function displayUrl(c: HTMLCanvasElement) {
  const s = Math.min(1, 1400 / Math.max(c.width, c.height))
  const d = makeCanvas(c.width * s, c.height * s)
  const g = d.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(c, 0, 0, d.width, d.height)
  return URL.createObjectURL(await canvasToBlob(d, 'image/jpeg', 0.85))
}

function makeItem(name: string, canvas: HTMLCanvasElement, url: string, detect: boolean): Item {
  const quad = detect ? detectQuad(canvas) : FULL_QUAD
  const spread = quadRatio(quad, canvas.width, canvas.height) < 1
  return { id: uid(), name, canvas, quad, spread, url }
}

/** 拖动四个角调整纸张边缘 */
function QuadEditor({ item, onChange }: { item: Item; onChange: (q: Quad) => void }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const ratio = item.canvas.width / item.canvas.height
  const startDrag = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const r = boxRef.current!.getBoundingClientRect()
      const p: Pt = [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))]
      const q = [...item.quad] as Quad
      q[i] = p
      onChange(q)
    }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const pts = item.quad.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' ')
  return (
    <div className="quad-stage">
      <div ref={boxRef} className="quad-box" style={{ aspectRatio: `${ratio}`, ['--r' as string]: ratio }}>
        <img src={item.url} alt="" draggable={false} />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none">
          <path d={`M0,0H1000V1000H0Z M${pts.replace(/ /g, ' L')}Z`} fillRule="evenodd" className="quad-dim" />
          <polygon points={pts} className="quad-line" />
          {item.spread && (
            <line
              x1={(item.quad[0][0] + item.quad[1][0]) * 500} y1={(item.quad[0][1] + item.quad[1][1]) * 500}
              x2={(item.quad[3][0] + item.quad[2][0]) * 500} y2={(item.quad[3][1] + item.quad[2][1]) * 500}
              className="quad-fold"
            />
          )}
        </svg>
        {item.quad.map(([x, y], i) => (
          <div key={i} className="quad-handle" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onPointerDown={startDrag(i)} />
        ))}
      </div>
    </div>
  )
}

export function ScanImport() {
  const target0 = useUi((s) => s.scan)
  const closeScan = useUi((s) => s.closeScan)
  const journal = useCurrentJournal()
  const mobile = useIsMobile()
  const [items, setItems] = useState<Item[]>([])
  const [activeId, setActiveId] = useState('')
  const [mode, setMode] = useState<ScanEnhance>('shadow')
  const [split, setSplit] = useState(true)
  const [granularity, setGranularity] = useState<Granularity>('para')
  const [fit, setFit] = useState<FitPref>('auto')
  const [target, setTarget] = useState(target0 ?? 'new')
  const [title, setTitle] = useState(() => `纸质手账 · ${new Date().toLocaleDateString('zh-CN')}`)
  const [loading, setLoading] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [preview, setPreview] = useState('')
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items

  const active = items.find((i) => i.id === activeId) ?? items[0]
  const pageCount = items.reduce((n, i) => n + (i.spread ? 2 : 1), 0)

  useEffect(() => () => { for (const i of itemsRef.current) URL.revokeObjectURL(i.url) }, [])

  // 预览：改角点 / 画质 / 跨页后稍等一下再算
  const previewKey = active ? `${active.id}|${active.quad.flat().join(',')}|${active.spread}|${mode}|${fit}` : ''
  useEffect(() => {
    if (!active) return
    const t = window.setTimeout(() => {
      const c = renderPreview(active, mode, fit)
      setPreview(c.toDataURL('image/jpeg', 0.82))
    }, 160)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey])

  const addFiles = async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith('image/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name))
    if (!list.length) { toast('请选择照片（JPG / PNG / WebP）或 PDF', 'error'); return }
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    const added: Item[] = []
    try {
      for (let k = 0; k < list.length; k++) {
        const f = list[k]
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          setLoading(`正在读取 PDF：${f.name}`)
          const pages = await pdfToCanvases(f, (d, t) => setLoading(`正在读取 PDF：第 ${d} / ${t} 页`))
          for (let i = 0; i < pages.length; i++) added.push(makeItem(`${f.name} · ${i + 1}`, pages[i], await displayUrl(pages[i]), false))
        } else {
          setLoading(`正在读取照片 ${k + 1} / ${list.length}`)
          const c = await loadImageFile(f)
          added.push(makeItem(f.name, c, await displayUrl(c), true))
        }
      }
    } catch (e) {
      toast(`读取失败：${(e as Error).message}（iPhone 的 HEIC 照片请先转成 JPG）`, 'error')
    } finally {
      setLoading('')
    }
    if (added.length) {
      setItems((old) => [...old, ...added])
      if (!activeId) setActiveId(added[0].id)
    }
  }

  const patch = (id: string, p: Partial<Item>) => setItems((old) => old.map((i) => (i.id === id ? { ...i, ...p } : i)))
  const remove = (id: string) => {
    setItems((old) => {
      const it = old.find((i) => i.id === id)
      if (it) URL.revokeObjectURL(it.url)
      const rest = old.filter((i) => i.id !== id)
      if (activeId === id) setActiveId(rest[0]?.id ?? '')
      return rest
    })
  }
  const move = (id: string, d: -1 | 1) => setItems((old) => {
    const i = old.findIndex((x) => x.id === id), j = i + d
    if (i < 0 || j < 0 || j >= old.length) return old
    const next = [...old];[next[i], next[j]] = [next[j], next[i]]
    return next
  })
  const rotate = async () => {
    if (!active) return
    const c = rotateCanvas(active.canvas)
    const url = await displayUrl(c)
    URL.revokeObjectURL(active.url)
    patch(active.id, { canvas: c, url, quad: rotateQuad(active.quad) })
  }

  const run = async () => {
    if (!items.length || progress) return
    setProgress({ done: 0, total: items.length })
    try {
      const pages = []
      for (let i = 0; i < items.length; i++) {
        pages.push(...await buildScanPages(items[i], { enhance: mode, split, granularity, fit }))
        setProgress({ done: i + 1, total: items.length })
      }
      const st = useJournal.getState()
      if (target === 'new') {
        const id = st.createJournal('kraft', title.trim() || '纸质手账', pages)
        st.openJournal(id)
      } else {
        st.appendPages(pages, items[0]?.spread ?? false)
        useJournal.setState({ view: 'editor' })
      }
      toast(`已导入 ${pages.length} 页${split ? '，笔迹已拆成可移动的块' : ''}`, 'success')
      closeScan()
    } catch (e) {
      toast(`处理失败：${(e as Error).message}`, 'error')
      setProgress(null)
    }
  }

  const enhanceDesc = useMemo(() => ENHANCE_MODES.find((m) => m.id === mode)?.desc, [mode])

  return (
    <div className="modal-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget && !progress) closeScan() }}>
      <div
        className={`modal scan-modal ${mobile ? 'scan-mobile' : ''} ${over ? 'drag-over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); addFiles([...e.dataTransfer.files]) }}
      >
        <div className="modal-header">
          <div className="modal-title"><ScanLine size={20} strokeWidth={1.75} /> 扫描纸质手账</div>
          <button className="modal-x" onClick={closeScan} disabled={!!progress} aria-label="关闭"><X size={16} /></button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />

        {!items.length ? (
          <div className="scan-empty" onClick={() => fileRef.current?.click()}>
            <div className="scan-empty-ico"><ScanLine size={30} strokeWidth={1.5} /></div>
            <div className="scan-empty-title">{loading || (mobile ? '点这里拍照或选择照片' : '把手账照片拖到这里，或点击选择')}</div>
            <div className="scan-empty-sub">一页拍一张，也可以把摊开的左右两页拍成一张。支持 JPG / PNG / WebP，以及扫描 App 导出的 PDF。</div>
            <div className="scan-steps">
              <div><b>1</b>自动找纸张边缘，拉正透视</div>
              <div><b>2</b>去掉阴影，保留纸色和笔迹</div>
              <div><b>3</b>把字迹拆成可移动、可删改的块</div>
            </div>
            <div className="scan-privacy"><ShieldCheck size={14} /> 照片只在本机处理，不会上传</div>
          </div>
        ) : (
          <div className="scan-body">
            <div className="scan-list">
              {items.map((it, i) => (
                <div key={it.id} className={`scan-thumb ${active?.id === it.id ? 'active' : ''}`} onClick={() => setActiveId(it.id)}>
                  <img src={it.url} alt="" />
                  <span className="scan-thumb-no tabular">{i + 1}</span>
                  {it.spread && <span className="scan-thumb-tag">跨页</span>}
                  <div className="scan-thumb-ops">
                    <button title="上移" onClick={(e) => { e.stopPropagation(); move(it.id, -1) }}><ArrowUp size={12} /></button>
                    <button title="下移" onClick={(e) => { e.stopPropagation(); move(it.id, 1) }}><ArrowDown size={12} /></button>
                    <button title="移除" onClick={(e) => { e.stopPropagation(); remove(it.id) }}><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
              <button className="scan-add" onClick={() => fileRef.current?.click()} disabled={!!loading}>
                <FilePlus2 size={18} strokeWidth={1.75} />
                <span>{loading ? '读取中…' : '添加照片'}</span>
              </button>
            </div>

            <div className="scan-editor">
              {active && <QuadEditor item={active} onChange={(quad) => patch(active.id, { quad })} />}
              <div className="scan-editor-bar">
                <button className="btn btn-sm" onClick={rotate}><RotateCw size={14} /> 旋转</button>
                <button className="btn btn-sm" onClick={() => active && patch(active.id, { quad: detectQuad(active.canvas) })}><Wand2 size={14} /> 自动找边</button>
                <button className="btn btn-sm" onClick={() => active && patch(active.id, { quad: FULL_QUAD })}><Maximize size={14} /> 整张</button>
                <button className={`btn btn-sm ${active?.spread ? 'btn-on' : ''}`} onClick={() => active && patch(active.id, { spread: !active.spread })}><Columns2 size={14} /> 左右两页</button>
              </div>
              <div className="scan-editor-tip">{mobile ? '按住四个蓝点拖到纸张的四个角' : '拖动四个蓝点对准纸张的四个角'}</div>
            </div>

            <div className="scan-side">
              <div className="scan-preview">
                {preview ? <img src={preview} alt="预览" /> : <div className="spinner" />}
              </div>
              <div className="field">
                <div className="field-label">画质</div>
                <div className="seg seg-full">
                  {ENHANCE_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'active' : ''} onClick={() => setMode(m.id)}>{m.name}</button>)}
                </div>
                <div className="field-hint">{enhanceDesc}</div>
              </div>
              <div className="field">
                <div className="field-label">页面比例</div>
                <div className="seg seg-full">
                  {FIT_PREFS.map((f) => <button key={f.id} className={fit === f.id ? 'active' : ''} onClick={() => setFit(f.id)} title={f.desc}>{f.name}</button>)}
                </div>
              </div>
              <div className="field">
                <label className="switch-row">
                  <span><Sparkles size={14} /> 拆分笔迹，变成可编辑</span>
                  <input type="checkbox" className="switch" checked={split} onChange={(e) => setSplit(e.target.checked)} />
                </label>
                {split && (
                  <>
                    <div className="seg seg-full">
                      {GRANULARITY.map((g) => <button key={g.id} className={granularity === g.id ? 'active' : ''} onClick={() => setGranularity(g.id)}>{g.name}</button>)}
                    </div>
                    <div className="field-hint">每一块字迹、贴纸、照片都能单独拖动、缩放、删除；之后也能在页面面板里重新拆分或还原。</div>
                  </>
                )}
              </div>
              <div className="field">
                <div className="field-label">导入到</div>
                <div className="seg seg-full">
                  <button className={target === 'new' ? 'active' : ''} onClick={() => setTarget('new')}>新建一本</button>
                  <button className={target === 'append' ? 'active' : ''} onClick={() => setTarget('append')}>加到现有手账</button>
                </div>
                {target === 'new'
                  ? <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="手账名称" />
                  : <div className="field-hint">加到《{journal.title}》的末尾</div>}
              </div>
            </div>
          </div>
        )}

        <div className="modal-footer">
          <div className="modal-footer-note">
            {progress ? `正在处理 ${progress.done} / ${progress.total} 张…` : items.length ? `${items.length} 张照片 → ${pageCount} 页` : ''}
          </div>
          <button className="btn" onClick={closeScan} disabled={!!progress}>取消</button>
          <button className="btn btn-primary" disabled={!items.length || !!progress || !!loading} onClick={run}>
            {progress ? <><span className="spinner spinner-sm" /> 处理中</> : `导入 ${pageCount || ''} 页`}
          </button>
        </div>
        {progress && <div className="scan-progress"><div style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>}
      </div>
    </div>
  )
}
