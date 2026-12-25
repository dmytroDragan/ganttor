**GANTTOR**

# Scheduling & Work Decomposition Optimization

*Engineering handover and phased implementation plan*

## Purpose

A shared technical plan for evolving Ganttor from a deterministic ticket packer into a work decomposition and scheduling optimizer, while preserving current feasibility rules and human commitments.

## Audience

Product owner, engineering lead, implementers, reviewers and future maintainers.

## Repository baseline

dmytroDragan/ganttor, default branch main. The inspected package.json reports version 0.21.0. This document describes the inspected repository state and proposed work; it does not claim that roadmap items have been implemented.

> **HANDOVER STATUS**  Design and implementation roadmap. Proposed schemas and objective profiles are decisions to confirm during Phase 0, not existing repository behavior.

> **Update (v0.25.0):** Auto-plan now compares Default and three modes on a diagram before anything changes, and has an optional sprint-crossing setting. The direction is in [scheduling-problem-fit.md](scheduling-problem-fit.md) and [planning-approaches.md](planning-approaches.md). This handover is still the longer roadmap; the mode code is in `src/plan-modes.js` and the diagram in `src/plan-diagram.js`.

*Prepared: 13 December 2026*

# Document guide

- 1. Executive summary and decisions

- 2. Verified current state

- 3. Target problem model

- 4. Target architecture and strategy profiles

- 5. Phased implementation plan

- 6. Decomposition model and migration approach

- 7. Algorithm design details

- 8. Benchmark, test and acceptance framework

- 9. Risks, open decisions and non-goals

- 10. Suggested delivery sequence and handover checklist

- Appendix A. Repository references

- Appendix B. Glossary

## How to use this document

Phase 0 should turn this handover into an agreed product/engineering specification. The later phases are deliberately separable: each should produce a useful, testable increment and should not require solver work to begin early.

# 1. Executive summary and decisions

Ganttor already has a meaningful scheduling baseline. Auto-plan is a deterministic serial schedule-generation scheme. It selects a ready ticket, asks the shared placement engine for feasible placements across teammates, then chooses a person using earliest finish and epic continuity controlled by gain. The engine already handles dependencies, gates, role eligibility, point capacity per sprint, blocked days, buffers, epic-switch tax, non-overlap and a bounded multi-sprint horizon.

The next step should not be a wholesale replacement with a mathematical solver. First make the current planner measurable, clarify edge semantics, and introduce explicit work-package/decomposition concepts. Then generate and compare multiple feasible schedules. Add local search and uncertainty modelling only when benchmarks justify them.

> **CORE RECOMMENDATION**  Build a common feasibility engine and plan evaluator. Let decomposition alternatives and scheduling strategies generate candidates; never let a strategy weaken hard constraints or silently rewrite committed work.

## 1.1 Decisions recommended for approval

- Keep the current deterministic planner as the reference/default strategy and always include its output among optimizer candidates.

- Keep existing board assignments immutable during ordinary Auto-plan. Make any reassignment an explicit user-invoked operation with a preview.

- Treat roles as hard eligibility tags using current OR semantics: at least one required role must match. Do not introduce proficiency scores without a separate product decision and data model.

- Preserve the five-level ordinal priority model and priority inheritance. Do not manufacture numeric business-value weights from ordinal labels.

- Treat gain as the current local epic-continuity policy. Do not bring back removed maxSkewPct behavior as a hidden balancing override.

- Treat point capacity and calendar occupancy as separate constraints. Buffer and switch tax consume calendar time but do not consume story points in the current model.

- Distinguish sequential decomposition from parallel decomposition. Existing Split is sequential and must remain so for backward compatibility.

- Introduce logical work-package identity so parts can be scheduled independently but reported and completed as one deliverable.

- Do not auto-invent work boundaries from story points. The system may recommend splits, but a person should approve the decomposition or provide valid candidate decompositions.

- Defer CP-SAT until benchmark evidence shows heuristics cannot produce acceptable schedules within the required runtime.

## 1.2 What success looks like

The planner can explain why a ticket was selected, why a teammate was chosen, why another candidate was rejected, and which constraints were binding. It compares several feasible schedules under an explicit strategy, optionally compares user-approved decomposition variants, and reports schedule quality without hiding trade-offs in one opaque score.

# 2. Verified current state

The following points were checked against the repository default branch. They are baseline facts for this handover, not proposed behavior.

## 2.1 Current Auto-plan

| **Area** | **Verified behavior** | **Source** |
| --- | --- | --- |
| Ticket selection | One pending ready ticket per iteration. Sort by urgency descending, critical path descending, points descending, then ID ascending. | src/auto-plan.js |
| Eligibility | A ticket is ready only when dependency tickets have been placed. Gates are traversed to their member tickets. | src/auto-plan.js |
| Placement | For each teammate, call the placement function. Keep feasible results and compare finish times. | src/auto-plan.js |
| Person selection | Earliest finish wins; ties prefer same epic, then idle, then switch, then lower point load, then team order. Gain can retain the same-epic teammate. | src/auto-plan.js; docs/gain-and-skew.md |
| Existing assignments | Auto-plan copies the assignment map and appends tickets not already assigned. It does not move existing assignments. | src/auto-plan.js; test/auto-plan.test.js |
| Search | One deterministic greedy pass. No multi-start, post-pass swaps, local search, simulation or exact solver. | docs/priority-packing.md |

## 2.2 Feasibility and calendar model

- Each ticket is assigned to one named teammate. A ticket without roles can go to anyone. If roles are present, at least one person role must match one ticket role.

- Dependencies and gates determine the earliest allowed start. A gate has no duration but its dependencies must finish before a successor may start.

- A teammate cannot have overlapping ticket intervals. The packer can fill an earlier free gap, including one before a ticket already placed later in the calendar.

- Point capacity is checked per teammate per sprint. Blocked working days reduce effective point capacity using floor(capacity x available days / sprint days).

- A ticket is not split across sprint boundaries. It must fit the remaining calendar slot and point capacity for the sprint in which it starts.

- The horizon is bounded; sprint-horizon.js currently defines MAX_SPRINTS = 7.

- Task buffer is added after ticket work duration. Epic-switch tax is added before work when the chronological predecessor for that candidate placement is on another epic. Both occupy calendar time, not story points.

## 2.3 Priority model

Priority levels are highest, high, medium, low and lowest. Ticket-level priority overrides epic priority; absent a ticket priority, it inherits the epic level; missing/invalid priority resolves to medium. Raising a ticket raises prerequisites when needed. Lowering a ticket propagates the lower rank downstream. Gates do not stop propagation. The edit-time invariant prevents an urgent ticket from depending on less urgent prerequisite work.

## 2.4 Current Split behavior

GraphEdit.splitTicket() replaces a ticket with two parts. It searches configured story-point size keys for a pair that sums to the original estimate, choosing the most balanced pair (and preferring the larger first part on equal balance). The first part inherits original dependencies. The second depends on the first. Existing successors that depended on the original ticket are redirected to the second part. Epic, title, roles and features are copied to both parts.

This is sequential decomposition. It creates a handoff boundary, not parallel work. The current implementation does not copy an explicit ticket-level priority into the new pieces, and it does not preserve a first-class parent/work-package identity. Tests verify point totals, inherited fields, dependency rewrites and non-mutation of the source list.

> **IMPORTANT DISTINCTION**  Splitting a ticket into smaller sequential tickets can improve assignment flexibility but cannot shorten the dependency chain by itself. Parallel decomposition requires independent parts plus an explicit join before downstream work.

## 2.5 Baseline issues to validate

| **Finding** | **Why it matters** | **Recommended treatment** |
| --- | --- | --- |
| Critical path omits task buffer | Auto-plan ordering uses daysOf(points); actual placement includes per-ticket buffer. A buffer-heavy chain may be under-ranked. | Add buffer-aware critical-path as a candidate rule; retain current rule for comparison. |
| Gain context vs. switch-tax predecessor | lastEpic() looks at latest-ending assignment overall; switch-tax logic looks at the latest assignment ending before the proposed cursor. An earlier gap can make these differ. | Specify semantics and add explicit gap-insertion tests before changing behavior. |
| Split drops explicit priority | ticketSlice() copies epic/title/points/deps/roles/features but not explicit priority. | Fix and test priority inheritance when formalizing Split. |
| No work-package parent identity | Parts have suffixed IDs but no stable group identity for roll-up. | Introduce work-package metadata before parallel split and roll-up reporting. |
| Feature tags are not delivery groups | Tickets may have zero, one or multiple feature tags; tags currently drive filtering and Gantt grouping. | Do not overload features as exclusive completion units. |

# 3. Target problem model

The target problem is a resource-constrained project scheduling problem with assignment alternatives, sprint-bucket point capacity, person calendars, sequence-dependent setup time, fixed commitments and optional work decomposition. Decomposition adds a decision layer: the optimizer may select among declared ways of representing a work package before it schedules the resulting atomic work items.

## 3.1 Entities and terms

| **Entity** | **Meaning** | **Notes** |
| --- | --- | --- |
| Work package | Logical deliverable that may be atomic or decomposed. | Owns identity, title, epic, business priority and completion/reporting semantics. |
| Work item / ticket | Schedulable unit assigned to exactly one teammate. | Has estimate, duration mapping, role requirements and dependencies. |
| Decomposition variant | An approved alternative breakdown of a work package. | Can be atomic, sequential, parallel or a general DAG. |
| Gate / join | Zero-duration synchronization node that waits for multiple prerequisites. | Useful for parallel parts; not itself a person-assigned task. |
| Assignment | Person and start/calendar placement for one work item. | Existing assignments are fixed unless explicit replan is requested. |
| Strategy profile | An ordered set of schedule-quality objectives. | Changes ranking of feasible plans, not feasibility rules. |

## 3.2 Hard constraints

- Exactly one assignee for every scheduled work item.

- The assignee satisfies role eligibility. Current semantics are OR matching across roles.

- All direct and transitive prerequisites finish before dependent work starts. Gates expand into their prerequisite set.

- No overlap between work items assigned to the same person.

- Per-person, per-sprint points do not exceed effective capacity.

- Blocked working days are not consumed as productive work days.

- Task work, buffer and switch tax are represented in calendar occupancy and obey horizon/sprint rules as explicitly specified.

- A work package is complete only when its declared completion condition is met. For an all-parts group, every required part must finish.

- A decomposition is an acyclic dependency graph and preserves original external prerequisites and successor semantics.

- Committed assignments remain unchanged during normal Auto-plan.

- No objective profile may trade away a hard constraint for a better score.

## 3.3 Soft objectives

Objectives should be measured separately and compared lexicographically or through carefully documented strategy profiles. They should not be prematurely compressed into one weighted number.

| **Metric** | **Definition / interpretation** | **Cautions** |
| --- | --- | --- |
| Priority delivery | Completion timing and completion count for each ordinal priority level. | Ordinal levels are not numeric business-value amounts. |
| Critical-path completion | Finish time of the longest precedence chain or selected delivery group. | Should reflect buffer and applicable setup semantics. |
| Sprint throughput | Points or work packages completed by the first sprint boundary. | Points are effort estimates, not business value. |
| Work-package completion | How many logical deliverables are complete, not merely started. | Requires explicit group semantics. |
| Context continuity | Epic/context switches and setup tax across assigned work. | Epic is a coarse proxy for context, not ground truth. |
| Capacity distribution | Normalized utilization among teammates eligible for relevant work. | Do not compare raw points for unequal capacities. |
| Schedule reliability | P50/P85 completion and probability of finishing by target. | Requires duration uncertainty calibration. |
| Change cost | Difference from existing assignments and previous plan. | Manual commitments should be protected, not scored away. |

# 4. Target architecture and strategy profiles

## 4.1 Separation of responsibilities

```text
Backlog + team + calendar + committed plan
                 |
                 v
          Plan Context / Indexes
                 |
       +---------+----------+
       |                    |
       v                    v
Decomposition Candidates   Schedule Candidate Generators
       |                    |
       +---------+----------+
                 v
       Shared Feasibility / Placement
                 |
                 v
        Plan Evaluator / Metrics
                 |
                 v
      Strategy Profile / Comparator
                 |
                 v
         Best Feasible Plan + Explanation
```

Recommended modules (names are suggestions, not existing files):

| **Module** | **Responsibility** | **Must not do** |
| --- | --- | --- |
| plan-context.js | Normalize and index tickets, work packages, gates, roles, calendars, commitments and sprint metadata. | Mutate source backlog or infer user intent. |
| decomposition.js | Validate and enumerate approved decomposition variants; expand packages into schedulable work items and joins. | Invent task boundaries from points alone. |
| sprint-horizon.js | Remain the authoritative placement and feasibility engine. | Contain strategy-specific preferences. |
| plan-candidates.js | Generate schedules from orderings, tie-breakers and approved alternative decompositions. | Bypass feasibility checks. |
| plan-evaluator.js | Calculate metrics and validate complete candidate plans. | Depend on how a candidate was generated. |
| plan-strategies.js | Define lexicographic objective profiles and trade-off explanations. | Change hard constraints. |
| plan-optimizer.js | Run bounded candidate generation and improvement, preserving best feasible candidate. | Silently rewrite committed assignments. |

## 4.2 Recommended strategy profiles

| **Profile** | **Objective ordering** | **Status / prerequisite** |
| --- | --- | --- |
| Priority-first | Feasibility; unplaced highest-to-lowest priority; completion times for urgent work; makespan; continuity; balance. | Existing behavior is baseline. Keep as default. |
| Continuity-first | Feasibility; priority guardrails; minimize switches/setup; then finish time. | Can begin with gain; global continuity search is later. |
| Throughput | Feasibility; maximize value-weighted work complete by sprint 1; then minimize spill and finish time. | Requires explicit value metadata for business-value claims. |
| Feature / package completion | Feasibility; maximize fully completed delivery groups by target; then priority and finish time. | Requires explicit work-package completion semantics. |
| Balanced | Feasibility; preserve priority; minimize excessive normalized utilization dispersion; then finish time. | Secondary objective only; do not restore a hard skew threshold. |
| Conservative | Feasibility under sampled durations; maximize chance of completing selected work; then compare P85/makespan. | Requires uncertainty inputs and Monte Carlo evaluation. |

> **SCORING RULE**  Use lexicographic comparison for the first implementation. Compare missed highest-priority work before low-priority finish dates. Avoid arbitrary weights such as highest=100 and high=50 unless the product explicitly defines those as value units.

# 5. Phased implementation plan

The phases are ordered to reduce rework. Each phase has a bounded outcome, explicit deliverables and a test gate. Estimates are intentionally omitted because effort depends on implementation choices, UI constraints and the size of the backlog fixtures.

## Phase 0 - Product and semantics discovery

Goal: convert this handover into an agreed specification. Resolve ambiguous scheduling semantics before code changes make them harder to unwind.

### Scope

- Confirm what an assignment means operationally: manual commitment, auto-generated suggestion, imported commitment, or some combination. Decide whether assignment provenance must be stored.

- Confirm whether a work package has one priority and whether child work items may override it. Recommended default: inherit package priority unless deliberately overridden; dependency priority invariants must still hold.

- Define atomic, sequential, parallel and general-DAG decomposition, including the completion condition for each work package.

- Define what qualifies as valid parallelism: independent implementation outputs, independent acceptance criteria, or merely different owners. Different assignees do not prove independent work.

- Decide whether child point estimates must sum to the original estimate. Recommended default: preserve effort sum as a reconciliation check, but allow a reviewed estimate delta with a reason because decomposition can reveal hidden work or integration effort.

- Define buffer semantics for decomposed work: per leaf item, once per work package, or an explicit split between work-item buffer and package integration buffer. Do not silently duplicate buffer on every child.

- Define switch-tax semantics for insertion into earlier gaps. Recommended setup predecessor: the chronological predecessor at the proposed insertion point. Decide separately whether gain uses this same predecessor or a wider continuity notion.

- Define how existing assignments behave when graph edits replace a ticket with parts, and when explicit replan is requested.

- Define whether unplaced work is allowed in a candidate and how priority classes are compared. Recommended default: yes, with unplaced work reported by priority; feasibility applies to every placed item.

- Define the user-visible strategy selector and whether different strategies can have different default parameter presets.

- Confirm whether automatic decomposition recommendations are in scope for the first release. Recommendation: not in the first parallel-split release; start with explicit user-authored variants.

### Deliverables

- Decision record covering assignment commitment/provenance, decomposition modes, priority inheritance, buffer scope, estimate reconciliation and optimizer behavior.

- Acceptance scenarios with expected outcomes for sequential and parallel split.

- A small reference backlog containing at least one role-constrained parallel decomposition and one multi-prerequisite join.

### Exit criteria

> **PHASE 0 EXIT**  Product and engineering agree on the semantics above. Unresolved decisions are explicitly marked as deferred; none are silently decided by implementation convenience.

## Phase 1 - Baseline evaluator, validation and semantic tests

Goal: make the current planner measurable and establish a trusted reference before changing scheduling behavior.

### Implementation

**1.** Add a pure plan evaluator that accepts normalized tickets, people, gates, assignments, sprint configuration and optional work-package metadata. It returns metrics without mutating inputs.

**2.** Add a pure feasibility validator independent of candidate generation. Validate assignments for unknown ticket/person, role mismatch, capacity, blocked days, overlap, dependency ordering, horizon and work-package completion semantics where available.

**3.** Capture a baseline run from the current Auto-plan and calculate metrics: planned/skipped tickets by priority, completion per epic, overall makespan, first-sprint throughput, normalized utilization, switches, tax/buffer days and changes relative to the starting assignment map.

**4.** Add a baseline fixture set for dependency chains, gates, role constraints, blocks, capacity, multi-sprint horizon and existing assignments.

**5.** Clarify and test the gap insertion case where lastEpic() and the chronological predecessor used by switch-tax logic differ.

**6.** Add buffer-aware critical-path as an alternate ordering metric. Do not silently replace the existing order; compare both against fixtures.

**7.** Fix sequential Split priority inheritance and add a test proving explicit ticket priority is preserved. Keep legacy behavior for all other valid tickets.

**8.** Create deterministic plan serialization or a stable summary so candidate runs can be compared byte-for-byte where expected.

### Deliverables

- plan-evaluator module and pure validation entry point.

- Golden benchmark fixtures and a baseline metrics report.

- Tests for gain/tax gap semantics and explicit priority preservation during Split.

- A documented definition for every metric and its units.

### Acceptance criteria

- The evaluator is deterministic and does not mutate input.

- Existing Auto-plan output is unchanged for fixtures that do not exercise intentionally fixed semantics.

- Every produced baseline plan passes the validator.

- The test suite demonstrates that buffer affects calendar finishes and can optionally affect critical-path ordering when that rule is selected.

- The evaluator reports skipped work and reason codes rather than treating an incomplete plan as a fully successful one.

## Phase 2 - Work-package identity and sequential decomposition hardening

Goal: make the existing Split operation structurally sound and preserve the original deliverable as a logical entity.

### Implementation

**1.** Introduce a stable workPackageId (or an equivalent parent/group relation) for each schedulable work item. For an unsplit legacy ticket, default the package ID to the ticket ID or resolve it implicitly without rewriting every file.

**2.** Keep the current Split action sequential. Represent its two children as a decomposition variant or group with mode=sequential and explicit child order.

**3.** Preserve package-level title, epic, priority and reporting identity. Child work items should have distinct descriptions/titles; do not blindly copy one title as the only description of both pieces.

**4.** Copy role and feature tags as the current default, but allow the user to edit child roles independently after the split. Copy explicit priority as inherited priority, not necessarily as a duplicated hard override.

**5.** Rewrite external successors to depend on package completion, not on an arbitrary child ID. For sequential two-part work, package completion is the second part.

**6.** Preserve original external prerequisites on the first child. Keep second-child dependency on first child. Do not duplicate external prerequisites on both sequential children unless the model explicitly calls for it.

**7.** Reconcile estimates: sum child story points to the original by default; store any approved delta and explanation. Check configured size keys before generating a split.

**8.** Define assignment refresh behavior. When a scheduled parent ticket becomes decomposed, return/repack affected assignments predictably and show a preview of the schedule changes.

### Deliverables

- Versioned or backward-compatible work-package metadata.

- Sequential Split remains available and behaves as before from the user perspective, with explicit grouping and priority preservation.

- Migration/normalization layer for legacy tickets.

- UI representation of package parent and child work items, including roll-up of points and completion.

### Acceptance criteria

- Legacy tickets load and save without data loss.

- Split preserves all required metadata, including explicit priority and roles.

- Every original successor remains dependent on completion of the full sequential package.

- The parent work-package row reports combined effort and completion of its final child.

- Changing or splitting a scheduled ticket has a deterministic and undoable assignment refresh result.

## Phase 3 - Explicit parallel decomposition and join semantics

Goal: enable actual parallel execution by representing independent work items and a join that protects downstream dependencies.

### Functional semantics

For a parallel decomposition, each leaf part receives the package external prerequisites. The parts may run concurrently if different people/capacity are available. A zero-duration join gate waits for all required completion parts. Original downstream work depends on that join. A package is complete only when its completion condition is met.

### Implementation

**1.** Add an explicit Parallel Split editor. Allow at least two child work items with separate title, points, roles and optionally child-specific metadata.

**2.** Copy package-level epic, features and inherited priority by default. Allow child-specific roles; preserve an explicit distinction between inherited and overridden values if the editor needs inheritance to remain editable.

**3.** Attach the original package prerequisites to every parallel child unless a more detailed internal dependency graph is provided.

**4.** Create a join gate over all required child work items. Redirect original downstream dependencies to the join or to a package-completion reference that resolves to the join.

**5.** Validate acyclicity across tickets and gates after expansion. Reject a decomposition if a join or child dependency creates a cycle.

**6.** Add package roll-up on dependency graph and Gantt: show parts as schedulable rows and parent as a logical summary span; never count a summary row as extra work or capacity.

**7.** Define buffer at package completion and per child separately. Recommended first release: retain current per-ticket buffer for compatibility, but expose a work-package buffer only as a separate, optional setting after tests quantify the double-buffer effect.

**8.** Ensure hidden feature flags do not remove required dependencies or cause a join to appear complete while a required child is hidden. Existing bridging behavior must remain coherent.

**9.** Update export/save/load and undo/redo to include work-package metadata, child items and join relationships atomically.

### Deliverables

- Parallel Split UX and validated data representation.

- Package-completion gate or equivalent join semantics.

- Roll-up visualization and package-level completion state.

- Migration-safe save/load and export tests.

### Acceptance criteria

- Two independent child items can be scheduled concurrently on eligible teammates.

- A downstream ticket cannot start until every required parallel child is complete.

- A child that cannot be assigned does not allow the package join to pass.

- The total work effort and package-level reporting do not double-count the parent summary.

- Role restrictions may differ between child tasks and are enforced by the same placement gate.

- Undo/redo restores the full decomposition and assignment state, not a partially updated graph.

> **NON-GOAL FOR PHASE 3**  Do not add automatic decomposition recommendations or infer parallel independence from equal-sized point splits. This phase implements explicit, human-authored decomposition.

## Phase 4 - Multi-candidate schedule generation and strategy profiles

Goal: improve schedule quality without changing the source work graph or the feasibility rules.

### Implementation

**1.** Refactor current Auto-plan as a named baseline candidate generator. Preserve its deterministic output and current gain semantics.

**2.** Add alternative deterministic ticket orderings inside priority classes: current critical path; buffer-aware critical path; fewest eligible teammates; and selected duration/points tie-breakers.

**3.** Generate several candidate schedules from the same starting assignments and same work graph. Each candidate uses the shared placement engine and is passed through the independent validator.

**4.** Add strategy profiles as objective comparators, not separate placement implementations. Implement Priority-first first, then Continuity-first and Balanced only when their objective definitions are testable.

**5.** Keep priority lexicographic. Within a priority bucket, compare network importance and resource scarcity; never let a low-priority ticket precede an urgent one simply because it has few eligible people.

**6.** Add a configurable candidate budget (for example maximum candidate count or runtime budget). Preserve a feasible best-so-far result when the budget is reached.

**7.** Add an explanation record per candidate: queue rule, tie-break order, strategy profile, gain setting, metrics and reasons for skipped tickets.

### Candidate ordering ideas

| **Ordering** | **Intended benefit** | **Known limitation** |
| --- | --- | --- |
| Current priority + critical path | Reference behavior; protects urgent work and long dependency tails. | Static critical-path estimate; can miss role bottlenecks. |
| Priority + buffer-aware critical path | Reflect actual buffered calendar chain. | Still ignores person-specific switch-tax sequence effects. |
| Priority + fewest eligible teammates | Schedules constrained work before flexible work within equal priority. | Can conflict with epic continuity; use as a candidate, not an absolute law. |
| Priority + short/large-duration tie-break | Explore different packing effects and gap fill behavior. | No ordering is universally best; compare outcomes. |

### Acceptance criteria

- Baseline candidate is always included and remains available as fallback.

- All candidates pass the same validator.

- Identical inputs and candidate settings produce deterministic results.

- The selected plan is demonstrably no worse than baseline under the chosen lexicographic strategy score.

- Runtime and candidate count are bounded and observable.

- The UI can explain the strategy and summarize why the chosen plan beat the baseline.

## Phase 5 - Joint decomposition and scheduling candidate selection

Goal: allow the optimizer to compare a bounded set of approved decomposition alternatives as well as alternative schedules.

### Implementation

**1.** Allow a work package to carry one or more explicit decomposition variants: atomic, sequential and/or parallel. Keep the current active variant as the default until the user chooses or explicitly enables optimizer selection.

**2.** Enumerate only valid, approved variants. For each variant, expand it into a temporary work graph, validate graph structure and then generate candidate schedules.

**3.** Apply a complexity budget. Do not enumerate the Cartesian product of every package variant without bounds. Start with one work package varied at a time, then add selected combinations if benchmarks justify it.

**4.** Compare variants at package level as well as team level: package completion time, first-sprint completion, total effort, switch count, setup days, buffer, integration work and unplaced parts.

**5.** Include an explicit integration/verification item when decomposition requires one. Do not assume the zero-duration join is the integration task; a gate only synchronizes completion.

**6.** Preserve estimate lineage: original estimate, child estimates, estimate delta, integration estimate and approver/reason.

**7.** Return a recommendation preview that shows the selected decomposition, alternate decomposition, schedule delta and extra coordination/integration work.

### Decomposition recommendation rules

- Offer a split suggestion when a ticket exceeds an eligible teammate per-sprint capacity, has long duration, or is a clear resource bottleneck. These are triggers for review, not proof that splitting is valid.

- Prefer parallel split only when work products can proceed independently and the join criteria are explicit.

- Prefer sequential split when work naturally has handoff stages or distinct owners but remains precedence-dependent.

- Reject a proposal that merely divides points without defining distinct work outcomes or valid dependency semantics.

- Do not count reduction in maximum child size as a win if the dependency chain remains unchanged and coordination overhead increases.

### Acceptance criteria

- Only explicitly declared variants are considered by the optimizer.

- Candidate expansion and schedule generation are deterministic under a fixed search seed and budget.

- Variant comparison reports effort and elapsed time separately.

- The optimizer can choose the atomic variant when splitting does not improve the selected objective.

- Every recommended decomposition has inspectable child tasks, dependencies, roles, estimate reconciliation and integration requirement.

- Applying a recommendation is a user-confirmed graph edit with one undoable transaction.

## Phase 6 - Local search, large-neighborhood search and explicit replan

Goal: improve a good initial schedule by changing a limited part of it, while protecting committed work.

### Neighborhood operations

- Move one generated/unlocked ticket to another eligible teammate.

- Swap assignees between two generated/unlocked tickets when both placements remain feasible.

- Reorder or reassign a contiguous block of tickets within a work package or epic.

- Remove a selected neighborhood of generated assignments and rebuild it using an alternate candidate ordering.

- Try an alternate approved decomposition variant for one work package, then reschedule affected downstream work.

### Implementation

**1.** Add assignment provenance or a user-maintained lock state if explicit replan must distinguish deliberate/manual assignments from generated assignments. Do not guess provenance from current assignment data.

**2.** Define default locked scope. Recommendation: all existing assignments are locked during Auto-plan. Explicit Replan unlocked work operates only on items the user marked movable.

**3.** Build a neighborhood evaluator that applies a move to a copy, recomputes affected assignments and validates the whole candidate before acceptance.

**4.** Use deterministic improvement strategies first: best-improvement or first-improvement with a fixed iteration budget.

**5.** Add Large Neighborhood Search (LNS) only after basic moves are correct: destroy a bounded subset of unlocked assignments, repair with the SGS, evaluate, and keep the result if it improves the strategy score.

**6.** Prevent cycling with plan fingerprints, tabu tenure or a bounded no-improvement counter.

**7.** Keep the best feasible plan throughout search. Cancellation or budget exhaustion returns that plan rather than a partial intermediate state.

### Acceptance criteria

- Ordinary Auto-plan leaves existing assignments byte-identical.

- Explicit replan only changes assignments in the selected unlocked scope.

- Every accepted move passes the shared validator.

- Search is bounded and returns the best feasible candidate found.

- The result preview lists moved tickets, assignment changes, package finish deltas and any newly unplaced work.

- Undo reverts the entire replan as one operation.

## Phase 7 - Schedule uncertainty and reliability simulation

Goal: estimate delivery reliability for an existing schedule before attempting risk-aware optimization.

### Model

Current durations are deterministic: points are mapped through configured sizes to days. A buffer is deterministic calendar protection; it is not a probability model. The first simulation should keep ticket assignees and per-person order fixed, sample durations, and recalculate dependency joins and finish dates. This answers: “Given this plan, how likely is it to finish by the target?”

### Implementation

**1.** Choose a duration uncertainty representation. Options include optimistic/most-likely/pessimistic estimates or a lognormal multiplicative factor around the current duration. Do not select defaults from generic industry percentages without team calibration.

**2.** Keep the deterministic baseline duration as the median or central estimate, and define exactly what the spread parameter means.

**3.** For each simulation run, sample work-item durations, then recompute each person sequence, dependency joins, blocked-day calendar, buffers and sprint spill.

**4.** Keep the current assignment and precedence structure fixed in the first version. Replanning during each sample answers a different question and makes results harder to explain.

**5.** Include correlation only when there is a defensible model. For example, shared external dependencies or common estimation bias may correlate sibling tasks; independent random noise is not always realistic.

**6.** Report P50/P85 completion dates for sprint, epic and work package, probability of crossing target, and distribution of unplaced/incomplete work if relevant.

**7.** Calibrate uncertainty against completed work over time. Track estimate vs actual duration without treating one team observed ratio as universal.

### Optional later extensions

- Model setup-time uncertainty separately from work-duration uncertainty.

- Model integration uncertainty at package joins.

- Model coordination/crowding only as an explicit assumption with calibration; do not assert that more people on one epic always increase delay.

- Add conservative strategy only after the simulation has passed calibration and backtesting.

### Acceptance criteria

- A fixed schedule can be simulated reproducibly with a fixed random seed.

- P50/P85 and deadline probability are computed from the sample distribution, not hand-entered guesses.

- Simulation does not mutate the plan.

- Backtesting on completed work is reported before risk-aware strategy defaults are enabled.

- The UI labels estimates as model-based projections, not guarantees.

## Phase 8 - CP-SAT feasibility spike and solver decision

Goal: determine whether an exact/constraint-programming solver materially improves schedule quality enough to justify operational complexity.

### Spike scope

- Create a solver model only for a bounded fixture set. Include ticket assignment alternatives, precedence, no-overlap, capacity buckets, blocked days and fixed assignments.

- Model optional work intervals for assignment alternatives and explicit join precedence. Evaluate how to encode task buffer and sequence-dependent epic-switch setup.

- Include work-package decomposition choice only after a smaller fixed-graph model works. Optional intervals are a natural representation for alternative presence, but setup sequence and capacity semantics require careful modelling.

- Compare solver results to the baseline and multi-start/LNS heuristic results on identical instances.

- Record feasibility, objective value, time-to-first-feasible, time-to-best, optimality status and runtime/memory across increasing sizes.

- Confirm deployment constraints. package.json currently has no runtime dependencies; decide whether solver execution belongs in Node, a service, a worker or another environment before proposing adoption.

### Decision gate

> **ADOPT ONLY WITH EVIDENCE**  Proceed beyond the spike only if the solver consistently improves outcomes on representative workloads, respects all Ganttor semantics, fits runtime budgets and has an acceptable deployment story. A solver returning a feasible result is not the same as proving the objective optimal.

# 6. Decomposition model and migration approach

## 6.1 Recommended conceptual model

Keep schedulable work items as the objects assigned to people. Introduce a separate logical work-package record that groups one or more work items and owns package-level identity, priority defaults, original estimate, decomposition alternatives and completion semantics. This avoids treating a summary parent as another task that consumes capacity.

| **Layer** | **Owns** | **Does not own** |
| --- | --- | --- |
| Work package | Stable logical ID, title, epic, priority default, business value (optional), original estimate, active decomposition, completion rule. | Assignee or calendar interval. |
| Work item | Stable schedulable ID, package ID, title, points/duration, role requirements, dependencies, inherited/overridden metadata. | Package-level completion state independent of its children. |
| Decomposition variant | Mode, child work items, internal dependency DAG, join/completion node, estimate reconciliation and integration work. | A second copy of the package estimate. |
| Assignment | Person ID, start, duration, buffer, setup time, lock/provenance metadata if adopted. | Backlog description and dependency definition. |

## 6.2 Illustrative versioned data shape

The following is a conceptual target, not a finalized schema. Phase 0 must settle exact property names and migration rules.

```json
{
  "schemaVersion": 2,
  "workPackages": [
    {
      "id": "WP-A",
      "title": "Checkout integration",
      "epic": "CHK",
      "priority": "high",
      "originalPts": 8,
      "activeVariant": "parallel-v1",
      "completion": { "mode": "all-required-parts" },
      "variants": [
        {
          "id": "parallel-v1",
          "mode": "parallel",
          "items": [
            { "id": "A-1", "title": "API contract", "pts": 3,
              "roles": ["backend"], "deps": ["UPSTREAM"] },
            { "id": "A-2", "title": "Frontend integration", "pts": 3,
              "roles": ["frontend"], "deps": ["UPSTREAM"] },
            { "id": "A-3", "title": "Integration verification", "pts": 2,
              "roles": ["qa"], "deps": ["A-1", "A-2"] }
          ],
          "completionItemIds": ["A-3"],
          "estimateDeltaPts": 0,
          "integrationPtsIncluded": true
        }
      ]
    }
  ]
}
```

A less ambitious first migration can retain the existing tickets[] array and add workPackageId plus inherited/override metadata. The key invariant is that package summaries never become extra schedulable work. Avoid duplicating the same information in both package and child records without a clear source-of-truth rule.

## 6.3 Decomposition modes

| **Mode** | **Dependency semantics** | **Scheduling effect** | **Typical use** |
| --- | --- | --- | --- |
| atomic | One work item; original external dependencies stay on it. | No decomposition choice; one assignee/interval. | Work cannot be separated without changing the product outcome. |
| sequential | First child inherits external dependencies; later children depend on the preceding child. Package completes at final child. | Allows handoff and finer assignment but preserves serial critical path. | Distinct stages, ownership handoffs or review steps. |
| parallel | Each independent child inherits external prerequisites; a join waits for all required children. Successors wait for join. | Creates potential concurrency; join finish is latest required child finish. | Independent work streams with explicit integration criteria. |
| dag | Children have an internal directed acyclic dependency graph; completion node waits on terminal required items. | Represents mixed sequential and parallel work. | Real feature decomposition with multiple work streams and integration. |

## 6.4 Estimate and duration semantics

- Story points should remain a measure of effort, not elapsed time. Child points may sum to the original estimate as a reconciliation convention, but they do not prove equal delivery duration.

- Duration is currently mapped from points through sizes in tickets.json. The configured mapping may be nonlinear; splitting one ticket can change the sum of derived days even when child points sum to the original.

- Parallel decomposition reduces elapsed duration only when the child work is genuinely independent, has eligible resources, and integration/join work is represented.

- If integration work is real, model it as a schedulable item with estimate and role requirements. A zero-duration gate only synchronizes; it does not perform integration.

- Allow an approved estimate delta with reason. Forcing children to sum to a poor original estimate creates false precision.

- Keep package original estimate, child effort total and integration estimate visible separately.

## 6.5 Dependency rewrite rules

```text
Sequential split:
  child-1.deps = package.externalDeps
  child-2.deps = [child-1]
  package.completion = child-2
  every original successor dependency on package -> child-2
Parallel split:
  each child.deps includes package.externalDeps
  join.deps = all required child completion items
  package.completion = join
  every original successor dependency on package -> join
General DAG:
  expand children and internal deps
  terminalItems = children not depended on by another child
  completion join waits for terminalItems
  successors depend on package completion, not a guessed child
```

The resolver should support a stable logical package reference even if the concrete completion gate changes between variants. If IDs are used directly in legacy deps, create a normalization layer that resolves package references to the selected variant completion node before scheduling.

## 6.6 Backward compatibility and migration

**1.** Load legacy tickets as implicit atomic work packages without rewriting the source file on load.

**2.** On save, either preserve schema v1 unchanged when no new features were used, or emit a versioned v2 document after the user edits package/decomposition data. Do not mix v1 and v2 semantics ambiguously.

**3.** For existing sequentially split tickets with IDs such as A-1 and A-2, offer a migration heuristic only when the pattern and dependency chain are unambiguous. Mark inferred grouping as migrated metadata and allow correction.

**4.** Never infer parentage solely from a suffixed ID if that creates collisions or accidental groupings. Prefer explicit metadata in new saves.

**5.** Preserve tickets, roles, features, priority, epic metadata, gates, sprint schedule settings and all assignment records during round-trip tests.

**6.** When loading an old sprint-plan.json whose assignment refers to the original ticket ID but the backlog now contains child items, do not silently assign that one assignment to an arbitrary child. Return it for review or apply an explicitly defined migration rule.

**7.** Export the full backlog independently of current feature filters, matching the current Save tickets principle.

# 7. Algorithm design details

## 7.1 Candidate generation

The first optimizer should be a bounded portfolio of deterministic serial SGS runs. Every run starts from the same immutable input snapshot and uses the same feasibility gate. Different runs vary ticket ordering or tie-break rules, not the underlying meaning of capacity or dependencies.

```text
best = baselineAutoPlan(input)
assert validate(best)
for rule in configuredOrderingRules:
    candidate = serialSGS(
        startingAssignments = input.assignments,
        workGraph = input.selectedWorkGraph,
        ticketOrdering = rule,
        placementGate = SprintHorizon
    )
    if validate(candidate):
        best = strategyComparator.choose(best, candidate)
return best + metrics + explanation
```

Potential orderings should be explored only within priority classes at first. This preserves current priority semantics while testing critical-path, buffer-aware critical-path and role-scarcity tie-breaks. The current algorithm remains an explicit candidate, so the optimizer cannot regress simply because the new code was enabled.

## 7.2 Evaluator output

```text
PlanEvaluation = {
  feasible: boolean,
  violations: [{code, ticketId, personId, detail}],
  unplacedByPriority: {highest: n, high: n, medium: n, low: n, lowest: n},
  packageCompletion: [{workPackageId, finish, complete}],
  epicCompletion: [{epicId, finish}],
  makespan: number,
  firstSprintThroughputPts: number,
  switches: number,
  switchTaxDays: number,
  bufferDays: number,
  utilizationByPersonSprint: [...],
  changesFromStartingPlan: [...]
}
```

The evaluator must distinguish three outcomes: feasible and complete; feasible but some work unplaced; infeasible. A candidate with unplaced low-priority tickets may still be the best feasible plan for a limited horizon, but it must never be reported as if it scheduled everything.

## 7.3 Lexicographic strategy comparison

A strategy comparator should return an ordered tuple of normalized metrics. Compare tuple elements in order and stop at the first difference. This is easier to explain and safer than a weighted sum whose coefficients become accidental product policy.

| **Strategy** | **Example comparison tuple** |
| --- | --- |
| Priority-first | (highest unplaced, high unplaced, medium unplaced, low unplaced, lowest unplaced, urgent package finish vector, makespan, switches, utilization dispersion) |
| Continuity-first | (priority guardrail violations, switches, total setup days, urgent package finish vector, makespan, utilization dispersion) |
| Throughput | (priority guardrail violations, value completed by sprint 1 descending, packages completed by sprint 1 descending, spillover, makespan) |
| Package completion | (priority guardrail violations, high-value packages complete by target descending, other packages complete by target descending, finish vector) |
| Balanced | (priority guardrail violations, unplaced-by-priority vector, normalized utilization dispersion, makespan, switches) |
| Conservative | (priority guardrail violations, probability of missing target ascending, P85 completion, expected switches/setup, makespan) |

The exact tuple must be decided in Phase 0. For example, a priority-first profile that lexicographically minimizes unplaced work counts can prefer completing several smaller highest-priority tickets over one high-priority package with a long chain. That may be desirable, but the product owner must choose whether completion count or deadline order matters more.

## 7.4 Local search and LNS

Local search should operate only on generated/unlocked assignments or on a user-selected set of movable work. A move is applied to a copy, the affected schedule is rebuilt and the complete candidate is revalidated. The search keeps the best known feasible result; it never exposes a half-repaired candidate.

- Move: change one ticket assignee and find its earliest feasible slot.

- Swap: exchange assignees or order of two compatible tickets.

- Block move: remove and rebuild a small set of same-package or same-epic tickets.

- LNS destroy/repair: remove a bounded subset of unlocked assignments and rebuild with a different ticket-order rule.

- Variant move: switch one work package to another approved decomposition and regenerate impacted downstream work.

Bound search by iteration count, elapsed runtime and/or candidate count. Use deterministic seeds and plan fingerprints to prevent non-reproducible regressions and repeated cycling. If no improvement is found, return the best initial candidate.

## 7.5 Decomposition-aware optimization

Do not search arbitrary partitions of a point estimate. Search over a small, approved set of meaningful decomposition variants. A variant is a graph, not merely a list of child sizes. It must state what each child delivers, which prerequisites it requires, what can run concurrently and what constitutes integration/completion.

The decomposition search can be staged: first vary one work package at a time; later explore combinations for packages on the same critical path. Apply a budget to the number of graph variants multiplied by schedule candidates. A decomposition that adds work, extra handoffs or integration risk may be worse even if its largest child is smaller.

# 8. Benchmark, test and acceptance framework

## 8.1 Deterministic unit and integration test matrix

| **Fixture / test** | **What it proves** | **Required assertions** |
| --- | --- | --- |
| Priority and precedence | Urgent ticket and prerequisites remain ordered under every strategy. | No dependency starts early; priority policy follows profile; gates are traversed. |
| Role scarcity | Flexible and specialist teammates are allocated without violating role eligibility. | No role violation; scarcity ordering is explored only within permitted priority groups. |
| Two epics / gain | Current continuity policy remains stable and measurable. | Gain threshold behavior, zero gain, same-epic choice and switch count are asserted. |
| Earlier-gap insertion | A ticket inserted before a later existing ticket uses well-defined predecessor/setup semantics. | Gain classification and switch tax are asserted for the chronological predecessor case. |
| Buffers and switch tax | Calendar occupancy and dependent starts include buffer/setup time. | Task buffer and tax do not consume story points unless a future decision explicitly changes this. |
| Blocks and unequal capacity | Effective capacity and calendar availability are respected. | No blocked-day work; per-sprint points stay within effective cap. |
| Gate with multiple members | Join waits for all required branches. | No successor starts before the last required prerequisite finishes. |
| Sequential split | Legacy Split behavior is preserved and grouped. | Point reconciliation; child order; external deps; successors wait for final child; metadata inheritance. |
| Parallel split | Independent parts can run concurrently and downstream waits for join. | Parts have separate roles/assignees; join waits for all children; integration is explicit. |
| DAG decomposition | Mixed sequential and parallel graph is valid. | Acyclic expansion; terminal completion items correctly feed package join. |
| Existing commitments | Ordinary Auto-plan does not move existing work. | Assignment map remains unchanged for existing keys. |
| Replan unlocked subset | Explicit replan changes only selected movable work. | Locked assignments byte-identical; preview lists all changes; undo restores state. |
| Feature filtering and groups | Feature flags do not create false completion or orphan joins. | Dependencies bridge correctly; hidden required work cannot be treated as complete. |
| Round-trip migration | Legacy and versioned data survive save/load. | No loss of priority, roles, features, gates, package IDs, variants, assignments or schedule settings. |

## 8.2 Benchmark workload families

- Small synthetic fixtures (5-15 tickets) with hand-verifiable optimal or near-optimal outcomes for regression tests.

- Medium fixtures (30-100 work items) with multiple roles, epics, gates, blocked calendars and uneven capacities.

- Larger stress fixtures (100-500 work items) for runtime, search budget and memory profiling. These are performance tests, not necessarily realistic backlogs.

- Representative user-owned anonymized or synthetic backlogs that preserve structural properties: dependency depth, role distribution, priority distribution, point sizes and number of epics.

- Decomposition fixtures where sequential and parallel variants have known trade-offs, including cases where splitting is worse because of extra integration/handoffs.

## 8.3 Metrics to record

| **Metric** | **Why record it** | **How to interpret** |
| --- | --- | --- |
| Feasibility violations | Hard quality gate. | Must be zero for any candidate returned as a valid schedule. |
| Unplaced count by priority | Shows what the horizon cannot fit. | Never hide unplaced tickets in aggregate completion rate. |
| P1/P2 or highest/high completion times | Shows urgency performance. | Compare only using explicit priority policy. |
| Makespan and package finish dates | Measures finish time. | Do not mistake shorter makespan for better priority delivery. |
| First-sprint throughput | Measures near-term delivery. | Report points and completed packages separately. |
| Switches/setup days | Measures continuity impact. | Separate number of switches from tax duration. |
| Normalized utilization spread | Measures distribution. | Use effective capacity and eligible-team context. |
| Search runtime / candidates evaluated | Measures operational cost. | Set product-specific budgets and track tail latency. |
| Change count vs. starting plan | Measures disruption. | Ordinary Auto-plan should have zero changes to pre-existing assignments. |
| P50/P85 and deadline probability | Measures delivery reliability. | Only meaningful after uncertainty calibration. |

## 8.4 Acceptance gates for the overall optimizer

- No hard-constraint violations in the returned plan, including after decomposition expansion.

- Baseline candidate is always available and can be returned when no alternative scores better.

- Strategy comparisons are deterministic and have documented objective tuples.

- Every new strategy demonstrates improvement on its intended metric without unacceptable regression on protected priority/commitment constraints.

- Runtime remains within an agreed interactive budget on representative workload sizes; budget exhaustion still returns the best feasible plan found.

- Every proposed decomposition has a human-readable explanation and is applied as one undoable graph edit.

- Legacy data continues to load; save/load migration is covered by round-trip tests.

- No user-facing claim of optimality unless the selected solver has actually proven optimality for that run.

# 9. Risks, open decisions and non-goals

## 9.1 Principal risks

| **Risk** | **Impact** | **Mitigation** |
| --- | --- | --- |
| Decomposition creates false parallelism | A schedule looks faster but represents work that cannot really be performed independently. | Require distinct outcomes, external dependency inheritance and explicit join/integration criteria; human approval. |
| Point estimates become false precision | Child points sum neatly but duration and integration work are misrepresented. | Separate effort from elapsed duration; allow reviewed estimate delta and report mapping effects. |
| Buffers multiply after split | A package with many children consumes a buffer after every item and may become slower after splitting. | Define buffer scope in Phase 0; add explicit package-level buffer semantics and tests. |
| Assignment provenance is unknown | Replan may move manual commitments or treat generated work as locked. | All existing assignments locked by default; add explicit lock/provenance only if product needs selective replan. |
| Strategy objectives conflict | A throughput strategy may sacrifice long-term completion or priority-first delivery. | Use named profiles, lexicographic metrics and a preview of trade-offs. |
| Search space explodes | Decomposition combinations x candidate orderings x local moves grow rapidly. | Bound variants and candidate counts; vary one package at a time initially; keep best feasible candidate. |
| Legacy ID references break | Replacing a parent ticket ID with parts can orphan dependencies or saved assignments. | Use stable work-package references and tested migration/resolution; do not infer IDs casually. |
| Uncertainty model is uncalibrated | P85 or probability numbers appear scientific but do not reflect team delivery history. | Start with fixed-plan experiment; backtest and calibrate before enabling conservative strategy. |

## 9.2 Open decisions for Phase 0

- Is a manually placed ticket always committed, or does the user want a concept of unlocked/generated assignments?

- Does a package complete only when all children complete, or can it have an explicit acceptance subset / optional parts?

- Should children inherit package priority by reference, or should the effective priority be materialized on each child at expansion time?

- Can a child have its own feature tags, and how should feature flags behave when a package contains multiple features?

- Are package-level buffers required, or is per-leaf buffer adequate for the first release?

- Is switch tax charged based on previous chronological task, previous epic, or a more detailed context key?

- What is the accepted unit/value for Throughput: points, packages, explicit business value, or a user-selected measure?

- What runtime budget is acceptable for Auto-plan: interactive sub-second, a few seconds, or a background operation?

- Will uncertainty parameters be specified by users, learned from actuals, or both?

## 9.3 Explicit non-goals

- No automatic rewriting of human-authored task descriptions or dependencies based on story point size alone.

- No implicit reassignment of existing tickets during ordinary Auto-plan.

- No restoration of the removed hard maxSkewPct override under another name.

- No use of feature tags as exclusive work-package identity.

- No assumed linear conversion from points to person-days beyond the configured size mapping.

- No assertion that more people on one epic always increase delay. Parallelism can reduce wait; coordination and integration overhead must be modelled explicitly.

- No adoption of CP-SAT before a benchmarked spike and deployment decision.

- No claim that Monte Carlo probabilities are reliable before calibration against completed work.

# 10. Suggested delivery sequence and handover checklist

## 10.1 Recommended sequencing

| **Order** | **Phase** | **Why this order** |
| --- | --- | --- |
| 1 | Phase 0 - Semantics discovery | Avoid building incompatible interpretations into the data model. |
| 2 | Phase 1 - Evaluator and tests | Creates an objective baseline and exposes correctness issues before optimization. |
| 3 | Phase 2 - Work-package identity and sequential Split | Makes the current decomposition coherent and backward-compatible. |
| 4 | Phase 3 - Parallel decomposition | Adds the new scheduling capability using explicit graph semantics. |
| 5 | Phase 4 - Multi-candidate schedules | Improves assignment/order decisions on a fixed, valid work graph. |
| 6 | Phase 5 - Joint variant selection | Lets the optimizer compare human-approved decompositions and schedules together. |
| 7 | Phase 6 - Local search and explicit replan | Improves global interactions after evaluation and locks are reliable. |
| 8 | Phase 7 - Reliability simulation | Adds probabilistic delivery estimates after deterministic schedule semantics stabilize. |
| 9 | Phase 8 - CP-SAT spike | Evaluates an alternative solver using real benchmark gaps and complete constraints. |

## 10.2 Handover checklist

- [ ] Product owner accepts the decisions in Section 1.1 or records explicit alternatives.

- [ ] Engineering lead assigns an owner for Phase 0 and captures unresolved semantics as decision records.

- [ ] Current default branch baseline and test suite are recorded before implementation starts.

- [ ] Baseline benchmark fixtures are committed before changing scheduler behavior.

- [ ] Every phase has a separate implementation issue/epic with deliverables and exit criteria.

- [ ] Data schema changes include migration, round-trip and undo/redo tests.

- [ ] No optimizer change bypasses SprintHorizon or its successor shared feasibility validator.

- [ ] Candidate plan preview explains both schedule changes and decomposition changes.

- [ ] Performance budgets and target backlog sizes are agreed before multi-start/LNS search is enabled by default.

- [ ] Solver adoption is treated as an evidence-based decision, not an assumed destination.

> **IMPLEMENTATION NORTH STAR**  Ganttor should optimize the representation of work and the schedule together, but only across valid, explicit work decompositions. The current scheduler remains the feasibility authority and reference candidate.

# Appendix A. Repository references

These are the main files inspected when preparing the baseline. Links point to the default branch and may change as the repository evolves.

- [Auto-plan implementation](https://github.com/dmytroDragan/ganttor/blob/main/src/auto-plan.js)

- [Sprint placement and horizon](https://github.com/dmytroDragan/ganttor/blob/main/src/sprint-horizon.js)

- [Graph editing, split and gates](https://github.com/dmytroDragan/ganttor/blob/main/src/graph-edit.js)

- [Priority propagation](https://github.com/dmytroDragan/ganttor/blob/main/src/epic-priority.js)

- [Priority packing design note](https://github.com/dmytroDragan/ganttor/blob/main/docs/priority-packing.md)

- [Gain and removed skew behavior](https://github.com/dmytroDragan/ganttor/blob/main/docs/gain-and-skew.md)

- [Schedule realism research note](https://github.com/dmytroDragan/ganttor/blob/main/docs/schedule-realism.md)

- [Project README and data contract](https://github.com/dmytroDragan/ganttor/blob/main/README.md)

- [Auto-plan tests](https://github.com/dmytroDragan/ganttor/blob/main/test/auto-plan.test.js)

- [Graph edit and split tests](https://github.com/dmytroDragan/ganttor/blob/main/test/graph-edit.test.js)

- [Priority tests](https://github.com/dmytroDragan/ganttor/blob/main/test/epic-priority.test.js)

- [Sample team data](https://github.com/dmytroDragan/ganttor/blob/main/data/team.json)

- [Sample ticket data](https://github.com/dmytroDragan/ganttor/blob/main/data/tickets.json)

- [Package scripts and test command](https://github.com/dmytroDragan/ganttor/blob/main/package.json)

## External solver reference

Google OR-Tools CP-SAT scheduling recipes describe interval variables, optional intervals, NoOverlap, cumulative constraints, precedences and calendar breaks. They are relevant for the Phase 8 feasibility spike, not a recommendation to adopt a solver immediately. [Official scheduling recipes](https://developers.google.com/optimization/scheduling)

# Appendix B. Glossary

| **Term** | **Definition** |
| --- | --- |
| Atomicity | Whether a work item is indivisible for planning, or can be decomposed into smaller work items. |
| Work package | Logical deliverable used for identity, reporting and completion; may expand into several schedulable work items. |
| Work item / ticket | Atomic schedulable unit that receives one assignee and one calendar interval. |
| Sequential decomposition | A decomposition where child items are ordered and later parts wait for earlier parts. |
| Parallel decomposition | A decomposition where independent child items can overlap and a join waits for all required parts. |
| DAG | Directed acyclic graph. A general dependency structure with both sequential and parallel branches. |
| Gate / join | A zero-duration dependency node that waits for multiple prerequisite work items. |
| SGS | Schedule Generation Scheme. An algorithm that builds a schedule by repeatedly selecting and placing eligible activities. |
| Critical path | Longest remaining dependency chain by modeled duration; used as an indicator of downstream schedule impact. |
| Gain | Ganttor setting that allows a same-epic teammate to be retained unless another candidate finishes sufficiently earlier. |
| Switch tax | Calendar time added before a ticket when the selected teammate switches epics under current configuration. |
| Task buffer | Calendar time added after a ticket estimated work duration under current configuration. |
| LNS | Large Neighborhood Search. A heuristic that removes part of a candidate solution and rebuilds it to explore a broader neighborhood. |
| CP-SAT | Constraint Programming with SAT-based solving, used for combinatorial feasibility and optimization problems. |
| P50 / P85 | 50th and 85th percentile completion estimates from a modeled duration distribution. |
