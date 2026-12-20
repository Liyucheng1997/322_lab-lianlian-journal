import { useState } from 'react'
import { Copy, Eraser, FilePlus2, RotateCcw, ScanLine, ScanText, Sparkles, Trash2 } from 'lucide-react'
import { useCurrentJournal, useJournal } from '../store/journal'
import { useUi, toast } from '../store/ui'
import { GRANULARITY, type Granularity } from '../lib/scan'
import { flattenForOcr, splitPage, unsplitPage } from '../lib/scanPages'
import { recognizeText, STATIC_MODE } from '../lib/api'
import { templateById } from '../data/templates'
import { Inspector } from './Inspector'

function ScanSection({ pageIndex }: { pageIndex: number }) {
  const journal = useCurrentJournal()
  const page = journal.pages[pageIndex]
  const patchPage = useJournal((s) => s.patchPage)
  const [granularity, setGranularity] = useState<Granularity>('para')
  const [busy, setBusy] = useState<'' | 'split' | 'ocr'>('')
  if (!page?.scan) return null
  const scan = page.scan
  const blocks = page.elements.filter((e) => e.kind === 'scan').length

  const doSplit = async () => {
    setBusy('split')
    try {
      const base = scan.split ? unsplitPage(page) : page
      const next = await splitPage(base, granularity)
      patchPage(page.id, () => next)
      toast(`拆成了 ${next.elements.filter((e) => e.kind === 'scan').length} 块，点一下就能拖动`, 'success')
    } catch (e) { toast(`拆分失败：${(e as Error).message}`, 'error') }
    finally { setBusy('') }
  }
  const doOcr = async () => {
    setBusy('ocr')
    try {
      const text = await recognizeText(await flattenForOcr(scan.original, 2000), 'page')
      patchPage(page.id, (p) => (p.scan ? { ...p, scan: { ...p.scan, text } } : p))
      toast(text ? '识别完成，书架里可以搜索到这一页了' : '这一页没有识别到文字', text ? 'success' : 'info')
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy('') }
  }

  return (
    <>
      <div className="panel-section">
        <div className="section-label"><ScanLine size={14} /> 纸质原稿</div>
        <div className="status-line">
          <span className={`dot ${scan.split ? 'dot-blue' : 'dot-gray'}`} />
          {scan.split ? `已拆分成 ${blocks} 块，可单独拖动、缩放、删除` : '整页原稿（作为背景，不可移动）'}
        </div>
        <div className="seg seg-full">
          {GRANULARITY.map((g) => <button key={g.id} className={granularity === g.id ? 'active' : ''} onClick={() => setGranularity(g.id)} title={g.desc}>{g.name}</button>)}
        </div>
        <button className="btn btn-block" disabled={!!busy} onClick={doSplit}>
          {busy === 'split' ? <><span className="spinner spinner-sm" /> 拆分中…</> : <><Sparkles size={15} /> {scan.split ? '按新粒度重新拆分' : '拆分笔迹，变成可编辑'}</>}
        </button>
        {scan.split && (
          <button className="btn btn-block btn-ghost" disabled={!!busy} onClick={() => { patchPage(page.id, unsplitPage); toast('已还原成整页原稿') }}>
            <RotateCcw size={15} /> 还原整页原稿
          </button>
        )}
        <p className="field-hint">拆分后原来的位置会自动补上纸色。要把某块字改成可编辑文字：选中它，点“识别为可编辑文字”。</p>
      </div>

      <div className="panel-section">
        <div className="section-label"><ScanText size={14} /> 文字识别</div>
        {scan.text ? (
          <>
            <div className="ocr-box">{scan.text}</div>
            <div className="btn-row">
              <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(scan.text ?? '').then(() => toast('已复制', 'success'))}><Copy size={13} /> 复制</button>
              <button className="btn btn-sm" disabled={!!busy || STATIC_MODE} onClick={doOcr}>{busy === 'ocr' ? '识别中…' : '重新识别'}</button>
            </div>
          </>
        ) : (
          <button className="btn btn-block" disabled={!!busy || STATIC_MODE} onClick={doOcr}>
            {busy === 'ocr' ? <><span className="spinner spinner-sm" /> Codex 正在读这一页…</> : <><ScanText size={15} /> 识别本页文字</>}
          </button>
        )}
        <p className="field-hint">{STATIC_MODE ? '在线演示版没有文字识别，请在本机运行完整版。' : '用本地 Codex 读出整页手写字，之后在书架里就能搜到这一页。约需 30–90 秒。'}</p>
      </div>
    </>
  )
}

function PagePanel() {
  const journal = useCurrentJournal()
  const pageIndex = useJournal((s) => s.pageIndex)
  const page = journal.pages[pageIndex]
  const { addPage, removePage, clearStrokes } = useJournal.getState()
  const openScan = useUi((s) => s.openScan)
  if (!page) return null
  const strokes = page.strokes?.length ?? 0
  const tpl = templateById(page.templateId ?? journal.templateId)

  return (
    <div className="panel-body">
      <div className="panel-head">
        <div className="panel-title">第 {pageIndex + 1} 页</div>
        <div className="panel-sub">{pageIndex % 2 === 0 ? '左页' : '右页'} · {page.scan ? '纸质扫描页' : `内页：${tpl.name}`}</div>
      </div>

      <ScanSection key={page.id} pageIndex={pageIndex} />

      <div className="panel-section">
        <div className="section-label"><Eraser size={14} /> 手写笔迹</div>
        <div className="status-line"><span className={`dot ${strokes ? 'dot-blue' : 'dot-gray'}`} />这一页有 {strokes} 笔手写</div>
        <button className="btn btn-block btn-ghost" disabled={!strokes} onClick={() => clearStrokes(pageIndex)}><Trash2 size={15} /> 清除这页的手写</button>
        <p className="field-hint">顶部工具条可切换钢笔、荧光笔、修正带和橡皮擦。支持数位板压感。</p>
      </div>

      <div className="panel-section">
        <div className="section-label">页面</div>
        <button className="btn btn-block" onClick={() => openScan('append')}><ScanLine size={15} /> 扫描纸质页加到末尾</button>
        <button className="btn btn-block" onClick={addPage}><FilePlus2 size={15} /> 在末尾加两页空白页</button>
        <button className="btn btn-block btn-danger" disabled={journal.pages.length <= 2} onClick={() => { removePage(); toast('已删除，可按 Ctrl+Z 撤销') }}><Trash2 size={15} /> 删除这一页</button>
      </div>
    </div>
  )
}

export function RightPanel({ className = 'side-card right-card' }: { className?: string }) {
  const journal = useCurrentJournal()
  const selectedId = useJournal((s) => s.selectedId)
  const el = selectedId ? journal.pages.flatMap((p) => p.elements).find((e) => e.id === selectedId) : undefined
  return <aside className={className}>{el ? <Inspector key={el.id} el={el} /> : <PagePanel />}</aside>
}
