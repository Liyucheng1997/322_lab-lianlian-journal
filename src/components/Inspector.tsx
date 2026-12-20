import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Copy, FlipHorizontal2, Trash2, Type } from 'lucide-react'
import { useJournal } from '../store/journal'
import { ANIMATIONS } from '../data/stickers'
import { recognizeText, STATIC_MODE } from '../lib/api'
import { flattenForOcr } from '../lib/scanPages'
import { toast } from '../store/ui'
import type { JournalElement } from '../types'

export const FONTS = [
  { id: '"Long Cang", cursive', name: '龙藏体（手写）' },
  { id: '"Ma Shan Zheng", cursive', name: '马善政毛笔' },
  { id: '"Zhi Mang Xing", cursive', name: '志莽行书' },
  { id: '"ZCOOL KuaiLe", cursive', name: '站酷快乐体' },
  { id: '"ZCOOL XiaoWei", serif', name: '站酷小薇' },
  { id: '"Noto Sans SC", sans-serif', name: '思源黑体' },
]

const KIND_NAME: Record<JournalElement['kind'], string> = { text: '文字', custom: 'AI 贴画', sticker: '贴画', scan: '原稿笔迹块' }

/** 扫描块 → 可编辑文字：位置、大小、墨水颜色都沿用原稿 */
function ConvertToText({ el }: { el: JournalElement }) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!el.src || busy) return
    setBusy(true)
    try {
      const text = await recognizeText(await flattenForOcr(el.src), 'block')
      if (!text) { toast('这一块里没有识别到文字', 'error'); return }
      const lines = text.split('\n')
      const hPx = (el.w / 100) * 400 * (el.aspect ?? 1)
      const fontSize = Math.round(Math.max(11, Math.min(44, (hPx / lines.length) * 0.72)))
      // 宽度按最长一行估算（中文 1 个字宽，英文数字约半个），保证不折行；左边缘对齐原来的位置
      const charW = (s: string) => [...s].reduce((n, ch) => n + (/[\x20-\x7e]/.test(ch) ? 0.6 : 1.06), 0)
      const needPx = Math.max(...lines.map(charW)) * fontSize + 16
      const w = Math.min(96, Math.max(el.w, (needPx / 400) * 100))
      const left = el.x - el.w / 2
      useJournal.getState().replaceElement(el.id, {
        kind: 'text', text, font: FONTS[0].id, color: el.inkColor ?? '#333333', fontSize, align: 'left',
        x: Math.min(100 - w / 2, left + w / 2), y: el.y, w, rotation: el.rotation, animation: 'none',
      })
      toast('已转成可编辑文字，双击即可修改', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="panel-section">
      <button className="btn btn-primary btn-block" disabled={busy || STATIC_MODE} onClick={run}>
        {busy ? <><span className="spinner spinner-sm" /> Codex 正在识别…</> : <><Type size={15} /> 识别为可编辑文字</>}
      </button>
      <p className="field-hint">{STATIC_MODE ? '在线演示版没有文字识别，请在本机运行完整版。' : '用本地 Codex 读出这块手写内容，换成同位置、同颜色的文字，之后可以直接改字。约需 20–60 秒。'}</p>
    </div>
  )
}

export function Inspector({ el }: { el: JournalElement }) {
  const { updateElement, removeElement, duplicateElement, reorderElement } = useJournal.getState()
  return (
    <div className="panel-body">
      <div className="panel-head">
        <div className="panel-title">{KIND_NAME[el.kind]}</div>
        <div className="panel-sub">已选中 · <kbd>Delete</kbd> 删除 · 方向键微调</div>
      </div>

      {el.kind === 'scan' && <ConvertToText el={el} />}

      {el.kind === 'text' && (
        <div className="panel-section">
          <div className="field-label">内容</div>
          <textarea className="input" value={el.text} rows={3} onChange={(e) => updateElement(el.id, { text: e.target.value })} />
          <div className="field-label">字体</div>
          <select className="input" value={el.font} onChange={(e) => updateElement(el.id, { font: e.target.value })}>
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <div className="field-row">
            <div className="field-label">颜色</div>
            <input type="color" className="color-input" value={el.color ?? '#333333'} onChange={(e) => updateElement(el.id, { color: e.target.value })} />
            <div className="seg seg-icons">
              {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Ico]) => (
                <button key={a} className={(el.align ?? 'left') === a ? 'active' : ''} onClick={() => updateElement(el.id, { align: a })}><Ico size={14} /></button>
              ))}
            </div>
          </div>
          <div className="field-row">
            <div className="field-label">字号</div>
            <input type="range" min={10} max={64} value={el.fontSize ?? 20} onChange={(e) => updateElement(el.id, { fontSize: Number(e.target.value) })} />
            <span className="field-value tabular">{el.fontSize ?? 20}</span>
          </div>
        </div>
      )}

      <div className="panel-section">
        <div className="field-row">
          <div className="field-label">角度</div>
          <input type="range" min={-180} max={180} value={el.rotation} onChange={(e) => updateElement(el.id, { rotation: Number(e.target.value) })} />
          <span className="field-value tabular">{el.rotation}°</span>
        </div>
        <div className="field-row">
          <div className="field-label">大小</div>
          <input type="range" min={3} max={150} step={0.5} value={el.w} onChange={(e) => updateElement(el.id, { w: Number(e.target.value) })} />
          <span className="field-value tabular">{Math.round(el.w)}%</span>
        </div>
        {el.kind !== 'scan' && (
          <div className="field-row">
            <div className="field-label">动效</div>
            <select className="input" value={el.animation ?? 'none'} onChange={(e) => updateElement(el.id, { animation: e.target.value as typeof el.animation })}>
              {ANIMATIONS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="panel-section action-grid">
        <button className="btn btn-sm" onClick={() => reorderElement(el.id, 'front')}><ArrowUpToLine size={14} /> 置顶</button>
        <button className="btn btn-sm" onClick={() => reorderElement(el.id, 'back')}><ArrowDownToLine size={14} /> 置底</button>
        <button className="btn btn-sm" onClick={() => duplicateElement(el.id)}><Copy size={14} /> 复制</button>
        {el.kind !== 'text'
          ? <button className="btn btn-sm" onClick={() => updateElement(el.id, { flipX: !el.flipX })}><FlipHorizontal2 size={14} /> 镜像</button>
          : <span />}
        <button className="btn btn-sm btn-danger btn-span" onClick={() => removeElement(el.id)}><Trash2 size={14} /> 删除</button>
      </div>
    </div>
  )
}
