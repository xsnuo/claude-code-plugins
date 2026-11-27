import { expect, test } from 'claude-code/testing'

import { clampRows, isWatched, parseColor, parseWords, rippleFrame, rippleWords, toBase64, waveAt } from '../hooks/wave'

test('which models are watched: any word of the list inside the model name, case aside', async () => {
  expect(isWatched('claude-opus-5-5', ['opus'])).toBe(true)
  expect(isWatched('Claude-Opus-5-5[1m]', ['opus'])).toBe(true)
  expect(isWatched('claude-sonnet-5-5', ['opus', 'fable'])).toBe(false)
  expect(isWatched('claude-fable-5-1', ['opus', 'fable'])).toBe(true)
  expect(isWatched('', ['opus'])).toBe(false)
  expect(isWatched('claude-opus-5-5', [])).toBe(false)
})

test('settings: words split on spaces and commas, colors as #rrggbb or #rgb, rows kept in range', async () => {
  expect(parseWords('Opus, fable，opus  haiku')).toEqual(['opus', 'fable', 'haiku'])
  expect(parseWords('  ')).toEqual([])
  expect(parseColor('#2f7de1')).toEqual([0x2f, 0x7d, 0xe1])
  expect(parseColor('f80')).toEqual([0xff, 0x88, 0x00])
  expect(parseColor('blue')).toBe(undefined)
  expect(clampRows(1)).toBe(2)
  expect(clampRows(6.4)).toBe(6)
  expect(clampRows(99)).toBe(20)
})

test('a frame: one cell per column and row, blank glyphs over a background that ripples and fades upward', async () => {
  const words = rippleWords(40, 5, 3.2, [0x2f, 0x7d, 0xe1])
  expect(words.length).toBe(40 * 5 * 3)
  for (let i = 0; i < 40 * 5; i++) {
    expect(words[i * 3]).toBe(0x20)
    expect(words[i * 3 + 1]).toBe(0x01000000)
    expect(words[i * 3 + 2]! >>> 24).toBe(0)
  }
  // 会动：同一格过一会儿颜色不一样
  const later = rippleWords(40, 5, 4.2, [0x2f, 0x7d, 0xe1])
  expect([...words].some((w, i) => i % 3 === 2 && w !== later[i])).toBe(true)
  // 深浅在 0 到 1 之间
  for (let x = 0; x < 40; x++) for (let y = 0; y < 5; y++) {
    const v = waveAt(x, y, 40, 5, 7.7)
    expect(v >= 0 && v <= 1).toBe(true)
  }
  // 越往上越暗：最上一行的平均亮度低于最下一行
  const bright = (row: number) => {
    let sum = 0
    for (let x = 0; x < 40; x++) sum += words[(row * 40 + x) * 3 + 2]! & 0xff
    return sum
  }
  expect(bright(0)).toBeLessThan(bright(4))
})

test('cells are standard padded base64 of little-endian u32 triplets', async () => {
  expect(toBase64(new Uint8Array([]))).toBe('')
  expect(toBase64(new Uint8Array([0x4d]))).toBe('TQ==')
  expect(toBase64(new Uint8Array([0x4d, 0x61]))).toBe('TWE=')
  expect(toBase64(new Uint8Array([0x4d, 0x61, 0x6e]))).toBe('TWFu')
  // 一格：空格、终端前景色、某个背景色，12 个字节，16 个字符
  const one = rippleFrame(1, 1, 0, [0, 0, 0])
  expect(one.length).toBe(16)
  expect(one.startsWith('IAAAAAAAAAE')).toBe(true) // 0x20 和 0x01000000，小端
})
