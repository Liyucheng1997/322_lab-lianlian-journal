export type ElementKind = 'sticker' | 'custom' | 'text' | 'scan'

export type AnimationId =
  | 'none' | 'bounce' | 'float' | 'spin' | 'wiggle' | 'pulse' | 'swing' | 'sparkle' | 'shake'

export interface JournalElement {
  id: string
  kind: ElementKind
  /** 中心点，页面宽/高的百分比 */
  x: number
  y: number
  /** 宽度，页面宽度的百分比 */
  w: number
  rotation: number
  z: number
  /** 内置贴画 id */
  stickerId?: string
  /** 图片地址：自定义贴画是 URL，扫描块是 asset:<id> */
  src?: string
  /** 高/宽（按页面像素算） */
  aspect?: number
  text?: string
  font?: string
  color?: string
  fontSize?: number
  align?: 'left' | 'center' | 'right'
  animation?: AnimationId
  flipX?: boolean
  /** 扫描块：原稿里的主要墨水颜色，转文字时沿用 */
  inkColor?: string
}

export type InkTool = 'pen' | 'marker' | 'tape'

/** 一笔手写。坐标是页面像素（400×560），points 平铺为 [x, y, pressure, x, y, pressure, …] */
export interface InkStroke {
  id: string
  tool: InkTool
  color: string
  size: number
  points: number[]
}

export type ScanFit = 'cover' | 'contain'
export type ScanEnhance = 'original' | 'shadow' | 'white' | 'bw'

/** 扫描页的原稿信息 */
export interface ScanInfo {
  /** 处理后的整页原稿（asset:<id>） */
  original: string
  width: number
  height: number
  fit: ScanFit
  /** 纸张底色，用于修正带和留白 */
  paperColor: string
  /** 当前是否已拆分成可移动块 */
  split: boolean
  /** Codex 识别出的整页文字，用于搜索 */
  text?: string
}

export interface JournalPage {
  id: string
  /** 覆盖整本的模板 */
  templateId?: string
  elements: JournalElement[]
  strokes?: InkStroke[]
  /** 背景图（扫描页），asset:<id> */
  background?: string
  scan?: ScanInfo
}

export interface Journal {
  id: string
  title: string
  templateId: string
  pages: JournalPage[]
  createdAt: number
  updatedAt: number
}

export interface CustomSticker {
  id: string
  name: string
  src: string
  width: number
  height: number
  createdAt: number
  source: { mode: string; threadId: string; group: string }
}
