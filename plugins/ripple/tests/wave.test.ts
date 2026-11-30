import { expect, test } from 'claude-code/testing'

import { COLORS, LATEST, OLD_DIM, SWEEP_EVERY, baseColor, effortOf, isLatest, modelOf, parseFamilies, rowFrame, rowWords, statusRows, sweepAt, toBase64 } from '../hooks/wave'

test('model names: which family, which generation', async () => {
  expect(modelOf('claude-opus-5-5')).toEqual({ family: 'opus', version: '5.5' })
  expect(modelOf('claude-opus-4-5-20251101')).toEqual({ family: 'opus', version: '4.5' })
  expect(modelOf('claude-opus-4-20250514')).toEqual({ family: 'opus', version: '4.0' })
  expect(modelOf('claude-3-5-sonnet-20241022')).toEqual({ family: 'sonnet', version: '3.5' })
  expect(modelOf('claude-fable-5-2[1m]')).toEqual({ family: 'fable', version: '5.2' })
  expect(modelOf('opus')).toEqual({ family: 'opus' })
  expect(modelOf('gpt-x')).toEqual({})
})

test('colors from low to high: green, blue, purple, orange; an older generation clearly dimmer', async () => {
  expect(baseColor(modelOf('claude-haiku-5-5'), LATEST)).toEqual(COLORS.haiku)
  expect(baseColor(modelOf('claude-opus-5-5'), LATEST)).toEqual(COLORS.opus)
  expect(baseColor(modelOf('claude-fable-5-2'), LATEST)).toEqual(COLORS.fable)
  expect(isLatest(modelOf('claude-fable-5-1'), LATEST)).toBe(false)
  expect(baseColor(modelOf('claude-opus-4-8'), LATEST)).toEqual(COLORS.opus.map(c => Math.round(c * OLD_DIM)))
  // 认不出代数的算最新；认不出哪家的不上色
  expect(baseColor(modelOf('opus'), LATEST)).toEqual(COLORS.opus)
  expect(baseColor(modelOf('gpt-x'), LATEST)).toBe(undefined)
  expect(parseFamilies('Opus, fable foo opus')).toEqual(['opus', 'fable'])
})

test('effort sets how often the light sweeps: the higher, the more often; low never', async () => {
  expect(effortOf('XHigh')).toBe('xhigh')
  expect(effortOf('auto')).toBe(undefined)
  expect(SWEEP_EVERY.low).toBe(0)
  expect(SWEEP_EVERY.medium > SWEEP_EVERY.high && SWEEP_EVERY.high > SWEEP_EVERY.xhigh && SWEEP_EVERY.xhigh > SWEEP_EVERY.max).toBe(true)
  expect(sweepAt(12345, 100, 0)).toBe(undefined)
  // 扫一次 1.2 秒，从左边外面扫到右边外面，然后歇着
  expect(sweepAt(0, 100, 4000)).toBe(-10)
  expect(sweepAt(600, 100, 4000)).toBe(50)
  expect(sweepAt(2000, 100, 4000)).toBe(undefined)
  expect(sweepAt(4600, 100, 4000)).toBe(50)
})

test('a frame: blank cells over the base color, brighter around the light', async () => {
  const words = rowWords(40, 3, [100, 50, 200], 20)
  expect(words.length).toBe(40 * 3 * 3)
  const bg = (x: number, y = 1) => words[(y * 40 + x) * 3 + 2]!
  expect(words[0]).toBe(0x20)
  expect(words[1]).toBe(0x01000000)
  expect(bg(0)).toBe((100 << 16) | (50 << 8) | 200)
  expect(bg(20) & 0xff).toBeGreaterThan(bg(25) & 0xff)
  expect(bg(25) & 0xff).toBeGreaterThan(200)
  expect(bg(20, 0)).toBe(bg(20, 2))
  // 没有光影：一色
  const flat = rowWords(10, 1, [1, 2, 3], undefined)
  expect(new Set([...flat].filter((_, i) => i % 3 === 2)).size).toBe(1)
})

test('status line rows: lines of its output, one for a command with none yet, none without a command', async () => {
  expect(statusRows('a\nb\nc\n', 5, true)).toBe(3)
  expect(statusRows('a\nb\nc\nd\ne\nf', 5, true)).toBe(5)
  expect(statusRows(null, 5, true)).toBe(1)
  expect(statusRows(null, 5, false)).toBe(0)
})

test('cells are standard padded base64 of little-endian u32 triplets', async () => {
  expect(toBase64(new Uint8Array([0x4d]))).toBe('TQ==')
  expect(toBase64(new Uint8Array([0x4d, 0x61]))).toBe('TWE=')
  expect(toBase64(new Uint8Array([0x4d, 0x61, 0x6e]))).toBe('TWFu')
  const one = rowFrame(1, 1, [0, 0, 0], undefined)
  expect(one.length).toBe(16)
  expect(one.startsWith('IAAAAAAAAAE')).toBe(true)
})
