# Ground truth: how Claude Code, opencode, Codex, and omp actually load instructions, skills, and agents

Sourced facts, gathered 2026-11-14. Primary sources linked per section. This file is the
evidence base for `RULEBOOK.md` — when a tool's behavior changes, update this file first,
then re-derive the rulebook.

---

## 1. Instruction files (AGENTS.md / CLAUDE.md / GEMINI.md …)

### 1.1 Claude Code

Source: <https://code.claude.com/docs/en/memory>, <https://claude.com/blog/steering-claude-code-skills-hooks-rules-subagents-and-more>

- **Load locations, broadest → most specific**: managed policy (`/etc/claude-code/CLAUDE.md`
  on Linux) → user `~/.claude/CLAUDE.md` → project `./CLAUDE.md` or `./.claude/CLAUDE.md` →
  `./CLAUDE.local.md`. All discovered files in cwd **and every directory above it** are
  **concatenated, root-first** — nothing overrides; nearer files are simply read later.
- **Subdirectory files load on demand**: a `CLAUDE.md` below the cwd loads when Claude reads
  a file under that directory, not at launch. Lost on compaction until re-touched.
- **`@path` imports**: expanded inline, relative to the importing file, max depth **4 hops**.
  External imports (outside the project) trigger a one-time approval dialog in project files;
  user-scope files are trusted. Tokens in backticks/code blocks are not imports.
- **AGENTS.md support (≥ v2.1.277)**: Claude reads project `AGENTS.md` **only when no
  `CLAUDE.md`/`CLAUDE.local.md` exists in cwd or above it**. If both exist, only CLAUDE.md is
  read. Default is configurable (`/config` → Project instructions; `claude-md-and-agents-md`
  reads both). Not supported on Bedrock/Vertex/Foundry — there, import via `@AGENTS.md` in a
  thin CLAUDE.md. `AGENTS.local.md`/`AGENTS.override.md`/`.agents/` are **not** read.
- **Auto memory**: separate system; first 200 lines or 25 KB of MEMORY.md per session.
- **Context, not configuration**: docs are explicit — CLAUDE.md is advisory context. To block
  an action deterministically, use a PreToolUse hook or permissions.
- **Size guidance**: target **< 200 lines** per file; longer files reduce adherence.
- HTML block comments are stripped before injection (free maintainer notes).

### 1.2 opencode

Source: <https://opencode.ai/docs/rules>

- **Project**: walks up from cwd; `AGENTS.md` wins over `CLAUDE.md` (fallback only when no
  AGENTS.md). **Global**: `~/.config/opencode/AGENTS.md`, falling back to `~/.claude/CLAUDE.md`
  only when the global AGENTS.md is absent. "First matching file wins in each category."
- **Claude-compat kill switches**: `OPENCODE_DISABLE_CLAUDE_CODE`, `..._PROMPT`, `..._SKILLS`.
- **`instructions` array in opencode.json**: extra files, globs (`packages/*/AGENTS.md`), even
  remote URLs (5 s fetch timeout). Combined *with* AGENTS.md, not instead of.
- **No `@import` parsing** — the official workaround is an AGENTS.md section instructing the
  model to lazily Read referenced files (i.e., manual progressive disclosure via prompt).
- Subagents defined in `~/.config/opencode/agents/*.md` or `.opencode/agents/`.

### 1.3 Codex

Sources: <https://developers.openai.com/codex/agent-configuration/agents-md>,
<https://developers.openai.com/codex/config-advanced>,
<https://github.com/openai/codex/blob/main/codex-rs/core/src/agents_md.rs>

- **Global**: `~/.codex/AGENTS.override.md`, else `~/.codex/AGENTS.md` (first non-empty only).
- **Project**: walks from repo root *down* to cwd; per directory checks `AGENTS.override.md`
  → `AGENTS.md` → configured fallbacks (`project_doc_fallback_filenames`); **at most one file
  per directory**. Chain concatenated, nearest-last.
- **Byte cap**: `project_doc_max_bytes` limits total injected project docs (~32 KiB default
  class — oversized files are truncated, not rejected).
- **Built once per session at launch** — mid-session edits to AGENTS.md need a new session.
- Subagents use TOML under `~/.codex/agents/`, not markdown.

### 1.4 omp (oh-my-pi)

Sources: <https://github.com/can1357/oh-my-pi/blob/main/docs/context-files.md>,
<https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md>

- **Provider model**: every tool's convention is a "discovery provider" with a priority
  (`native` 100 > `claude` 80 > `codex`/`agents` 70 > `gemini` 60 > `opencode` 55 > …
  > `agents-md`/`claude-md` 10). Higher priority **shadows** lower at the same scope.
- **User scope**: exactly **one** user file survives across all providers.
  `~/.omp/agent/AGENTS.md` (native) shadows every other user-level file. Foreign *user*
  sources (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, …) are **opt-in** via
  `enabledProviders`; foreign *project* files load by default.
- **Project scope**: one file **per directory depth** survives (dedup by containment across
  depths). Standalone `AGENTS.md` walks cwd → repo root (and beyond, up to but not including
  `~/`, for repos nested under home). `<cwd>/.claude/CLAUDE.md` is cwd-only, no walk-up.
  `.omp/AGENTS.md` comes from the **nearest non-empty `.omp/`** only — no continued walk.
- **`@path` imports**: expanded before injection, relative to the importing file, max depth
  **5 hops**; missing targets leave the token literal.
- **Subagent inheritance — the big one**: omp **task subagents do not receive any file named
  `AGENTS.md`** (inherited or discovered). They **do** receive `RULES.md` (sticky,
  always-apply, rides in the system prompt on every request, survives compaction). Filter is
  by file *name* — AGENTS.md content pulled in via `@import` from another file still reaches
  subagents.
- **`RULES.md`** (native only: `~/.omp/agent/RULES.md`, `<nearest .omp>/RULES.md`): always-apply
  sticky rule, re-read on `/clear` and `/new`. Keep short; it's system-prompt context on every
  request.
- Injection is one `<repo-rules>` block in the trailing `<project-context>` system block.
- Extra basenames (e.g. `AGENTS.local.md`) via `contextFiles.extra` in config.yml.

### 1.5 Cross-tool summary (user level)

| Tool | User-global file | Reads `~/.agents` chain? | Foreign user files |
|---|---|---|---|
| Claude Code | `~/.claude/CLAUDE.md` | no | — |
| opencode | `~/.config/opencode/AGENTS.md` | no | `~/.claude/CLAUDE.md` (fallback, disable-able) |
| Codex | `~/.codex/AGENTS.md` | no | — |
| omp | `~/.omp/agent/AGENTS.md` (shadows all) | `~/.agent(s)/AGENTS.md` natively | opt-in via `enabledProviders` |

Project level: all four read a standalone root `AGENTS.md` (Claude only when no CLAUDE.md
exists, by default). **One root `AGENTS.md` per repo is the portable common denominator.**

---

## 2. Skills

### 2.1 The spec and the mechanism

Sources: <https://agentskills.io/specification>,
<https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills>

- A skill = directory with `SKILL.md`: YAML frontmatter + body. Progressive disclosure:
  **only `name` + `description` are preloaded** into the system prompt; the body loads when
  the skill is invoked; referenced files load when read. The description is the *only*
  routing signal — it decides whether the body is ever seen.
- `name`: 1–64 chars, `^[a-z0-9]+(-[a-z0-9]+)*$`, **must equal the directory name**
  (opencode enforces; spec requires).
- `description`: 1–1024 chars. Third person. State what it does **and** when to use it.
- Body: keep ≤ 500 lines; push detail into referenced files **one level deep**.

### 2.2 Per-tool discovery

| Tool | User skills dir | Notes |
|---|---|---|
| Claude Code | `~/.claude/skills/<name>/SKILL.md` | also `.claude/skills/` project; plugins |
| opencode | `~/.config/opencode/skills/`, `~/.claude/skills/` (compat) | name==dir enforced |
| Codex | `~/.agents/skills/` | also read by opencode |
| omp | `~/.omp/agent/skills/`, plus **all** of the above as providers | **non-recursive, exactly one level** under `skills/`; `description` **required** for native provider; body read via `skill://` URI, not auto-injected |

omp specifics (docs/skills.md):
- Same-name collisions: higher-precedence provider keeps the bare name; losers get
  `<namespace>/<name>` aliases. Identical copies dedupe by realpath (symlink-safe).
- `hide: true` / `skills.manualSkills`: loaded but **removed from the model's catalog** —
  reachable only via explicit `/skill:<name>` / `skill://`. This is the official lever for
  trimming the catalog without deleting skills.
- Task subagents inherit the session's skill list.
- System prompt lists skills only when a skill-reading tool exists (the `read` tool).

### 2.3 Reliability research (why the catalog "sometimes doesn't work")

- **Lost in Implicit Routing** (arXiv 2610.18522): adding distractor skills collapses
  routing. With 0/10/100/1000 irrelevant skills in the library: correct-skill load recall
  73.5% → 67.8% → **52.9%** → **27.6%**; zero-load rate 9.2% → 13.0% → 27.9% → **50.8%**.
  Degradation is significant well before 100 skills.
- **Bazzilic, "Skill Issue" (2026-10)**: in 120 real agentic sessions with knowledge skills
  installed: **1 explicit skill read, 0 invocations**. Force-loading didn't guarantee
  following (40/40 ignored a force-loaded OKF skill). Description/prompt wording changes had
  little effect; **context size was the only variable that clearly correlated** (small
  synthetic setup: 12/30 loaded, and every loaded skill was followed). Worse on OpenAI
  models than Claude. Takeaways: an available relevant skill is not necessarily loaded; a
  loaded skill is not necessarily followed; **inspect traces; test under realistic load**.
- Community rule of thumb: keep the active catalog in the **dozens, not hundreds**; each
  extra description costs attention at every routing decision (dev.to "Why More Than 30
  Skills Kill Your AI Agent"; aicoding.club). A skill that never fires is pure overhead.
- Anthropic's own guidance mirrors this: invoked skills re-inject after compaction only up
  to a shared budget, oldest dropped first.

**Consequence for design**: descriptions are a weak routing signal that degrades with
catalog size and context pressure. Mandatory procedures cannot rely on implicit skill
triggering alone — they need an always-on pointer in the instruction file (cheap) or a
hook/explicit invocation (strong), plus canary-style verification.

---

## 3. Subagents

Sources: <https://code.claude.com/docs/en/sub-agents>, steering matrix (above), omp
context-files.md (above)

- **Claude Code**: markdown in `.claude/agents/`; frontmatter (name, description, tools,
  model) + body = the subagent's system prompt. Runs in its **own context window**; only the
  final message returns to the parent. Subagents can **start without project instructions**
  (configurable) — so a subagent definition must be self-contained or explicitly re-load
  what it needs. Nesting up to 5 deep.
- **omp**: task subagents get `RULES.md` but **not** `AGENTS.md`; they inherit the skill
  list; `autoloadSkills` frontmatter can force-inject skill bodies into subagents.
- **opencode**: markdown agents in `~/.config/opencode/agents/` / `.opencode/agents/`.
- **Codex**: TOML in `~/.codex/agents/`.
- **When subagent vs skill** (Anthropic's framing): subagent = isolated execution whose
  intermediate output you'd never reference (deep search, log analysis, audits, parallelism);
  skill = procedure you want to watch and steer in the main thread. Subagent definitions
  must never assume context-file content is present.

---

## 4. Enforcement ladder (authority)

From the steering matrix and Claude docs, weakest → strongest:

1. **Instruction files** (AGENTS.md/CLAUDE.md): advisory; model may drift under long context,
   contradiction, or injection pressure. Re-read after compaction (Claude re-reads root
   files; omp sticky RULES.md never leaves).
2. **Path-scoped rules** (`.claude/rules/` with `paths:`): still advisory, but load only when
   relevant — less dilution.
3. **Skills**: advisory procedures, load on trigger (unreliably, per §2.3).
4. **Hooks**: deterministic code run by the harness on lifecycle events (PreToolUse can block
   with exit 2). Configuration lives outside the model's context entirely.
5. **Permissions / managed settings**: hard allow/deny, cannot be overridden by the model
   (managed settings can't be overridden by the user either).

Anthropic's rule: **"Never do X" does not belong in CLAUDE.md** — it belongs in a hook or a
permission. Instructions are for guidance; hooks/permissions are for guarantees.

---

## 5. Collected practices, tradeoffs, opinions

- **Single source of truth + thin tool shims** is the dominant pattern (agents.md field
  guide, multiple blogs): one AGENTS.md; CLAUDE.md, when needed, is a one-line `@AGENTS.md`
  import. Never maintain two overlapping files in the same directory — shadowing rules
  differ per tool and contradictory duplicates get followed arbitrarily (Claude docs:
  "if two instructions contradict, Claude may pick one arbitrarily").
- **CLAUDE.local.md footgun**: adding one to an AGENTS.md-based repo makes Claude stop
  reading AGENTS.md (unless Project instructions is set to read both).
- **Every layer is paid for in attention**: root instruction files cost tokens in *every*
  session whether relevant or not; long files measurably reduce adherence. Push procedures
  → skills, path-specific constraints → path-scoped rules, personal prefs → user scope.
- **opencode has no @import** — remote/glob `instructions` in opencode.json is its
  composition mechanism; AGENTS.md `@file` tokens there are just prose unless you prompt the
  model to Read them lazily.
- **Codex builds the instruction chain once per launch** — editing AGENTS.md mid-session
  does nothing until restart.
- **Symlinking user-scope files works** (Claude trusts user-scope imports; omp dedupes by
  realpath). Project-scope symlinks pointing outside the project hit Claude's
  external-import approval; network paths never load.
- **The 200-line / 32 KiB budgets**: Claude guidance ~200 lines per file; Codex truncates
  combined project docs at its byte cap. A short global file that both can fully load beats
  a comprehensive one that gets truncated differently per tool.
- **Description engineering has diminishing returns** (bazzilic): past a point, wording
  tweaks don't move trigger rates; context size does. Test with trigger evals, inspect
  traces, and keep catalogs small rather than wordsmithing.
