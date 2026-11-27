# ripple v0.1.0: wrong-model warning

English | [简体中文](README.zh-CN.md) · [← Back to the plugin list](../../README.md)

It is easy to end up on an expensive model when you did not mean to, and only notice after a good part of the quota is gone. With ripple installed, whenever the current session's model is one you chose (Opus by default), a moving water ripple fills the background around the input box at the bottom of the window, so you can tell at a glance that this session is on Opus. Switch to another model and the ripple goes away.

## Install

```
/plugin marketplace add xsnuo/claude-code-plugins
/plugin install ripple@xuesinuo
```

## Usage

It works as soon as it is installed: when you enter or resume a session, or switch with `/model`, the plugin decides by itself whether to draw the ripple (it checks the current model every 2 seconds).

- **Which models to warn about**: `/ripple models opus fable`. A model counts when its name contains one of these words, case aside, separated by spaces or commas. Only `opus` by default.
- **The color**: `/ripple color #2f7de1` (this blue by default). The ripple moves between darker and lighter shades of it.
- **How many rows**: `/ripple rows 6`: the ripple takes the bottom rows of the window, 2 to 20, 6 by default, which just covers the input box and the hint line under it.
- **Not in this session**: `/ripple pause`, for when you really mean to use Opus; switch to another model and back, and it warns again.
- **Off and on**: `/ripple off`, `/ripple on`, for every session.
- **See the settings**: `/ripple` lists the usage, the current model and the state.

The settings are kept on this machine and shared by every session (`pause` covers the current session only).

### What the ripple looks like

- It is drawn on a layer under the fullscreen interface: it shows only in cells the interface leaves blank, and text, borders and what you type stay on top of it, so typing and reading are not affected;
- two waves travel across, plus a ring spreading from the bottom whose center drifts slowly left and right; it gets a little darker towards the top;
- 8 frames a second, moving slowly, with no flashing.

## Requirements

- **The Claude Code command line (CLI)**, version 2.1.332 or later (developed and tested on that version). The ripple is drawn in the "layer under the interface" (Underlay) Claude Code gives plugins, which earlier versions do not have. The VS Code extension, the desktop app and other forms are not supported.
- **Claude Code's fullscreen interface must be on**: run `/tui fullscreen`, or put `"tui": "fullscreen"` in `~/.claude/settings.json`. This is Claude Code's own interface mode and has nothing to do with maximizing the window. Outside it there is no ripple.
- **macOS, Windows and Linux all work.** The plugin is TypeScript only: no Python, and no system commands. Only tested on macOS so far.

## Cost

No model calls, no network, nothing to pay.

## Known limits

- **Fullscreen only.** Only the fullscreen interface has the layer underneath; Claude Code also leaves it out when reduced motion is on or a screen reader is running.
- **The ripple hides while a dialog, a question or a picker is open**, and comes back when it closes.
- **A model change shows up to 2 seconds late**: the plugin checks the current model every 2 seconds.
- **Where the input box is, is a guess.** The plugin cannot learn which row the input box is on, so it fills the bottom rows of the window. When you type many lines or the hint lines grow, raise it with `/ripple rows`.
- **Models are matched by words in their names**: whatever name `/model` shows is what gets compared; the default model (when you never picked one) shows the model it actually runs.

## Development

- **Tests**: run `claude plugin test .` in this folder.
- **Files**:

| File | Purpose |
|---|---|
| `hooks/register.tsx` | The plugin: the `/ripple` command and its settings, checking the model on a timer, drawing the ripple on the layer under the interface, swapping frames |
| `hooks/wave.ts` | Pure logic: matching the model, reading the settings, computing a frame (each cell's background color) and encoding it as the interface wants |
| `types/index.d.ts` | Types of the plugin's state |
| `tests/` | Plugin tests, with a mocked model, clock and interface |

## License

[MIT](../../LICENSE)
