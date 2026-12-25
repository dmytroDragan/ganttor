# Scheduling problem fit

This note asks which business problem each phase of the [optimization handover](ganttor_scheduling_optimization_handover.md) really addresses:

- **A. Delivery speed:** a feature goes from idea to production faster (lead time).
- **B. Predictability:** fewer missed deadlines, less delivery uncertainty.
- **C. Throughput:** more valuable features with the same team.
- **D. Bottlenecks:** see where work gets stuck.

It is research, not a spec. Nothing here is implemented. "H:123" means line 123 of the handover. Code was checked at v0.22.0. **Fact** means read in a source or in code, or measured. **Inference** means my reading.

## Short answer

- **The roadmap mostly improves the plan, not the delivery.** Fact: ganttor stores planned dates only, with no status and no actual dates (see [Data](#what-data-exists-today)). Inference: no phase can show that A, B, C or D improved in reality until actuals are recorded. Phase 7 uses them (H:591), but no phase adds the fields to record them.
- **A** is served in part by Phases 3 and 5, and a little by 4 and 6. They shorten the planned build time, not the wait before or after it.
- **B** is served only by Phase 7, and only with data ganttor does not have.
- **C** is served by no phase as written. The Throughput profile needs a value field, and Phase 4 does not schedule that profile.
- **D** is served by Phase 1 for bottlenecks *in the plan*. No phase finds where real work waits.

## Phase x problem

Direct = the phase's own output addresses the problem. Indirect = it helps another phase do so, or helps as a side effect. The ratings are inference; the quotes are fact.

| Phase | A. Speed | B. Predictability | C. Throughput | D. Bottlenecks |
|-------|----------|-------------------|---------------|----------------|
| 0 Semantics | No | Indirect | Indirect | No |
| 1 Evaluator | Indirect | Indirect | Indirect | **Direct** (plan only) |
| 2 Work packages, sequential split | Indirect | Indirect | Indirect | No |
| 3 Parallel split, join | **Direct** (plan only) | No, may add risk | No | Indirect |
| 4 Candidates, profiles | **Direct** (plan only, small) | No | Indirect | Indirect |
| 5 Joint decomposition | **Direct** (plan only) | No | Indirect | Indirect |
| 6 Local search, replan | **Direct** (plan only, small) | Indirect | Indirect | No |
| 7 Monte Carlo | No | **Direct** (needs actuals) | No | No |
| 8 CP-SAT spike | Indirect | No | Indirect | No |

### Evidence per phase

- **Phase 0.** "convert this handover into an agreed specification" (H:254). It decides the unit for C ("points, packages, explicit business value", H:927) and the source of uncertainty for B ("specified by users, learned from actuals, or both", H:931). It delivers no outcome itself.
- **Phase 1.** "make the current planner measurable" (H:294). For D: "planned/skipped tickets by priority ... normalized utilization" (H:302) and "reports skipped work and reason codes" (H:334). For A and C it only measures: "overall makespan, first-sprint throughput" (H:302).
- **Phase 2.** "preserve the original deliverable as a logical entity" (H:338), with "roll-up of points and completion" (H:366). You cannot measure lead time or count finished features without knowing which tickets make a feature. The split itself "cannot shorten the dependency chain by itself" (H:128), but see [the sample run](#what-the-sample-backlog-shows).
- **Phase 3.** "enable actual parallel execution" (H:382). For D: "Allow child-specific roles" (H:392) lets part of a ticket move off a scarce role. For B: every join waits for its latest input, so joins finish late on average ([merge bias](schedule-realism.md#merge-bias)).
- **Phase 4.** "improve schedule quality without changing the source work graph" (H:436). For D: "fewest eligible teammates" (H:442) works around a scarce role but does not report it. For C: the Throughput profile "Requires explicit value metadata" (H:241), and Phase 4 lists only Priority-first, Continuity-first and Balanced (H:446).
- **Phase 5.** "compare a bounded set of approved decomposition alternatives" (H:479) on "package completion time, first-sprint completion" (H:489). For D: a split is suggested when a ticket "is a clear resource bottleneck" (H:499).
- **Phase 6.** "improve a good initial schedule by changing a limited part of it" (H:525). Replanning helps B only if the plan knows what is already done. Today it does not.
- **Phase 7.** "estimate delivery reliability for an existing schedule" (H:571), with "P50/P85 completion dates" and "probability of crossing target" (H:589). It reports risk. It does not remove it.
- **Phase 8.** "determine whether an exact/constraint-programming solver materially improves schedule quality" (H:617). A decision, not a feature.

Fact: the words "lead time", "customer" and "deploy" (in the release sense) do not appear in the handover. Its speed metric is makespan and package finish (H:872).

## What data exists today

Fact, from reading the code. The complete saved shape of a ticket is `id, epic, title, pts, deps`, plus optional `features, roles, priority` (`src/graph-edit.js:353-362`). A new ticket gets the same fields except priority (`src/graph-edit.js:95-99`).

| Data | Exists? | Where |
|------|---------|-------|
| Planned start and end | Yes | `index.html:849`, in the saved plan |
| Estimate, dependencies, roles, priority | Yes | `data/tickets.json:15`, `:20-37` |
| Capacity and blocked days | Yes | `data/team.json:4-7` |
| Role demand vs capacity | Yes | `src/role-load.js:27-33`, shown at `index.html:99` |
| Skip reason | Partly | `src/auto-plan.js:108-122`, see the caveat below |
| Sprint end | Derived | sprint start and days, `data/tickets.json:4-5` |
| Target date per epic, feature or ticket | **No** | not in the saved shape |
| Ticket status (to do, in progress, blocked, done) | **No** | not in the saved shape |
| Actual start and finish | **No** | durations always come from points, `index.html:781-782` |
| Idea or created date | **No** | `createTicket` stores no date, `src/graph-edit.js:95` |
| Deploy or production date | **No** | not in the saved shape |
| Business value | **No** | only an optional field in the proposed model (H:645) |

Two traps (fact):

- **Hand-added ticket fields are lost.** The loader keeps unknown fields (`index.html:684`), but **Save tickets** writes only the list above. A `status` typed into the JSON disappears on the next save. Epic fields survive, because epics are written whole (`src/graph-edit.js:351`).
- **Skip reasons can mislead.** When nobody can take a ticket, Auto-plan reports the error of the *first teammate in team order* (`src/auto-plan.js:111`, `:122`). On the sample backlog limited to one sprint, PAY-203 (backend) is reported as `Wrong role`, because Maya (frontend) is first. The backend teammates failed for other reasons. For D this points at the wrong bottleneck.

### Missing per problem

| Problem | Needed | Missing today |
|---------|--------|---------------|
| A | created, started, finished and deployed dates per feature | all four, plus a "feature is done" rule |
| B | target dates; actual start and finish; a history of past plans | all; saved plans could serve as snapshots if kept |
| C | value per feature; count of finished features per period | both |
| D | plan side: load and correct skip reasons. Real side: status changes with dates | plan side mostly exists; real side all missing |

Inference: one small addition, a status with a started and a finished date per ticket, unlocks part of all four. It is not in any phase.

## What the sample backlog shows

I ran the current code read-only on `data/tickets.json` and `data/team.json`, 7 sprints, gain 2, no buffer or tax. One backlog of 18 tickets is an illustration, not a benchmark.

| Run | Finish (working day) | Points finished by day 10 |
|-----|----------------------|---------------------------|
| Auto-plan today | 38 | 25 |
| Best of 5,000 random ticket orders | 38 | 25 |
| Sequential split of ORD-306 (8 pts into 5 + 3) | **33** | 25 |
| Parallel split of ORD-306 | 33 | 25 |
| Sequential or parallel split of PAY-202 | 38 | 25 |

- **No reordering can beat 38 here.** The chain PAY-201, PAY-202, PAY-203, PAY-206 ends on day 18 at the earliest. ORD-304 (3 days) cannot cross the sprint end at day 20, so it runs 20 to 23. ORD-306 (8 days) cannot cross day 30, so it runs 30 to 38. Phases 4, 6 and 8 cannot improve this finish; a different split can.
- **The sprint boundary costs more than the order.** The critical path is 29 days. The other 9 are waiting for a sprint to start, from the rule at `src/sprint-horizon.js:159`.
- **Existing Split already helps.** H:128 is right that the chain stays the same length, but smaller tickets fit before a sprint boundary, so the calendar finish can move.
- **Splitting the wrong ticket does nothing.** Knowing *which* ticket to split is a D question, so Phase 1 comes first.

## What the external sources say

### (a) WIP, throughput and lead time

- Little proved `L = λW`: mean number in the system = arrival rate x mean time in the system, for a stationary process ([Little 1961, *Operations Research* 9(3), doi:10.1287/opre.9.3.383](https://doi.org/10.1287/opre.9.3.383); abstract only, read through [Crossref](https://api.crossref.org/works/10.1287/opre.9.3.383)).
- For teams: "for a given process with a given throughput, the more things that you work on at any given time (on average), the longer it is going to take to finish those things". When cycle times are too long, "the first action Scrum Teams should consider is lowering WIP" ([Kanban Guide for Scrum Teams, 2021](https://scrumorg-website-prod.s3.amazonaws.com/drupal/2021-01/01-2021%20Kanban%20Guide.pdf)).
- DORA says WIP limits "help drive improvements in software delivery performance, particularly when they are combined with" visual displays and feedback from monitoring. It asks teams to "record the date that work started on a card and the date work ended" ([DORA, WIP limits](https://dora.dev/capabilities/wip-limits/)).
- There is a floor. Cutting WIP too far lowers output "if variability is not reduced" ([Factory Physics Inc., *Principles for Managers* 4](https://www2.isye.gatech.edu/~jvandeva/Classes/6337/2013/FactoryPhysicsPrinciplesforManagers4.pdf)).

Inference: a planner that changes neither WIP nor throughput does not change average lead time. It changes *which* feature finishes first. Ganttor already gives each person one ticket at a time, but nothing limits how many epics or features are open at once, and no phase proposes such a limit. The law describes long-run averages, so it does not predict one sprint.

### (b) What scheduling heuristics optimize, and what more passes gain

- The standard objective is that "the makespan of the project is minimized" ([Kolisch & Hartmann 1999](https://www.hsba.de/fileadmin/user_upload/bereiche/_dokumente/6-forschung/profs-publikationen/Hartmann_1999_Heuristic_Algorithms_for_solving_the_resource-constrained_project_scheduling_problem.pdf), §1). Makespan is the end of the whole plan. It is not lead time per feature, value or reliability.
- **Single pass to a few rules.** On 240 multi-mode instances of 50 and 100 activities, the average gap to the critical-path lower bound fell from 34.3% (best single pass) to 33.3% (2 passes), 32.6% (4) and 32.0% (8) ([Lova, Tormos & Barber 2006](https://www.redalyc.org/pdf/925/92503006.pdf), Table 8). My arithmetic: 8 passes give a plan about 1.7% shorter. In the same study a better rule and scheme mattered more: 39.2% to 34.3% for a single pass.
- **More sampling, slowly better.** Serial sampling with the LFT rule on 30 activities was 0.83% from optimal after 1,000 schedules and 0.53% after 5,000 (Kolisch & Hartmann 1999, Table 7). On 120 activities it was 4.78% and 4.10% from the best known (Table 9).
- **Search beats sampling.** "the best metaheuristic strategies outperform the best priority rule based sampling approaches" (same, §6.2). That supports Phase 6 over a very large Phase 4, *if* makespan is the goal.

Inference: expect low single-digit percent from Phase 4. The benchmarks have no sprint boundaries or per-sprint points, so the numbers do not transfer directly.

### (c) DORA change lead time

- Definition: "The amount of time it takes for a change to go from committed to version control to deployed in production" ([DORA metrics guide](https://dora.dev/guides/dora-metrics/), updated 5 January 2026).
- Inference: it covers only the last part of A, from commit to deploy. Idea, prioritization, waiting in the backlog, and coding before the commit are outside it. Ganttor plans mostly the part *before* DORA's clock starts. DORA treats the whole "from idea to customer" stream separately ([WIP limits](https://dora.dev/capabilities/wip-limits/)).

### (d) Forecasting needs actuals

- A service level expectation "should be based on historical cycle time". Without history, "a best guess will do until there is enough historical data" ([Kanban Guide, 2025.5](https://kanbanguides.org/the-kanban-guide/2025.5/)).
- Magennis's Monte Carlo method draws "historical weekly throughput samples from the same team". He says throughput includes waiting and interruptions, and that this is "a reason developer estimates are unreliable when forecasting" ([Forecasting using Data workshop manual, 2017](https://github.com/FocusedObjective/FocusedObjective.Resources/blob/master/Presentations/Forecasting%20using%20Data%20Workshop%20Manual%20v3.pdf), p. 11).
- The handover agrees: "No claim that Monte Carlo probabilities are reliable before calibration against completed work" (H:949).

Inference: a simulation *can* run on guessed ranges, but then it shows the effect of the guess. Finished tickets per week is a cheaper first forecast than Phase 7, and needs only finish dates.

## Smallest useful subset

All of this is inference from the sections above.

| Problem | Smallest subset | Still missing |
|---------|-----------------|---------------|
| A | 1 (finish per feature), a thin slice of 2 (which tickets make a feature), 3 | four dates per feature; a limit on open features |
| B | record actuals and target dates, then 7 | all of its data |
| C | add a value field, then 1 and the Throughput profile from 4 | value; count of finished features |
| D | 1, with skip reasons fixed to show every teammate's reason | status history, for real queues |

- **Useful now, with today's data:** Phase 1 (D, plan side), and Phases 3 to 6 for a shorter *planned* finish.
- **Serve none directly:** Phases 0, 2 and 8. Phases 0 and 2 are groundwork. Phase 8 can wait, as the handover says (H:81).
- **Serve none until data exists:** Phase 7 (actuals) and the Throughput profile (value).
- **If I had to pick an order:** Phase 1, then status and actual dates, then Phase 3 with the thin slice of 2. Decide on the rest from what the actuals show. If tickets mostly wait for review or release, no scheduling phase will help.

## Sources not verified

- Kolisch & Hartmann 2006, the update of the 1999 study (*EJOR* 174(1) 23-37): not opened. Newer figures may differ.
- Kolisch 1996, "Serial and parallel ... methods revisited" (*EJOR* 90(2)): not opened. I have no primary figure for single pass versus sampling on the classic single-mode problem. The single-pass figures above are multi-mode.
- Little 1961 and [Little 2011](https://doi.org/10.1287/opre.1110.0940): abstracts only, the publisher returned 403. Little & Graves 2008, the chapter on practical use: not opened.
- DORA's claim about WIP limits is from its guide page. I did not open the underlying study.

## See also

- [Priority packing](priority-packing.md): the algorithm family Auto-plan belongs to.
- [Schedule realism](schedule-realism.md): switch cost, crowding and estimate error.
- [Gain](gain-and-skew.md): how Auto-plan picks the person.
