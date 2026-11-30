import { expect, test } from 'claude-code/testing'

import { COLORS, LATEST, OLD_DIM, FLASH_EVERY, FLASH_SPEED, baseColor, effortOf, isLatest, modelOf, parseFamilies, rowFrame, effortInText, flashCenters, pickEffort, rowWords, settingsEffort, statusRows, toBase64 } from '../hooks/wave'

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

test('effort sets how close the flashes follow each other: the higher, the closer; low none; every flash moves at one speed', async () => {
  expect(effortOf('XHigh')).toBe('xhigh')
  expect(effortOf('auto')).toBe(undefined)
  expect(FLASH_EVERY.low).toBe(0)
  expect(FLASH_EVERY.medium > FLASH_EVERY.high && FLASH_EVERY.high > FLASH_EVERY.xhigh && FLASH_EVERY.xhigh > FLASH_EVERY.max).toBe(true)
  expect(flashCenters(12345, 20, 0)).toEqual([])
  // 20 格宽：一道光从左边外面（-3）走到右边外面（23），40 格每秒，走 26 格要 650ms
  expect(FLASH_SPEED).toBe(40)
  expect(flashCenters(1000, 20, 1000)).toEqual([-3])
  expect(flashCenters(1100, 20, 1000)).toEqual([1])
  expect(flashCenters(1700, 20, 1000)).toEqual([])
  // 发得比走得快：几道同时在走
  expect(flashCenters(1100, 20, 300)).toEqual([5, 17])
})

test('a frame: blank cells over the base color, brighter around the light', async () => {
  const words = rowWords(40, 3, [100, 50, 200], [20])
  expect(words.length).toBe(40 * 3 * 3)
  const bg = (x: number, y = 1) => words[(y * 40 + x) * 3 + 2]!
  expect(words[0]).toBe(0x20)
  expect(words[1]).toBe(0x01000000)
  expect(bg(0)).toBe((100 << 16) | (50 << 8) | 200)
  expect(bg(20) & 0xff).toBeGreaterThan(bg(22) & 0xff)
  expect(bg(22) & 0xff).toBeGreaterThan(200)
  expect(bg(25)).toBe(bg(0))
  // 两道光：各亮各的
  const two = rowWords(40, 1, [100, 50, 200], [5, 30])
  expect(two[5 * 3 + 2]).toBe(two[30 * 3 + 2])
  expect(bg(20, 0)).toBe(bg(20, 2))
  // 没有光影：一色
  const flat = rowWords(10, 1, [1, 2, 3], [])
  expect(new Set([...flat].filter((_, i) => i % 3 === 2)).size).toBe(1)
})

test('status line rows: every line of its output (not cut at maxRows), one for a command with none yet, none without a command', async () => {
  expect(statusRows('a\nb\nc\n', true)).toBe(3)
  expect(statusRows('a\nb\nc\nd\ne\nf', true)).toBe(6)
  expect(statusRows(null, true)).toBe(1)
  expect(statusRows(null, false)).toBe(0)
})

test('cells are standard padded base64 of little-endian u32 triplets', async () => {
  expect(toBase64(new Uint8Array([0x4d]))).toBe('TQ==')
  expect(toBase64(new Uint8Array([0x4d, 0x61]))).toBe('TWE=')
  expect(toBase64(new Uint8Array([0x4d, 0x61, 0x6e]))).toBe('TWFu')
  const one = rowFrame(1, 1, [0, 0, 0], [])
  expect(one.length).toBe(16)
  expect(one.startsWith('IAAAAAAAAAE')).toBe(true)
})

test('effort in the settings: this model first, even with a [1m] suffix or a longer id, then the general one', async () => {
  const settings = { effortLevel: 'xhigh', modelSettings: { 'claude-opus-5-5': { effortLevel: 'medium' }, 'claude-opus-5': { effortLevel: 'low' } } }
  expect(settingsEffort(settings, 'claude-opus-5-5')).toEqual({ effort: 'medium', from: '设置里 claude-opus-5-5 的 effortLevel' })
  expect(settingsEffort(settings, 'claude-opus-5-5[1m]').effort).toBe('medium')
  expect(settingsEffort(settings, 'claude-opus-5-5-20261101').effort).toBe('medium')
  expect(settingsEffort(settings, 'claude-sonnet-5-5')).toEqual({ effort: 'xhigh', from: '设置里的 effortLevel' })
  expect(settingsEffort({}, 'claude-sonnet-5-5')).toEqual({ from: '设置里没有' })
})

test('effort written in the logo or the status line, and the source that changed last wins', async () => {
  expect(effortInText('Opus 5.5 with high effort')).toBe('high')
  expect(effortInText('[Opus 5.5 ◕ xhigh] │ repo')).toBe('xhigh')
  expect(effortInText('Context ░░ 0% · workflow')).toBe(undefined)
  expect(effortInText(null)).toBe(undefined)
  const sources = {
    settings: { effort: 'medium' as const, at: 0, from: 'settings' },
    status: { effort: 'xhigh' as const, at: 5, from: 'status' },
    step: { effort: 'high' as const, at: 9, from: 'step' },
  }
  expect(pickEffort(sources, ['welcome', 'status', 'step', 'settings'])?.from).toBe('step')
  expect(pickEffort({ ...sources, step: { ...sources.step, at: 5 } }, ['welcome', 'status', 'step', 'settings'])?.from).toBe('status')
  expect(pickEffort({}, ['settings'])).toBe(undefined)
})
