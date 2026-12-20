/**
 * 通过本地 Codex CLI（订阅额度）调用其内置 image_gen 生成图片。
 * 流程：codex exec --json -i <参考图> "<prompt>"  →  解析 thread_id
 *      → 在 ~/.codex/generated_images/<thread_id>/ 下取新生成的 png。
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
export const GENERATED_DIR = path.join(CODEX_HOME, 'generated_images')

interface CodexEntry { cmd: string; args: string[]; version: string }

/** 找出本机所有 Codex CLI（Codex 桌面版自带的、npm 全局装的），用版本号最新的那个。
 *  旧版 CLI 可能不认识 config.toml 里配置的新模型，会直接报 model_not_found。 */
function candidates(): { cmd: string; args: string[] }[] {
  const list: { cmd: string; args: string[] }[] = []
  const exe = (p: string) => { if (fs.existsSync(p)) list.push({ cmd: p, args: [] }) }
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles ?? 'C:\\Program Files'
    try {
      const apps = path.join(pf, 'WindowsApps')
      for (const d of fs.readdirSync(apps)) if (/^OpenAI\.Codex_/i.test(d)) exe(path.join(apps, d, 'app', 'resources', 'codex.exe'))
    } catch { /* 没有权限列目录就跳过 */ }
    const local = process.env.LOCALAPPDATA
    if (local) {
      const bin = path.join(local, 'OpenAI', 'Codex', 'bin')
      exe(path.join(bin, 'codex.exe'))
      try { for (const d of fs.readdirSync(bin)) exe(path.join(bin, d, 'codex.exe')) } catch { /* ignore */ }
    }
    const appData = process.env.APPDATA
    if (appData) {
      const js = path.join(appData, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
      if (fs.existsSync(js)) list.push({ cmd: process.execPath, args: [js] })
    }
  }
  list.push({ cmd: process.platform === 'win32' ? 'codex.cmd' : 'codex', args: [] })
  return list
}

const versionKey = (v: string) => (v.match(/\d+/g) ?? []).slice(0, 3).map((n) => n.padStart(6, '0')).join('.')

let cached: CodexEntry | null | undefined
function resolveCodexEntry(): CodexEntry | null {
  if (cached !== undefined) return cached
  if (process.env.CODEX_BIN) return (cached = { cmd: process.env.CODEX_BIN, args: [], version: 'CODEX_BIN' })
  let best: CodexEntry | null = null
  for (const c of candidates()) {
    const r = spawnSync(c.cmd, [...c.args, '--version'], { encoding: 'utf8', windowsHide: true, timeout: 15000, shell: c.cmd.endsWith('.cmd') })
    const v = (r.stdout ?? '').trim()
    if (r.status !== 0 || !/codex/i.test(v)) continue
    if (!best || versionKey(v) > versionKey(best.version)) best = { ...c, version: v }
  }
  if (best) console.log(`[codex] 使用 ${best.version}：${best.args[0] ?? best.cmd}`)
  return (cached = best)
}

export interface CodexImageResult {
  threadId: string
  images: string[]
  lastMessage: string
  log: string
}

export interface GenerateOptions {
  prompt: string
  inputImages?: string[]
  cwd: string
  timeoutMs?: number
  onLog?: (line: string) => void
}

export function codexAvailable(): boolean {
  return !!resolveCodexEntry()
}

export interface CodexRunResult {
  threadId: string
  lastMessage: string
  log: string
}

/** 跑一次 codex exec，返回 thread_id 和最后一条回复（文字识别等纯文本任务用） */
export function runCodex(opts: GenerateOptions): Promise<CodexRunResult> {
  const entry = resolveCodexEntry()
  if (!entry) return Promise.reject(new Error('没有找到本地 Codex CLI，请安装 Codex 桌面版或 npm i -g @openai/codex'))
  const { cmd, args: baseArgs } = entry
  const args = [
    ...baseArgs,
    'exec',
    '--json',
    '--skip-git-repo-check',
    '-s', 'read-only',
    '-C', opts.cwd,
  ]
  // prompt 不放命令行参数，codex 会从 stdin 读取（避免转义问题）。
  // 注意 -i 接受多个值，不能在它后面再跟位置参数 "-"，否则会被当成一张图片。
  for (const img of opts.inputImages ?? []) args.push('-i', img)

  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, windowsHide: true, shell: cmd.endsWith('.cmd') })
    let stdout = ''
    let stderr = ''
    let threadId = ''
    let lastMessage = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`Codex 超时（${(opts.timeoutMs ?? 300000) / 1000}s）`))
    }, opts.timeoutMs ?? 300000)

    child.stdout.on('data', (d) => {
      const text = d.toString()
      stdout += text
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue
        opts.onLog?.(line)
        try {
          const ev = JSON.parse(line)
          if (ev.type === 'thread.started' && ev.thread_id) threadId = ev.thread_id
          if (ev.type === 'item.completed' && ev.item?.type === 'agent_message') lastMessage = ev.item.text ?? ''
        } catch {
          /* 非 JSON 行忽略 */
        }
      }
    })
    child.stderr.on('data', (d) => { stderr += d.toString() })
    child.on('error', (e) => { clearTimeout(timer); reject(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (!threadId) {
        return reject(new Error(`Codex 未返回 thread_id（exit=${code}）\n${stderr.slice(-800)}\n${stdout.slice(-800)}`))
      }
      resolve({ threadId, lastMessage, log: stdout })
    })

    child.stdin.write(opts.prompt)
    child.stdin.end()
  })
}

export async function generateWithCodex(opts: GenerateOptions): Promise<CodexImageResult> {
  const res = await runCodex(opts)
  const dir = path.join(GENERATED_DIR, res.threadId)
  let images: string[] = []
  if (fs.existsSync(dir)) {
    images = fs.readdirSync(dir)
      .filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f))
      .map((f) => path.join(dir, f))
      .sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs)
  }
  if (!images.length) {
    throw new Error(`Codex 完成但没有生成图片（thread ${res.threadId}）。最后回复：${res.lastMessage.slice(0, 300)}`)
  }
  return { threadId: res.threadId, images, lastMessage: res.lastMessage, log: res.log }
}
