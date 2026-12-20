import { Eraser, Highlighter, MousePointer2, PenLine, Bandage } from 'lucide-react'
import { useJournal, type Tool } from '../store/journal'
import { MARKER_COLORS, MARKER_SIZES, PEN_COLORS, PEN_SIZES, TAPE_SIZES } from '../lib/ink'

const TOOLS: { id: Tool; name: string; short: string; key: string; icon: typeof PenLine }[] = [
  { id: 'select', name: '选择 / 排版', short: '选择', key: 'V', icon: MousePointer2 },
  { id: 'pen', name: '钢笔', short: '钢笔', key: 'P', icon: PenLine },
  { id: 'marker', name: '荧光笔', short: '荧光', key: 'H', icon: Highlighter },
  { id: 'tape', name: '修正带（用纸色盖住原稿上的字）', short: '修正带', key: 'C', icon: Bandage },
  { id: 'eraser', name: '橡皮擦（擦掉手写笔迹）', short: '橡皮', key: 'E', icon: Eraser },
]

/** 工具按钮。dock = 手机底栏样式（图标 + 小字） */
export function ToolButtons({ dock = false }: { dock?: boolean }) {
  const tool = useJournal((s) => s.tool)
  const setTool = useJournal((s) => s.setTool)
  return (
    <>
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={`${dock ? 'dock-btn' : 'tool-btn'} ${tool === t.id ? 'active' : ''}`}
          title={dock ? t.name : `${t.name}（${t.key}）`}
          onClick={() => setTool(t.id)}
        >
          <t.icon size={dock ? 20 : 17} strokeWidth={1.75} />
          {dock && <span>{t.short}</span>}
        </button>
      ))}
    </>
  )
}

/** 当前笔的颜色和粗细；选择工具和橡皮擦时不显示 */
export function ToolOptions() {
  const tool = useJournal((s) => s.tool)
  const pen = useJournal((s) => s.pen)
  const marker = useJournal((s) => s.marker)
  const tapeSize = useJournal((s) => s.tapeSize)
  const { setPen, setTapeSize } = useJournal.getState()
  if (tool !== 'pen' && tool !== 'marker' && tool !== 'tape') return null

  const prefs = tool === 'pen' ? pen : tool === 'marker' ? marker : null
  const colors = tool === 'pen' ? PEN_COLORS : MARKER_COLORS
  const sizes = tool === 'pen' ? PEN_SIZES : tool === 'marker' ? MARKER_SIZES : TAPE_SIZES
  const curSize = tool === 'tape' ? tapeSize : prefs?.size

  return (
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
  )
}

/** 电脑版顶栏中间的书写工具条 */
export function ToolPalette() {
  return (
    <div className="tool-palette">
      <div className="tool-group"><ToolButtons /></div>
      <ToolOptions />
    </div>
  )
}
