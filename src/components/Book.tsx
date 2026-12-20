import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react'
import HTMLFlipBook from 'react-pageflip'
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { useCurrentJournal, useJournal } from '../store/journal'
import { templateById } from '../data/templates'
import { useAsset } from '../lib/db'
import { PageView } from './PageView'
import { useIsMobile } from '../lib/useMobile'

export const PAGE_W = 400
export const PAGE_H = 560

interface CoverProps { title: string; templateId: string; back?: boolean; peek?: string }
const Cover = forwardRef<HTMLDivElement, CoverProps>(function Cover({ title, templateId, back, peek }, ref) {
  const tpl = templateById(templateId)
  const peekUrl = useAsset(peek)
  return (
    <div ref={ref} className="page --hard" data-density="hard">
      <div className={`cover ${back ? 'back' : ''}`} style={{ ...tpl.cover, fontFamily: tpl.titleFont }}>
        <div className={`cover-spine ${back ? 'right' : 'left'}`} />
        {back ? (
          <>
            <div className="cover-title">The End</div>
            <div className="cover-sub">恋恋手账本</div>
          </>
        ) : (
          <>
            <div className="cover-label">JOURNAL</div>
            {peekUrl && <img className="cover-peek" src={peekUrl} alt="" />}
            <div className="cover-title">{title || '我的手账'}</div>
            <div className="cover-sub">{tpl.name} · LIANLIAN JOURNAL</div>
          </>
        )}
      </div>
    </div>
  )
})

// react-pageflip 的实例类型没有导出，这里只声明用到的方法
interface PageFlipApi {
  flipNext: () => void
  flipPrev: () => void
  turnToPage: (n: number) => void
  getCurrentPageIndex: () => number
  ui?: { getMousePos: (x: number, y: number) => { x: number; y: number } }
}
interface FlipBookHandle { pageFlip: () => PageFlipApi | undefined }

/** 让书本按舞台大小缩放；手机上一次只显示一页 */
function useFitScale(mode: 'edit' | 'read', single: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const calc = () => {
      const w = el.clientWidth - (single ? 24 : 56), h = el.clientHeight - (single ? 70 : 96)
      const max = single ? 1.6 : mode === 'read' ? 1.35 : 1.15
      setScale(Math.max(0.3, Math.min(max, w / (PAGE_W * (single ? 1 : 2)), h / PAGE_H)))
    }
    calc()
    const ro = new ResizeObserver(calc)
    ro.observe(el)
    return () => ro.disconnect()
  }, [mode, single])
  return [ref, scale] as const
}

export function Book() {
  const journal = useCurrentJournal()
  const mode = useJournal((s) => s.mode)
  const pageIndex = useJournal((s) => s.pageIndex)
  const setPageIndex = useJournal((s) => s.setPageIndex)
  const ref = useRef<FlipBookHandle | null>(null)
  const single = useIsMobile()
  const [stageRef, scale] = useFitScale(mode, single)
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  const bookKey = `${journal.id}-${journal.pages.length}-${mode}-${single ? 1 : 2}`
  const peek = journal.pages.find((p) => p.scan)?.scan?.original

  // 书籍页码：0 = 封面，1..n = 内页，n+1 = 封底
  const bookPage = Math.min(journal.pages.length + 1, pageIndex + 1)
  const n = journal.pages.length
  const spreadLabel = !single && pageIndex % 2 === 0 && pageIndex + 1 < n ? `${pageIndex + 1}–${pageIndex + 2}` : `${pageIndex + 1}`

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') ref.current?.pageFlip()?.flipNext()
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') ref.current?.pageFlip()?.flipPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 书本缩放后，修正 page-flip 的鼠标坐标（它直接用 clientX - rect.left）。
  // PageFlip 实例在 react-pageflip 内部异步创建（它的 onInit 注册得比 init 事件晚），
  // 所以在书上第一次按下指针时打补丁——pointerdown 总是先于 page-flip 自己监听的 mousedown/touchstart
  const patchMouse = () => {
    const ui = ref.current?.pageFlip()?.ui as (PageFlipApi['ui'] & { __scaled?: boolean }) | undefined
    if (!ui || ui.__scaled) return
    const orig = ui.getMousePos.bind(ui)
    ui.getMousePos = (x, y) => { const p = orig(x, y); return { x: p.x / scaleRef.current, y: p.y / scaleRef.current } }
    ui.__scaled = true
  }

  // 外部改变 pageIndex（比如工具栏跳页）时同步翻到对应页；书本自己翻页引起的变化不再反向同步
  // （否则翻到封底时 pageIndex 被夹到最后一页，书又会被拽回来）
  const fromFlip = useRef(false)
  useEffect(() => {
    if (fromFlip.current) { fromFlip.current = false; return }
    const fb = ref.current?.pageFlip()
    if (!fb) return
    const cur = fb.getCurrentPageIndex()
    const spread = (k: number) => (single ? k : k === 0 ? 0 : Math.floor((k - 1) / 2) * 2 + 1)
    if (spread(cur) !== spread(bookPage)) fb.turnToPage(bookPage)
  }, [bookPage, single])

  return (
    <div className="book-stage" ref={stageRef}>
      <div className="book-fit" style={{ width: PAGE_W * (single ? 1 : 2) * scale, height: PAGE_H * scale }}>
        <div className="book-scale" style={{ transform: `scale(${scale})`, width: PAGE_W * (single ? 1 : 2) }} onPointerDownCapture={patchMouse}>
          <HTMLFlipBook
            key={bookKey}
            ref={ref as never}
            className="book"
            style={{}}
            width={PAGE_W}
            height={PAGE_H}
            size="fixed"
            minWidth={PAGE_W}
            maxWidth={PAGE_W}
            minHeight={PAGE_H}
            maxHeight={PAGE_H}
            startPage={bookPage}
            drawShadow
            maxShadowOpacity={0.35}
            flippingTime={850}
            usePortrait={single}
            startZIndex={0}
            autoSize
            showCover
            mobileScrollSupport={false}
            clickEventForward={false}
            useMouseEvents={mode === 'read'}
            swipeDistance={30}
            showPageCorners={mode === 'read'}
            disableFlipByClick={false}
            onInit={patchMouse}
            onFlip={(e: { data: number }) => {
              const idx = Math.max(0, Math.min(journal.pages.length - 1, e.data - 1))
              if (idx !== useJournal.getState().pageIndex) { fromFlip.current = true; setPageIndex(idx) }
            }}
          >
            <Cover title={journal.title} templateId={journal.templateId} peek={peek} />
            {journal.pages.map((p, i) => (
              <PageView key={p.id} page={p} index={i} journalTemplateId={journal.templateId} side={i % 2 === 0 ? 'left' : 'right'} />
            ))}
            <Cover title={journal.title} templateId={journal.templateId} back />
          </HTMLFlipBook>
        </div>
      </div>
      <div className="book-nav">
        <button className="icon-btn" onClick={() => ref.current?.pageFlip()?.flipPrev()} title="上一页（←）"><ChevronLeft size={18} strokeWidth={1.75} /></button>
        <button className="nav-cover" onClick={() => ref.current?.pageFlip()?.turnToPage(0)} title="回到封面"><BookOpen size={14} strokeWidth={1.75} /></button>
        <span className="nav-label tabular">第 {spreadLabel} 页 <span className="muted">/ {n}</span></span>
        <button className="icon-btn" onClick={() => ref.current?.pageFlip()?.flipNext()} title="下一页（→）"><ChevronRight size={18} strokeWidth={1.75} /></button>
      </div>
    </div>
  )
}
