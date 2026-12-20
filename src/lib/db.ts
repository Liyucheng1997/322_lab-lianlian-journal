/**
 * 浏览器本地存储：IndexedDB 两张表
 *   kv     —— 手账数据（JSON 字符串），替代容量只有几 MB 的 localStorage
 *   assets —— 扫描页、拆分块等图片 Blob，元素里只存 asset:<id> 引用
 */
import { useEffect, useState } from 'react'

const DB_NAME = 'lianlian-journal'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase> | null = null
function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets')
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => resolve(req ? req.result : (undefined as T))
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  }))
}

export const kvGet = (key: string) => tx<string | undefined>('kv', 'readonly', (s) => s.get(key))
export const kvSet = (key: string, value: string) => tx<void>('kv', 'readwrite', (s) => { s.put(value, key) })
export const kvDel = (key: string) => tx<void>('kv', 'readwrite', (s) => { s.delete(key) })

// ───────── 图片资源 ─────────

export const ASSET_PREFIX = 'asset:'
export const isAssetRef = (ref?: string): ref is string => !!ref && ref.startsWith(ASSET_PREFIX)
const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16)

export async function putAsset(blob: Blob): Promise<string> {
  const id = uid()
  await tx<void>('assets', 'readwrite', (s) => { s.put(blob, id) })
  return ASSET_PREFIX + id
}

export async function getAssetBlob(ref: string): Promise<Blob | undefined> {
  if (!isAssetRef(ref)) return undefined
  return tx<Blob | undefined>('assets', 'readonly', (s) => s.get(ref.slice(ASSET_PREFIX.length)))
}

export async function listAssetIds(): Promise<string[]> {
  return tx<IDBValidKey[]>('assets', 'readonly', (s) => s.getAllKeys()).then((keys) => keys.map(String))
}

export async function deleteAssets(ids: string[]) {
  if (!ids.length) return
  await tx<void>('assets', 'readwrite', (s) => { for (const id of ids) s.delete(id) })
}

/** asset 引用 → objectURL，全局缓存，同一个引用只读一次 */
const urlCache = new Map<string, Promise<string>>()
export function resolveAsset(ref: string): Promise<string> {
  if (!isAssetRef(ref)) return Promise.resolve(ref)
  let p = urlCache.get(ref)
  if (!p) {
    p = getAssetBlob(ref).then((b) => (b ? URL.createObjectURL(b) : ''))
    urlCache.set(ref, p)
  }
  return p
}

/** 把已有的 blob 直接登记进缓存（刚生成的图不必再读一遍库） */
export function primeAsset(ref: string, blob: Blob) {
  urlCache.set(ref, Promise.resolve(URL.createObjectURL(blob)))
}

export function useAsset(ref?: string): string {
  const [state, setState] = useState<{ ref?: string; url: string }>({ url: '' })
  useEffect(() => {
    if (!ref) return
    if (!isAssetRef(ref)) return
    let alive = true
    resolveAsset(ref).then((url) => { if (alive) setState({ ref, url }) })
    return () => { alive = false }
  }, [ref])
  if (!ref) return ''
  if (!isAssetRef(ref)) return ref
  return state.ref === ref ? state.url : ''
}

export async function loadAssetImage(ref: string): Promise<HTMLImageElement> {
  const url = await resolveAsset(ref)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片读取失败'))
    img.src = url
  })
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

export async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob()
}

/** 导入备份时用：按原 id 写回 */
export async function putAssetWithId(ref: string, blob: Blob) {
  await tx<void>('assets', 'readwrite', (s) => { s.put(blob, ref.slice(ASSET_PREFIX.length)) })
}
