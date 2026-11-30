// ripple 的纯逻辑：认模型和代数、定颜色、定光影多久闪一次、算一帧。不碰 $。

export type RGB = [number, number, number]
export type Family = 'haiku' | 'sonnet' | 'opus' | 'fable'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

// 从低到高：绿、蓝、紫、橙
export const FAMILIES: readonly Family[] = ['haiku', 'sonnet', 'opus', 'fable']
export const COLORS: Record<Family, RGB> = {
  haiku: [0x2e, 0x9e, 0x5b],
  sonnet: [0x2f, 0x6f, 0xd6],
  opus: [0x8a, 0x4f, 0xd8],
  fable: [0xe0, 0x7a, 0x1f],
}
export const NAMES: Record<Family, string> = { haiku: '绿', sonnet: '蓝', opus: '紫', fable: '橙' }
// 各家最新一代（写插件时）。用到更新的会自动记下来，也可以用 /ripple latest 改
export const LATEST: Record<Family, string> = { haiku: '5.5', sonnet: '5.5', opus: '5.5', fable: '5.2' }
// 不是最新一代：颜色压到这么亮
export const OLD_DIM = 0.4

export const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
// 光影多久扫过一次（毫秒）；0 是不扫
export const SWEEP_EVERY: Record<Effort, number> = { low: 0, medium: 6000, high: 4000, xhigh: 2500, max: 1500 }
// 一次扫过用多久
export const SWEEP_MS = 1200

export type Model = { family?: Family; version?: string }

// 版本 "5.5" → 505，好比大小
export function versionRank(v: string): number {
  const [major = 0, minor = 0] = v.split('.').map(Number)
  return major * 100 + minor
}

// 模型名 → 哪一家、第几代。claude-opus-5-5、claude-opus-4-5-20251101、claude-3-5-sonnet-20241022、opus（别名，没有代数）
export function modelOf(id: string): Model {
  const name = id.toLowerCase()
  const family = FAMILIES.find(f => name.includes(f))
  if (!family) return {}
  const now = new RegExp(`${family}-(\\d{1,2})(?!\\d)(?:[-.](\\d{1,2})(?!\\d))?`).exec(name)
  if (now) return { family, version: `${Number(now[1])}.${Number(now[2] ?? 0)}` }
  const old = new RegExp(`claude-(\\d+)(?:-(\\d))?-${family}`).exec(name)
  if (old) return { family, version: `${Number(old[1])}.${Number(old[2] ?? 0)}` }
  return { family }
}

// 是不是最新一代：认不出代数的算最新（比如只写了别名）
export function isLatest(m: Model, latest: Record<Family, string>): boolean {
  if (!m.family || !m.version) return true
  return versionRank(m.version) >= versionRank(latest[m.family])
}

// 这一行的底色：这一家的颜色，不是最新一代就压暗
export function baseColor(m: Model, latest: Record<Family, string>): RGB | undefined {
  if (!m.family) return undefined
  const c = COLORS[m.family]
  return isLatest(m, latest) ? c : (c.map(v => Math.round(v * OLD_DIM)) as RGB)
}

export function effortOf(v: unknown): Effort | undefined {
  if (typeof v === 'string') {
    const e = v.trim().toLowerCase()
    return (EFFORTS as readonly string[]).includes(e) ? (e as Effort) : undefined
  }
  return undefined
}

// 名单：逗号、空格分开；只认四家的名字
export function parseFamilies(text: string): Family[] {
  const out: Family[] = []
  for (const w of text.toLowerCase().split(/[\s,，、]+/)) {
    const f = FAMILIES.find(x => x === w)
    if (f && !out.includes(f)) out.push(f)
  }
  return out
}

// 光影现在扫到哪一列（中心）；不在扫的时候是 undefined。every 是多久扫一次，0 不扫
export function sweepAt(t: number, columns: number, every: number): number | undefined {
  if (!every) return undefined
  const phase = t % every
  if (phase >= SWEEP_MS) return undefined
  const span = columns + 2 * SWEEP_WIDTH
  return -SWEEP_WIDTH + (span * phase) / SWEEP_MS
}

// 光影的半宽（列）
const SWEEP_WIDTH = 10
// 光影最亮时往白色混多少
const GLOW = 0.6
const DEFAULT_FG = 0x01000000

// 一帧的格子：每格 [字, 前景, 背景]，字是空格，只画背景。center 是光影中心（没有就是纯色）。
// 格子长条，光影按横向距离算，中间最亮，往两边淡下去
export function rowWords(columns: number, rows: number, base: RGB, center: number | undefined): Uint32Array {
  const words = new Uint32Array(columns * rows * 3)
  for (let x = 0; x < columns; x++) {
    const d = center === undefined ? Infinity : Math.abs(x - center) / SWEEP_WIDTH
    const k = d < 1 ? GLOW * (1 - d * d) * (1 - d * d) : 0
    const [r, g, b] = base.map(c => Math.round(c + (255 - c) * k))
    const bg = (r! << 16) | (g! << 8) | b!
    for (let y = 0; y < rows; y++) {
      const at = (y * columns + x) * 3
      words[at] = 0x20
      words[at + 1] = DEFAULT_FG
      words[at + 2] = bg
    }
  }
  return words
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// 标准带补齐的 base64（Raster 的 cells 就是这样编的）
export function toBase64(bytes: Uint8Array): string {
  let out = ''
  let i = 0
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!
  }
  const rest = bytes.length - i
  if (rest === 1) {
    const n = bytes[i]! << 16
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + '=='
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8)
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + '='
  }
  return out
}

// 一帧，编好给 Raster 的 cells / $.ui.blit。u32 按小端排
export function rowFrame(columns: number, rows: number, base: RGB, center: number | undefined): string {
  const words = rowWords(columns, rows, base, center)
  const bytes = new Uint8Array(words.length * 4)
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    bytes[i * 4] = w & 0xff
    bytes[i * 4 + 1] = (w >>> 8) & 0xff
    bytes[i * 4 + 2] = (w >>> 16) & 0xff
    bytes[i * 4 + 3] = (w >>> 24) & 0xff
  }
  return toBase64(bytes)
}

// 状态栏占几行：命令的输出有几行（最多 maxRows）；没输出时，配了命令的占一行，没配的不占
export function statusRows(text: string | null, maxRows: number, hasCommand: boolean): number {
  if (text === null) return hasCommand ? Math.min(1, maxRows) : 0
  const lines = text.replace(/\n+$/, '').split('\n').length
  return Math.min(lines, maxRows)
}
