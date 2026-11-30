# ripple v0.2.4: model colors

English | [简体中文](README.zh-CN.md) · [← Back to the plugin list](../../README.md)

It is easy to end up on an expensive model by accident and only notice after a good part of the quota is gone. With ripple installed, while the prompt is empty a bar in the current model's color (up to 20 cells) lights up at the left end of the input row, so you can tell at a glance which model, which generation and how much effort this session uses; as soon as you type, the bar goes away and stays out of your way. The colors are on the dark side, easy on the eyes.

| Model | Color |
|---|---|
| Haiku | green |
| Sonnet | blue |
| Opus | purple |
| Fable | orange |

- **Shade tells the generation**: the latest generation (when this was written: Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5) has the full color; an older one is clearly darker. When you use a newer generation than it knows, the plugin records it as the latest by itself.
- **The flashes tell the effort**: flashes cross the bar from left to right, all at the same speed (40 cells a second, about 0.65 seconds across the 20-cell bar). The higher the effort, the closer they follow each other: one every 0.5 seconds at max, 0.9 at xhigh, 1.5 at high, 2.4 at medium, none at low. The next one may start before the last has finished.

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

Claude Code does not hand plugins the effort, so the plugin looks in several places and uses whichever changed last:
- **The logo**: the top of the session says "Opus 5.5 with high effort", and follows `/effort`, `shift+↑` and `shift+↓` (while the logo is on screen);
- **The status line**: when its output names the effort (claude-hud's "◑ high", say), it follows that;
- **What was really sent**: the effort of this session's latest request to the model;
- **The settings**: the `CLAUDE_CODE_EFFORT_LEVEL` environment variable; or this model's `modelSettings.<model>.effortLevel` in the settings (where `/effort` saves it; `shift+↑↓` does not); failing that, `effortLevel` in the settings.

With none of them (for example a model without effort), there are no flashes. `/ripple` tells where the current effort came from.

## Requirements

- **The Claude Code command line (CLI)**, version 2.1.332 or later (developed and tested on that version). The color is drawn in the "layer under the interface" (Underlay) Claude Code gives plugins, which earlier versions do not have. The VS Code extension, the desktop app and other forms are not supported.
- **Claude Code's fullscreen interface must be on**: run `/tui fullscreen`, or put `"tui": "fullscreen"` in `~/.claude/settings.json`. This is Claude Code's own interface mode and has nothing to do with maximizing the window. Outside it nothing shows.
- **macOS, Windows and Linux all work.** The plugin is TypeScript only: no Python, and no system commands. Only tested on macOS so far.

## Cost

No model calls, no network, nothing to pay.

## Known limits

- **Fullscreen only.** Only the fullscreen interface has the layer underneath; Claude Code also leaves it out when reduced motion is on or a screen reader is running. It hides while a dialog, a question or a picker is open.
- **The input row is found by counting.** The plugin cannot learn which row the input box is on, so it counts up from the bottom: the hint line, the status line's rows (counted from its output, following it as it grows or shrinks), the bottom rule, and the input row above it. When a notice sometimes adds a row down there, the bar lands at the right end of the notice row until the notice goes away.
- **Grey hint text in the prompt covers the bar.** Text on screen always stays on top of the bar, so when an empty prompt shows a "Try …" hint or a suggestion, the left 20 cells are mostly taken by its letters and the color only shows between them.
- **A change of model or effort shows up to 2 seconds late.**
- **Models are recognized by name.** When the name `/model` shows has no version (just `opus`, say), it counts as the latest generation.

## Development

- **Tests**: run `claude plugin test .` in this folder.
- **Files**:

| File | Purpose |
|---|---|
| `hooks/register.tsx` | The plugin: the `/ripple` command and its settings, checking the model and effort on a timer, counting which row the input is on, drawing the bar on the layer under the interface, swapping frames of the flashes |
| `hooks/wave.ts` | Pure logic: recognizing the model and its generation, picking the color, how often a flash starts, computing a frame and encoding it as the interface wants |
| `types/index.d.ts` | Types of the plugin's state |
| `tests/` | Plugin tests, with a mocked model, settings, clock and interface |

## License

[MIT](../../LICENSE)
