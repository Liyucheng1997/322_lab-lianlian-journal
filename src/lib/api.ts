import type { CustomSticker } from '../types'

export type GenMode = 'cutout' | 'split' | 'text'
export type GenStyle = 'faithful' | 'kawaii' | 'watercolor' | 'flat'

export interface Job {
  id: string
  status: 'running' | 'done' | 'error'
  log: string[]
  result?: CustomSticker[]
  text?: string
  error?: string
  startedAt: number
}

/** GitHub Pages 上的纯静态演示版：没有本地 API */
export const STATIC_MODE = import.meta.env.MODE === 'pages'

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`)
  return data as T
}

export const api = {
  health: () => fetch('/api/health').then((r) => json<{ ok: boolean; codex: boolean }>(r)),
  listCustom: () => fetch('/api/custom-stickers').then((r) => json<CustomSticker[]>(r)),
  deleteCustom: (id: string) => fetch(`/api/custom-stickers/${id}`, { method: 'DELETE' }).then((r) => json<{ ok: boolean }>(r)),
  startGenerate: (form: FormData) => fetch('/api/custom-stickers/generate', { method: 'POST', body: form }).then((r) => json<{ jobId: string }>(r)),
  job: (id: string) => fetch(`/api/jobs/${id}`).then((r) => json<Job>(r)),
  startOcr: (image: Blob, scope: 'page' | 'block') => {
    const form = new FormData()
    form.append('image', image, 'scan.png')
    form.append('scope', scope)
    return fetch('/api/ocr', { method: 'POST', body: form }).then((r) => json<{ jobId: string }>(r))
  },
}

/** 轮询任务直到结束 */
export async function waitJob(id: string, onUpdate?: (j: Job) => void, interval = 1500): Promise<Job> {
  for (;;) {
    await new Promise((r) => setTimeout(r, interval))
    const j = await api.job(id)
    onUpdate?.(j)
    if (j.status !== 'running') return j
  }
}

/** 识别图片里的手写文字（本地 Codex），返回纯文本 */
export async function recognizeText(image: Blob, scope: 'page' | 'block', onUpdate?: (j: Job) => void): Promise<string> {
  if (STATIC_MODE) throw new Error('在线演示版不能识别文字，请在本机运行完整版')
  const { jobId } = await api.startOcr(image, scope)
  const j = await waitJob(jobId, onUpdate)
  if (j.status === 'error') throw new Error(j.error ?? '识别失败')
  return j.text ?? ''
}
