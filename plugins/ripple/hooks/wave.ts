// 水波的纯逻辑：认模型、读设置、算一帧。不碰 $。

export type RGB = [number, number, number]

export const DEFAULT_WORDS = ['opus']
export const DEFAULT_COLOR = '#2f7de1'
export const DEFAULT_ROWS = 6
export const MIN_ROWS = 2
export const MAX_ROWS = 20

// 当前模型要不要提醒：名单里任一个词出现在模型名里就算（不分大小写），比如 opus 对得上 claude-opus-5-5
export function isWatched(model: string, words: readonly string[]): boolean {
  const name = model.toLowerCase()
  return !!name && words.some(w => !!w && name.includes(w.toLowerCase()))
}

// 名单：逗号、空格分开，去掉空的、重复的
export function parseWords(text: string): string[] {
  const out: string[] = []
  for (const w of text.split(/[\s,，、]+/)) {
    const word = w.trim().toLowerCase()
    if (word && !out.includes(word)) out.push(word)
  }
  return out
}

// #rrggbb（或 rrggbb、#rgb）→ [r, g, b]；读不懂是 undefined
export function parseColor(text: string): RGB | undefined {
  let hex = text.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(hex)) hex = [...hex].map(c => c + c).join('')
  if (!/^[0-9a-f]{6}$/.test(hex)) return undefined
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB
}

export function clampRows(n: number): number {
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(n)))
}

// 深浅分成这么多档：Raster 一次最多画 1024 种颜色，档数少也省得终端换色
const LEVELS = 24
// 终端自己的前景色
const DEFAULT_FG = 0x01000000

const mix = (a: number, b: number, k: number) => a + (b - a) * k

// 水波最深、最亮两头的颜色：最深是这个颜色压暗，最亮是它提亮一点
function ends(base: RGB): [RGB, RGB] {
  const dark = base.map(c => c * 0.3) as RGB
  const light = base.map(c => Math.min(255, c * 0.85 + 38)) as RGB
  return [dark, light]
}

// 一格的亮度（0 到 1）：两道横着走的波，加一圈从底下往外扩的涟漪，涟漪的中心左右慢慢飘。
// 格子是长条的（高大约是宽的两倍），纵向按两格算，水波才是圆的。t 是秒
export function waveAt(x: number, y: number, columns: number, rows: number, t: number): number {
  const X = x
  const Y = (rows - 1 - y) * 2
  const w1 = Math.sin(X * 0.16 + t * 0.9)
  const w2 = Math.sin(X * 0.05 - Y * 0.35 + t * 1.3)
  const cx = columns * (0.5 + 0.4 * Math.sin(t * 0.11))
  const w3 = Math.sin(Math.hypot(X - cx, Y + 2) * 0.28 - t * 2)
  const v = (0.45 * w1 + 0.25 * w2 + 0.45 * w3) / 1.15
  return Math.min(1, Math.max(0, (v + 1) / 2))
}

// 一帧的格子：每格是 [字, 前景色, 背景色]，字是空格，只画背景。越往上越暗一点，像水面往远处淡下去
export function rippleWords(columns: number, rows: number, t: number, base: RGB): Uint32Array {
  const [dark, light] = ends(base)
  const words = new Uint32Array(columns * rows * 3)
  for (let y = 0; y < rows; y++) {
    const fade = rows > 1 ? 0.55 + 0.45 * (y / (rows - 1)) : 1
    for (let x = 0; x < columns; x++) {
      const k = Math.round(waveAt(x, y, columns, rows, t) * (LEVELS - 1)) / (LEVELS - 1)
      const [r, g, b] = [0, 1, 2].map(i => Math.round(mix(dark[i]!, light[i]!, k) * fade))
      const at = (y * columns + x) * 3
      words[at] = 0x20
      words[at + 1] = DEFAULT_FG
      words[at + 2] = (r! << 16) | (g! << 8) | b!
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

// 一帧，编好给 Raster 的 cells / $.ui.blit。u32 按小端排（和终端一样，各平台的 JS 引擎都是小端）
export function rippleFrame(columns: number, rows: number, t: number, base: RGB): string {
  const words = rippleWords(columns, rows, t, base)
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
