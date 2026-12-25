# Planning algorithms

This note asks which algorithm families could plan a small software team's work, other than one pass of a priority rule. It starts from the problem, not from today's code: 3 to 15 named people with skills and calendars, 15 to 300 tickets that belong to features, uncertain effort, and dependencies. The user picks the goal:

- **G1** features sooner
- **G2** more predictable dates
- **G3** more value with the same team
- **G4** fewer hand-offs and context switches
- **G5** urgent work first

It is research, not a spec. **Fact** means read in an opened source. **Measured** means my own throwaway test on made-up data. **Inference** means my reading. Sources were opened on 25 December 2026.

## Short answer

1. **Change the objective first.** Rank *features* by weight divided by the work they need on their busiest skill, and minimize weighted feature completion, not the end of the whole plan. This gave the largest gain in my test, and it is small to build.
2. **Then add a short local search** over the ticket order, with the user's goal as the score. It gives a few percent more, and it is where G4 becomes a real trade-off.
3. **Add simulation of the same order** to turn effort ranges into dates with a probability, plus one visible buffer. It is the only family that serves G2.

Keep an exact solver as a **test bench on a developer machine**, not in the app. Skip Pareto evolution and learned models for now.

## Which assumptions are needed?

All inference, except where a source is linked.

| Assumption | Needed? | Why |
|------------|---------|-----|
| Sprints | No | No model below needs them. A sprint can be a line on the calendar or a reporting date. As a hard wall it adds idle time. |
| Story-point capacity | No | The models use a duration and a person's working days. Points can be one way to *estimate* a duration. A second cap on points counts the same limit twice. |
| One fixed assignee | No | Skills give a set of people who can do a ticket. The planner can choose late, and choose again when things change. One person *at a time* per ticket is a useful simplification. |
| A "gain" style threshold | No | It is a local rule standing in for a goal. A cost per switch in the objective does the same job and can be shown as a trade: "12 fewer switches, features 2 days later". It is still one number to choose. |
| Exact effort | No | A low and a high guess per ticket is enough for simulation, but the result is only as good as the guesses. |
| Feature weight | **Yes**, for G1, G3, G5 | Without it, all features count the same. |

## Comparison

Effort is a category for a plain JavaScript app: small, medium or large.

| Family | Optimizes | Goals | Practical size and runtime | Effort |
|--------|-----------|-------|----------------------------|--------|
| 1. Exact: CP-SAT, CP, MILP | Any stated objective, with a proof or a bound | G1, G3, G4, G5 | Good plans to 300 tasks with pooled resources, 8 cores, 15 min. With skills: proofs at about 20 to 60 tasks | Medium with a solver, large without |
| 2. Metaheuristics, LNS | Any score you can compute | G1, G3, G4, G5 | 300 tickets in seconds (measured) | Medium |
| 3. Pareto search (NSGA-II, PAES) | Several scores at once | Trade-offs among all | Seconds to 5 hours; weak above about 20 tasks in early work | Medium to large |
| 4. Multi-skill and flexible job shop | A *model*, not a solver. Who does what, and when | Makes all goals realistic | Depends on the solver used | Small to medium |
| 5. Stochastic and robust | Expected finish, chance of a date, stability | **G2** | Simulation: 1,000 runs in under 0.1 s (measured). Exact policies: 30 to 60 tasks | Small (simulation), large (optimal policies) |
| 6. Weighted feature completion | Weighted sum of feature finish dates | **G1, G3, G5**, some G4 | Instant as a rule | Small |
| 7. Learning-based | A learned priority rule | Same as the rule | Fast to use, slow to train | Large |

| Family | Explainability | Browser, no server? | Main weakness |
|--------|----------------|---------------------|---------------|
| 1. Exact | Medium: "no better plan exists" is strong, "why this ticket here" is weak | Yes, through WASM. No official OR-Tools package | Megabytes of dependency; slow on one thread; skills make it hard |
| 2. Metaheuristics, LNS | Medium: show before and after, and the moves that helped | Yes, plain JS in a Worker | No proof of quality; results can jump between runs |
| 3. Pareto search | Low to medium: a front is clear, 100 plans are not | Yes | Asks the user to choose among many plans; poor scaling |
| 4. Multi-skill model | High: "only Ana and Bo can do this" | Yes | Needs honest skill data |
| 5. Stochastic | High for "85% by 12 May", low for optimal policies | Yes | Needs effort ranges; wrong ranges give false confidence |
| 6. Weighted completion | **High**: "most value per day of scarce skill goes first" | Yes | Low-weight features finish late; the whole plan can end later |
| 7. Learning-based | Low | Yes for using, no for training | Gains small at this size; needs training data |

## Evidence per family

### 1. Exact methods

- **Pooled resources, large machine.** Fact: on 2,520 project instances of 30 to 300 tasks, OR-Tools CP-SAT was on average 0.93% above the best known plan, with a 3.46% proven gap. That used 8 cores and 900 seconds per instance ([PyJobShop, 2025](https://arxiv.org/pdf/2502.13483), Tables 2 and 3).
- **With skills and calendars it gets hard early.** Fact: a constraint model proved the optimum for 84%, 77% and 63% of three instance groups with 20 to 62 activities, in 50 to 83 seconds on average. The integer programming model gave no answer on the calendar cases with 16 or more people or 51 or more activities ([Nikaeen & Najafi 2022](https://www.ije.ir/article_148338_1179d8acc1ee8be08979746bcf95095d.pdf), Tables 4, 6, 7).
- **A close real case.** Fact: in lab scheduling with qualified staff (5 to 90 projects, 7 to 401 jobs, 2 hours), the MILP solver CPLEX found no feasible plan for most instances. Constraint programming alone fell behind on the large ones ([Geibinger, Mischek & Musliu 2019](https://arxiv.org/pdf/1911.04766), Table 3).
- Inference: with 100 or more tickets and named people, expect a good plan, not a proof, and not within a few seconds on one thread.

Can it run in a browser?

| Solver | Status (fact) |
|--------|---------------|
| HiGHS (MILP) | Yes, from the project's own organization: [highs-js](https://github.com/ERGO-Code/highs-js). Single-threaded. The `.wasm` file is 4.1 MB, 1.4 MB gzipped (v1.16.1, measured) |
| MiniZinc | Yes, official: [minizinc-js](https://github.com/MiniZinc/minizinc-js). Its build script bundles Gecode, CBC, Chuffed and HiGHS. The npm package is 21.9 MB unpacked |
| OR-Tools CP-SAT | No official JavaScript package. A maintainer wrote on 4 December 2026: "we currently have no plans to provide official JavaScript/TypeScript bindings" ([issue 5017](https://github.com/google/or-tools/issues/5017)). The same thread links a manual WebAssembly build job for the C++ code |
| OR-Tools, third party | [or-tools-wasm](https://github.com/Axelwickm/or-tools-wasm), one maintainer. More than one thread needs two special HTTP headers ([setup](https://github.com/Axelwickm/or-tools-wasm/blob/main/docs/setup.md)). Its own benchmark: a staff roster took 3.4 s on one worker and 0.09 s on eight in Chromium ([results](https://github.com/Axelwickm/or-tools-wasm/blob/main/benchmarking/README.md)) |

### 2. Metaheuristics and large neighbourhood search

- **Many rules beat one rule, a little.** Fact: on 120-task instances the latest-finish rule was 12.22% above the best lower bound. The best of 36 rules was 10.60% ([LLM-guided rule design, 2026](https://arxiv.org/pdf/2609.03754), Table 9). My arithmetic: plans about 1.4% shorter.
- **Search beats rules, given enough tries.** Fact: on three sets of large projects (over 1,000 tasks), the best single rule was 1.18%, 3.53% and 2.27% above the best known. A genetic algorithm with 5,000 schedules got 1.16%, 2.78% and 0.81%. With 50,000 it got 0.11%, 1.33% and 0.14% (same paper, Table 16).
- **The last percent is slow.** Fact: a 2025 hybrid genetic algorithm needed 16 s in C++ for 50,000 schedules of 120 tasks, and 150 s for 500,000. The extra time moved the result from 30.27% to 29.37% above the critical-path bound ([Goncharov 2025](https://arxiv.org/pdf/2502.18330), Table 3).
- **Large neighbourhood search is competitive.** Fact: removing and re-inserting part of the plan, with double justification, ranked second on 120-task instances when only 1,000 schedules were allowed ([Muller 2009](https://backend.orbit.dtu.dk/ws/files/4002776/mic09-152-Muller_b.pdf), Table 1). In the lab study above, its best plan matched or beat simulated annealing on every case but one, including the real lab.
- **With skills, a bad search can lose to a rule.** Fact: an ant colony method was compared with a simple heuristic on 36 multi-skill instances ([Myszkowski et al. 2016](https://arxiv.org/pdf/1603.08538), Table 2). My arithmetic from that table: plans were 10.6% shorter on average at 100 tasks, but 1.4% *longer* at 200. Starting from the rule's plan helped (Table 3).
- Inference: always start from the best rule and never return anything worse.

### 3. Pareto search and search-based software engineering

- Fact: Alba & Chicano's genetic algorithm assigned part-time shares of employees to tasks. In the skill benchmark it found valid plans in 84 to 100% of runs at 10 tasks, and in **none** at 30 tasks ([2007](https://riuma.uma.es/xmlui/bitstream/handle/10630/8145/scheduling-ins.pdf?sequence=1), Table 7).
- Fact: a later study went to 512 tasks and 256 employees by repairing overwork. NSGA-II scaled badly: hypervolume 0.24 or less at 512 tasks, against 0.56 to 0.996 for PAES, which is a simple local search with an archive. Runs took from seconds to about 5 hours ([Luna et al. 2013](https://riuma.uma.es/bitstreams/56f08b6f-df7f-4e0c-980b-6a19c1873a67/download), Table 2 and §4.5).
- Fact: these models minimize cost and duration. They split a person across tasks at the same time, which works against G4.
- Inference: use the idea, not the algorithm. Run the search once per goal and show three or four named plans side by side.

### 4. Multi-skill and flexible job shop models

- Fact: in a flexible job shop, each task picks one machine from a set. CP-SAT was 0.68% above the best known on 289 such instances with 12 to 1,477 tasks (8 cores, 900 s, PyJobShop, Table 3).
- Inference: this is the right *shape* for named people: ticket = task, person = machine, skills = the allowed set. Add calendars and features. Multi-skill models where one task needs several people at once are only needed for pairing or joint work.
- Inference: this is a modelling choice that comes with families 2 and 6. It is not a shortlist item of its own.

### 5. Stochastic and robust scheduling

- **A plan with single numbers is too hopeful.** Fact: even with correct average durations, the expected finish was over 3.5% later than the plan on average, and sometimes over 10% ([Stork 2001](https://depositonce.tu-berlin.de/bitstreams/40ff4654-3c65-4d44-b1f1-4db2077ff460/download), §6.5).
- **A fixed priority order is a good policy.** Fact: the same thesis found job-based priority policies, where tickets start in list order as people free up, only about 0.4% worse on average than another standard class. In that class, finishing a job sooner never makes the plan longer. Its instances are small.
- **Optimal policies do not scale.** Fact: an exact method solved all 480 instances with 30 activities, but 301 of 480 with 60, at 1,564 s on average. It also showed that a 25,000-schedule heuristic was 9% and 16% from optimal, under very high variability ([Creemers 2015](https://lirias.kuleuven.be/retrieve/638fdae1-d691-4084-af1d-9addad7b8c6e), Tables 3 and 5).
- **Buffers work, at a price.** Fact: in one simulation setting, a project buffer of 31% of the critical chain met the date in 95% of cases, but start dates moved a lot ([Van de Vonder et al. 2005](https://lirias.kuleuven.be/retrieve/be66c14b-c13d-4050-a158-e86a48e37e56), §5.1). A review by the same group says critical chain "has much to offer if applied wisely" but has real limits ([Herroelen, Leus & Demeulemeester 2002](https://lirias.kuleuven.be/retrieve/03d92ece-bb7d-43ce-b8ba-2361e6f672f2), p. 48).
- **Replanning beats a frozen plan.** Fact: on instances with maximum time lags, replanning during execution gave better finishes than fixed robust plans, and a flexible partial order did better still ([2024 study](https://arxiv.org/pdf/2409.09107), §5).

### 6. Weighted feature completion

- **The model.** On one machine, sorting by weight / time (Smith's rule, WSPT) is the classic answer. A feature is done when its *last* ticket is done, on whichever skill that is. That is **customer order scheduling**.
- Fact: it is strongly NP-hard for three facilities. The WSPT rule is at most 2 times the optimum for two facilities ([Wang & Cheng, author version](https://ira.lib.polyu.edu.hk/bitstream/10397/647/1/A023r-3.pdf), §1, citing earlier papers).
- **Simple rules can be very close.** Fact: on real maintenance data (10 to 229 jobs, 7 to 34 skills), a greedy weight-per-effort method averaged 0.26% from the best plan branch and bound found in 3 hours. It took about 5 s at worst ([Safaei et al. 2018](https://arxiv.org/pdf/1803.01252), §5). That problem has staff counts per skill, not named people, and no precedence.
- I found no opened study of this objective with named people, skills, precedence *and* features together. The next section is my small substitute.

### 7. Learning-based

- Fact: a graph network trained with reinforcement learning was about 4 to 5% from the best known at 30 to 90 tasks, and 10 to 12% at 120. It clearly beat four rules under uncertainty, but latest finish was not one of them ([Wheatley, 2025](https://arxiv.org/pdf/2511.13214), Tables 1 and 2).
- Fact: rules written by a language model beat the latest-finish rule by about half a point at 120 tasks (11.74% against 12.22%), and lost to trying all 36 old rules (Table 9 of the 2026 paper above).
- Inference: no solid case at 15 to 300 tickets. Trying many rules is simpler and as good.

## Measured: a small test on made-up data

One Node script on an Apple M3 Pro, single thread. Ten random backlogs per size, 3 skills, about 12 tickets per feature, random weights 1 to 10, days off, one person per ticket. Every method used the same placement step, which picks the earliest finish and fills gaps. Values are averages.

| | 60 tickets, 5 people | 150, 8 | 300, 12 |
|---|---|---|---|
| Feature rule against critical-path rule: weighted feature finish | **-41%** | **-48%** | **-46%** |
| Same: end of the whole plan | +11% | +11% | +13% |
| Local search, 3 s, on top of the feature rule | -6.6% | -8.0% | -5.6% |
| Schedules tried in 3 s | 396,000 | 120,000 | 40,000 |
| Switch penalty added: switches between features | -37% | -35% | -23% |
| Same: weighted feature finish | +2% | +5% | +4% |
| 1,000 simulated runs | 10 ms | 32 ms | 91 ms |
| Runs that met the planned end date | 43% | 39% | 33% |

- **The objective matters more than the search.** The critical-path rule (longest remaining chain first) aims at a different goal, so part of the -41 to -48% is expected. Against a fairer rival, "highest feature weight first", the feature rule was still about 18 to 30% better.
- **Placement matters too.** In a first version that never filled gaps, search looked much better (-10% to -22%). Most of that was repair of a weak placement step.
- **Limits.** Made-up data, my own simple annealing, no lower bound, so the distance to optimal is unknown. Effort varied with a spread of about 50% around an unbiased mean. Each simulated run placed tickets knowing that run's durations, so the real chance of meeting the date is somewhat lower. The script is not in the repo.

## Shortlist

1. **Feature-level weighted completion rule** (family 6 on the model of family 4). Serves G1, G3, G5. Small. For G5, urgent work gets a very large weight or goes in a first group. It explains itself in one sentence.
2. **Short local search from the best rule** (family 2). Serves G1 and G3 further, and G4 through a cost per switch. Medium. Use remove-and-reinsert moves on whole features and single tickets, a fixed seed, a time limit, and a Web Worker. Run once per goal to offer a few named plans.
3. **Simulation of the chosen order, with one buffer** (family 5). Serves G2. Small. Show a P50 and a P85 date per feature. Replan when facts change; do not defend an old plan.

Order: 1, then 3, then 2. Items 1 and 3 are smaller, and item 2 gains the least in my test.

## What would change this

- **Toward an exact solver in the app:** on real backlogs, CP-SAT run offline finds plans more than about 10% better than item 2 on the chosen goal. Or an official OR-Tools WASM package appears. Or hard rules multiply (fixed dates, pairing, legal limits).
- **Away from local search:** CP-SAT shows item 1 is already within 2 to 3%. Then skip item 2, except for G4.
- **Toward richer stochastic methods:** recorded start and finish dates show that delays cluster by skill or by person. Independent ranges would then be wrong.
- **Toward Pareto search:** users ask for more than four alternatives. I expect the opposite.
- **Against all of it:** real delay is mostly waiting for review, answers or release. Then no planner order helps much.

The cheapest next evidence is one or two real backlogs with feature weights, run through the rule, the search and offline CP-SAT.

## How this meets the repo

Read only after the shortlist was formed. [Priority packing](priority-packing.md) already covers the single-pass family, and [Scheduling problem fit](scheduling-problem-fit.md) covers phases and data, so neither is repeated here. Three links matter:

- Scheduling problem fit reports that no reordering can end the sample backlog earlier. That is about the end of the *whole plan*. Order can still change when each *feature* ends, which is what item 1 scores.
- It also reports that there is no value field and no actual dates. Item 1 can start from priority as the weight. Item 3 can start from guessed ranges, and should say so on screen until actuals exist.
- Priority packing warns that shorter tickets can lengthen some plans (Graham). Stork's result above says a strict list-order policy avoids that, so the simulation should start tickets in list order.

## Sources not verified

- Kolisch & Hartmann 2006 (*EJOR* 174(1)): the publisher page gave no text and the TUM copy is behind a bot check. Its results are not used.
- Valls, Ballestín & Quintanilla, "Justification and RCPSP: a technique that pays" ([doi](https://doi.org/10.1016/j.ejor.2004.04.008)): paywalled. I have no figure for the gain from justification alone.
- Smith 1956 (WSPT) and Chekuri & Motwani 1999 (WSPT with precedence): both returned 403. The rule is stated from general knowledge.
- Leung, Li & Pinedo 2005 (order scheduling): not opened, known through Wang & Cheng.
- Young, Feydy & Schutt 2017 (constraint programming for multi-skill projects): not opened. Newer exact results may be stronger than the 2022 figures here.
- Ballestín & Leus 2009: known only through Creemers.
- Di Penta, Harman & Antoniol 2011 ([doi](https://doi.org/10.1002/spe.1001)): abstract only. It treats schedule fragmentation as a goal in software staffing, the closest published match to G4.
- Minku et al. 2013 ([doi](https://doi.org/10.1109/tse.2013.52)): abstract only. It says normalizing employees' shares fixes much of the overwork problem in Alba & Chicano's model.
- The or-tools-wasm benchmark is the author's own. I did not run any solver in a browser.

## See also

- [Priority packing](priority-packing.md): the single-pass family.
- [Scheduling problem fit](scheduling-problem-fit.md): which business problem each phase serves.
- [Schedule realism](schedule-realism.md): switch cost, crowding and estimate error.
