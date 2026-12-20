/**
 * 扫描页 ↔ 手账页：把处理好的扫描图存进 IndexedDB，生成带底图/可移动块的 JournalPage
 */
import type { JournalElement, JournalPage, ScanEnhance, ScanFit } from '../types'
import { loadAssetImage, primeAsset, putAsset } from './db'
import {
  canvasFromImageData, canvasToBlob, cropImageData, enhance, makeCanvas, outputPlan, quadRatio, scanToPage, splitScan, toHex, warp,
  type FitPref, type Granularity, type Quad,
} from './scan'
import { uid } from '../store/journal'

export interface ScanSource {
  id: string
  name: string
  canvas: HTMLCanvasElement
  quad: Quad
  spread: boolean
}

export interface ScanOptions {
  enhance: ScanEnhance
  split: boolean
  granularity: Granularity
  fit: FitPref
}

async function saveImage(data: ImageData | HTMLCanvasElement, type = 'image/webp', q = 0.9) {
  const c = data instanceof HTMLCanvasElement ? data : canvasFromImageData(data)
  const blob = await canvasToBlob(c, type, q)
  const ref = await putAsset(blob)
  primeAsset(ref, blob)
  return ref
}

/** 小图预览：矫正 + 增强后的效果 */
export function renderPreview(src: ScanSource, mode: ScanEnhance, fit: FitPref, long = 520): HTMLCanvasElement {
  const ratio = quadRatio(src.quad, src.canvas.width, src.canvas.height)
  const plan = outputPlan(ratio, src.spread, long, fit)
  const warped = warp(src.canvas, src.quad, plan.width, plan.height)
  return canvasFromImageData(enhance(warped, mode).data)
}

/** 把一张照片处理成 1 页（跨页则 2 页） */
export async function buildScanPages(src: ScanSource, opts: ScanOptions): Promise<JournalPage[]> {
  const ratio = quadRatio(src.quad, src.canvas.width, src.canvas.height)
  const plan = outputPlan(ratio, src.spread, 1680, opts.fit)
  const warped = warp(src.canvas, src.quad, plan.width, plan.height)
  const { data, paper } = enhance(warped, opts.enhance)
  const halves = src.spread
    ? [cropImageData(data, 0, 0, Math.floor(data.width / 2), data.height), cropImageData(data, Math.floor(data.width / 2), 0, data.width - Math.floor(data.width / 2), data.height)]
    : [data]
  const pages: JournalPage[] = []
  for (const half of halves) {
    const ref = await saveImage(half)
    let page: JournalPage = {
      id: uid(),
      elements: [],
      background: ref,
      scan: { original: ref, width: half.width, height: half.height, fit: plan.fit, paperColor: toHex(paper), split: false },
    }
    if (opts.split) page = await splitPage(page, opts.granularity, half)
    pages.push(page)
    await new Promise((r) => setTimeout(r, 0))
  }
  return pages
}

/** 拆分原稿：底图换成"擦掉笔迹的纸"，笔迹变成一块块可移动的扫描块 */
export async function splitPage(page: JournalPage, granularity: Granularity, img?: ImageData): Promise<JournalPage> {
  if (!page.scan) return page
  let data = img
  if (!data) {
    const el = await loadAssetImage(page.scan.original)
    const c = makeCanvas(el.naturalWidth, el.naturalHeight)
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(el, 0, 0)
    data = g.getImageData(0, 0, c.width, c.height)
  }
  const { paper, blocks } = splitScan(data, granularity)
  const map = scanToPage(data.width, data.height, page.scan.fit)
  const paperRef = await saveImage(paper)
  const elements: JournalElement[] = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    const ref = await saveImage(b.image)
    const pos = map(b.x, b.y, b.w, b.h)
    elements.push({ id: uid(), kind: 'scan', src: ref, ...pos, rotation: 0, z: i + 1, animation: 'none', inkColor: b.inkColor })
  }
  const others = page.elements.filter((e) => e.kind !== 'scan')
  const base = elements.length
  return {
    ...page,
    background: paperRef,
    elements: [...elements, ...others.map((e, i) => ({ ...e, z: base + i + 1 }))],
    scan: { ...page.scan, split: true },
  }
}

/** 还原成整页原稿：去掉所有扫描块，底图换回原图 */
export function unsplitPage(page: JournalPage): JournalPage {
  if (!page.scan) return page
  return { ...page, background: page.scan.original, elements: page.elements.filter((e) => e.kind !== 'scan'), scan: { ...page.scan, split: false } }
}

/** 文字识别用：把（可能带透明的）图片铺到白底上导出 PNG */
export async function flattenForOcr(ref: string, maxSide = 1600): Promise<Blob> {
  const img = await loadAssetImage(ref)
  const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const c = makeCanvas(img.naturalWidth * s + 24, img.naturalHeight * s + 24)
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 12, 12, img.naturalWidth * s, img.naturalHeight * s)
  return canvasToBlob(c, 'image/png')
}

export type { ScanFit }
