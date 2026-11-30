# ripple v0.2.0: model colors

English | [简体中文](README.zh-CN.md) · [← Back to the plugin list](../../README.md)

It is easy to end up on an expensive model by accident and only notice after a good part of the quota is gone. With ripple installed, while the prompt is empty the input row is filled with the current model's color, so you can tell at a glance which model, which generation and how much effort this session uses; as soon as you type, the color goes away and stays out of your way.

| Model | Color |
|---|---|
| Haiku | green |
| Sonnet | blue |
| Opus | purple |
| Fable | orange |

- **Shade tells the generation**: the latest generation (when this was written: Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5) has the full color; an older one is clearly darker. When you use a newer generation than it knows, the plugin records it as the latest by itself.
- **The light tells the effort**: a light sweeps across the input row from left to right. The higher the effort, the more often: about every 1.5 seconds at max, 2.5 at xhigh, 4 at high, 6 at medium, and never at low.

## Install

```
/plugin marketplace add xsnuo/claude-code-plugins
/plugin install ripple@xuesinuo
```

## Usage

It works as soon as it is installed: when you enter a session, switch with `/model` or change `/effort`, it follows by itself (checking every 2 seconds).

- **Color only some families**: `/ripple models opus fable` (haiku, sonnet, opus, fable; all by default).
- **Tell it the latest generation**: `/ripple latest opus 6`. When a new model is out and you have not used it yet, record it so the older one dims right away.
- **Not in this session**: `/ripple pause`; switch to another model and back, and it shows again.
- **Off and on**: `/ripple off`, `/ripple on`, for every session.
- **See how it stands**: `/ripple` lists the current model, color, effort and settings.

The settings are kept on this machine and shared by every session (`pause` covers the current session only).

### Where the effort comes from

In this order: the `CLAUDE_CODE_EFFORT_LEVEL` environment variable; this model's `modelSettings.<model>.effortLevel` in the settings (such as `~/.claude/settings.json`); `effortLevel` in the settings. With none of them (for example a model without effort), no light sweeps.

## Requirements

- **The Claude Code command line (CLI)**, version 2.1.332 or later (developed and tested on that version). The color is drawn in the "layer under the interface" (Underlay) Claude Code gives plugins, which earlier versions do not have. The VS Code extension, the desktop app and other forms are not supported.
- **Claude Code's fullscreen interface must be on**: run `/tui fullscreen`, or put `"tui": "fullscreen"` in `~/.claude/settings.json`. This is Claude Code's own interface mode and has nothing to do with maximizing the window. Outside it nothing shows.
- **macOS, Windows and Linux all work.** The plugin is TypeScript only: no Python, and no system commands. Only tested on macOS so far.

## Cost

No model calls, no network, nothing to pay.

## Known limits

- **Fullscreen only.** Only the fullscreen interface has the layer underneath; Claude Code also leaves it out when reduced motion is on or a screen reader is running. It hides while a dialog, a question or a picker is open.
- **The input row is found by counting.** The plugin cannot learn which row the input box is on, so it counts up from the bottom: the hint line, the status line's rows (counted from its output), the bottom rule, and the input row above it. When a notice sometimes adds a row down there, the blank part of that row is colored too, until the notice goes away.
- **A change of model or effort shows up to 2 seconds late.**
- **The effort is read from the environment and the settings only.** An effort changed for this session alone, without being saved to the settings, is not seen.
- **Models are recognized by name.** When the name `/model` shows has no version (just `opus`, say), it counts as the latest generation.

## Development

- **Tests**: run `claude plugin test .` in this folder.
- **Files**:

| File | Purpose |
|---|---|
| `hooks/register.tsx` | The plugin: the `/ripple` command and its settings, checking the model and effort on a timer, counting which row the input is on, drawing on the layer under the interface, swapping frames of the light |
| `hooks/wave.ts` | Pure logic: recognizing the model and its generation, picking the color, how often the light sweeps, computing a frame and encoding it as the interface wants |
| `types/index.d.ts` | Types of the plugin's state |
| `tests/` | Plugin tests, with a mocked model, settings, clock and interface |

## License

[MIT](../../LICENSE)
