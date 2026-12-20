/** PDF → 每页一张画布（扫描 App 导出的 PDF 通常已经裁好边） */
import { makeCanvas } from './scan'

export async function pdfToCanvases(file: File, onProgress?: (done: number, total: number) => void): Promise<HTMLCanvasElement[]> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: HTMLCanvasElement[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const scale = 2200 / Math.max(base.width, base.height)
    const viewport = page.getViewport({ scale })
    const canvas = makeCanvas(viewport.width, viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    out.push(canvas)
    onProgress?.(i, doc.numPages)
  }
  await doc.cleanup()
  return out
}
