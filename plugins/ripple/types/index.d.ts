// ripple 放在 $.state 里的值（会话级，热重载后仍在）

// 输入行现在画不画、画成什么样：active 是正在画；color 是底色（#rrggbb，按模型和代数定）；
// bottom 是输入框的下边线离窗口底边几行（提示行、状态栏占的行数）
export type RpLook = { active: boolean; color: string; bottom: number }

declare module 'claude-code' {
  interface PluginState {
    ripple: {
      look: RpLook
    }
  }
}
