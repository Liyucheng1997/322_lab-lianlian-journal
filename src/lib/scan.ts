/**
 * 纸质手账扫描处理（全部在浏览器里完成，不上传）：
 *   1. detectQuad   —— 在照片里找纸张四个角（亮区最大连通域的四个极点）
 *   2. warp         —— 按四个角做透视矫正，拉成正视图
 *   3. enhance      —— 估计纸张底色（降采样 + 最大值滤波去墨迹 + 模糊），用它去阴影/提亮
 *   4. splitScan    —— 把原稿里的笔迹、贴纸、照片拆成一块块透明底图片，纸张留白处补成纸色
 */
import type { ScanEnhance, ScanFit } from '../types'

export type Pt = [number, number]
/** 四个角（0~1 归一化坐标），顺序：左上、右上、右下、左下 */
export type Quad = [Pt, Pt, Pt, Pt]
export const FULL_QUAD: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]]

export const PAGE_W = 400
export const PAGE_H = 560
const PAGE_RATIO = PAGE_H / PAGE_W

// ───────── 画布工具 ─────────

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!

export function canvasFromImageData(d: ImageData) {
  const c = makeCanvas(d.width, d.height)
  ctx2d(c).putImageData(d, 0, 0)
  return c
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/webp', q = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('图片编码失败'))), type, q))
}

/** 用浏览器的高质量缩放把画布缩到指定尺寸 */
function resample(src: CanvasImageSource, w: number, h: number) {
  const c = makeCanvas(w, h)
  const g = ctx2d(c)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, c.width, c.height)
  return c
}

const MAX_SOURCE = 3000

/** 读入照片，按 EXIF 方向摆正，长边限制在 3000px */
export async function loadImageFile(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const s = Math.min(1, MAX_SOURCE / Math.max(bmp.width, bmp.height))
  const c = resample(bmp, bmp.width * s, bmp.height * s)
  bmp.close()
  return c
}

/** 顺时针旋转 90° */
export function rotateCanvas(src: HTMLCanvasElement) {
  const c = makeCanvas(src.height, src.width)
  const g = ctx2d(c)
  g.translate(c.width, 0)
  g.rotate(Math.PI / 2)
  g.drawImage(src, 0, 0)
  return c
}
/** 四角跟着顺时针旋转 90°（旧左下 → 新左上） */
export function rotateQuad(q: Quad): Quad {
  const r = ([x, y]: Pt): Pt => [1 - y, x]
  return [r(q[3]), r(q[0]), r(q[1]), r(q[2])]
}

// ───────── 1. 找纸张四角 ─────────

function otsu(hist: Uint32Array, total: number) {
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, th = 127
  for (let i = 0; i < 256; i++) {
    wB += hist[i]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sumB += i * hist[i]
    const mB = sumB / wB, mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > best) { best = between; th = i }
  }
  return th
}

const quadArea = (q: Pt[]) => {
  let a = 0
  for (let i = 0; i < 4; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4]; a += x1 * y2 - x2 * y1 }
  return Math.abs(a) / 2
}

export function detectQuad(src: HTMLCanvasElement): Quad {
  const S = 360
  const s = S / Math.max(src.width, src.height)
  const w = Math.max(8, Math.round(src.width * s)), h = Math.max(8, Math.round(src.height * s))
  const d = ctx2d(resample(src, w, h)).getImageData(0, 0, w, h).data
  const gray = new Uint8Array(w * h)
  const hist = new Uint32Array(256)
  for (let p = 0; p < w * h; p++) {
    const g = (d[p * 4] * 0.299 + d[p * 4 + 1] * 0.587 + d[p * 4 + 2] * 0.114) | 0
    gray[p] = g
    hist[g]++
  }
  const t = otsu(hist, w * h)
  // 亮区最大连通域 = 纸张
  const label = new Int32Array(w * h)
  const stack = new Int32Array(w * h)
  let best = -1, bestArea = 0
  let cur = 0
  for (let p0 = 0; p0 < w * h; p0++) {
    if (gray[p0] <= t || label[p0]) continue
    cur++
    let sp = 0, area = 0
    stack[sp++] = p0; label[p0] = cur
    while (sp) {
      const p = stack[--sp]
      area++
      const x = p % w, y = (p / w) | 0
      if (x > 0 && !label[p - 1] && gray[p - 1] > t) { label[p - 1] = cur; stack[sp++] = p - 1 }
      if (x < w - 1 && !label[p + 1] && gray[p + 1] > t) { label[p + 1] = cur; stack[sp++] = p + 1 }
      if (y > 0 && !label[p - w] && gray[p - w] > t) { label[p - w] = cur; stack[sp++] = p - w }
      if (y < h - 1 && !label[p + w] && gray[p + w] > t) { label[p + w] = cur; stack[sp++] = p + w }
    }
    if (area > bestArea) { bestArea = area; best = cur }
  }
  if (best < 0) return FULL_QUAD
  // 四个极点：x+y 最小/最大、x−y 最大/最小
  let tl: Pt = [0, 0], tr: Pt = [0, 0], br: Pt = [0, 0], bl: Pt = [0, 0]
  let mTl = Infinity, mBr = -Infinity, mTr = -Infinity, mBl = Infinity
  for (let p = 0; p < w * h; p++) {
    if (label[p] !== best) continue
    const x = p % w, y = (p / w) | 0
    const a = x + y, b = x - y
    if (a < mTl) { mTl = a; tl = [x, y] }
    if (a > mBr) { mBr = a; br = [x + 1, y + 1] }
    if (b > mTr) { mTr = b; tr = [x + 1, y] }
    if (b < mBl) { mBl = b; bl = [x, y + 1] }
  }
  const q: Quad = [tl, tr, br, bl].map(([x, y]) => [x / w, y / h] as Pt) as Quad
  const ratio = quadArea(q)
  if (ratio < 0.12 || ratio > 0.97) return FULL_QUAD
  return q
}

/** 估计矫正后纸张的高/宽 */
export function quadRatio(q: Quad, srcW: number, srcH: number) {
  const len = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * srcW, (a[1] - b[1]) * srcH)
  const top = len(q[0], q[1]), bottom = len(q[3], q[2]), left = len(q[0], q[3]), right = len(q[1], q[2])
  return (left + right) / Math.max(1, top + bottom)
}

export type FitPref = 'auto' | ScanFit
export const FIT_PREFS: { id: FitPref; name: string; desc: string }[] = [
  { id: 'auto', name: '自动', desc: '接近手账页比例（A5 / B6 / A6 等）就铺满，差得多就保持原比例' },
  { id: 'cover', name: '铺满页面', desc: '拉伸到手账页的比例，适合常见尺寸的本子' },
  { id: 'contain', name: '原比例', desc: '按照片里量出的比例摆放，上下或左右留出纸色边' },
]

/** 根据原始比例决定输出尺寸与贴合方式。拍照角度会让量出的比例偏差 10–20%，所以自动模式放宽到 ±28% */
export function outputPlan(ratio: number, spread: boolean, long = 1680, pref: FitPref = 'auto') {
  // ratio = 纸张 高/宽；跨页时目标是两页并排（高/宽 = 0.7）
  const target = spread ? PAGE_RATIO / 2 : PAGE_RATIO
  const fit: ScanFit = pref !== 'auto' ? pref : Math.abs(ratio / target - 1) < 0.28 ? 'cover' : 'contain'
  const r = fit === 'cover' ? target : Math.max(0.2, Math.min(5, ratio))
  let height = long, width = long / r
  const maxW = spread ? long * 1.5 * 2 : long * 1.1
  if (width > maxW) { width = maxW; height = width * r }
  return { width: Math.round(width), height: Math.round(height), fit }
}

// ───────── 2. 透视矫正 ─────────

export function warp(src: HTMLCanvasElement, q: Quad, outW: number, outH: number): ImageData {
  // 源图比输出大很多时先缩一下，避免细线条锯齿
  const qw = Math.hypot((q[1][0] - q[0][0]) * src.width, (q[1][1] - q[0][1]) * src.height)
  const shrink = Math.min(1, (outW * 1.3) / Math.max(1, qw))
  const s = shrink < 0.85 ? resample(src, src.width * shrink, src.height * shrink) : src
  const sw = s.width, sh = s.height
  const sd = ctx2d(s).getImageData(0, 0, sw, sh).data

  const [x0, y0, x1, y1, x2, y2, x3, y3] = q.flatMap(([x, y]) => [x * sw, y * sh])
  // 单位正方形 → 四边形的单应矩阵（Heckbert）
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3
  let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0; b = x3 - x0; c = x0; d = y1 - y0; e = y3 - y0; f = y0; g = 0; h = 0
  } else {
    const det = dx1 * dy2 - dx2 * dy1
    g = (dx3 * dy2 - dx2 * dy3) / det
    h = (dx1 * dy3 - dx3 * dy1) / det
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0
    d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0
  }
  const out = new ImageData(outW, outH)
  const od = out.data
  for (let oy = 0; oy < outH; oy++) {
    const v = (oy + 0.5) / outH
    for (let ox = 0; ox < outW; ox++) {
      const u = (ox + 0.5) / outW
      const den = g * u + h * v + 1
      let sx = (a * u + b * v + c) / den - 0.5
      let sy = (d * u + e * v + f) / den - 0.5
      if (sx < 0) sx = 0; else if (sx > sw - 1.001) sx = sw - 1.001
      if (sy < 0) sy = 0; else if (sy > sh - 1.001) sy = sh - 1.001
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy
      const i00 = (iy * sw + ix) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4
      const o = (oy * outW + ox) * 4
      for (let k = 0; k < 3; k++) {
        const top = sd[i00 + k] + (sd[i10 + k] - sd[i00 + k]) * fx
        const bot = sd[i01 + k] + (sd[i11 + k] - sd[i01 + k]) * fx
        od[o + k] = top + (bot - top) * fy
      }
      od[o + 3] = 255
    }
  }
  return out
}

// ───────── 3. 纸张底色估计与画质增强 ─────────

/** 返回与原图同尺寸的 RGBA：去掉墨迹后的"纯纸张"光照图 */
export function estimateBackground(img: ImageData): Uint8ClampedArray {
  const W = img.width, H = img.height
  const F = 8
  const w = Math.max(4, Math.round(W / F)), h = Math.max(4, Math.round(H / F))
  const small = ctx2d(resample(canvasFromImageData(img), w, h)).getImageData(0, 0, w, h)
  const s = small.data
  // 最大值滤波（膨胀亮色）把深色笔迹抹掉，然后两次盒式模糊
  const tmp = new Uint8ClampedArray(s.length)
  const maxFilter = (srcA: Uint8ClampedArray, dst: Uint8ClampedArray, r: number, horizontal: boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        let m = 0
        for (let t = -r; t <= r; t++) {
          const xx = horizontal ? Math.min(w - 1, Math.max(0, x + t)) : x
          const yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + t))
          const v = srcA[(yy * w + xx) * 4 + k]
          if (v > m) m = v
        }
        dst[(y * w + x) * 4 + k] = m
      }
      dst[(y * w + x) * 4 + 3] = 255
    }
  }
  const blur = (srcA: Uint8ClampedArray, dst: Uint8ClampedArray, r: number, horizontal: boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        let sum = 0, n = 0
        for (let t = -r; t <= r; t++) {
          const xx = horizontal ? x + t : x, yy = horizontal ? y : y + t
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
          sum += srcA[(yy * w + xx) * 4 + k]; n++
        }
        dst[(y * w + x) * 4 + k] = sum / n
      }
      dst[(y * w + x) * 4 + 3] = 255
    }
  }
  maxFilter(s, tmp, 3, true); maxFilter(tmp, s, 3, false)
  blur(s, tmp, 3, true); blur(tmp, s, 3, false)
  blur(s, tmp, 3, true); blur(tmp, s, 3, false)
  const big = resample(canvasFromImageData(small), W, H)
  return ctx2d(big).getImageData(0, 0, W, H).data
}

function medianPaper(bg: Uint8ClampedArray): [number, number, number] {
  const rs: number[] = [], gs: number[] = [], bs: number[] = []
  const step = Math.max(4, Math.floor(bg.length / 4 / 4000)) * 4
  for (let i = 0; i < bg.length; i += step) { rs.push(bg[i]); gs.push(bg[i + 1]); bs.push(bg[i + 2]) }
  const med = (a: number[]) => { a.sort((x, y) => x - y); return a[a.length >> 1] }
  return [med(rs), med(gs), med(bs)]
}

export const toHex = ([r, g, b]: number[]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

export const ENHANCE_MODES: { id: ScanEnhance; name: string; desc: string }[] = [
  { id: 'shadow', name: '去阴影', desc: '去掉拍照的阴影和光线不均，保留纸张原本的颜色' },
  { id: 'original', name: '原色', desc: '只做透视矫正，颜色完全不动' },
  { id: 'white', name: '纯白', desc: '纸张变成干净的白色，字迹更清楚' },
  { id: 'bw', name: '黑白', desc: '黑白文档效果，适合纯文字笔记' },
]

export function enhance(img: ImageData, mode: ScanEnhance): { data: ImageData; paper: [number, number, number] } {
  const bg = estimateBackground(img)
  const paper = medianPaper(bg)
  if (mode === 'original') return { data: img, paper }
  const src = img.data
  const out = new ImageData(img.width, img.height)
  const od = out.data
  const target = mode === 'shadow' ? paper : [255, 255, 255]
  for (let i = 0; i < src.length; i += 4) {
    let r = (src[i] / Math.max(1, bg[i])) * target[0]
    let g = (src[i + 1] / Math.max(1, bg[i + 1])) * target[1]
    let b = (src[i + 2] / Math.max(1, bg[i + 2])) * target[2]
    if (mode !== 'shadow') {
      // 墨迹加深：离纸色越远越深
      r = 255 - (255 - r) * 1.3; g = 255 - (255 - g) * 1.3; b = 255 - (255 - b) * 1.3
    }
    if (mode === 'bw') {
      let y = r * 0.299 + g * 0.587 + b * 0.114
      y = 255 * Math.pow(Math.min(1, Math.max(0, y / 255)), 1.6)
      r = g = b = y
    }
    od[i] = r; od[i + 1] = g; od[i + 2] = b; od[i + 3] = 255
  }
  return { data: out, paper: mode === 'shadow' ? paper : [255, 255, 255] }
}

export function cropImageData(img: ImageData, x: number, y: number, w: number, h: number) {
  return ctx2d(canvasFromImageData(img)).getImageData(x, y, w, h)
}

// ───────── 4. 拆分笔迹 ─────────

export type Granularity = 'line' | 'para' | 'block'
export const GRANULARITY: { id: Granularity; name: string; desc: string }[] = [
  { id: 'line', name: '按行', desc: '每一行字单独一块' },
  { id: 'para', name: '按段', desc: '挨得近的几行合成一块' },
  { id: 'block', name: '按区域', desc: '大块拆分，适合拼贴排版' },
]

export interface SplitBlock {
  x: number
  y: number
  w: number
  h: number
  image: ImageData
  inkColor: string
  area: number
}

export function splitScan(img: ImageData, granularity: Granularity): { paper: ImageData; blocks: SplitBlock[] } {
  const W = img.width, H = img.height, src = img.data
  const bg = estimateBackground(img)
  // 大块的照片、胶带、色块用局部滤波去不掉，估出来的"纸"其实是它自己的模糊版。
  // 这种地方要换回整页纸色。区分方法：光照阴影只改变明暗、不改变色相；照片胶带会让色相明显偏离纸色，
  // 或者比纸暗得多（黑白照片、黑胶带）
  const paperMed = medianPaper(bg)
  const pSum = paperMed[0] + paperMed[1] + paperMed[2] || 1
  const pLum = paperMed[0] * 0.299 + paperMed[1] * 0.587 + paperMed[2] * 0.114
  for (let i = 0; i < bg.length; i += 4) {
    const sum = bg[i] + bg[i + 1] + bg[i + 2] || 1
    const chroma = Math.max(
      Math.abs(bg[i] / sum - paperMed[0] / pSum),
      Math.abs(bg[i + 1] / sum - paperMed[1] / pSum),
      Math.abs(bg[i + 2] / sum - paperMed[2] / pSum),
    ) * 765
    const lumDev = Math.abs(bg[i] * 0.299 + bg[i + 1] * 0.587 + bg[i + 2] * 0.114 - pLum)
    const score = Math.max(chroma * 1.5, lumDev - 45)
    const t = Math.min(1, Math.max(0, (score - 20) / 25))
    if (t > 0) {
      bg[i] += (paperMed[0] - bg[i]) * t
      bg[i + 1] += (paperMed[1] - bg[i + 1]) * t
      bg[i + 2] += (paperMed[2] - bg[i + 2]) * t
    }
  }
  const diff = new Uint8Array(W * H)
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const d = Math.max(bg[i] - src[i], bg[i + 1] - src[i + 1], bg[i + 2] - src[i + 2])
    diff[p] = d > 0 ? d : 0
  }
  // 每格约为页宽的 1/300（1200px 宽时 4×4 像素一格），取格内最深的笔迹
  const C = Math.max(3, Math.round(W / 300))
  const cw = Math.ceil(W / C), chh = Math.ceil(H / C)
  const cell = new Uint8Array(cw * chh)
  for (let y = 0; y < H; y++) {
    const row = ((y / C) | 0) * cw
    for (let x = 0; x < W; x++) {
      const v = diff[y * W + x]
      const k = row + ((x / C) | 0)
      if (v > cell[k]) cell[k] = v
    }
  }
  const T = 42
  const m = new Uint8Array(cw * chh)
  for (let k = 0; k < m.length; k++) m[k] = cell[k] > T ? 1 : 0
  // 纸张边缘常带一圈桌面/阴影残留，这一圈不参与拆分（留在纸上）
  const edge = Math.max(2, Math.round((W * 0.012) / C))
  for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
    if (x < edge || y < edge || x >= cw - edge || y >= chh - edge) m[y * cw + x] = 0
  }
  // 去掉印刷的横线/竖线/格线（又长又细的连续线段），它们留在纸上，不参与拆分。
  // "细"：线段上下（或左右）隔两格的位置基本是空的，否则就是照片、色块这种实心区域
  const ruling = new Uint8Array(cw * chh)
  const markRuns = (len: number, count: number, idx: (i: number, j: number) => number, minRun: number) => {
    const onAt = (i: number, j: number) => i >= 0 && i < count && m[idx(i, j)] === 1
    for (let i = 0; i < count; i++) {
      let start = -1
      for (let j = 0; j <= len; j++) {
        const on = j < len && m[idx(i, j)]
        if (on && start < 0) start = j
        if (!on && start >= 0) {
          if (j - start >= minRun) {
            let beside = 0
            for (let t = start; t < j; t++) if (onAt(i - 2, t) || onAt(i + 2, t)) beside++
            if (beside / (j - start) < 0.35) for (let t = start; t < j; t++) ruling[idx(i, t)] = 1
          }
          start = -1
        }
      }
    }
  }
  markRuns(cw, chh, (i, j) => i * cw + j, Math.round(cw * 0.3))
  markRuns(chh, cw, (i, j) => j * cw + i, Math.round(chh * 0.3))
  for (let k = 0; k < m.length; k++) if (ruling[k]) m[k] = 0

  // 膨胀：把一个字的笔画、一行字连成一块。距离按页宽比例算，和扫描分辨率无关
  const [fx, fy] = granularity === 'line' ? [0.016, 0.0035] : granularity === 'para' ? [0.02, 0.017] : [0.035, 0.03]
  const rx = Math.max(1, Math.round((fx * W) / C)), ry = Math.max(1, Math.round((fy * W) / C))
  const tmp = new Uint8Array(cw * chh)
  const dil = new Uint8Array(cw * chh)
  for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
    let on = 0
    for (let t = -rx; t <= rx && !on; t++) { const xx = x + t; if (xx >= 0 && xx < cw && m[y * cw + xx]) on = 1 }
    tmp[y * cw + x] = on
  }
  for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
    let on = 0
    for (let t = -ry; t <= ry && !on; t++) { const yy = y + t; if (yy >= 0 && yy < chh && tmp[yy * cw + x]) on = 1 }
    dil[y * cw + x] = on
  }

  // 连通域
  const label = new Int32Array(cw * chh)
  const stack = new Int32Array(cw * chh)
  interface Comp { id: number; ink: number; x0: number; y0: number; x1: number; y1: number }
  const comps: Comp[] = []
  let cur = 0
  for (let k0 = 0; k0 < dil.length; k0++) {
    if (!dil[k0] || label[k0]) continue
    cur++
    const c: Comp = { id: cur, ink: 0, x0: cw, y0: chh, x1: -1, y1: -1 }
    let sp = 0
    stack[sp++] = k0; label[k0] = cur
    while (sp) {
      const k = stack[--sp]
      const x = k % cw, y = (k / cw) | 0
      if (m[k]) {
        c.ink++
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x
        if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y
      }
      if (x > 0 && dil[k - 1] && !label[k - 1]) { label[k - 1] = cur; stack[sp++] = k - 1 }
      if (x < cw - 1 && dil[k + 1] && !label[k + 1]) { label[k + 1] = cur; stack[sp++] = k + 1 }
      if (y > 0 && dil[k - cw] && !label[k - cw]) { label[k - cw] = cur; stack[sp++] = k - cw }
      if (y < chh - 1 && dil[k + cw] && !label[k + cw]) { label[k + cw] = cur; stack[sp++] = k + cw }
    }
    if (c.ink < 6) continue
    // 很大却很稀疏的（手画的边框、整页的装饰线）留在纸上，不然它会盖住整页、挡住点选
    const boxCells = (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1)
    if (boxCells > cw * chh * 0.45 && c.ink / boxCells < 0.12) continue
    comps.push(c)
  }

  const paper = new ImageData(new Uint8ClampedArray(src), W, H)
  const pd = paper.data
  const blocks: SplitBlock[] = []
  const PAD = 6
  for (const c of comps) {
    const bboxCells = (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1)
    // 实心块（贴进去的照片、胶带、色块）：整块矩形切出来，不做透明处理
    const solid = c.ink / bboxCells > 0.62 && bboxCells > cw * chh * 0.01
    const pad = solid ? 0 : PAD
    const bx = Math.max(0, c.x0 * C - pad), by = Math.max(0, c.y0 * C - pad)
    const bx1 = Math.min(W, (c.x1 + 1) * C + pad), by1 = Math.min(H, (c.y1 + 1) * C + pad)
    const bw = bx1 - bx, bh = by1 - by
    if (bw < 4 || bh < 4) continue
    const out = new ImageData(bw, bh)
    const od = out.data
    let sr = 0, sg = 0, sb = 0, sn = 0
    const inkPx: number[] = []
    for (let y = by; y < by1; y++) {
      const lrow = ((y / C) | 0) * cw
      for (let x = bx; x < bx1; x++) {
        const p = y * W + x, i = p * 4, o = ((y - by) * bw + (x - bx)) * 4
        if (solid) {
          od[o] = src[i]; od[o + 1] = src[i + 1]; od[o + 2] = src[i + 2]; od[o + 3] = 255
          pd[i] = bg[i]; pd[i + 1] = bg[i + 1]; pd[i + 2] = bg[i + 2]
          continue
        }
        if (label[lrow + ((x / C) | 0)] !== c.id) continue
        const d = diff[p]
        const a = Math.min(1, Math.max(0, (d - 8) / 52))
        if (a > 0) {
          // 反解出墨水本色：叠回同一张纸上时和原稿完全一致
          const r = bg[i] - (bg[i] - src[i]) / a
          const g = bg[i + 1] - (bg[i + 1] - src[i + 1]) / a
          const b = bg[i + 2] - (bg[i + 2] - src[i + 2]) / a
          od[o] = r; od[o + 1] = g; od[o + 2] = b; od[o + 3] = a * 255
          if (a > 0.6) inkPx.push(o)
        }
        const er = Math.min(1, Math.max(0, (d - 5) / 25))
        if (er > 0) {
          pd[i] = src[i] + (bg[i] - src[i]) * er
          pd[i + 1] = src[i + 1] + (bg[i + 1] - src[i + 1]) * er
          pd[i + 2] = src[i + 2] + (bg[i + 2] - src[i + 2]) * er
        }
      }
    }
    if (solid) {
      // 实心块（照片等）用平均色
      for (let i = 0; i < od.length; i += 16) { sr += od[i]; sg += od[i + 1]; sb += od[i + 2]; sn++ }
    } else if (inkPx.length) {
      // 笔迹颜色取最深的那一半（避免荧光笔把颜色带偏）
      const lum = (o: number) => od[o] * 0.299 + od[o + 1] * 0.587 + od[o + 2] * 0.114
      let mean = 0
      for (const o of inkPx) mean += lum(o)
      mean /= inkPx.length
      for (const o of inkPx) if (lum(o) <= mean) { sr += od[o]; sg += od[o + 1]; sb += od[o + 2]; sn++ }
    }
    blocks.push({ x: bx, y: by, w: bw, h: bh, image: out, inkColor: sn ? toHex([sr / sn, sg / sn, sb / sn]) : '#333333', area: bw * bh })
  }
  blocks.sort((p, q) => q.area - p.area)
  return { paper, blocks }
}

/** 扫描图像素坐标 → 页面百分比坐标（与 ElementView 的 x/y/w/aspect 对应） */
export function scanToPage(W: number, H: number, fit: ScanFit) {
  let sx: number, sy: number, ox = 0, oy = 0
  if (fit === 'cover') { sx = PAGE_W / W; sy = PAGE_H / H }
  else {
    const s = Math.min(PAGE_W / W, PAGE_H / H)
    sx = sy = s; ox = (PAGE_W - W * s) / 2; oy = (PAGE_H - H * s) / 2
  }
  return (bx: number, by: number, bw: number, bh: number) => ({
    x: ((ox + (bx + bw / 2) * sx) / PAGE_W) * 100,
    y: ((oy + (by + bh / 2) * sy) / PAGE_H) * 100,
    w: ((bw * sx) / PAGE_W) * 100,
    aspect: (bh * sy) / (bw * sx),
  })
}
