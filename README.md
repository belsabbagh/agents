# agents

One global setup for [opencode](https://opencode.ai), [Codex](https://developers.openai.com/codex), [Claude Code](https://code.claude.com), [oh-my-pi (omp)](https://omp.sh), and [pi](https://pi.dev) — a shared instruction file (`AGENTS.md`), a skill collection, and an install script that symlinks everything into each tool's global config. No duplication: edit here once, every tool on every machine follows.

## Layout

```
AGENTS.md     Global instructions, symlinked into all five tools
RULES.md      Sticky rules (omp only: every request, subagents included, survives compaction)
RULEBOOK.md   How the setup is decided (layer model, derived rules)
docs/         Sourced evidence bases (per-tool facts, delegation, agent hierarchy)
skills/       Agent Skills (agentskills.io spec), one <name>/SKILL.md per skill
agents/       Subagent definitions (markdown; opencode, claude, omp)
hooks/        Hook scripts (claude: hooks/, omp: hooks/pre/)
pi/           pi extras: statusline + memory extensions, bun bridge, theme, merge templates
install.sh    Symlink everything into place (see below)
uninstall.sh  Remove the symlinks
```

## Install

```bash
git clone <this-repo> ~/agents
~/agents/install.sh
```

Selective installs:

```bash
~/agents/install.sh --agents opencode claude omp   # only these tools
~/agents/install.sh --skills using-jq using-rg     # only these skills
~/agents/install.sh -a codex -s using-uv           # short flags
~/agents/install.sh --dry-run                      # preview, change nothing
```

Existing files are backed up to `<path>.bak.<timestamp>` before being replaced. Tools that aren't installed yet are harmless to install for — the directories are just ready when they arrive.

Updating on any machine is `git pull` — symlinks mean no reinstall. New skills added to `skills/` need one re-run of `install.sh`.

## What goes where

| Repo path | opencode | codex | claude code | oh-my-pi (omp) | pi |
|---|---|---|---|---|---|
| `AGENTS.md` | `~/.config/opencode/AGENTS.md` | `~/.codex/AGENTS.md` | `~/.claude/CLAUDE.md` | `~/.omp/agent/AGENTS.md` | `~/.pi/agent/AGENTS.md` |
| `skills/<name>/` | `~/.config/opencode/skills/` | `~/.agents/skills/` | `~/.claude/skills/` | `~/.omp/agent/skills/` | `~/.pi/agent/skills/` |
| `agents/*.md` | `~/.config/opencode/agents/` | — (codex uses TOML) | `~/.claude/agents/` | `~/.omp/agent/agents/` | `~/.pi/agent/agents/` |
| `hooks/*.sh` | — | — | `~/.claude/hooks/` (+ registered in `settings.json`) | `~/.omp/agent/hooks/pre/` | — |
| `RULES.md` | — | — | — | `~/.omp/agent/RULES.md` | — |
| `pi/extensions/*.ts` | — | — | — | — | `~/.pi/agent/extensions/` |
| `pi/bin/*.ts` | — | — | — | — | `~/.pi/agent/bin/` |
| `pi/themes/*.json` | — | — | — | — | `~/.pi/agent/themes/` |
| `pi/mcp.template.json` | — | — | — | — | merged into `~/.pi/agent/mcp.json` |
| `pi/settings.fragment.json` | — | — | — | — | merged into `~/.pi/agent/settings.json` |

All locations are each tool's documented global/user scope. Codex and opencode both read `~/.agents/skills/` natively; opencode additionally reads its own config dir, which is what we use for it. omp reads skills from `~/.omp/agent/skills/` and agents from `~/.omp/agent/agents/`. pi reads `AGENTS.md`, `skills/`, `agents/`, `extensions/` and `themes/` from its agent dir.

### pi extras

`pi/` carries things no package provides: an omp-style status line (thinking level in the model-icon slot, git counters, live opencode-go quota with reset countdowns), a mnemopi memory backend for pi (omp's fact-extraction prompt, per-project banks, recall injection, transcript cards), the Bun bridge those need, and a gruvbox theme built from omp's own defaults. Extensions, bridge and theme are symlinked; `mcp.json` and `settings.json` are **merged additively** — missing keys are added, hand edits are never overwritten. Details and env knobs: [`pi/README.md`](pi/README.md).

## Authoring conventions

- **Skills** follow the [Agent Skills spec](https://agentskills.io). Frontmatter is limited to spec fields (`name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`) so skills load identically everywhere — tool-specific fields are ignored elsewhere and break some upload paths.
- `name` must match the directory name and be `^[a-z0-9]+(-[a-z0-9]+)*$` (opencode requirement).
- `description` decides when the skill triggers — front-load the use case; keep it under 1024 chars.
- **AGENTS.md** stays tool-agnostic (no `/command` vs `$skill` syntax) and short — Codex caps combined instructions at 32 KiB, Claude Code guidance is ~200 lines.
- Keep secrets and machine/work-specific data **out** of this repo.

## Notes

- The claude hook (`hooks/block-nonrg-grep.sh`) requires `jq` at runtime; install.sh registers it in `~/.claude/settings.json` (with a backup) or prints a manual snippet if `jq` is missing.
- The omp hook (`hooks/block-nonrg-grep.sh`) is symlinked to `~/.omp/agent/hooks/pre/` — omp runs pre-hooks automatically, no registration needed.
- Codex subagents use TOML files under `~/.codex/agents/` — not yet generated by install.sh.

## License

MIT — see [LICENSE](LICENSE).
