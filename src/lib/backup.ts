/** 手账备份：JSON 里连同扫描图一起打包（data URL），换电脑也能完整恢复 */
import type { Journal } from '../types'
import { blobToDataUrl, dataUrlToBlob, getAssetBlob, isAssetRef, putAssetWithId } from './db'
import { referencedAssets, uid } from '../store/journal'

interface BackupFile {
  app: 'lianlian-journal'
  version: 2
  journal: Journal
  assets: Record<string, string>
}

export async function exportJournal(journal: Journal) {
  const assets: Record<string, string> = {}
  for (const id of referencedAssets([journal])) {
    const ref = `asset:${id}`
    const blob = await getAssetBlob(ref)
    if (blob) assets[ref] = await blobToDataUrl(blob)
  }
  const data: BackupFile = { app: 'lianlian-journal', version: 2, journal, assets }
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${journal.title || 'journal'}.lianlian.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export async function importJournal(file: File): Promise<Journal> {
  const raw = JSON.parse(await file.text()) as BackupFile | Journal
  const j: Journal = 'journal' in raw ? raw.journal : raw
  if (!j?.pages || !j.templateId) throw new Error('不是恋恋手账的备份文件')
  if ('assets' in raw && raw.assets) {
    for (const [ref, url] of Object.entries(raw.assets)) {
      if (isAssetRef(ref)) await putAssetWithId(ref, await dataUrlToBlob(url))
    }
  }
  return { ...j, id: uid(), title: `${j.title}（导入）`, updatedAt: Date.now() }
}
