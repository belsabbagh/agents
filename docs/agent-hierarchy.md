# Agent hierarchy — sourced evidence base (dated 2026-11-14)

What vendors and practitioners say about multi-agent hierarchy: which shapes exist, how deep
to go, and what everyone agrees on. Companion to `docs/delegation.md` (gate criteria, WBS,
packets, ownership, caching), which already quotes the Cognition/Anthropic consensus arc
verbatim in its §1 — this doc covers shape selection and depth, and does not repeat those
quotes. Derived rules live in `RULEBOOK.md` §10; the sticky minimum in `RULES.md`.

## 1. The consensus: shallow and orchestrator-centric

No primary source recommends deep agent org-charts. Every vendor doc surveyed opens by
telling you to start smaller:

- Anthropic: "start with the simplest pattern that could work, watch where it struggles,
  and evolve from there" ([Claude, 2026-04-10](https://claude.com/resources/articles/multi-agent-coordination-patterns)).
- OpenAI: "Start with one agent whenever you can. Add specialists only when they materially
  improve capability isolation, policy isolation, prompt clarity, or trace legibility"
  ([Agents SDK docs](https://developers.openai.com/api/docs/guides/agents/orchestration)).
- Microsoft: "use the lowest level of complexity that reliably meets your requirements"
  ([Azure Architecture Center](https://learn.microsoft.com/en-us/azure/architecture/ai-ml/guide/ai-agent-design-patterns)).
- AWS: "Start with a single agent. Move to multi-agent only when you need separation of
  concerns, parallel execution, or specialized domain expertise"
  ([AWS Builder Center, 2026-07-13](https://builder.aws.com/content/3AtvWf5Z0DfZLINb0E4iVFHWzeG/building-multi-agent-applications-orchestration-patterns)).

Azure's complexity ladder, used as the selection test:

| Level | When | Cost |
|---|---|---|
| Direct model call | One pass solves it | Cheapest |
| Single agent + tools | Varied queries in one domain | Often the enterprise default |
| Multi-agent orchestration | Cross-domain work, distinct security boundaries, parallel specialization | Adds coordination overhead, latency, failure modes |

## 2. The shapes, under their several names

| Shape | Names in the wild | Right when | Watch out for |
|---|---|---|---|
| Orchestrator → specialists | orchestrator-subagent (Anthropic), supervisor (LangChain), hierarchical (AWS), manager / agents-as-tools (OpenAI), connected agents (Copilot Studio) | Clear decomposition, bounded subtasks — the default start | Orchestrator becomes an information bottleneck; sequential unless parallelized |
| Domain-grouped hierarchy | hierarchical orchestration (Red Hat) | Routing surface outgrows one coordinator | Extra LLM hops = latency; 3–5× tokens (AWS) |
| Generator-verifier | generator-verifier (Anthropic), maker-checker (Azure), evaluator-optimizer | Quality-critical output with explicit criteria | No criteria → the verifier rubber-stamps; set an iteration cap |
| Handoff | handoff (OpenAI, Azure), routing | The right specialist emerges mid-task | Infinite loops; unpredictable paths |
| Magentic (task-ledger manager) | magentic orchestration (Microsoft, from Magentic-One) | Open-ended problems with no predetermined plan | Slow to converge; most variable cost |
| Peer swarm / broadcast | broadcast (AWS), agent teams (Anthropic) | **Read-only** diverse perspectives (security + perf + style review) | Fine for reads; Cognition calls unstructured swarms a distraction for writes |
| Sequential / parallel pipelines | pipeline, fan-out/fan-in | Fixed stage order / independent subtasks | Aggregator must not treat partial fan-in as success |

OpenAI's decision axis is ownership, not topology: **handoffs** transfer control of the
reply to the specialist; **agents-as-tools** keep the manager in control and call specialists
as bounded capabilities. Pick by "who owns the final user-facing answer at each branch."

## 3. Depth: the practical ceiling

- **Red Hat** (2026-10-21): a flat multi-agent system hit a wall **before any context window
  did** — "attention dilution": as agent count grows, the single orchestrator's routing
  accuracy degrades (delegates too broadly, picks the wrong specialist, duplicates work).
  Fix: domain-level teams each with their own orchestrator; the top level chooses only
  between domains. Conclusion: **"structure scales, agent count doesn't."** Trade-off:
  extra LLM hops, so latency for reasoning fidelity; a flat merger stays cheaper for
  low-stakes aggregation.
  <https://developers.redhat.com/articles/2026/10/21/scaling-multi-agent-systems-hierarchical-orchestration>
- **Azure**: caps group-chat / debate orchestration at "three or fewer agents"; conversation
  loops are the stated failure mode.
- **AWS**: hierarchical costs 3–5× tokens and the orchestrator is a single point of failure;
  dynamic worker pools carry the highest failure risk (merge conflicts, decomposition
  errors) and should be reserved for genuinely runtime-determined team size.
- **Anthropic**: the orchestrator is an information bottleneck — when a subagent discovers
  something relevant to a sibling, the detail must travel back through the orchestrator, and
  "after several such handoffs, critical details are often lost or summarized away."

Practical ceiling: **one coordinator + bounded specialists**; a third level only for domain
grouping; never deeper.

## 4. Rules every source agrees on

1. **One responder to the user.** Microsoft: "there must be exactly one final response per
   user question"; subagents are "researchers, not responders" and must be told so
   ([Copilot Studio guidance, 2026-11-04](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/multi-agent-patterns)).
2. **Writes stay single-threaded** for code (Cognition 2026 — see `docs/delegation.md` §1.0
   and §7). Extra agents contribute intelligence, not actions.
3. **Verify from a clean context.** Devin Review, sharing no context with the coder, catches
   ~2 bugs/PR, 58% severe — the reviewer is better *because* it skipped the coder's context
   (Cognition 2026). The single best-evidenced hierarchy pattern in production.
4. **Decompose by context, not by job title.** Anthropic's "context-centric decomposition";
   AWS's artifact-based slices. Both reject "search X, edit Y, test Z" activity splits.
5. **Bound everything.** `max_handoffs`, iteration caps, termination conditions. AWS lists
   unbounded handoff loops and "orchestrator context-window bleed" among the top pitfalls.
6. **Non-overlapping surfaces.** Two subagents on one knowledge source means one adds
   nothing (Microsoft); tool-selection accuracy collapses past ~30 tools on one agent (AWS).
7. **Determinism where the workflow is known.** AWS and Azure: use developer-defined
   conditions (graph-based) for predictable paths; reserve LLM routing for genuine ambiguity.
8. **Separate planning from execution.** AWS's ReWOO-style "plan, execute, synthesize" beats
   monolithic ReAct loops; Azure's maker-checker requires acceptance criteria up front.

## 5. Where the advice differs

- **Evolution vs. planning.** Anthropic says evolve from orchestrator-subagent only when it
  demonstrably struggles; Red Hat says design for the domain tier once the routing surface
  crosses a threshold. Both reject adding agents for sophistication.
- **Swarm legitimacy.** AWS documents broadcast/swarm as a real pattern (code review);
  Cognition calls unstructured swarms "mostly a distraction." Reconciles if scoped to
  writes: read-only peer evaluation is fine, peer writers are not.
- **Routing mechanism.** Hobbyist writing often defaults to LLM-based routing everywhere;
  the architects (AWS, Azure) push deterministic routing wherever conditions are
  expressible, and flag LLM routers as a silent-failure surface.

## 6. Production pitfalls worth naming

AWS's list, condensed: cascading hallucination across handoffs (verify at every boundary);
token-cost runaway from passing full history (pass the minimum); unbounded handoff loops
(cap and escalate); orchestrator context-window bleed (subagents return structured
summaries, not traces); retries that assume determinism (idempotency keys); tool-selection
drift past ~30 tools (progressive disclosure); silent partial failure in parallel fan-in
(require explicit branch status, fail closed); authority ambiguity in broadcast
(one write-authority per memory region).

## 7. Against this repo's roster

The roster in `agents/` is, in vendor vocabulary, an **orchestrator-subagent +
generator-verifier hybrid with single-writer discipline** — the shape all four vendor docs
converge on as the default:

| Repo piece | Consensus equivalent | Status |
|---|---|---|
| Parent owns the gate | "One responder"; acceptance | The agreed rule |
| `coder` yields `WRITTEN`, never self-verifies | Self-grading is the documented failure mode | The agreed rule |
| `test-planner` plans, never executes | "Separate planning from execution" | The agreed rule |
| `plan-critic` | Clean-context reviewer — best-evidenced pattern | The agreed rule |
| 3-role minimalism, no duplicated scout | Red Hat attention dilution; Microsoft's "don't split without a boundary" | Now externally justified |
| No domain tier | Only needed when the routing surface grows | Correctly absent at 3 agents |

Two habits from the consensus not yet adopted:

- **Domain-mismatch test** (Microsoft #8): ask an out-of-domain query and verify the
  orchestrator declines gracefully rather than routing badly — cheap routing eval for
  skills and agents alike.
- **Explicit handoff cap** (AWS/Azure): wave discipline already bounds work structurally;
  writing the number down makes it checkable.

## 8. Sources

- Anthropic — Multi-agent coordination patterns (2026-04-10): <https://claude.com/resources/articles/multi-agent-coordination-patterns>
- Anthropic — Building effective agents (2024-12-19): <https://www.anthropic.com/engineering/building-effective-agents>
- Cognition — Multi-Agents: What's Actually Working (2026-04-22): <https://cognition.ai/blog/multi-agents-working>
- Red Hat — Scaling multi-agent systems with hierarchical orchestration (2026-10-21): <https://developers.redhat.com/articles/2026/10/21/scaling-multi-agent-systems-hierarchical-orchestration>
- Azure Architecture Center — AI agent orchestration patterns (updated 2026-09-21): <https://learn.microsoft.com/en-us/azure/architecture/ai-ml/guide/ai-agent-design-patterns>
- Microsoft Copilot Studio — Multi-agent orchestration patterns and best practices (2026-11-04): <https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/multi-agent-patterns>
- AWS Builder Center — Building multi-agent applications: orchestration patterns (2026-07-13): <https://builder.aws.com/content/3AtvWf5Z0DfZLINb0E4iVFHWzeG/building-multi-agent-applications-orchestration-patterns>
- OpenAI Agents SDK — Orchestration and handoffs: <https://developers.openai.com/api/docs/guides/agents/orchestration>
