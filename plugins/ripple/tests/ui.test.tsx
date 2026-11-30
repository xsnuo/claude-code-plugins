import { expect, mock, test } from 'claude-code/testing'

// 测试里没有真引擎：engine() 注册的钩子扮演引擎——模型、设置、$.store、Underlay 的 blit；时间用 mock.clock 拨动

type World = {
  model: string
  settings: Record<string, unknown>
  store: Record<string, unknown>
  blits: { cells: string }[]
}

function engine(on: any, w: World) {
  on('session.model', () => ({ value: w.model }))
  on('settings.read', () => ({ value: w.settings }))
  on('env.get', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('session.start', ($: any, e: any) => ({ cwd: e.cwd }))
  on('store.get', ($: any, e: any) => ({ value: w.store[e.key] }))
  on('store.set', ($: any, e: any) => {
    w.store[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  on('ui.blit', ($: any, e: any) => {
    w.blits.push(e)
    return { value: {} }
  })
}

const world = (model: string, effort = 'xhigh', store: Record<string, unknown> = {}): World => ({
  model,
  settings: { effortLevel: effort, statusLine: { type: 'command', command: 'hud' } },
  store,
  blits: [],
})

// 全屏界面底下那一层，120 列 40 行
async function underlay($: any) {
  const ui = await $.ui.mount({
    plugin: 'ripple',
    surface: 'terminal',
    component: 'Underlay',
    requestId: 'site:underlay',
    props: { columns: 120, rows: 40, isWorking: false, view: {} },
  })
  const box = (await ui.findAll({ type: 'Box' })).find((b: any) => b.props.position === 'absolute' && b.props.right === 0)
  const raster = await ui.find({ type: 'Raster' })
  await ui.unmount()
  return raster ? { bottom: box?.props.bottom, columns: raster.props.columns, rows: raster.props.rows, cells: raster.props.cells as string } : undefined
}

async function hint($: any, isDraft: boolean) {
  const ui = await $.ui.mount({ plugin: 'ripple', surface: 'terminal', component: 'PromptHint', props: { isDraft, isWorking: false, hint: '? for shortcuts' } })
  await ui.unmount()
}

async function statusLine($: any, text: string | null) {
  const ui = await $.ui.mount({ plugin: 'ripple', surface: 'terminal', component: 'StatusLine', props: { text, isManaged: false, isWorking: false, maxRows: 5, columns: 120 } })
  await ui.unmount()
}

const run = ($: any, args: string) => $.command.run({ command: 'ripple', args } as any).then((r: any) => r.text as string)
// 一帧最左边那格的底色
const firstBg = (cells: string) => {
  const b = Uint8Array.from(atob(cells), c => c.charCodeAt(0))
  return (b[8]! | (b[9]! << 8) | (b[10]! << 16)).toString(16).padStart(6, '0')
}

test('an empty prompt: a 20-cell bar in the model color at the right of the input row, above the bottom rule, the status line and the hint', async ($, on) => {
  const w = world('claude-opus-5-5')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await statusLine($, '[Opus]\nContext\nhooks\n')
  await clock.advance(100)
  const u = await underlay($)
  // 提示行 1 行 + 状态栏 3 行：下边线从底下第 5 行起，铺下边线、输入行 2 行，最右边 20 格
  expect(u).toEqual(expect.objectContaining({ bottom: 4, columns: 20, rows: 2 }))
  expect(firstBg(u!.cells)).toBe('5c349c')
})

test('typing hides it; emptying the box brings it back', async ($, on) => {
  const w = world('claude-sonnet-5-5')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(100)
  expect(firstBg((await underlay($))!.cells)).toBe('1f4c9a')
  await hint($, true)
  await clock.advance(100)
  expect(await underlay($)).toBe(undefined)
  await hint($, false)
  await clock.advance(100)
  expect(await underlay($)).toBeDefined()
})

test('an older generation is clearly dimmer; using a newer one than known makes it the latest', async ($, on) => {
  const w = world('claude-fable-5-1')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(100)
  expect(firstBg((await underlay($))!.cells)).toBe('412207')
  w.model = 'claude-fable-5-3'
  await clock.advance(2000)
  expect(firstBg((await underlay($))!.cells)).toBe('a35512')
  expect(w.store.latest).toEqual(expect.objectContaining({ fable: '5.3' }))
  w.model = 'claude-fable-5-2'
  await clock.advance(2000)
  expect(firstBg((await underlay($))!.cells)).toBe('412207')
})

test('flashes follow each other more closely with higher effort, and never at low', async ($, on) => {
  const w = world('claude-opus-5-5', 'max')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(100)
  await underlay($)
  await clock.advance(3000)
  const atMax = w.blits.length
  expect(atMax).toBeGreaterThan(20)
  // 改成 low：不再扫
  w.settings = { ...w.settings, effortLevel: 'low' }
  await clock.advance(2100)
  const before = w.blits.length
  await clock.advance(6000)
  expect(w.blits.length).toBe(before)
  // 这个模型自己的 effort 设置优先
  w.settings = { ...w.settings, modelSettings: { 'claude-opus-5-5': { effortLevel: 'medium' } } }
  await clock.advance(2100)
  expect(await run($, '')).toContain('effort：medium')
})

test('/ripple: only some families, pause in this session, off and on', async ($, on) => {
  const w = world('claude-haiku-5-5')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(100)
  expect(await run($, '')).toContain('现在的模型：claude-haiku-5-5，颜色：绿')
  expect(await run($, 'models opus fable')).toBe('以后只给 opus、fable 上色')
  expect(await underlay($)).toBe(undefined)
  expect(await run($, 'models haiku')).toBe('以后只给 haiku 上色')
  expect(await underlay($)).toBeDefined()
  expect(await run($, 'pause')).toContain('这个会话里先不显示')
  expect(await underlay($)).toBe(undefined)
  w.model = 'claude-opus-5-5'
  await clock.advance(2000)
  w.model = 'claude-haiku-5-5'
  await clock.advance(2000)
  expect(await underlay($)).toBeDefined()
  expect(await run($, 'latest haiku 6')).toBe('haiku 的最新一代记成 6.0')
  expect(firstBg((await underlay($))!.cells)).not.toBe('1f6e40')
  expect(await run($, 'off')).toContain('已关掉')
  expect(await underlay($)).toBe(undefined)
  expect(await run($, 'on')).toContain('已打开')
  expect(await underlay($)).toBeDefined()
})
