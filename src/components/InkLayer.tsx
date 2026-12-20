import { memo, useRef, useState } from 'react'
import type { InkStroke } from '../types'
import { useJournal, uid } from '../store/journal'
import { hitStroke, strokePath } from '../lib/ink'
import { PAGE_H, PAGE_W } from '../lib/scan'

interface Props {
  strokes: InkStroke[]
  pageIndex: number
  paperColor: string
  getRect: () => DOMRect
}

const StrokePath = memo(function StrokePath({ s }: { s: InkStroke }) {
  return (
    <path
      d={strokePath(s)}
      fill={s.color}
      opacity={s.tool === 'marker' ? 0.42 : 1}
      style={s.tool === 'marker' ? { mixBlendMode: 'multiply' } : undefined}
    />
  )
})

/** 页面上的手写层：钢笔 / 荧光笔 / 修正带 / 橡皮擦 */
export function InkLayer({ strokes, pageIndex, paperColor, getRect }: Props) {
  const tool = useJournal((s) => s.tool)
  const mode = useJournal((s) => s.mode)
  const drawing = mode === 'edit' && tool !== 'select'
  const [live, setLive] = useState<InkStroke | null>(null)
  const [eraserAt, setEraserAt] = useState<[number, number] | null>(null)
  const liveRef = useRef<InkStroke | null>(null)

  const toPage = (e: { clientX: number; clientY: number }) => {
    const r = getRect()
    return [((e.clientX - r.left) / r.width) * PAGE_W, ((e.clientY - r.top) / r.height) * PAGE_H] as const
  }
  const pressureOf = (e: React.PointerEvent | PointerEvent) => (e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5)

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const st = useJournal.getState()
    if (st.pageIndex !== pageIndex) useJournal.setState({ pageIndex })
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const [x, y] = toPage(e)

    if (tool === 'eraser') {
      const gesture = uid()
      const erase = (px: number, py: number) => {
        const cur = useJournal.getState().journals.find((j) => j.id === useJournal.getState().currentId)?.pages[pageIndex]?.strokes ?? []
        const hits = cur.filter((s) => hitStroke(s, px, py, 6)).map((s) => s.id)
        if (hits.length) useJournal.getState().eraseStrokes(pageIndex, hits, gesture)
      }
      erase(x, y)
      setEraserAt([x, y])
      const move = (ev: PointerEvent) => { const [px, py] = toPage(ev); setEraserAt([px, py]); erase(px, py) }
      const up = () => {
        setEraserAt(null)
        target.removeEventListener('pointermove', move)
        target.removeEventListener('pointerup', up)
        target.removeEventListener('pointercancel', up)
      }
      target.addEventListener('pointermove', move)
      target.addEventListener('pointerup', up)
      target.addEventListener('pointercancel', up)
      return
    }

    const prefs = tool === 'pen' ? st.pen : tool === 'marker' ? st.marker : { color: paperColor, size: st.tapeSize }
    const stroke: InkStroke = { id: uid(), tool: tool as InkStroke['tool'], color: prefs.color, size: prefs.size, points: [x, y, pressureOf(e)] }
    liveRef.current = stroke
    setLive(stroke)
    const move = (ev: PointerEvent) => {
      const s = liveRef.current
      if (!s) return
      const evs = ev.getCoalescedEvents?.() ?? [ev]
      const pts = [...s.points]
      for (const ce of evs) {
        const [px, py] = toPage(ce)
        pts.push(+px.toFixed(1), +py.toFixed(1), +pressureOf(ce).toFixed(2))
      }
      liveRef.current = { ...s, points: pts }
      setLive(liveRef.current)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      const s = liveRef.current
      liveRef.current = null
      setLive(null)
      if (s) useJournal.getState().addStroke(pageIndex, s)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  if (!strokes.length && !drawing) return null
  return (
    <svg
      className={`ink-layer ${drawing ? `drawing tool-${tool}` : ''}`}
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      preserveAspectRatio="none"
      onPointerDown={onDown}
    >
      {strokes.map((s) => <StrokePath key={s.id} s={s} />)}
      {live && <StrokePath s={live} />}
      {eraserAt && <circle cx={eraserAt[0]} cy={eraserAt[1]} r={6} className="eraser-cursor" />}
    </svg>
  )
}
