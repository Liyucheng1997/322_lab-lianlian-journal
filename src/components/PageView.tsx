import { forwardRef, useRef, useState } from 'react'
import type { JournalPage } from '../types'
import { templateById } from '../data/templates'
import { useJournal } from '../store/journal'
import { ElementView } from './ElementView'
import { InkLayer } from './InkLayer'
import { readDragPayload } from '../lib/dnd'
import { useAsset } from '../lib/db'
import { paperColorFromCss } from '../lib/ink'

interface Props {
  page: JournalPage
  index: number
  journalTemplateId: string
  side: 'left' | 'right'
}

export const PageView = forwardRef<HTMLDivElement, Props>(function PageView({ page, index, journalTemplateId, side }, ref) {
  const tpl = templateById(page.templateId ?? journalTemplateId)
  const mode = useJournal((s) => s.mode)
  const tool = useJournal((s) => s.tool)
  const selectedId = useJournal((s) => s.selectedId)
  const pageIndex = useJournal((s) => s.pageIndex)
  const select = useJournal((s) => s.select)
  const addElement = useJournal((s) => s.addElement)
  const innerRef = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const bgUrl = useAsset(page.background)
  const editable = mode === 'edit'
  const isActive = editable && pageIndex === index
  const scanned = !!page.background
  const paperColor = page.scan?.paperColor ?? paperColorFromCss(tpl.page.background ?? tpl.page.backgroundColor)

  const getRect = () => innerRef.current!.getBoundingClientRect()
  const pageStyle = scanned
    ? { background: paperColor, color: tpl.ink }
    : { ...tpl.page, color: (tpl.page.color as string) ?? tpl.ink }

  return (
    <div ref={ref} className={`page ${isActive ? 'active-page' : ''} ${over ? 'drop-target' : ''}`}>
      <div
        ref={innerRef}
        className="page-inner"
        style={pageStyle}
        onPointerDown={() => {
          if (!editable) return
          select(null)
          if (pageIndex !== index) useJournal.setState({ pageIndex: index })
        }}
        onDragOver={(e) => { if (editable) { e.preventDefault(); setOver(true) } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false)
          if (!editable) return
          const payload = readDragPayload(e.dataTransfer)
          if (!payload) return
          e.preventDefault()
          const r = getRect()
          const x = ((e.clientX - r.left) / r.width) * 100
          const y = ((e.clientY - r.top) / r.height) * 100
          addElement({ ...payload, x, y, rotation: 0 }, index)
        }}
      >
        {scanned
          ? bgUrl && <img className="page-scan" src={bgUrl} alt="" draggable={false} style={{ objectFit: page.scan?.fit === 'contain' ? 'contain' : 'fill' }} />
          : tpl.decor?.()}
        {[...page.elements].sort((a, b) => a.z - b.z).map((el) => (
          <ElementView key={el.id} el={el} editable={editable && tool === 'select'} selected={selectedId === el.id} getRect={getRect} />
        ))}
        <InkLayer strokes={page.strokes ?? []} pageIndex={index} paperColor={paperColor} getRect={getRect} />
        <div className={`page-shade ${side === 'left' ? 'right' : 'left'}`} />
        <div className={`page-number ${side}`} style={{ color: scanned ? '#8a8a8e' : tpl.ink }}>{index + 1}</div>
      </div>
    </div>
  )
})
