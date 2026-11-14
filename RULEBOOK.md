# RULEBOOK — how this repo's setup is decided

Decisions derived from `docs/ground-truth.md` (sourced facts, dated 2026-11-14).
When a fact there changes, re-derive the affected rule. Rules here are phrased as
MUST / SHOULD / MAY (RFC 2119).

---

## 1. The layer model — what is allowed to live where

Five layers, in increasing authority. Every piece of guidance MUST live in exactly one.

| # | Layer | Holds | Loads | Authority |
|---|---|---|---|---|
| 1 | **Global instructions** (`AGENTS.md`, this repo) | Cross-project facts about *me*: style values, tool preferences (jq/rg/fzf/uv), communication, verification, factual-accuracy gate. Pointers to skills, one line each. | Every session, every tool | Advisory |
| 2 | **Project instructions** (`AGENTS.md` at a repo root, committed) | Build/test commands, layout, repo conventions, operational gotchas. Nothing personal, nothing global. | Every session in that repo | Advisory |
| 3 | **Skills** (`skills/<name>/`) | Procedures and domain knowledge needed *sometimes*: a workflow, a tool's flag grammar, a style deep-dive. | Body loads on trigger (unreliably — see rule 5.3) | Advisory |
| 4 | **Sticky rules** (omp `RULES.md`; path-scoped `.claude/rules/`) | Short hard requirements that must survive compaction (RULES.md) or apply only to matching paths (rules/). | Every request / on path match | Advisory but persistent |
| 5 | **Hooks & permissions** (`hooks/`, settings) | Anything phrased "never" or "always, deterministically": block non-rg grep, run a linter after edits, deny force-push. | Lifecycle events | Deterministic |

Placement test, in order:

1. Must it *always* happen, no matter what the model decides? → **Layer 5** (hook/permission). MUST NOT be an instruction.
2. Must it stay visible after hours of compaction, or reach omp subagents? → **Layer 4** (RULES.md).
3. Does it apply only to certain paths/filetypes? → **Layer 4** (path-scoped rule).
4. Is it a multi-step procedure or reference material? → **Layer 3** (skill).
5. Is it a fact the agent should hold in *every* session? → **Layer 1 or 2**, one line.

Anti-placements (from evidence, not taste):

- A 30-line procedure in AGENTS.md → move to a skill; keep a one-line pointer.
- "Never do X" in AGENTS.md → move to a hook or permission.
- The same fact in two layers → forbidden (see §6).
- Personal preference in a committed project AGENTS.md → move to user scope.

---

## 2. Where everything physically goes

This repo is the single source of truth; `install.sh` symlinks into each tool. One fact,
one file, four symlink targets.

| Repo path | Claude Code | opencode | Codex | omp |
|---|---|---|---|---|
| `AGENTS.md` | `~/.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` | `~/.codex/AGENTS.md` | `~/.omp/agent/AGENTS.md` |
| `skills/<name>/` | `~/.claude/skills/` | `~/.config/opencode/skills/` | `~/.agents/skills/` | `~/.omp/agent/skills/` |
| `agents/*.md` | `~/.claude/agents/` | `~/.config/opencode/agents/` | — (TOML, not generated) | `~/.omp/agent/agents/` |
| `hooks/*.sh` | `~/.claude/hooks/` + settings.json registration | — | — | `~/.omp/agent/hooks/pre/` |
| `RULES.md` | — | — | — | `~/.omp/agent/RULES.md` |

Decisions:

2.1. **The portable common denominator is one root `AGENTS.md` per repo.** Claude Code reads
it by default when no CLAUDE.md exists (≥ v2.1.277); opencode, Codex, omp read it natively.
Project repos MUST NOT carry a CLAUDE.md duplicating it. If a repo must support older Claude
or Bedrock/Vertex, its CLAUDE.md is exactly `@AGENTS.md` and nothing else.

2.2. **User scope is symlinked, project scope is committed.** Symlinking user-scope files is
safe on all four tools (omp dedupes by realpath; Claude trusts user-scope imports). Project
files are plain committed files, never symlinks to this repo — Claude gates external project
imports behind an approval dialog, and network/out-of-tree links fail silently elsewhere.

2.3. **omp subagents never see `AGENTS.md`.** Any rule a subagent MUST follow lives in
`RULES.md` (sticky, inherited) or inside the subagent's own definition file. MUST NOT assume
global instructions reach a subagent on omp. Claude subagents may likewise start without
project instructions — subagent definitions MUST be self-contained regardless (§5).

2.4. **No foreign user-file fallback chains.** On omp, `enabledProviders` for foreign user
sources (`claude`, `codex`, …) stays OFF: the native `~/.omp/agent/AGENTS.md` is the one user
file, and shadowing keeps behavior predictable. One user file per tool, full stop.

---

## 3. AGENTS.md authoring rules

3.1. **Budget: ≤ 200 lines, and comfortably under Codex's combined byte cap (~32 KiB
including any project file).** Long files measurably reduce adherence; Codex *truncates*.

3.2. **Tool-agnostic syntax only.** No `/command`, no `$skill`, no `@import` tokens in the
global file (opencode doesn't parse them; Claude and omp expand them with different depth
limits — 4 vs 5 hops — which is a divergence waiting to happen). Reference skills by plain
name; every tool's skill mechanism resolves names.

3.3. **One line per skill pointer, never the procedure itself.** The current jq/rg/fzf/uv
sections are the allowed shape: the rule in 2–4 lines + "see the `using-x` skill". Detail
that drifts (flags, examples) lives only in the skill.

3.4. **Concrete and verifiable, or cut.** "Run `npm test` before committing", not "test your
changes". Vague instructions are followed arbitrarily; contradictory duplicates worse than
absent ones.

3.5. **No secrets, no machine-specific paths, nothing that expires.** This repo is public-ish
and cloned to multiple machines.

3.6. **HTML comments are free maintainer notes** (Claude strips them pre-injection) — use
them for "why" that agents don't need.

---

## 4. Skill authoring rules

Spec: agentskills.io, strict subset so one directory serves all four tools.

4.1. **Frontmatter**: `name` + `description` only, unless a field is in the cross-tool common
set. `name` MUST equal the directory name, `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 64 chars.
`description` ≤ 1024 chars, third person, no XML tags. (omp's native provider *requires*
description; opencode *requires* name==dir; the spec requires both.)

4.2. **The description is the whole routing signal.** It MUST state what the skill does AND
an explicit "Use when …" with the user's own vocabulary, and SHOULD name the adjacent case it
does *not* cover. It MUST NOT summarize the workflow — an agent that reads the steps in the
description skips the body. Expect diminishing returns from wording tweaks (evidence:
bazzilic); do not overfit descriptions to failed prompts by keyword-stuffing.

4.3. **Body ≤ 500 lines; detail goes into referenced files exactly one level deep**
(`reference/*.md`, `scripts/`), linked from a table in SKILL.md like `the-belal-way` does.
Assets resolve via the skill directory (`skill://<name>/...` on omp) — relative paths from
the SKILL.md.

4.4. **A `## When to use` block tops the body**: 2–3 trigger symptoms + a one-line "Not for:"
naming the sibling that owns the excluded case. Kills the two-skills-one-job ambiguity.

4.5. **Canaries.** Every style/enforcement skill SHOULD define a canary token (as
`the-belal-way` and `ackchyually` already do). The global AGENTS.md documents the canary
protocol but never the values. This is the only cheap probe of "did the skill actually load
and get read" — use it after any routing change.

4.6. **Mechanical validation gates commits.** `skills/validate.mjs` (or successor) MUST
check: frontmatter present; name==dir and charset; description length/third-person/trigger
phrase; body < 500 lines; relative links resolve; sibling-skill references exist; README
indexes every skill. Exit non-zero on failure.

4.7. **Trigger evals for skills whose triggering matters.** ~20 realistic prompts (10
positive with varied phrasing, 10 near-miss negatives), 3 runs each; pass = >0.5 trigger rate
for positives, <0.5 for negatives. Revise by failure *category*. (From the
`authoring-agent-skill-files` skill; kept as the standing method.)

---

## 5. Agents (subagent definitions) rules

5.1. **Self-contained MUST.** A subagent definition carries everything it needs in its own
body: omp task subagents get no AGENTS.md, Claude subagents may start without project
instructions. The `coder.md` pattern (inline the process, name the skills to load explicitly)
is the standard. Instructing the subagent to load skills by name works because omp and
Claude subagents inherit the skill *catalog* — but the subagent must be told to load them;
implicit triggering is even less reliable in a fresh context.

5.2. **Subagent = isolation, skill = steerable procedure.** Use a subagent when the
intermediate output is bulk you never reference again (searches, log analysis, audits,
parallelizable work). Use a skill when the procedure should play out visibly in the main
thread. Never use a subagent just to "apply a style".

5.3. **Because implicit skill routing fails at scale (recall 73% → 28% as catalogs grow;
1-in-120 observed trigger rate in a real workflow), mandatory skills get an explicit
loading chain**: global AGENTS.md names the preflight → subagent body names the skills →
canary verifies. Never leave a mandatory procedure to description-triggering alone.

5.4. **Reporting contract.** Every agent definition ends with what its final message must
contain (files changed + why; verification run + result; anything skipped) — the final
message is all the parent sees.

---

## 6. Redundancy and conflict rules

6.1. **One fact, one layer, one file.** Duplicated guidance across layers is worse than
missing guidance: tools concatenate, not override, and models follow contradictions
arbitrarily. Before adding a line anywhere, grep this repo for its existing home.

6.2. **Never two instruction files in one directory.** A repo gets `AGENTS.md` *or*
`CLAUDE.md` (+ optional `@AGENTS.md` shim), never two content-bearing files — Claude reads
only CLAUDE.md, opencode only AGENTS.md, omp dedupes by priority: three different outcomes
from one mistake.

6.3. **`CLAUDE.local.md` footgun**: dropping one into an AGENTS.md-based repo stops Claude
reading AGENTS.md (default `claude-md-or-agents-md`). Personal project notes go in
`CLAUDE.local.md` only alongside a CLAUDE.md-based repo, or in an omp `contextFiles.extra`
name such as `AGENTS.local.md`, which loads *beside* AGENTS.md.

6.4. **Global vs project**: global may only *add* constraints over a project, and projects
never repeat globals. If a project needs to relax a global rule, the global rule is wrong —
fix it here, don't override there. (Current AGENTS.md already states this; it's load-bearing.)

6.5. **Skills MUST NOT duplicate each other.** Two skills with the same job make routing a
coin flip; merge, or split as builder/verifier with explicit "Not for:" boundaries. Sibling
references (the-belal-way → flat-control-flow) are the sanctioned dedup mechanism.

---

## 7. Catalog hygiene (the "skills sometimes don't load" mitigation)

7.1. **The catalog is a budget, not a library.** Routing degrades monotonically with skill
count and with context pressure. Every installed skill MUST earn its slot by firing in
practice. Target: tens, not hundreds.

7.2. **Cull, don't hoard.** A skill unused for months moves to `skills-attic/` (not
installed) or gets `hide: true` / omp `skills.manualSkills` — loaded but out of the catalog,
explicit-invocation only. Deleting is fine; git remembers.

7.3. **Mandatory ≠ triggered.** Any skill the setup *depends on* (code preflight,
fact-check gate) MUST have an always-on one-line pointer in AGENTS.md + a canary. Optional
skills may rely on descriptions alone.

7.4. **Test under load, inspect traces.** Skill changes that matter get the §4.7 eval, and
occasional real-session trace checks (did it load? did it follow?). Small-context success
proves nothing (bazzilic: 12/30 small-context triggers vs 1/120 in the real workflow).

---

## 8. Hooks and permissions rules

8.1. Every "never"/"always" rule is code: `hooks/*.sh` here, symlinked per §2. Claude needs
settings.json registration (install.sh handles, with backup); omp runs `hooks/pre/`
automatically. Hooks MUST fail closed and print *why* on stderr (that output is what the
model sees).

8.2. Hooks SHOULD be tool-portable shell with minimal deps (current dep: `jq`). A hook that
can't run degrades to nothing — so install.sh warns when deps are missing.

8.3. Instruction files SHOULD mention that a hook exists ("plain grep is blocked — use rg")
so the model isn't surprised, but the *enforcement* is the hook, not the sentence.

---

## 9. Session-behavior facts to design around (standing reminders)

- Codex builds its instruction chain once at launch → after `git pull` here, restart Codex
  sessions. Claude re-reads memory files after compaction. omp re-reads RULES.md on
  `/clear`/`/new` but context files are a startup snapshot.
- omp project discovery: nearest non-empty `.omp/` owns native project files; standalone
  AGENTS.md walks cwd→repo root, one survivor per depth, native shadows foreign.
- opencode: AGENTS.md beats CLAUDE.md per directory; global beats `~/.claude/CLAUDE.md`
  fallback; `OPENCODE_DISABLE_CLAUDE_CODE*` exist if fallback ever surprises.
- Claude subdirectory CLAUDE.md/AGENTS.md load on file-access, not at launch — per-package
  guidance in monorepos is cheap there, free everywhere else only via omp's `<dir-context>`
  pointers.

---

## 10. Delegation and subagent orchestration

Derived from `docs/delegation.md` and `docs/agent-hierarchy.md` (sourced, dated 2026-11-14).
Rules for dispatching work to subagents; the agent-side contract lives in `agents/*.md`, the
sticky minimum in `RULES.md`.

10.1. **The delegation gate.** A slice is delegatable iff all four pass: compression (output
tiny relative to doing it inline), disjoint writes, no fragmented implicit decisions,
commandable acceptance. Fail one → keep it in the main thread. The non-delegable core:
top-level decomposition, contract definition, integration, final acceptance, user-intent
arbitration.

10.2. **Decompose by artifact + acceptance, never by activity.** Slice boundaries are
ownable artifacts with checkable done-ness, not verbs. The seams (contracts, integration
glue, the end-to-end run) are orchestrator-owned by default — budget for them at
decomposition time.

10.3. **Ordering.** recon (parallel read-only) → contract (inline; frozen interfaces,
byte-identical across siblings) → one-batch wave → single-owner integration → orchestrator
acceptance → next wave. Cheap deterministic gates at phase boundaries, not only at the end.
Scouts are the only unconditional fan-out; never fan execution over unmapped terrain.

10.4. **Acceptance belongs to the delegator.** Subagents yield status + evidence per their
definition's yield contract (`WRITTEN` / `PLANNED` / `REVIEWED` / `BLOCKED`); the parent
runs the gate and decides. Agent definitions MUST NOT instruct self-verification-as-done;
a check the author chose and ran proves only that the change passes the check it chose.

10.5. **Contracts mutate only via the orchestrator.** Slices escalate, never amend;
cross-slice discoveries return as findings and rebroadcast via the next wave. Never build
sibling-to-sibling negotiation.

10.6. **Task packets carry the 8 fields** — goal, ownership, contract, non-goals,
acceptance, solution space, escalation, reporting — shared contract block first, slice part
last (prompt-cache hygiene). Self-containment per §5.1: "as we discussed" is unrecoverable.
Recon slices MUST have their evidence format + acquisition path named in the packet's
Reporting field (RULES.md rule 6 makes it sticky; the packet makes it specific).

10.7. **Effort scaling.** trivial → inline; small → one slice; medium → 2–4 parallel slices;
large → recon wave first, then 2–4 slices per wave. The task's value must pay the ~4–15×
token multiplier delegation costs.

10.8. **Evaluate end-state, not path.** Acceptance commands check the final state; never
pin a subagent's method.

10.9. **Caching = memoized leaves, never the flow graph.** Keys hash every input (content,
parameters, tool/model/skill versions, machine toolchain when relevant); side-effecting
steps are never cached; caches live machine-local outside skill dirs; `rm -rf` + rerun may
change cost, never results. Full rules: `docs/delegation.md` §8.

10.10. **Roster minimalism.** One role per sanctioned archetype (writer / planner /
clean-context critic / read-only scout), explicit "Not for" boundary per definition, no
duplicating the harness's built-in scout/reviewer inventory. The orchestration procedure
becomes a skill only when it demonstrably fires in practice (§7.1); until then its mandatory
minimum lives in RULES.md.

10.11. **Hierarchy depth is a cost.** Default to one coordinator + bounded specialists
(§10.3). Add a domain-orchestrator tier (top orchestrator → domain orchestrators →
specialists) ONLY when the routing surface outgrows one coordinator — attention dilution
degrades routing accuracy before the context window runs out (Red Hat, 2026-10). NEVER
exceed three levels; every extra level is latency plus context loss per hop. One responder
to the user: exactly one final response per request, synthesized by the orchestrator.
Separate planning from execution; bound handoffs and iteration loops; give each agent a
non-overlapping knowledge/tool surface. Adding agents for sophistication is the documented
antipattern — roster changes MUST pass §10.10. Full evidence: `docs/agent-hierarchy.md`.

## 11. Open items

- [x] Create `RULES.md` (omp sticky layer): ownership, escalate-don't-guess, honest status,
  no-irreversibles, fact-check gate. Added to install.sh mapping (done 2026-11-14).
- [x] Re-run `install.sh --agents omp` (done 2026-11-14): omp now has AGENTS.md, RULES.md,
  skills, agents, and the pre-hook symlinked.
- [ ] Port `agents/*.md` (coder, test-planner, plan-critic) to Codex TOML in install.sh, or
  decide Codex gets no subagents.
- [ ] Write `skills/validate.mjs` per §4.6 and wire it as a git pre-commit hook in this repo.
- [ ] Decide the attic mechanism (§7.2) when the catalog next grows past ~30 skills.
