# ripple v0.2.4：模型颜色

[English](README.md) | 简体中文 · [← 返回插件列表](../../README.zh-CN.md)

不该用高级模型的时候一不小心用上了，等发现时额度已经花掉不少。装上 ripple 以后，输入框空着时，输入行最左边亮起一段当前模型颜色的色条（最长 20 格），一眼看出这个会话在用哪个模型、哪一代、effort 多高；一开始打字，色条就收起来，不打扰输入。颜色都偏深，不刺眼。

| 模型 | 颜色 |
|---|---|
| Haiku | 绿 |
| Sonnet | 蓝 |
| Opus | 紫 |
| Fable | 橙 |

- **深浅看代数**：最新一代（写插件时是 Opus 5.5、Fable 5.2、Sonnet 5.5、Haiku 5.5）是正常颜色；不是最新一代的明显暗下去。用上比记下的更新的一代时，插件会自动把它记成最新一代。
- **闪光看 effort**：一道道光以同样的速度（每秒 40 格，划过 20 格的色条约 0.65 秒）从左往右划过色条。effort 越高，光发得越密：max 每 0.5 秒一道、xhigh 0.9 秒、high 1.5 秒、medium 2.4 秒，low 不发光。前一道还没走完下一道就可以出来。

## 安装

```
/plugin marketplace add xsnuo/claude-code-plugins
/plugin install ripple@xuesinuo
```

## 用法

装好就生效：进入会话、`/model` 换模型、`/effort` 改档位时，插件自己跟着变（每 2 秒看一次）。

- **只给某几家上色**：`/ripple models opus fable`（haiku、sonnet、opus、fable，默认全部）。
- **告诉它最新一代**：`/ripple latest opus 6`。新模型出来、还没用过时可以先记上，这样旧一代马上变暗。
- **这个会话里先不显示**：`/ripple pause`；换了模型再换回来，又会显示。
- **关掉、打开**：`/ripple off`、`/ripple on`，对所有会话生效。
- **看现在的样子**：`/ripple`，列出现在的模型、颜色、effort 和设置。

设置记在本机，所有会话共用（`pause` 只管当前会话）。

### effort 从哪里来

Claude Code 没有直接告诉插件 effort，插件从几处看，用最近变过的那个：
- **开场标志**：会话最上面写着“Opus 5.5 with high effort”，用 `/effort` 或 `shift+↑`、`shift+↓` 改了，它跟着变（标志在屏幕上时）；
- **状态栏**：状态栏输出里写着 effort 的（比如 claude-hud 的“◑ high”），跟着它变；
- **真发出去的**：这个会话上一次请求模型时带的 effort；
- **设置**：环境变量 `CLAUDE_CODE_EFFORT_LEVEL`；或者设置里这个模型的 `modelSettings.<模型>.effortLevel`（`/effort` 会存在这里，`shift+↑↓` 不存）；再没有就用设置里的 `effortLevel`。

都没有（比如模型不支持 effort）就不发光。`/ripple` 会写出现在的 effort 是从哪儿来的。

## 运行要求

- **Claude Code 命令行（CLI）**，2.1.332 或更高版本（在这个版本上开发和测试）。颜色画在 Claude Code 给插件的“界面底层”（Underlay）里，较早的版本没有。不支持 VS Code 扩展、桌面 App 等其他形式。
- **要开着 Claude Code 的全屏界面**：执行 `/tui fullscreen`，或者在 `~/.claude/settings.json` 里写 `"tui": "fullscreen"`。这是 Claude Code 自己的界面模式，和窗口是否最大化无关。不在全屏界面时看不到。
- **macOS、Windows、Linux 都可以。** 插件只有 TypeScript 代码，不需要 Python，也不调用系统命令。目前只在 macOS 上实测过。

## 费用

不调用模型，不联网，不花钱。

## 已知限制

- **只在全屏界面里有。** 界面底层只有全屏界面才有；打开了减少动态效果（reduced motion）、开着读屏软件时，Claude Code 也不画这一层。弹出对话框、问题、选择列表时会暂时藏起来。
- **输入行的位置是数出来的。** 插件拿不到输入框在第几行，是从底下往上数的：提示行 1 行、状态栏几行（数它的输出，行数变了跟着挪）、下边线，再往上就是输入行。底下偶尔多出一行通知时，色条会落到通知那一行的右端，通知消失就回到输入行。
- **输入框里有灰色的提示文字时，色条会被它挡住。** 界面上的字永远盖在色条上面，空着的输入框里如果显示着“Try …”这类提示或建议，左边 20 格大多被字占着，只从字缝里露出颜色。
- **改了模型、effort 最多晚 2 秒反映出来。**
- **按模型名认。** `/model` 显示的名字里没有版本号（比如只写了 `opus`）时，当作最新一代。

## 开发

- **测试**：在本目录下运行 `claude plugin test .`。
- **文件**：

| 文件 | 作用 |
|---|---|
| `hooks/register.tsx` | 插件本体：`/ripple` 命令和设置、定时看模型和 effort、数输入行在第几行、在界面底层画色条、闪光一帧一帧换 |
| `hooks/wave.ts` | 纯逻辑：认模型和代数、定颜色、定多久发一道光、算一帧，编成界面要的格式 |
| `types/index.d.ts` | 插件状态的类型 |
| `tests/` | 插件测试，用模拟的模型、设置、时钟和界面 |

## 许可证

[MIT](../../LICENSE)
