import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { RpLook } from '../types'

import type { Effort, Family } from './wave'
import {
  FAMILIES,
  LATEST,
  NAMES,
  FLASH_EVERY,
  baseColor,
  effortOf,
  isLatest,
  modelOf,
  parseFamilies,
  rowFrame,
  settingsEffort,
  statusRows,
  flashCenters,
  versionRank,
} from './wave'

// ripple：输入框空着时，输入行左边亮起一段模型颜色的色条，一眼看出这个会话在用哪个模型。
//
// - 颜色按模型分，从低到高：Haiku 绿、Sonnet 蓝、Opus 紫、Fable 橙；不是最新一代的明显暗下去；
// - 光按 effort 发：一道道光以同样的速度从左走到右，档位越高发得越密（可以几道同时在走），low 不发；
// - 画在 Underlay 里：全屏界面（/tui fullscreen）底下的一层，界面空着的格子才露出来。拿不到输入框在第几行，
//   就从底下数：提示行 1 行、状态栏几行（StatusLine 钩子数出来）、下边线，再往上一行就是输入行。铺下边线、
//   输入行两行，下边线是边框、盖住底层，只露出输入行；不碰上边线（里面有会话标题，空格会染色）。
//   只铺最左边 20 格；
// - 只在输入框空着时画（PromptHint 的 isDraft），一打字就收起来；
// - 模型、effort、状态栏配置每 2 秒看一次（$.session.model()、$.settings.read）；
// - 不调系统命令，macOS、Windows、Linux 是同一套代码。

type $ = EngineInterface

const NAME = 'ripple'
const SITE = 'site:underlay'
const KEY = 'ripple'
// 一帧 25ms：有光在走时才换帧，没有时不送
const FRAME_MS = 25
// 每这么多帧看一次模型和设置（2 秒）
const CHECK_EVERY = 80
// 连着这么多帧画不上（不在全屏界面了），就先停下，等 Underlay 下一次画出来再走
const MISSES_TO_STOP = 80
// 铺两行：下边线、输入行
const BAND_ROWS = 2
// 色条最宽这么多格，靠左
const BAND_COLUMNS = 20
// 输入框下面的提示行
const HINT_ROWS = 1

const STORE_ENABLED = 'enabled'
const STORE_FAMILIES = 'families'
const STORE_LATEST = 'latest'

const look = atom({ plugin: 'ripple', key: 'look' } as const, { active: false, color: '#000000', bottom: 0 })

// 设置（几个会话共用，存在$.store）
let enabled = true
let families: Family[] = [...FAMILIES]
let latest: Record<Family, string> = { ...LATEST }
// 这个会话里先不显示：记下当时的模型，换了模型就不算了
let pausedFor = ''
// 现在的样子
let model = ''
let effort: Effort | undefined
let effortFrom = ''
// 设置里读到的 effort，和它上次变的时刻（第一次读到算 0：比不过真发出去的）
let fromSettings: { effort?: Effort; from: string; at: number } = { from: '', at: 0 }
// 主对话最近一次请求带的 effort
let fromStep: { effort?: Effort; model: string; at: number } = { model: '', at: 0 }
let base: [number, number, number] | undefined
let isDraft = false
let status = { text: null as string | null, maxRows: 0 }
let hasStatusCommand = false
let ticker: Timer | undefined
let ticks = 0
let misses = 0
let isBusy = false
let wasSweeping = false
// 画在多大的一块上（Underlay 画出来时记下）
let size = { columns: 0 }

const hex = (c: [number, number, number]) => `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`

async function loadSettings($: $) {
  try {
    const e = await $.store.get(STORE_ENABLED)
    if (typeof e === 'boolean') enabled = e
    const f = await $.store.get(STORE_FAMILIES)
    if (Array.isArray(f)) families = parseFamilies(f.join(' '))
    const l = await $.store.get(STORE_LATEST)
    if (l && typeof l === 'object') {
      for (const fam of FAMILIES) {
        const v = (l as Record<string, unknown>)[fam]
        if (typeof v === 'string' && versionRank(v) > versionRank(latest[fam])) latest[fam] = v
      }
    }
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

// effort 有两处来源，用最近变过的那个：
// - 设置：环境变量 CLAUDE_CODE_EFFORT_LEVEL，或设置里这个模型的 effortLevel、设置里的 effortLevel（/effort 会存进设置）；
// - 真发出去的：主对话每次请求模型时带的 effort（turn.step），只在这个会话里临时改、没存进设置的也算得上
async function readEffort($: $, id: string): Promise<void> {
  let next: { effort?: Effort; from: string }
  const env = effortOf(await $.env.get('CLAUDE_CODE_EFFORT_LEVEL').catch(() => undefined))
  if (env) next = { effort: env, from: '环境变量 CLAUDE_CODE_EFFORT_LEVEL' }
  else {
    try {
      const s = await $.settings.read()
      hasStatusCommand = !!s.statusLine
      next = settingsEffort(s as Record<string, unknown>, id)
    } catch {
      next = { from: '读不到设置' }
    }
  }
  const now = await $.clock.now()
  if (next.effort !== fromSettings.effort) fromSettings = { ...next, at: now }
  else fromSettings = { ...fromSettings, from: next.from }
  const useStep = fromStep.effort && fromStep.model === id && fromStep.at > fromSettings.at
  effort = useStep ? fromStep.effort : fromSettings.effort
  effortFrom = useStep ? '这个会话上一次请求模型时带的' : fromSettings.from
}

// 看一眼模型、effort，重算样子
async function check($: $) {
  try {
    model = await $.session.model()
  } catch {
    // 拿不到：照上次的
  }
  if (pausedFor && model !== pausedFor) pausedFor = ''
  await readEffort($, model)
  const m = modelOf(model)
  // 用上了比记下的更新的一代：记下来，以后它就是最新一代
  if (m.family && m.version && versionRank(m.version) > versionRank(latest[m.family])) {
    latest = { ...latest, [m.family]: m.version }
    await save($, STORE_LATEST, latest)
  }
  base = m.family && families.includes(m.family) ? baseColor(m, latest) : undefined
  await relook($)
}

// 定下画不画、画在哪：变了才改状态（改了 Underlay 才重画）
async function relook($: $) {
  const next: RpLook = {
    active: enabled && !pausedFor && !isDraft && !!base,
    color: base ? hex(base) : '#000000',
    bottom: HINT_ROWS + statusRows(status.text, status.maxRows, hasStatusCommand),
  }
  const now = await read($, look)
  if (now.active !== next.active || now.color !== next.color || now.bottom !== next.bottom) await update($, look, () => next)
}

let seen = { isDraft: false, status: '' }

// 每帧：输入框、状态栏变了就重算；光影扫过时换帧；隔一阵看一次模型和设置
async function tick($: $) {
  if (isBusy) return
  isBusy = true
  try {
    if (ticks++ % CHECK_EVERY === 0) await check($)
    const statusKey = `${status.text === null ? '' : status.text.split('\n').length}|${status.maxRows}`
    if (seen.isDraft !== isDraft || seen.status !== statusKey) {
      seen = { isDraft, status: statusKey }
      await relook($)
    }
    const { active } = await read($, look)
    if (!active || !base || !size.columns || misses >= MISSES_TO_STOP) return
    const centers = flashCenters(await $.clock.now(), size.columns, effort ? FLASH_EVERY[effort] : 0)
    if (!centers.length && !wasSweeping) return
    wasSweeping = centers.length > 0
    const res = await $.ui.blit({ requestId: SITE, key: KEY, cells: rowFrame(size.columns, BAND_ROWS, base, centers) })
    misses = res.deny ? misses + 1 : 0
  } catch {
    misses++
  } finally {
    isBusy = false
  }
}

const USAGE = [
  '输入框空着时，输入行左边亮起一段色条：Haiku 绿、Sonnet 蓝、Opus 紫、Fable 橙；不是最新一代的暗下去；',
  '光按 effort 发：一道道光从左走到右，max 最密、xhigh、high、medium 越来越疏，low 不发。',
  '/ripple                        看现在的模型、颜色和设置',
  '/ripple models opus fable      只给这几家上色（haiku sonnet opus fable，默认全部）',
  '/ripple latest opus 6          告诉它某一家的最新一代（用上更新的会自动记下）',
  '/ripple pause                  这个会话里先不显示（换了模型再换回来，又会显示）',
  '/ripple on | off               打开、关掉（所有会话）',
  '要开着全屏界面（/tui fullscreen）',
].join('\n')

async function describe($: $): Promise<string> {
  await check($)
  const m = modelOf(model)
  const colorText = m.family
    ? `${NAMES[m.family]}${isLatest(m, latest) ? '' : '（不是最新一代，暗）'}`
    : '（认不出是哪一家，不上色）'
  const why = !enabled
    ? '已关掉（/ripple on 打开）'
    : pausedFor
      ? '这个会话里先不显示'
      : !base
        ? '这个模型不上色'
        : '输入框空着时显示'
  return [
    USAGE,
    '',
    `现在的模型：${model || '（拿不到）'}，颜色：${colorText}`,
    `effort：${effort ? `${effort}（${effortFrom}）` : `（拿不到，不发光；${effortFrom}）`}`,
    `上色的：${families.join('、') || '（没有）'}　最新一代：${FAMILIES.map(f => `${f} ${latest[f]}`).join('、')}`,
    `状态：${why}`,
  ].join('\n')
}

async function command($: $, args: string): Promise<string> {
  const [first = '', ...rest] = args.trim().split(/\s+/).filter(Boolean)
  switch (first) {
    case 'on':
    case 'off':
      enabled = first === 'on'
      if (enabled) pausedFor = ''
      await save($, STORE_ENABLED, enabled)
      await check($)
      return enabled ? '已打开：输入框空着时，输入行左边亮起模型颜色的色条' : '已关掉（/ripple on 再打开）'
    case 'models':
    case 'model': {
      const list = parseFamilies(rest.join(' '))
      if (!list.length) return '要写模型家族的名字：haiku、sonnet、opus、fable，比如：/ripple models opus fable'
      families = list
      await save($, STORE_FAMILIES, families)
      await check($)
      return `以后只给 ${families.join('、')} 上色`
    }
    case 'latest': {
      const [fam, ver = ''] = rest
      const family = parseFamilies(fam ?? '')[0]
      if (!family || !/^\d+(\.\d+)?$/.test(ver)) return '要写家族和版本，比如：/ripple latest opus 6 或 /ripple latest fable 5.2'
      latest = { ...latest, [family]: ver.includes('.') ? ver : `${ver}.0` }
      await save($, STORE_LATEST, latest)
      await check($)
      return `${family} 的最新一代记成 ${latest[family]}`
    }
    case 'pause':
      await check($)
      if (!base || !enabled) return '现在本来就没在显示'
      pausedFor = model
      await check($)
      return `这个会话里先不显示（${model}）；换了模型再换回来，又会显示`
    default:
      return describe($)
  }
}

export const register: Register = on => {
  // 每次加载从头来（测试里一个文件的几个测试共用这个模块）
  enabled = true
  families = [...FAMILIES]
  latest = { ...LATEST }
  pausedFor = ''
  model = ''
  effort = undefined
  effortFrom = ''
  fromSettings = { from: '', at: 0 }
  fromStep = { model: '', at: 0 }
  base = undefined
  isDraft = false
  status = { text: null, maxRows: 0 }
  hasStatusCommand = false
  ticks = 0
  misses = 0
  isBusy = false
  wasSweeping = false
  size = { columns: 0 }
  seen = { isDraft: false, status: '' }

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await loadSettings($)
    await $.command.register({
      name: NAME,
      description: '模型颜色：输入框空着时输入行左边亮起模型颜色的色条，光按 effort 发（/ripple models|latest|pause|on|off）',
      argumentHint: '[models <家族…>|latest <家族> <版本>|pause|on|off]',
      immediate: true,
    })
    ticker?.cancel()
    ticks = 1
    ticker = $.clock.every(FRAME_MS, () => void tick($))
    await check($).catch(() => undefined)
    return started
  })

  on('command.run', { command: NAME }, async ($, e) => ({ text: await command($, e.args) }))

  // 主对话真发出去的 effort
  on('turn.step', async function* ($, e, next) {
    const level = effortOf(e.effort)
    if (!e.agentId && level) fromStep = { effort: level, model, at: await $.clock.now() }
    return yield* next(e)
  })

  // 输入框里有没有字：提示行知道
  on('ui.render', { component: 'PromptHint' }, ($, e, next) => {
    isDraft = e.props.isDraft
    return next(e)
  })

  // 状态栏占几行：数它的输出
  on('ui.render', { component: 'StatusLine' }, ($, e, next) => {
    status = { text: e.props.text, maxRows: e.props.maxRows }
    return next(e)
  })

  // 全屏界面底下的一层：铺在下边线、输入行这两行的最左边
  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    const now = await read($, look)
    const color = now.color.replace('#', '')
    const rgb = [0, 2, 4].map(i => parseInt(color.slice(i, i + 2), 16)) as [number, number, number]
    if (!now.active || e.surface !== 'terminal' || now.bottom + BAND_ROWS > e.props.rows) {
      size = { columns: 0 }
      return next(e)
    }
    const { Box, Raster } = $.ui.resolve(e)
    const columns = Math.max(1, Math.min(BAND_COLUMNS, e.props.columns))
    size = { columns }
    misses = 0
    wasSweeping = false
    return (
      <Box>
        <Box position="absolute" left={0} bottom={now.bottom}>
          <Raster key={KEY} columns={columns} rows={BAND_ROWS} cells={rowFrame(columns, BAND_ROWS, rgb, [])} />
        </Box>
      </Box>
    )
  })
}
