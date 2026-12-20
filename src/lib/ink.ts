import { getStroke } from 'perfect-freehand'
import type { InkStroke, InkTool } from '../types'

export const PEN_COLORS = ['#2b2b2b', '#1f4fbf', '#c0392b', '#2e7d4f', '#8e44ad', '#d35400']
export const MARKER_COLORS = ['#ffd84d', '#ff9ec4', '#8fe3c8', '#9cc8ff', '#ffb870']
export const PEN_SIZES = [1.6, 2.4, 3.6, 5.5]
export const MARKER_SIZES = [10, 14, 20]
export const TAPE_SIZES = [8, 14, 24]

const OPTIONS: Record<InkTool, { thinning: number; smoothing: number; streamline: number }> = {
  pen: { thinning: 0.6, smoothing: 0.55, streamline: 0.45 },
  marker: { thinning: 0, smoothing: 0.6, streamline: 0.6 },
  tape: { thinning: 0, smoothing: 0.6, streamline: 0.6 },
}

const avg = (a: number, b: number) => (a + b) / 2

/** perfect-freehand 输出的轮廓多边形 → SVG path */
function toPath(points: number[][]) {
  const len = points.length
  if (len < 4) return ''
  let a = points[0], b = points[1]
  const c = points[2]
  let d = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${avg(b[0], c[0]).toFixed(2)},${avg(b[1], c[1]).toFixed(2)} T`
  for (let i = 2, max = len - 1; i < max; i++) {
    a = points[i]; b = points[i + 1]
    d += `${avg(a[0], b[0]).toFixed(2)},${avg(a[1], b[1]).toFixed(2)} `
  }
  return d + 'Z'
}

export function strokePath(s: Pick<InkStroke, 'tool' | 'size' | 'points'>, last = true) {
  const pts: number[][] = []
  for (let i = 0; i < s.points.length; i += 3) pts.push([s.points[i], s.points[i + 1], s.points[i + 2]])
  if (pts.length === 1) pts.push([pts[0][0] + 0.1, pts[0][1] + 0.1, pts[0][2]])
  const hasPressure = pts.some((p) => p[2] !== 0.5 && p[2] > 0)
  const o = OPTIONS[s.tool]
  return toPath(getStroke(pts, { size: s.size, ...o, simulatePressure: s.tool === 'pen' && !hasPressure, last }))
}

/** 橡皮擦命中：笔迹上任一点在半径内 */
export function hitStroke(s: InkStroke, x: number, y: number, r: number) {
  const rr = (r + s.size / 2) ** 2
  for (let i = 0; i < s.points.length; i += 3) {
    const dx = s.points[i] - x, dy = s.points[i + 1] - y
    if (dx * dx + dy * dy <= rr) return true
  }
  // 点稀疏时补测线段
  for (let i = 3; i < s.points.length; i += 3) {
    const x1 = s.points[i - 3], y1 = s.points[i - 2], x2 = s.points[i], y2 = s.points[i + 1]
    const vx = x2 - x1, vy = y2 - y1
    const l2 = vx * vx + vy * vy
    if (!l2) continue
    const t = Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / l2))
    const px = x1 + t * vx - x, py = y1 + t * vy - y
    if (px * px + py * py <= rr) return true
  }
  return false
}

/** 页面模板的纸张底色（修正带用），从 background 里取最后一个颜色 */
export function paperColorFromCss(bg: unknown): string {
  const s = String(bg ?? '')
  const m = s.match(/#[0-9a-fA-F]{3,8}\b/g)
  return m ? m[m.length - 1] : '#ffffff'
}
