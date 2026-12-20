import { Eraser, Highlighter, MousePointer2, PenLine, Bandage } from 'lucide-react'
import { useJournal, type Tool } from '../store/journal'
import { MARKER_COLORS, MARKER_SIZES, PEN_COLORS, PEN_SIZES, TAPE_SIZES } from '../lib/ink'

const TOOLS: { id: Tool; name: string; key: string; icon: typeof PenLine }[] = [
  { id: 'select', name: '选择 / 排版', key: 'V', icon: MousePointer2 },
  { id: 'pen', name: '钢笔', key: 'P', icon: PenLine },
  { id: 'marker', name: '荧光笔', key: 'H', icon: Highlighter },
  { id: 'tape', name: '修正带（用纸色盖住原稿上的字）', key: 'C', icon: Bandage },
  { id: 'eraser', name: '橡皮擦（擦掉手写笔迹）', key: 'E', icon: Eraser },
]

/** GoodNotes 式的书写工具条 */
export function ToolPalette() {
  const tool = useJournal((s) => s.tool)
  const pen = useJournal((s) => s.pen)
  const marker = useJournal((s) => s.marker)
  const tapeSize = useJournal((s) => s.tapeSize)
  const { setTool, setPen, setTapeSize } = useJournal.getState()

  const prefs = tool === 'pen' ? pen : tool === 'marker' ? marker : null
  const colors = tool === 'pen' ? PEN_COLORS : MARKER_COLORS
  const sizes = tool === 'pen' ? PEN_SIZES : tool === 'marker' ? MARKER_SIZES : TAPE_SIZES
  const curSize = tool === 'tape' ? tapeSize : prefs?.size

  return (
    <div className="tool-palette">
      <div className="tool-group">
        {TOOLS.map((t) => (
          <button key={t.id} className={`tool-btn ${tool === t.id ? 'active' : ''}`} title={`${t.name}（${t.key}）`} onClick={() => setTool(t.id)}>
            <t.icon size={17} strokeWidth={1.75} />
          </button>
        ))}
      </div>
      {(tool === 'pen' || tool === 'marker' || tool === 'tape') && (
        <div className="tool-group tool-options">
          {prefs && colors.map((c) => (
            <button
              key={c}
              className={`swatch-btn ${prefs.color.toLowerCase() === c ? 'active' : ''}`}
              style={{ ['--sw' as string]: c }}
              title={c}
              onClick={() => setPen(tool as 'pen' | 'marker', { color: c })}
            />
          ))}
          {prefs && (
            <label className="swatch-btn swatch-custom" title="自定义颜色">
              <input type="color" value={prefs.color} onChange={(e) => setPen(tool as 'pen' | 'marker', { color: e.target.value })} />
            </label>
          )}
          {prefs && <span className="tool-sep" />}
          {sizes.map((s) => (
            <button
              key={s}
              className={`size-btn ${curSize === s ? 'active' : ''}`}
              title={`粗细 ${s}`}
              onClick={() => (tool === 'tape' ? setTapeSize(s) : setPen(tool as 'pen' | 'marker', { size: s }))}
            >
              <span style={{ width: Math.min(16, 3 + s * (tool === 'pen' ? 2 : 0.6)), height: Math.min(16, 3 + s * (tool === 'pen' ? 2 : 0.6)) }} />
            </button>
          ))}
          {tool === 'tape' && <span className="tool-note">自动取纸色</span>}
        </div>
      )}
    </div>
  )
}
