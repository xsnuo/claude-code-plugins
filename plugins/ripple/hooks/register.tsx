import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { RpLook } from '../types'

import { DEFAULT_COLOR, DEFAULT_ROWS, DEFAULT_WORDS, MAX_ROWS, MIN_ROWS, clampRows, isWatched, parseColor, parseWords, rippleFrame } from './wave'

// ripple：当前模型是你设定的模型（默认 Opus）时，输入框一带泛起动态的水波背景，提醒你这个会话在用高级模型。
//
// - 画在 Underlay 里：全屏界面（/tui fullscreen）底下的一层，界面空着的格子才露出来，文字、边框照常盖在上面；
//   只占窗口最下面几行（输入框和它下面的提示行），往上一点点变暗；
// - 动画：一块 Raster（一格一个背景色），定时用 $.ui.blit 换一帧，不用重画整棵树；
// - 模型每 2 秒看一次（$.session.model()）：/model 换了模型，水波跟着出现、消失；
// - 设置（提醒哪些模型、颜色、几行、开关）存在 $.store，所有会话共用；/ripple pause 只管这个会话；
// - 不调系统命令，macOS、Windows、Linux 是同一套代码。

type $ = EngineInterface

const NAME = 'ripple'
// Underlay 里 Raster 的地址
const SITE = 'site:underlay'
const KEY = 'ripple'
// 多久看一次模型
const POLL_MS = 2000
// 水波一秒几帧：水波走得慢，八帧就够顺，送给终端的也少
const FRAME_MS = 125
// 连着这么多帧画不上（不在全屏界面了），就先停下，等 Underlay 下一次画出来再走
const MISSES_TO_STOP = 16
// 每几帧看一次模型
const CHECK_EVERY = Math.round(POLL_MS / FRAME_MS)

const STORE_ENABLED = 'enabled'
const STORE_WORDS = 'words'
const STORE_COLOR = 'color'
const STORE_ROWS = 'rows'

const look = atom({ plugin: 'ripple', key: 'look' } as const, { active: false, color: DEFAULT_COLOR, rows: DEFAULT_ROWS })

// 设置（几个会话共用，存在 $.store）
let enabled = true
let words = [...DEFAULT_WORDS]
let color = DEFAULT_COLOR
let rows = DEFAULT_ROWS
// 这个会话里先不提醒：记下当时的模型，换了模型就不算了
let pausedFor = ''
let model = ''
let isActive = false
// 一个定时器：每帧换水波，每 CHECK_EVERY 帧看一次模型
let ticker: Timer | undefined
let ticks = 0
let misses = 0
let isDrawing = false
// 水波现在画在多大的一块上（Underlay 画出来时记下）
let size = { columns: 0, rows: 0 }

async function loadSettings($: $) {
  try {
    const e = await $.store.get(STORE_ENABLED)
    if (typeof e === 'boolean') enabled = e
    const w = await $.store.get(STORE_WORDS)
    if (Array.isArray(w)) words = w.filter((x): x is string => typeof x === 'string' && !!x)
    const c = await $.store.get(STORE_COLOR)
    if (typeof c === 'string' && parseColor(c)) color = c
    const r = await $.store.get(STORE_ROWS)
    if (typeof r === 'number' && Number.isFinite(r)) rows = clampRows(r)
  } catch {
    // 读不到就用默认
  }
}

async function save($: $, key: string, value: unknown) {
  try {
    await $.store.set(key, value)
  } catch {
    // 存不住只影响以后的会话
  }
}

// 看一眼模型，定下要不要画；变了才改状态（改了 Underlay 才重画）
async function check($: $) {
  try {
    model = await $.session.model()
  } catch {
    // 拿不到模型：照上次的
  }
  if (pausedFor && model !== pausedFor) pausedFor = ''
  const next: RpLook = { active: enabled && !pausedFor && isWatched(model, words), color, rows }
  isActive = next.active
  const now = await read($, look)
  if (now.active !== next.active || now.color !== next.color || now.rows !== next.rows) await update($, look, () => next)
}

// 每帧：要提醒、水波画出来了，就换一帧；隔一阵看一次模型
async function tick($: $) {
  if (isDrawing) return
  isDrawing = true
  try {
    if (ticks++ % CHECK_EVERY === 0) await check($)
    if (!isActive || !size.columns) return
    const base = parseColor(color) ?? parseColor(DEFAULT_COLOR)!
    const t = (await $.clock.now()) / 1000
    const res = await $.ui.blit({ requestId: SITE, key: KEY, cells: rippleFrame(size.columns, size.rows, t, base) })
    misses = res.deny ? misses + 1 : 0
  } catch {
    misses++
  } finally {
    // 画不上了（不在全屏界面了）：先停下，等 Underlay 再画出来
    if (misses >= MISSES_TO_STOP) size = { columns: 0, rows: 0 }
    isDrawing = false
  }
}

const USAGE = [
  '/ripple                     看现在的设置',
  '/ripple models opus fable   哪些模型要提醒：模型名里含这些词就算，不分大小写（默认 opus）',
  '/ripple color #2f7de1       水波的颜色',
  `/ripple rows 6              水波占窗口最下面几行（${MIN_ROWS} 到 ${MAX_ROWS}）`,
  '/ripple pause               这个会话里先不提醒（换了模型再换回来，又会提醒）',
  '/ripple on | off            打开、关掉（所有会话）',
  '水波画在全屏界面（/tui fullscreen）底下，界面空着的地方才露出来；不在全屏界面时看不到',
].join('\n')

async function status($: $): Promise<string> {
  await check($)
  const { active } = await read($, look)
  const why = active
    ? '正在提醒'
    : !enabled
      ? '没提醒：已关掉（/ripple on 打开）'
      : pausedFor
        ? '没提醒：这个会话里先不提醒'
        : '没提醒：现在的模型不在名单里'
  return [
    USAGE,
    '',
    `现在的模型：${model || '（拿不到）'}`,
    `提醒的模型：${words.length ? words.join('、') : '（名单是空的）'}`,
    `颜色：${color}　行数：${rows}`,
    `状态：${why}`,
  ].join('\n')
}

async function command($: $, args: string): Promise<string> {
  const [first = '', ...rest] = args.trim().split(/\s+/).filter(Boolean)
  const value = rest.join(' ')
  switch (first) {
    case '':
    case 'help':
      return status($)
    case 'on':
    case 'off':
      enabled = first === 'on'
      if (enabled) pausedFor = ''
      await save($, STORE_ENABLED, enabled)
      await check($)
      return enabled ? '已打开：当前模型在名单里时，输入框一带会泛起水波' : '已关掉：不再画水波（/ripple on 再打开）'
    case 'models':
    case 'model': {
      const list = parseWords(value)
      if (!list.length) return '要写模型名里的词，比如：/ripple models opus fable'
      words = list
      await save($, STORE_WORDS, words)
      await check($)
      return `以后模型名里含 ${words.join('、')} 的会话都会提醒`
    }
    case 'color': {
      if (!parseColor(value)) return '颜色要写成 #rrggbb，比如：/ripple color #2f7de1'
      color = `#${value.trim().replace(/^#/, '').toLowerCase()}`
      if (color.length === 4) color = `#${[...color.slice(1)].map(c => c + c).join('')}`
      await save($, STORE_COLOR, color)
      await check($)
      return `水波的颜色改成了 ${color}`
    }
    case 'rows': {
      const n = Number(value)
      if (!Number.isFinite(n)) return `要写一个数，${MIN_ROWS} 到 ${MAX_ROWS}，比如：/ripple rows 6`
      rows = clampRows(n)
      await save($, STORE_ROWS, rows)
      await check($)
      return `水波占窗口最下面 ${rows} 行`
    }
    case 'pause':
      await check($)
      if (!(await read($, look)).active) return '现在本来就没在提醒'
      pausedFor = model
      await check($)
      return `这个会话里先不提醒（${model}）；换了模型再换回来，又会提醒`
    default:
      return status($)
  }
}

export const register: Register = on => {
  // 每次加载从头来（测试里一个文件的几个测试共用这个模块）
  enabled = true
  words = [...DEFAULT_WORDS]
  color = DEFAULT_COLOR
  rows = DEFAULT_ROWS
  pausedFor = ''
  model = ''
  isActive = false
  ticks = 0
  misses = 0
  isDrawing = false
  size = { columns: 0, rows: 0 }

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await loadSettings($)
    await $.command.register({
      name: NAME,
      description: '用错模型提醒：当前模型在名单里时，输入框一带泛起水波（/ripple models|color|rows|pause|on|off）',
      argumentHint: '[models <词…>|color <#rrggbb>|rows <n>|pause|on|off]',
      immediate: true,
    })
    ticker?.cancel()
    ticks = 1
    ticker = $.clock.every(FRAME_MS, () => void tick($))
    await check($).catch(() => undefined)
    return started
  })

  on('command.run', { command: NAME }, async ($, e) => ({ text: await command($, e.args) }))

  // 全屏界面底下的一层：只在要提醒时画，占窗口最下面几行
  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    const now = await read($, look)
    // Underlay 只在终端的全屏界面里有
    if (!now.active || e.surface !== 'terminal') {
      size = { columns: 0, rows: 0 }
      return next(e)
    }
    const { Box, Raster } = $.ui.resolve(e)
    const columns = Math.max(1, Math.min(512, e.props.columns))
    const height = Math.max(1, Math.min(now.rows, e.props.rows))
    size = { columns, rows: height }
    misses = 0
    const base = parseColor(now.color) ?? parseColor(DEFAULT_COLOR)!
    const t = (await $.clock.now()) / 1000
    return (
      <Box>
        <Box position="absolute" left={0} bottom={0}>
          <Raster key={KEY} columns={columns} rows={height} cells={rippleFrame(columns, height, t, base)} />
        </Box>
      </Box>
    )
  })
}
