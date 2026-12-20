import { useEffect, useMemo, useRef, useState } from 'react'
import { BookPlus, FileText, ScanLine, Search, Trash2, Upload } from 'lucide-react'
import { useJournal } from '../store/journal'
import { useUi, toast } from '../store/ui'
import { templateById, TEMPLATES } from '../data/templates'
import { importJournal } from '../lib/backup'
import { useAsset } from '../lib/db'
import type { Journal } from '../types'
import { Logo, ThemeButton } from './Toolbar'

function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return '刚刚'
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} 天前`
  return new Date(t).toLocaleDateString('zh-CN')
}

function Cover({ journal }: { journal: Journal }) {
  const tpl = templateById(journal.templateId)
  const firstScan = journal.pages.find((p) => p.scan)
  const scanUrl = useAsset(firstScan?.scan?.original)
  return (
    <div className="shelf-cover" style={{ ...tpl.cover }}>
      <div className="shelf-spine" />
      {scanUrl && <img className="shelf-peek" src={scanUrl} alt="" />}
      <div className="shelf-cover-title" style={{ fontFamily: tpl.titleFont }}>{journal.title || '我的手账'}</div>
    </div>
  )
}

interface Hit { journal: Journal; page: number; snippet: string }

function search(journals: Journal[], q: string) {
  const k = q.trim().toLowerCase()
  if (!k) return null
  const books = journals.filter((j) => j.title.toLowerCase().includes(k))
  const hits: Hit[] = []
  for (const j of journals) j.pages.forEach((p, i) => {
    const texts = [p.scan?.text ?? '', ...p.elements.filter((e) => e.kind === 'text').map((e) => e.text ?? '')]
    for (const t of texts) {
      const at = t.toLowerCase().indexOf(k)
      if (at >= 0) {
        hits.push({ journal: j, page: i, snippet: (at > 18 ? '…' : '') + t.slice(Math.max(0, at - 18), at + k.length + 40).replace(/\s+/g, ' ') })
        break
      }
    }
  })
  return { books, hits }
}

function Highlight({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return <>{text}</>
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>
}

export function Library() {
  const journals = useJournal((s) => s.journals)
  const { openJournal, createJournal, deleteJournal, addJournal } = useJournal.getState()
  const openScan = useUi((s) => s.openScan)
  const [q, setQ] = useState('')
  const [picking, setPicking] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLDivElement>(null)
  // 点外面关闭（不能用 pointerleave：手机上手指一抬起就会触发，点不到里面的按钮）
  useEffect(() => {
    if (!picking) return
    const close = (e: PointerEvent) => { if (!pickRef.current?.contains(e.target as Node)) setPicking(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [picking])
  const result = useMemo(() => search(journals, q), [journals, q])
  const sorted = useMemo(() => [...journals].sort((a, b) => b.updatedAt - a.updatedAt), [journals])
  const totalPages = journals.reduce((n, j) => n + j.pages.length, 0)
  const scannedPages = journals.reduce((n, j) => n + j.pages.filter((p) => p.scan).length, 0)

  const shelf = (list: Journal[]) => (
    <div className="shelf-grid">
      {list.map((j) => (
        <div key={j.id} className="shelf-item" onClick={() => openJournal(j.id)}>
          <Cover journal={j} />
          <div className="shelf-meta">
            <div className="shelf-title">{j.title || '未命名手账'}</div>
            <div className="shelf-sub tabular">{j.pages.length} 页 · {ago(j.updatedAt)}</div>
          </div>
          <button
            className="shelf-del"
            title="删除"
            onClick={(e) => {
              e.stopPropagation()
              if (confirm(`删除手账《${j.title}》？`)) { deleteJournal(j.id); toast('已删除，可按 Ctrl+Z 撤销') }
            }}
          ><Trash2 size={14} /></button>
        </div>
      ))}
    </div>
  )

  return (
    <div className="library">
      <header className="library-top">
        <Logo />
        <div className="search-pill">
          <Search size={16} strokeWidth={1.75} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索手账名称、识别出的手写文字…" />
          {q && <button className="search-clear" onClick={() => setQ('')}>清除</button>}
        </div>
        <ThemeButton />
      </header>

      <div className="library-scroll">
        <section className="library-hero">
          <div>
            <div className="eyebrow">MY JOURNALS</div>
            <h1>我的手账</h1>
            <p className="library-desc tabular">{journals.length} 本 · {totalPages} 页{scannedPages ? ` · 其中 ${scannedPages} 页来自纸质手账` : ''}</p>
          </div>
          <div className="library-actions">
            <button className="btn btn-primary btn-lg" onClick={() => openScan('new')}><ScanLine size={17} strokeWidth={1.75} /> 扫描纸质手账</button>
            <div className="menu-anchor" ref={pickRef}>
              <button className="btn btn-lg" onClick={() => setPicking(!picking)}><BookPlus size={17} strokeWidth={1.75} /> 新建空白手账</button>
              {picking && (
                <div className="popover tpl-picker">
                  <div className="menu-header">选一种内页</div>
                  <div className="tpl-picker-grid">
                    {TEMPLATES.map((t) => (
                      <button key={t.id} className="tpl-pick" onClick={() => { setPicking(false); const id = createJournal(t.id); openJournal(id) }}>
                        <span className="tpl-pick-paper" style={{ ...t.page }} />
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button className="btn btn-ghost btn-lg" onClick={() => fileRef.current?.click()}><Upload size={16} strokeWidth={1.75} /> 导入备份</button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try { const j = await importJournal(f); addJournal(j); toast(`已导入《${j.title}》`, 'success') }
              catch (err) { toast(`导入失败：${(err as Error).message}`, 'error') }
            }} />
          </div>
        </section>

        {result ? (
          <section>
            {result.books.length > 0 && <><div className="section-title">手账</div>{shelf(result.books)}</>}
            <div className="section-title">页面内容{result.hits.length ? `（${result.hits.length}）` : ''}</div>
            {result.hits.length ? (
              <div className="hit-list">
                {result.hits.map((h) => (
                  <div key={`${h.journal.id}-${h.page}`} className="hit-row" onClick={() => openJournal(h.journal.id, h.page)}>
                    <div className="hit-ico"><FileText size={16} strokeWidth={1.75} /></div>
                    <div className="hit-main">
                      <div className="hit-title">{h.journal.title} · 第 {h.page + 1} 页</div>
                      <div className="hit-snippet"><Highlight text={h.snippet} q={q.trim()} /></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <Search size={30} strokeWidth={1.4} />
                <div>没有找到。扫描页需要先在页面面板里“识别本页文字”才能被搜索到。</div>
              </div>
            )}
          </section>
        ) : shelf(sorted)}
      </div>
    </div>
  )
}
