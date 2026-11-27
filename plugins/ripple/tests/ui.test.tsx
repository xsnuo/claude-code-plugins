import { expect, mock, test } from 'claude-code/testing'

// 测试里没有真引擎：engine() 注册的钩子扮演引擎——模型、$.store、Underlay 的 blit；时间用 mock.clock 拨动

type World = { model: string; store: Record<string, unknown>; blits: { requestId: string; key: string; cells: string }[]; deny?: string }

function engine(on: any, w: World) {
  on('session.model', () => ({ value: w.model }))
  on('command.register', () => ({ value: undefined }))
  on('session.start', ($: any, e: any) => ({ cwd: e.cwd }))
  on('store.get', ($: any, e: any) => ({ value: w.store[e.key] }))
  on('store.set', ($: any, e: any) => {
    w.store[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  on('ui.blit', ($: any, e: any) => {
    w.blits.push(e)
    return { value: w.deny ? { deny: w.deny } : {} }
  })
}

const world = (model = 'claude-opus-5-5', store: Record<string, unknown> = {}): World => ({ model, store, blits: [] })

// 全屏界面底下那一层，120 列 40 行的窗口
async function underlay($: any) {
  const ui = await $.ui.mount({
    plugin: 'ripple',
    surface: 'terminal',
    component: 'Underlay',
    requestId: 'site:underlay',
    props: { columns: 120, rows: 40, isWorking: false, view: {} },
  })
  const raster = await ui.find({ type: 'Raster' })
  await ui.unmount()
  return raster
}

const run = ($: any, args: string) => $.command.run({ command: 'ripple', args } as any).then((r: any) => r.text as string)

test('an Opus session: the bottom rows of the fullscreen layout ripple, a frame swapped every 125 ms', async ($, on) => {
  const w = world()
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const raster = await underlay($)
  expect(raster?.props.columns).toBe(120)
  expect(raster?.props.rows).toBe(6)
  expect(raster?.props.key).toBe('ripple')
  await clock.advance(1000)
  expect(w.blits.length).toBe(8)
  expect(w.blits[0]).toEqual(expect.objectContaining({ requestId: 'site:underlay', key: 'ripple' }))
  // 一帧和下一帧不一样：水在动
  expect(w.blits[0]!.cells).not.toBe(w.blits[1]!.cells)
})

test('other models draw nothing; switching to Opus with /model brings the ripple within two seconds, and back again takes it away', async ($, on) => {
  const w = world('claude-sonnet-5-5')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect(await underlay($)).toBe(undefined)
  await clock.advance(1000)
  expect(w.blits).toEqual([])
  w.model = 'claude-opus-5-5'
  await clock.advance(2000)
  expect(await underlay($)).toBeDefined()
  w.model = 'claude-haiku-5-5'
  await clock.advance(2000)
  expect(await underlay($)).toBe(undefined)
  const before = w.blits.length
  await clock.advance(1000)
  expect(w.blits.length).toBe(before)
})

test('/ripple sets which models, the color and the rows, kept for every session; pause holds it in this session until the model changes', async ($, on) => {
  const w = world('claude-fable-5-1')
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect(await run($, '')).toContain('状态：没提醒：现在的模型不在名单里')
  expect(await run($, 'models opus, fable')).toBe('以后模型名里含 opus、fable 的会话都会提醒')
  expect(w.store.words).toEqual(['opus', 'fable'])
  expect(await underlay($)).toBeDefined()
  expect(await run($, 'color #f80')).toBe('水波的颜色改成了 #ff8800')
  expect(await run($, 'color blue')).toContain('#rrggbb')
  expect(await run($, 'rows 9')).toBe('水波占窗口最下面 9 行')
  expect(w.store).toEqual(expect.objectContaining({ color: '#ff8800', rows: 9 }))
  expect((await underlay($))?.props.rows).toBe(9)

  // 这个会话里先不提醒
  expect(await run($, 'pause')).toContain('这个会话里先不提醒')
  expect(await underlay($)).toBe(undefined)
  // 换了模型再换回来：又提醒
  w.model = 'claude-sonnet-5-5'
  await clock.advance(2000)
  w.model = 'claude-fable-5-1'
  await clock.advance(2000)
  expect(await underlay($)).toBeDefined()

  expect(await run($, 'off')).toContain('已关掉')
  expect(w.store.enabled).toBe(false)
  expect(await underlay($)).toBe(undefined)
  expect(await run($, 'on')).toContain('已打开')
  expect(await underlay($)).toBeDefined()
})

test('settings saved earlier are read on entering; a session that is not in fullscreen stops sending frames', async ($, on) => {
  const w = world('claude-opus-5-5', { words: ['opus'], color: '#22aa88', rows: 3, enabled: true })
  engine(on, w)
  const clock = mock.clock(on, { now: 1_000_000 })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect((await underlay($))?.props.rows).toBe(3)
  // 画不上了（比如退出了全屏界面）：几次以后就不再送
  w.deny = 'not mounted'
  await clock.advance(5000)
  const sent = w.blits.length
  await clock.advance(5000)
  expect(w.blits.length).toBe(sent)
})
