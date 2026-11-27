// ripple 放在 $.state 里的值（会话级，热重载后仍在）

// 水波现在画不画、画成什么样：active 是正在提醒；color 是水波的颜色（#rrggbb）；rows 是占输入区往上几行
export type RpLook = { active: boolean; color: string; rows: number }

declare module 'claude-code' {
  interface PluginState {
    ripple: {
      look: RpLook
    }
  }
}
