# pi — coding-agent extras

Local additions for [pi](https://pi.dev) that `install.sh` wires into `~/.pi/agent`.
Nothing here duplicates a package: rpiv, subagents, web tools and the rest stay in
`settings.json → packages`.

| Path | Installs to | What it is |
|---|---|---|
| `extensions/omp-statusline.ts` | `~/.pi/agent/extensions/` | omp-style status line: hairline rule + one foreground-only line **above** the prompt. Thinking level takes the model-icon slot (omp's `compactThinkingLevel`), git shows `+staged ~unstaged ?untracked`, plus context %, opencode-go quota with reset countdowns, cost and elapsed. Suppresses pi's built-in footer. |
| `extensions/mnemopi-recall.ts` | `~/.pi/agent/extensions/` | omp's mnemopi backend for pi: fact extraction from each user message with omp's verbatim prompt (cheap model), per-project banks that line up with omp's, recall injected once per turn, plus `◇ memory` / `◇ captured` cards. |
| `bin/mnemopi-bridge.ts` | `~/.pi/agent/bin/` | JSON bridge to the Bun-only `@oh-my-pi/pi-mnemopi` library (`capture` / `remember` / `recall` / `stats`). Spawned with `bun`; pi itself runs on Node. |
| `themes/gruvbox-omp.json` | `~/.pi/agent/themes/` | gruvbox built from **omp's** `dark-gruvbox` defaults, not a third-party reading of the palette. |
| `mcp.template.json` | merged into `~/.pi/agent/mcp.json` | mnemopi as a stdio MCP server with `exposure: "codemode"` (23 tools, zero declared tokens). |
| `settings.fragment.json` | merged into `~/.pi/agent/settings.json` | `theme`, `defaultTools` (`+codemode +grep +find`), cache notices, steering/follow-up, terminal progress. |

## Merges, not symlinks

`mcp.json` and `settings.json` are machine-local and shared with everything else you
configure, so `install.sh` **adds missing keys only** and backs the file up first —
it never replaces either file. Re-running is safe: existing entries are left exactly
as they are, including any hand edits.

## Requirements

- `bun` on PATH (mnemopi is Bun-only). Override the binary with `PI_BUN`.
- `pi` at `~/.pi/agent/bin/pi` for credential borrowing; override with `PI_BIN`.
- The omp mnemopi store at `~/.omp/agent/memories/mnemopi`; override with
  `PI_MNEMOPI_DATA_DIR`, or point `MNEMOPI_LIB` at a different library copy.
- A Nerd Font for the status-line glyphs; `PI_FOOTER_GLYPHS=unicode` swaps in
  `◌ ◔ ◑ ◕ ● ◉ ✦`.

## Knobs

| Variable | Default | Effect |
|---|---|---|
| `PI_STATUSLINE_SEP` | `wide` | `wide` (two spaces), `dot` (`  ·  `), `tight` (one space) |
| `PI_FOOTER_GLYPHS` | nerd | `unicode` for a font-independent glyph set |
| `PI_STATUSLINE_DEBUG` | off | `1` traces the quota fetch (key ok / HTTP status / payload) |
| `MNEMOPI_CAPTURE` | on | `0` disables automatic fact capture |
| `PI_MNEMOPI_SCOPING` | `per-project-tagged` | `global`, `per-project`, `per-project-tagged` |
| `PI_MNEMOPI_EMBEDDINGS` | off | `1` re-enables the vector pass (costs ~1.9 GB peak on populated banks) |
| `PI_MNEMOPI_DEBUG` | off | `1` traces recall/capture |

## Uninstall

`./uninstall.sh -a pi` removes the symlinks (extensions, bridge, theme, skills,
`AGENTS.md`). The `mcp.json` / `settings.json` merges stay behind by design — edit
those two files by hand.
