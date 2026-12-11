# Priority packing

This note asks whether there is a standard algorithm for packing work when tickets have both a **priority** and **dependencies**, onto a team with limited capacity. It names the family Auto-plan already belongs to, says what a priority rule may and may not do, and ends with what fits this planner.

Auto-plan now uses the queue in [What fits ganttor](#what-fits-ganttor). Critical path counts work waiting behind a gate.

## The problem class

Auto-plan solves a version of the **resource-constrained project scheduling problem (RCPSP)**. Activities have durations. An activity may not start before its predecessors finish. Each activity uses renewable resources whose capacity is limited at every point in time. The classic objective is the shortest makespan ([Kolisch & Hartmann 1999, "Heuristic Algorithms for Solving the Resource-Constrained Project Scheduling Problem: Classification and Computational Analysis", in Węglarz (ed.), *Project Scheduling*, Kluwer, 147–178, doi:10.1007/978-1-4615-5533-9_7](https://doi.org/10.1007/978-1-4615-5533-9_7); [author PDF](https://www.hsba.de/fileadmin/user_upload/bereiche/_dokumente/6-forschung/profs-publikationen/Hartmann_1999_Heuristic_Algorithms_for_solving_the_resource-constrained_project_scheduling_problem.pdf)). In ganttor the activities are tickets, the predecessors are `deps` (through gates), and the resources are teammates with roles and sprint point capacity. The RCPSP generalises the job shop and is NP-hard, so "heuristic solution procedures are indispensable" for real instances (Kolisch & Hartmann 1999, citing [Błażewicz, Lenstra & Rinnooy Kan 1983, "Scheduling subject to resource constraints: classification and complexity", *Discrete Applied Mathematics* 5(1) 11–24, doi:10.1016/0166-218X(83)90012-4](https://doi.org/10.1016/0166-218X(83)90012-4); [CWI report](https://ir.cwi.nl/pub/9642/9642D.pdf)). The oldest and fastest of those heuristics are **priority-rule methods**, and Auto-plan is one.

Two differences from the textbook model, checked in code:

- **Persons, not pooled units.** The RCPSP has resource types with a capacity per type. Ganttor places each ticket on one named teammate. That is closer to the multi-mode variant below, where each teammate is a "mode".
- **Points per sprint.** The textbook capacity holds "at any point in time" (Kolisch & Hartmann 1999). Ganttor's point cap is per teammate per sprint. It is an extra feasibility check inside `planAssignment()`, not part of the classic model.

## The algorithm family

A priority-rule method has two parts: a **schedule generation scheme (SGS)** and a **priority rule** (Kolisch & Hartmann 1999, §3). Both schemes trace back to Kelley (1963), per the same chapter.

### Serial SGS

The serial scheme is "activity-incrementing". It has one stage per activity. At each stage "one activity is selected and scheduled at the earliest precedence- and resource-feasible completion time". The **eligible set** is every unscheduled activity whose predecessors have all been *scheduled*, not finished. Activities whose predecessors are not yet scheduled are "ineligible" (Kolisch & Hartmann 1999, §2.1). The earliest feasible slot may sit before activities already in the schedule, so the scheme fills gaps. It always yields **active** schedules, and for makespan an optimal schedule is always among them (Kolisch & Hartmann 1999, citing [Kolisch 1996, "Serial and parallel resource-constrained project scheduling methods revisited: Theory and computation", *EJOR* 90(2) 320–333, doi:10.1016/0377-2217(95)00357-6](https://doi.org/10.1016/0377-2217(95)00357-6)).

When the order is fixed in advance as a precedence-feasible list, the same scheme is called the serial SGS for activity lists, which "plays an important role in classical machine scheduling where it is referred to as list scheduling" (Kolisch & Hartmann 1999, §2.1).

### Parallel SGS

The parallel scheme is "time-incrementing". It steps a schedule time `t`. The eligible set holds activities whose predecessors are *complete* by `t` and that fit the capacity left at `t`. It starts as many as fit, then moves `t` to the next finish (Kolisch & Hartmann 1999, §2.2). It yields **non-delay** schedules, a subset of active ones that may miss the optimum. In Kolisch's test set only 59.73% of instances had an optimal schedule in that subset (same section). Kolisch's 1996 abstract concludes "the parallel method cannot be generally considered as superior" (Kolisch 1996, EJOR). Lova, Tormos & Barber found the serial scheme "greatly outperforms" the parallel one for most rules in the multi-mode case ([Lova, Tormos & Barber 2006, "Multi-mode resource constrained project scheduling: scheduling schemes, priority rules and mode selection rules", *Inteligencia Artificial* 10(30) 69–86, doi:10.4114/ia.v10i30.947](https://doi.org/10.4114/ia.v10i30.947); [open PDF](https://www.redalyc.org/pdf/925/92503006.pdf)).

### Graham's list scheduling

Graham's model is a priority list `L` over tasks with a partial order on identical processors. "At any time a processor Pi completes a task, it immediately scans L for the first available ready task to execute", where ready means no unfinished predecessors ([Graham 1969, "Bounds on multiprocessing timing anomalies", *SIAM J. Appl. Math.* 17(2) 416–429, doi:10.1137/0117039](https://doi.org/10.1137/0117039); [author-site PDF](https://fanchung.ucsd.edu/ron/papers/69_02_multiprocessing.pdf)). That is time-driven, so it is the parallel shape on a single resource type, not the serial one.

Graham's main lesson for a planner is the anomalies. He shows that "relaxing ≺, decreasing μ, or increasing n can all cause ω to increase": fewer dependencies, shorter tasks or more processors can each make the finish later. He bounds the factor by which changing the list and the other inputs can raise it (Graham 1969, §2–3). A new queue order can therefore make some plans worse. No rule is better on every instance.

### Choosing the person: multi-mode

In the multi-mode RCPSP an activity can run in several modes, each with its own duration and resource use. Priority-rule heuristics then combine three parts: an SGS, a priority rule, and a **mode selection rule**. In the serial scheme, "an activity is selected from Dn according to the order established by a priority rule and an execution mode is chosen according to a mode selection rule" (Lova et al. 2006, §3). Their rule for the serial scheme is **Earliest Feasible Finish Time (EFFT)**: pick the mode with the earliest feasible finish. Ties go to the longest duration (same section).

So the sources keep two decisions apart: *which activity next* (priority rule) and *how and where it runs* (mode rule).

## What a priority rule does and does not do

Kolisch & Hartmann define it: "A priority rule is a mapping which assigns each activity j in the decision set D_g a value v(j) and an objective stating whether the activity with the minimum or the maximum value is selected. In case of ties, one or several tie breaking rules have to be employed. The easiest ways to resolve ties is to choose the activity with the smallest activity label" (1999, §3.1).

What follows from the two scheme definitions above:

- **It orders the eligible set only.** Ineligible activities are not candidates. A rule cannot pull a ticket ahead of an unscheduled prerequisite.
- **It does not set the time.** The scheme computes the earliest precedence- and resource-feasible slot after the rule has chosen. A rule cannot break capacity or dependency feasibility.
- **Ties are part of the rule.** Tie-breakers are expected, and a smallest-label tie-break is the default (Kolisch & Hartmann 1999, §3.1). Composite rules also exist, such as convex combinations of several rules (same chapter, §3.2.2, citing Ulusoy & Özdamar 1989 and Thomas & Salhi 1997).

The same chapter classifies rules by the information they use: **network**, **time** or **resource** based. It also separates **static** rules, whose value does not change during the pass, from **dynamic** ones, and **local** rules (only the activity's own data) from **global** ones (1999, §3.1). Its standard rules, with Table 3 definitions:

| Rule | Value | Kind |
|------|-------|------|
| LFT, latest finish time | min `LF_j` | critical-path-like |
| LST, latest start time | min `LF_j − p_j` | critical-path-like |
| MSLK, minimum slack | min `LF_j − EF_j` | critical-path-like |
| MTS, most total successors | max number of direct and indirect successors | network count |
| GRPW, greatest rank positional weight | max `p_j` plus successors' durations | network weight |
| SPT, shortest processing time | min `p_j` | local |

`LF_j` comes from backward recursion from an upper bound on the project finish. LFT, LST and MSLK are all derived from the critical-path calculation. MTS and GRPW use the network but not a time bound. "Rank" in GRPW is a network rank, not a business priority. None of these rules reads an externally assigned priority.

Kolisch found that rules built on a lower bound (WCS, ACS, IRSM, LFT, MSLK) significantly beat rules that are not (RSM, MTS, GRPW) on makespan ([Kolisch 1996, "Efficient priority rules for the resource-constrained project scheduling problem", *J. Operations Management* 14(3) 179–192, doi:10.1016/0272-6963(95)00032-1](https://doi.org/10.1016/0272-6963(95)00032-1); [Kiel working paper](https://econstor.eu/bitstream/10419/155422/1/manuskript_350.pdf)).

### Not the same problem: priority inheritance

Priority-inheritance and priority-ceiling protocols solve a run-time locking problem. They stop "uncontrolled priority inversion, a situation in which a higher priority job is blocked by lower priority jobs for an indefinite period of time" when tasks share semaphores or monitors ([Sha, Rajkumar & Lehoczky 1990, "Priority inheritance protocols: an approach to real-time synchronization", *IEEE Trans. Computers* 39(9) 1175–1185, doi:10.1109/12.57058](https://doi.org/10.1109/12.57058)). That is about lending priority to a lock holder while preemptive jobs run. It does not build a plan. Ganttor's edit-time invariant has a similar motive, an urgent ticket should not wait on a less urgent one, but it forbids the case instead of lending priority.

## Static priority versus critical path

No source I read says a static business priority should outrank critical path, or the reverse. The sources treat the rule as an input and rank rules against an objective:

- **For makespan**, the critical-path-like rules win (Kolisch 1996, JOM, above). Those studies have no external priority to test, because makespan does not care which ticket is "highest".
- **For weighted delay**, priority wins more often, but not always. Kurtulus studied multi-project instances where "delays corresponding to different projects carry different penalties". By number of times ranked first, "scheduling the activity with maximum penalty first provides the best results". The best rule changed with where the resource peak sat on the critical path: maximum penalty first when the peak is early, maximum work content when it is mid-project, shortest activity from the shortest project when it is late ([Kurtulus 1985, "Multiproject scheduling: Analysis of scheduling strategies under unequal delay penalties", *J. Operations Management* 5(3) 291–307, doi:10.1016/0272-6963(85)90015-4](https://doi.org/10.1016/0272-6963(85)90015-4); abstract only).

So the order of keys is a product decision about the objective, not a rule the literature fixes. "Priority first, critical path to break ties" says: deliver urgent work first, and among equally urgent work, shorten the plan.

## What fits ganttor

**Auto-plan's queue is a single-pass serial SGS with a static priority rule and a mode selection rule.** That is the Kelley/Kolisch serial scheme, not Graham's time-driven list scheduling and not the parallel scheme. It is an instance of the family, because:

- **Activity-incrementing.** Auto-plan picks one ticket per step from the tickets whose deps are *placed*, not finished. Readiness walks through gates. That is the serial eligible set.
- **Earliest feasible slot.** `planAssignment()` finds the earliest slot that passes dependencies, role, capacity and the sprint horizon, including gaps before tickets already placed. That is the serial "earliest precedence- and resource-feasible" step. The parallel scheme would not fill earlier gaps.
- **A lexicographic priority rule.** Priority first, then critical path, then points (larger first), then id. In Kolisch & Hartmann's terms, the first key is the rule and the rest are tie-breakers, with the id as the "smallest activity label" default. It is static: ganttor computes priority and `criticalPath()` once per run.
- **Critical path is LST.** `criticalPath()` is a ticket's own days plus the longest chain of successors. With fixed durations and one horizon `T`, backward recursion gives `LS_j = T − cp_j`, so "largest critical path first" orders tickets exactly as LST does. This is my derivation from the definitions, not a quoted result.
- **Gain is the mode rule.** Each teammate is a mode. Plain earliest finish is EFFT (Lova et al. 2006). Gain is EFFT with stickiness: it keeps a same-epic teammate unless another finishes at least `switchGainDays` earlier. As in the sources, it chooses where the ticket runs, never which ticket is next.
- **Existing work is the starting partial schedule.** An SGS builds "by stepwise extension of a partial schedule" (Kolisch & Hartmann 1999, §2). Ganttor's existing assignments are that partial schedule. They are never moved.

The old epic batch was a dynamic rule, because its value depended on which epic the previous pick belonged to. The queue no longer uses it. Some plans come out different, and per Graham, not always shorter.

Two observations from the code that bear on the rule:

- **The invariant keeps priority and dependencies aligned.** A ticket is never more urgent than a ticket it waits on, and critical path strictly drops along a direct ticket-to-ticket dependency when durations are positive. Sorting by priority and then critical path puts no ticket before its prerequisites when durations are positive, including through a gate. The eligibility check guards correctness either way. This is a derivation, not a source claim.
- **Critical path sees through gates.** A gate adds no days. A ticket that feeds one takes the tail of the tickets waiting behind it.

What this is not:

- **No rescheduling of placed work.** Placed tickets stay where they are.
- **No optimizer.** One pass, one rule. No multi-pass, sampling, forward–backward passes, metaheuristics or exact solver (all described in Kolisch & Hartmann 1999, §1 and §3.2.2–§5).
- **No parallel scheme.** Auto-plan does not step a clock and does not limit itself to non-delay schedules.
- **No priority inheritance.** The invariant already rules out the inversion case at edit time.

## Sources not verified

- Kelley (1963): credited with both schemes by Kolisch & Hartmann and by Lova et al. Not opened.
- Davis & Patterson (1975), Alvarez-Valdés & Tamarit (1989): origins of LFT, MSLK, MTS, GRPW and SPT, per Kolisch & Hartmann's Table 3. Not opened.
- GRPW successor set: the PDF text of Table 3 does not show clearly whether GRPW sums direct successors or all successors. The table says only "plus successors' durations".
- Kolisch 1996, EJOR: abstract only, paywalled. The active and non-delay results and the 59.73% figure come from Kolisch & Hartmann 1999, which cites it.
- Kolisch 1996, JOM: read as the 1994 Kiel working paper on EconStor, not the journal version.
- Błażewicz et al. (1983): the CWI report proves NP-hardness for resource-constrained parallel-machine cases. The statement "the RCPSP generalises the job shop, hence NP-hard" is Kolisch & Hartmann's.
- Graham (1969): the theorem statements in the PDF text layer are garbled, so this note quotes only the model description and the anomaly sentence, not the numeric bound.
- Kurtulus (1985): abstract only.
- Sha, Rajkumar & Lehoczky (1990): abstract only.

## See also

- [Gain](gain-and-skew.md): the person choice, here called the mode rule.
- [Schedule realism](schedule-realism.md): what a deterministic packer leaves out.
- [CONTEXT.md](../CONTEXT.md): **Priority**, **Gate**, **Auto-plan**.
