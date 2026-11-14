# Delegation — sourced evidence base (dated 2026-11-14)

Facts and citations behind the delegation design. Derived rules live in `RULEBOOK.md` §11;
the sticky subagent rules in `RULES.md`; the agent contracts in `agents/*.md`. When a fact
here changes, re-derive the affected rule. Synthesized from a web-grounded research session
(omp session `01a1da17-e81c`, 2026-11-14); rule wording here is the session's, quoted where
load-bearing.

## 1. The consensus arc (2025 → 2026)

- **The dissent** — Cognition, [Don't Build Multi-Agents](https://cognition.com/blog/dont-build-multi-agents)
  (Walden Yan, 2025-06-12). Two context-engineering principles:
  - **P1:** "Share context, and share full agent traces, not just individual messages."
  - **P2:** "Actions carry implicit decisions, and conflicting decisions carry bad results."
  P2 is RULEBOOK §6.1 ("contradictory duplicates get followed arbitrarily") applied across
  processes instead of files.
- **The pro case** — Anthropic, [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
  (2025-06-13): orchestrator-workers beat single-agent Opus by 90.2% on their internal
  research eval; token usage alone explained ~80% of performance variance; cost: agents ~4×
  chat tokens, multi-agent ~15× — delegation is only viable where task value pays for it.
  Caveat: "most coding tasks involve fewer truly parallelizable tasks than research."
- **The resolution** — Cognition, [Multi-Agents: What's Actually Working](https://cognition.com/blog/multi-agents-working)
  (2026-04-22): parallel-writer swarms still don't work; what works is **"writes stay
  single-threaded; the extra agents contribute intelligence, not actions."** Working shapes:
  clean-context reviewers, smart-friend escalation, manager-with-children as
  map-reduce-and-manage. The sensational counterexamples (Cursor's 200k-LOC browser,
  Anthropic's C compiler) all share one property real software lacks: **a simple verifiable
  success criterion**.

Coding-agent delegation sits exactly on the boundary: it works when you manufacture
verifiable success criteria per slice — which is what the work-breakdown rules below are for.

## 2. What delegation buys — three motives, three shapes

Delegation is not labor division; it is **context surgery**. Exactly three things are worth
buying:

| Motive | What it buys | Task shape | Evidence |
|---|---|---|---|
| Parallel context | Breadth a single context can't hold | Read-only explorers returning compressed findings | Anthropic research system |
| Context protection | Keep bulk out of the main thread; keep the verifier's attention fresh | Scouts/audits (bulk in, verdict out); clean-context reviewers | Devin Review works best sharing *no* context with the coder; [context rot](https://www.trychroma.com/research/context-rot) is attention math, not vibes |
| Capability routing | A different model's strengths | "Smart friend" consults | Cognition: fails as difficulty-escalator from a weak primary |

Harness mapping: omp's `scout` is motive 1, `reviewer`/`security-reviewer` are motive 2,
the task-tool `model` override is motive 3.

## 3. The delegation gate — four criteria

A slice is delegatable iff all four pass:

1. **Compression** — output is tiny relative to the context it would cost to do inline. If
   the intermediate trace will be referenced again, do it inline.
2. **Disjoint writes** — if it writes, its file set intersects nothing else in flight,
   including the parent's. (P2's operational form.)
3. **No fragmented implicit decisions** — any judgment call a sibling also faces must be
   hoisted into the shared contract *before* fan-out, or the slices don't run in parallel.
4. **Commandable acceptance** — done-ness is checkable by running something, not by taste.
   If the acceptance command can't be written, taste is being delegated — keep it in the
   main thread.

**The non-delegable core:** top-level decomposition (children start blank — they can't see
the goal), contract definition, integration, final acceptance, and user-intent arbitration.
[12-factor agents](https://www.humanlayer.dev/blog/12-factor-agents) frames it as *own your
control flow*; P2 is *why*: delegating any of these fragments the decisions that must stay
coherent.

## 4. Work breakdown structure

Classic WBS survives, with two agent-specific mutations:

- **Decompose by artifact + acceptance, never by activity.** "Search X, edit Y, test Z" is
  an activity decomposition — boundaries are verbs, and verbs share state. "Deliver exported
  function `F` with signature `S` in `foo.ts`; `bun test foo` passes" is an artifact
  decomposition — boundaries are checkable and ownable.
- **The 100% rule becomes the seams problem.** Slices never sum to the whole: contracts,
  integration glue, and the final end-to-end run are orchestrator-owned by default. Budget
  for them at decomposition time or they fall through.

**Slice-readiness test** — fail one, don't delegate:

1. Disjoint write set (gate #2).
2. Acceptance is a command whose output the parent can read *without trusting the subagent*.
3. Self-contained context: everything fits in the task packet + named skills + repo.
   Children start blank — omp task agents get no `AGENTS.md`, Claude subagents may lack
   project instructions. "As we discussed" is unrecoverable context.
4. **Single decision domain**: the subagent chooses *how*, not *what* or *whether*. Open
   design questions get resolved at decomposition time — or made explicit and bounded
   (omp's `solutionSpace`).
5. **Failure containment**: if the slice fails or hallucinates success, blast radius = its
   file set, and the parent's acceptance check catches it.

**Effort scaling** (adapted from Anthropic's rubric): trivial → inline (packet overhead
exceeds the work); small → one slice; medium → 2–4 parallel slices; large → recon wave
first, then 2–4 slices per wave. Anthropic's early system spawned 50 subagents for simple
queries — embed the scaling rule in policy, not vibes.

## 5. The task packet — 8 fields

Anthropic found the orchestrator must be *taught* to delegate; under-specified tasks
produced duplicated work and coverage gaps (three subagents independently researching the
same chip shortage).

| Field | Content | Failure it kills |
|---|---|---|
| Goal | What done means, one paragraph, user intent preserved | Misread subtasks (Flappy Bird) |
| Ownership | Exact file set the slice may write; all else read-only | Silent merge corruption |
| Contract | Frozen interfaces + shared context, byte-identical across siblings | Fragmented implicit decisions (P2); also prompt-cache-friendly |
| Non-goals | What NOT to touch | Drive-by refactors |
| Acceptance | The command the parent will run | Unverified "done" |
| Solution space | Fixed vs. open decisions | Subagent litigating settled design |
| Escalation | "Blocked → return with question, don't guess"; named triggers | Not knowing *when* to escalate |
| Reporting | Final message = index into artifacts: files+why, evidence, skipped. Bulk → files, never inline. Recon/diagnosis slices additionally yield evidence-with-source: the raw excerpt (log lines, config keys, counts) plus the exact acquisition method (URL, command) — not conclusions | The "game of telephone": pass references, not payloads |

The packet *is* the context engineering. P1 is satisfied by construction: since a subagent
can't inherit the parent's trace, the packet must contain everything decision-relevant — and
nothing else, because a lean packet is also a sharper attention budget.

## 6. Ordering of phases

Three dependency types: **knowledge** (can't decompose until recon lands), **contract/data**
(B consumes A's interface), **resource** (two slices need the same file/machine). Everything
not pinned by a dependency runs in parallel.

```
recon (parallel read-only scouts)
  → contract (orchestrator, inline: freeze interfaces, ownership map, acceptance commands)
  → wave 1 (disjoint slices, ONE batch)
  → integration (single owner)
  → acceptance (orchestrator runs checks on the whole)
  → wave 2 (what wave 1 unblocked)
```

- **First: whatever shrinks uncertainty most per unit cost** — almost always recon, then
  contract. Scouts are the only unconditionally safe fan-out: read-only means P2 is
  trivially satisfied. Never fan execution over unmapped terrain to save a turn.
- **The contract-first move converts chains into fans.** Fix the interface without
  implementing it; both sides build in parallel against the frozen bytes — the direct
  antidote to P2: implicit decisions get made once, explicitly, upstream.
- **Second: everything unblocked, in one batch.** Anthropic's up-to-90% wall-time reduction.
- **Cheap deterministic gates between phases, not just at the end.** A container-duration
  check *at publish time* caught what VMAF-at-the-end structurally couldn't (transcode
  incident, §10). Gates belong at phase boundaries where a wrong artifact would fan out into
  N downstream slices.
- **Evaluate end-state, not path.** Identical goals produce different valid trajectories;
  judge the final state with checkpoints, never step-matching. Acceptance commands are
  end-state checks — don't write tests that pin a subagent's method.

**Zero-code variant.** For design/spec deliverables the artifact IS the contract: wave 1 is
replaced by parent-inline authoring (the reasoning is the deliverable, so it fails the
delegation gate — correctly), followed by a plan-critic pass and a test-planner validation
plan. Every recon-sourced fact a spec cites MUST carry a source path the parent or
plan-critic can re-check before any migration planning proceeds — a spec built on
falsified recon ships silently where code would have failed a build.

## 7. Context ownership

| Thing | Owner | Rule |
|---|---|---|
| Each file/artifact | Exactly one writer at a time | Overlapping parallel writes = corruption `git diff` won't surface (P2) |
| The contract | Orchestrator | Slices **escalate, never mutate**; the response is a new wave with an amended contract |
| Integration | Exactly one (parent, or one designated slice) | "Shared edits need one integration owner" |
| Acceptance | The delegator | Subagents report *evidence and status*; the parent *decides*. The synthesis bridge — parent filtering findings against its full context — is where quality is won or lost (Cognition) |
| User intent | Orchestrator only | Subagents structurally can't arbitrate intent |
| Cross-slice discoveries | Orchestrator, via waves | A child surfacing something that should change siblings' work returns blocked/finding → parent broadcasts next wave. Never build sibling-to-sibling negotiation — that's the swarm shape that doesn't work |
| Shared external mutable state (budgets, DBs, services, devices) | The delegator runs the one-off mutation after reviewing its dry-run output | Subagents write the script and snapshot first, never `--apply`; the mutation's gate is a read-only external-truth comparison, not a re-run of the mutation |

**Yield-gated roles** (this repo's agent contract): generators (coder) yield `WRITTEN`,
planners (test-planner) yield `PLANNED`, critics (plan-critic, reviewer) yield findings —
never decisions executed. Any of them may instead yield `BLOCKED` with the question —
escalation is as valid a yield as success. The parent's gate runs against *current* context
requirements, which is exactly the context a subagent doesn't have.

## 8. Self-caching without breaking deterministic flow

**Invariant:** a cache preserves deterministic flow iff a hit is semantically
indistinguishable from recomputation. Cache-as-memoization of pure steps, never
cache-as-state.

1. **Key completeness** — the key hashes *every* input the step reads: content bytes,
   parameters, tool versions, model ID + prompt hash, skill version. The transcode resume
   state masked a truncated encode — the key omitted "output covers source duration"; a
   false hit shipped a defect. The duration gate is key-completeness enforcement.
2. **Keys encode graph position, never execution order** ([AI21](https://www.ai21.com/blog/caching-in-agentic-llm-pipelines),
   2026-05-13) — step name + branch index *scoped to the parent* + recursive upstream keys:
   `fix_0(val_0(gen_0))`. Finish-order counters are poison under parallel fan-out.
3. **Side-effect honesty** — every cacheable unit declares a class: `pure` (content hash,
   eternal: ffprobe metadata, parsed ASTs, VMAF per (source, encoder, CRF, window)),
   `volatile` (inputs + time bucket, TTL recorded: web results, model judgments), `never`
   (side effects — "a cache that replays a payment is a bug, not a saving"). **The skill's
   procedure steps are `never`-class; only expensive leaves are `pure`/`volatile`. The flow
   graph is never served from cache — only leaf values are.** Steps always run; their
   compute is memoized internally.
4. **Concurrency-safe writes** — parallel slices will hit the same cache: tmp-file + atomic
   rename, idempotent values (racing writers converge).
5. **Location and provenance** — never inside the skill directory (symlinked across four
   tools and machines; would diverge silently or leak into git). Machine-local
   `~/.cache/agent-skills/<skill>/<key>`, with platform/toolchain in the key when outputs
   are machine-dependent (GTX-1060 NVENC quirks are the poster case). Every entry carries a
   provenance sidecar `{created, tool versions, skill version}`.

**Acceptance test:** `rm -rf` the cache and rerun — only cost may change, never results. If
deletion changes behavior, it was state, not memoization.

**Prompt/KV layer:** provider caches are prefix-only (first changed token invalidates the
tail), 5-minute default TTL (1-hour at 2× base input price, Anthropic), unreliable across
days ([Bokove, 1500-turn study](https://medium.com/google-cloud/what-caching-does-for-an-llm-agent-f254686e0b14),
2026-10-28: "treat it like the weather"). The one habit that outperforms every clever
scheme: **stable bytes at the top, volatile content at the end** — byte-stable agent
definitions, sibling packets with the shared contract block first and slice part last,
one-batch waves that fit TTL windows.

Synthesis: **deterministic flow + self-caching = the procedure is a pure function whose
expensive leaves are memoized; the graph is never read from the cache.**

## 9. Roster decisions — why these agents and no more

Sanctioned archetypes (Cognition 2026): clean-context reviewer, smart friend,
map-reduce-and-manage. Scouts are the only unconditional fan-out. The roster:

- **coder** (patched) — the single writer role. Yields `WRITTEN` + proposed gate; never
  self-verifies. "Parent runs the gate" is the acceptance-ownership row of §7 made
  contractual.
- **test-planner** (new) — yields a test/verification plan for a change (`PLANNED`), never
  executes. Separating planning from execution lets the parent check the plan against
  current context requirements before anything runs — the plan itself is a phase-boundary
  artifact.
- **plan-critic** (new) — clean-context adversarial review of a plan, decomposition, or spec
  against §3/§4; yields findings, never edits. Devin-Review-style: fresh attention is the
  mechanism.
- **scout / reviewer / security-reviewer** — already in the omp inventory; RULEBOOK §6.5
  forbids duplicating them.

Zero-code disposition: spec/contract authorship stays with the parent even when bulky; bulk
prose is handled by a single designated writer slice under a frozen schema, never by fanning
prose authorship across slices.

Deliberately rejected:

- **A general planner/decomposer** — top-level decomposition is non-delegable (§3); a
  planner agent drifts toward deciding the WBS and fragments implicit decisions.
- **A gate-runner/verifier agent** — acceptance belongs to the delegator (§7); delegating
  it re-creates self-grading one level up.
- **An integrator agent** — integration is one-owner-by-default-parent; a named coder slice
  can be designated per task packet when the merge is genuinely bulky.

The orchestration *procedure* (gate test, packet template, wave rules) is a candidate skill
— but per RULEBOOK §7.1 it earns a catalog slot only if it fires in practice, and the
mandatory parts live in `RULES.md`, not in a triggerable skill.

## 10. Sources

- Cognition — Don't Build Multi-Agents (2025-06-12): <https://cognition.com/blog/dont-build-multi-agents>
- Anthropic — How we built our multi-agent research system (2025-06-13): <https://www.anthropic.com/engineering/multi-agent-research-system>
- Anthropic — Building effective agents (2024-12-19): <https://www.anthropic.com/engineering/building-effective-agents>
- Cognition — Multi-Agents: What's Actually Working (2026-04-22): <https://cognition.com/blog/multi-agents-working>
- Chroma — Context rot: <https://www.trychroma.com/research/context-rot>
- AI21 — Reproducing Variance: Caching in Agentic LLM Pipelines (2026-05-13): <https://www.ai21.com/blog/caching-in-agentic-llm-pipelines>
- E. Bokove — What caching does for an LLM agent? (2026-10-28): <https://medium.com/google-cloud/what-caching-does-for-an-llm-agent-f254686e0b14>
- Anthropic platform docs — prompt caching: <https://platform.claude.com/docs/en/build-with-claude/prompt-caching>
- HumanLayer — 12-factor agents: <https://www.humanlayer.dev/blog/12-factor-agents>
- Empirical anchors (this user's sessions): transcode truncation incident (window-VMAF
  self-verification shipped an 833 s cut of a 1372 s episode; container-duration gate at
  publish is the fix); GTX-1060 NVENC cache-invalidation across machines; skill-routing
  decay (ground-truth.md §2.3).
