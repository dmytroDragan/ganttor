# Schedule realism

This note looks at three mechanisms that would make a ganttor schedule more realistic: a **context-switch penalty**, **crowding** (several people on one epic), and **deviation** (estimate error). It keeps them separate, says what the sources measure, and ends with the smallest model that would fit this planner.

It is research, not a spec. Nothing here is implemented.

## What ganttor does today

Checked in code, not assumed:

- **Duration is deterministic.** `days(pts)` in `index.html` looks up `SIZES[pts].d` and falls back to `pts` when the size is missing. The sample sizes are 1→1, 2→2, 3→3, 5→5, 8→8 days. They can be overridden by `sizes` in `data/tickets.json`. Every placement recomputes `days` from `pts`.
- **There is no simulation.** Nothing in `src/` or `index.html` uses randomness, ranges or repeated runs.
- **Auto-plan picks who, not how long.** `src/auto-plan.js` labels each candidate `same`, `idle` or `switch` from `lastEpic()`. That is the epic of the teammate's latest-ending ticket. Gain (`switchGainDays`, default 2) is the only override inside Auto-plan. Switch tax (default 0) adds working days before the estimate when the previous ticket on that person is another epic. See [gain](gain-and-skew.md).
- **Manual drops** go through the same placement gate (`SprintHorizon`) but ignore gain.
- **One person per ticket.** `planAssignment()` in `src/sprint-horizon.js` places a ticket in a free gap of the teammate's busy intervals. Tickets on one person never overlap, so a teammate never interleaves two tickets. The gap can sit before already-placed tickets, so the ticket just before in time is not always the one `lastEpic()` reports.
- **Hard limits.** A ticket longer than a sprint is rejected (`Too long`), as is one that would end past the horizon (`Past sprint`).
- **Capacity is points.** The gate rejects a ticket when `used + pts > effectiveCap`. Blocks lower effective capacity and remove working days.

So "simulation" here means a more realistic model of how long the scheduled work takes, layered on this deterministic packer.

## 1. Context-switch penalty

### What the lab measures

- Monsell's review: on a switch trial, responses are slower "often by a substantial amount (e.g. 200 ms relative to a baseline of 500 ms)". Preparation reduces the cost but leaves a residual cost, "even when 5 s or more is allowed for preparation". A long-term "mixing cost" also remains ([Monsell 2003, *Trends in Cognitive Sciences* 7(3)](https://doi.org/10.1016/S1364-6613(03)00028-7); [open PDF](http://epa.psy.ntu.edu.tw/perception/pdf/Monsell_2003.pdf)).
- Rubinstein, Meyer & Evans: switching-time costs grew with rule complexity and shrank with task cues. Mean costs were 975 ms (Experiment 1, shape classification) and 653 ms and 614 ms (Experiments 2 and 3, arithmetic) ([JEP:HPP 27(4) 763–797, 2001](https://doi.org/10.1037//0096-1523.27.4.763); [APA PDF](https://www.apa.org/pubs/journals/releases/xhp274763.pdf)).

These costs are in **milliseconds**, measured on trial-to-trial switches between simple rules. They show that switching has a cost and that the cost depends on how complex the new task is. They do not, on their own, justify a penalty of days in a sprint.

### What software studies measure

- **Brooks** does not price task switching. In "The Mythical Man-Month", the cost of adding people has two parts: *training*, which "cannot be partitioned" and grows linearly with the number of workers, and *intercommunication* ([Brooks, *Datamation*, Dec 1974, reprinted by Fermat's Library](https://fermatslibrary.com/s/the-mythical-man-month); the same text became Chapter 2 of *The Mythical Man-Month*, Addison-Wesley 1975). Training is the closest Brooks gets to the cost of rebuilding context. It is about a newcomer to a task, not a person moving between tasks.
- **Weinberg's table** is a rule of thumb, not a measurement. In Weinberg's own words: "A rule-of-thumb can help when estimating the effects of splitting tasks. the following table is what I use". The table gives 1 task = 100%, 2 = 40% each, 3 = 20%, 4 = 10%, 5 = 5%, more than 5 = "random". He adds that "if you plan on doing better, your plan will fail" (*Quality Software Management, Vol. 1: Systems Thinking*, Dorset House, 1992, p. 284). **This is a secondary retelling.** I have not opened the book. The quote and page are from [Markus Gärtner's review](https://www.shino.de/2022/10/03/remembering-jerry-quality-software-management-volume-1-systems-thinking/). The popular "loss to context switching: 20/40/60/75%" column is derived from that table by later authors, for example Sutherland's *Scrum*. I found no measurement behind it.
- **Tregubov, Boehm, Rodchenko & Lane** put the heuristic to a test. Developers on two or more projects spent on average 17% of development effort on cross-project interruptions. "The amount of effort spent on interruptions is overestimated by the G. Weinberg's heuristic". The link between number of projects and effort lost was "relatively weak" ([ICSSP 2017, doi:10.1145/3084100.3084116](https://doi.org/10.1145/3084100.3084116)). Caveats from the paper itself: graduate students, self-reported logs, and overhead computed from an assumed constant 0.5 h reimmersion time per interruption, which the authors call a lower bound.
- **Parnin & Rugaber** recorded 10,000 programming sessions from 86 programmers. Only 10% of sessions resumed editing within one minute of an interruption ([*Software Quality Journal* 19(1), 2011, doi:10.1007/s11219-010-9104-9](https://doi.org/10.1007/s11219-010-9104-9)). For a planner, the useful point is the spread: rebuilding context is sometimes quick and sometimes slow. Tregubov et al. cite reimmersion estimates of "20 minutes to 1-2 hours" for knowledge workers. That is minutes to hours, not days.

### Mapping onto ganttor

- **Context switch vs. epic switch.** "Context switch" is the phenomenon. **Epic switch** is ganttor's observable proxy for it: the teammate's latest-ending ticket is on another epic. A switch between two tickets of the same epic can still cost context, and two epics can share context. The proxy is coarse but it is the only one the data supports.
- **Ganttor's switches are sequential.** A teammate finishes one ticket before starting the next. Herroelen & Leus note that "no harm is done … as long as people complete the individual tasks they are involved in before moving to another task". The harm comes from "individuals bouncing back and forth between various tasks" ([Herroelen & Leus 2001, open copy](https://lirias.kuleuven.be/retrieve/250928); [*J. Operations Management* 19(5), doi:10.1016/S0272-6963(01)00054-7](https://doi.org/10.1016/S0272-6963(01)00054-7)). An epic switch in ganttor is therefore the mild case: one reimmersion, not a split of attention. Weinberg's table describes the split.
- **A penalty would add time where gain only steers.** Gain makes Auto-plan avoid switches. It does not make a switch cost anything. A penalty would add setup work days, or a gap, to the ticket placed after an epic switch.

## 2. Crowding and the Theory of Constraints

The user's phrasing was "as more people work on the same feature, more stochastic delay would happen (theory of constraints)". The sources split this into separate claims.

### What Goldratt actually says

I could not open *Critical Chain* (Goldratt, North River Press, 1997). The [publisher's excerpt](https://northriverpress.com/excerpt-from-critical-chain/) is Chapter 11, which covers the bottleneck and the focusing steps ("strengthen the weakest link", "subordinate everything else"). The mechanisms below are taken from Herroelen & Leus's peer-reviewed review of Critical Chain (links above). **They are secondary, not Goldratt's text.**

- **Bad multitasking.** One resource alternating between activities or projects, so "the activity times for an individual project are expanded by the time that is spent on the other projects". Goldratt calls it "the biggest killer of lead time" (quoted by Herroelen & Leus). The mechanism is **one person, many projects**. It is not "many people, one project".
- **Student syndrome and Parkinson's Law.** Padded estimates and task due dates lead people to start late and to let work fill the time. Critical Chain responds with 50%-confidence durations and by removing task due dates. (Parkinson's Law is from C. N. Parkinson, "Parkinson's Law", *The Economist*, 19 Nov 1955. The Economist page returned 403, so I did not open it.)
- **Buffers.** Safety is moved off the tasks into a *project buffer* at the end of the critical chain. *Feeding buffers* go where a non-critical path joins it. A *drum* resource (the constraint) sets the pace in a multi-project setting. Herroelen & Leus also found that the 50% buffer-sizing rule "may lead to a serious overestimation of the required buffer protection".

TOC does not say that more people on one epic always means more delay. Its multitasking claim points at the epic-switch side: one teammate spread across epics.

### What Brooks says about more people

"Adding manpower to a late software project makes it later". If each part must be coordinated with each other part, effort "increases as n(n-1)/2". The training cost grows linearly. Repartitioning loses work already done. And when a task "cannot be partitioned because of sequential constraints, the application of more effort has no effect on the schedule" (Brooks 1974, link above).

This is the claim that matches "more people on one feature". It is a structural argument with worked examples, not a fitted model: n(n-1)/2 counts pairs, not hours.

### What queueing says

Kingman's heavy-traffic result for a single server ([*Proc. Cambridge Philos. Soc.* 57(4) 902–904, 1961, doi:10.1017/S0305004100036094](https://doi.org/10.1017/S0305004100036094); paywalled, no abstract) is used in *Factory Physics* (Hopp & Spearman) as the VUT equation:

```text
CTq ≈ V × U × T = ((ca² + ce²) / 2) × (u / (1 − u)) × te
```

Queue time grows with the variability of arrivals (`ca`) and of work (`ce`). It grows non-linearly with utilization `u`, and "if you try to schedule … to 100% utilization, u goes to 1, the U factor goes to infinity" ([Factory Physics Inc., *Principles for Managers* 4](https://www2.isye.gatech.edu/~jvandeva/Classes/6337/2013/FactoryPhysicsPrinciplesforManagers4.pdf); same equation in [Standridge, WSC 2004](https://informs-sim.org/wsc04papers/141.pdf)). I did not open the *Factory Physics* book itself.

Limits for ganttor:

- VUT is a steady-state, single-station result. A sprint is a fixed batch of tickets with dependencies, not a stream of random arrivals. Use it as a direction, not a formula.
- The direction still applies. Ganttor fills each teammate up to their point capacity, which is close to `u = 1`. That is where VUT says variability turns into waiting.

### Which regime fits "several teammates on one epic in one sprint"

Two effects pull in opposite directions:

- **More servers, shorter wait.** If the epic's tickets are independent, more people finish them sooner. Ganttor's packer already models this, deterministically.
- **Coordination and merges.** If the tickets depend on each other or must be integrated, each extra person adds communication (Brooks) and parallel paths that must join (next section).

For a fixed team inside one sprint, nobody new is joining, so Brooks's ramp-up hardly applies. What remains is intercommunication and merge delay. The capacity gain is real and already counted. The missing parts are the merge variance and a coordination tax that no source sizes in days.

### Merge bias

When a ticket depends on tickets done by different people, it starts at the **maximum** of their finishes. With random durations, the mean of a maximum is at least the largest mean. So the join is later than the plan built from means, even if every estimate is unbiased.

- MacCrimmon & Ryavec analysed the "magnitude and direction of errors" in PERT's network calculations ([*Operations Research* 12(1) 16–37, 1964, doi:10.1287/opre.12.1.16](https://doi.org/10.1287/opre.12.1.16); underlying [RAND RM-3408, 1962](https://www.rand.org/pubs/research_memoranda/RM3408.html)). I could not download the RAND PDF. Figures quoted elsewhere from it (two equal paths with mean 0.50 have a later finish averaging 0.63, and three average 0.69) are **unverified**.
- Clark gives formulas for the maximum of normal variables ([*Operations Research* 9(2) 145–162, 1961, doi:10.1287/opre.9.2.145](https://doi.org/10.1287/opre.9.2.145)). For two independent paths with the same mean μ and standard deviation σ, the expected maximum is μ + σ/√π ≈ μ + 0.56σ.
- Herroelen & Leus restate the CC/BM claim: "With parallel steps, the worst performance is passed downstream."
- Brooks makes a related point about tasks "chained end-to-end": "The probability that each will go well becomes vanishingly small."

Ganttor example: `D` depends on `B` (Ann, 3 days) and `C` (Ben, 3 days). The board starts `D` on day 3. If `B` and `C` each vary, `D` starts after day 3 on average. The more people split an epic into parallel tickets that merge, the larger this effect.

### Reinertsen

Skipped. I did not find a first-party passage from *The Principles of Product Development Flow* that I could open.

## 3. Deviation and estimate error

### PERT is a convention

Malcolm, Roseboom, Clark & Fazar describe PERT for the Polaris program. Activity time estimates "are obtained from responsible technical persons and are subsequently expressed in probability terms" ([*Operations Research* 7(5) 646–669, 1959, doi:10.1287/opre.7.5.646](https://doi.org/10.1287/opre.7.5.646); abstract only, paywalled). The standard formulas are:

```text
mean     = (O + 4M + P) / 6
variance = ((P − O) / 6)²
```

They are stated in period documentation, for example [Control Data's 1962 PERT manual](https://bitsavers.org/pdf/cdc/1604/133a_PERT_Program_Evaluation_Review_Technique_196210.pdf) (tE = (a + 4m + b)/6), and in [Williams 2005, *INFORMS Trans. on Education* 6(1)](https://pubsonline.informs.org/doi/pdf/10.1287/ited.6.1.21). Clark, the PERT team's mathematician, later explained where they came from: "The author has no information concerning distributions of activity times … it is not suggested that the beta or any other distribution is appropriate" ([Clark 1962, *Operations Research* 10(3) 405](https://doi.org/10.1287/opre.10.3.405), paywalled; quote via [Broadleaf](https://broadleaf.com.au/resource-material/beta-pert-origins/), a secondary retelling). The formulas are a modelling convenience, not a software measurement.

### What software error looks like

- **Right-skewed, roughly lognormal.** Across 106 Landmark Graphics projects (1999–2002), actual/initial-estimate duration "followed a lognormal distribution", with mean ≈ 2.0, median ≈ 1.8 and a p10–p90 range of "roughly a factor of 3 to 4" ([Little 2006, *IEEE Software* 23(3) 48–54, doi:10.1109/MS.2006.82](https://doi.org/10.1109/MS.2006.82); [author's PDF](https://toddlittleweb.com/Papers/Little%20Cone%20of%20Uncertainty.pdf)). This is project-level duration, and Landmark treated estimates as targets (close to p10). It is not ticket-level story points.
- **Remaining uncertainty did not shrink.** At Landmark, the ratio of remaining actual to remaining estimate had a nearly constant spread through the project, "in conflict with popular interpretation of the 'cone of uncertainty'" (Little 2006). Boehm's cone (*Software Engineering Economics*, Prentice Hall, 1981; not opened) narrows from 0.25×–4× at feasibility to 2.25× at requirements, per Little's summary. Relative uncertainty only collapses because, by the end, the work is done.
- **Overruns are common and moderate on average.** In a review of surveys, 60–80% of projects overran effort or schedule. Average overruns were around 30–40%, well below the Standish "Chaos" figure of 89% ([Moløkken & Jørgensen, ISESE 2003, doi:10.1109/ISESE.2003.1237981](https://doi.org/10.1109/ISESE.2003.1237981)).
- **Experts give intervals that are too narrow.** Prediction intervals "were generally much too narrow to reflect the chosen level of confidence" ([Jørgensen, Teigen & Moløkken, *J. Systems and Software* 70, 2004, doi:10.1016/S0164-1212(02)00160-7](https://doi.org/10.1016/S0164-1212(02)00160-7)).
- **Underestimation is the usual direction in engineering studies, but not everywhere.** Underestimation "was more frequently reported than overestimation" in engineering and management studies, "however, this was not the case" in psychology studies. The authors also warn that "small tasks are overestimated and large tasks are underestimated" may partly be a statistical artifact ([Halkjelsvik & Jørgensen 2012, *Psychological Bulletin* 138(2) 238–271, doi:10.1037/a0025996](https://doi.org/10.1037/a0025996)).

### Why a plan of means finishes too early

Two separate reasons, both present even with unbiased estimates:

1. **Skew.** With a lognormal, the mean is above the median (Little: 2.0 vs 1.8). A plan that sums "typical" durations is closer to the median and finishes early on average.
2. **Merge bias.** Joins wait for the latest input (section 2).

A third reason is behavioural. Padding each ticket to a safe date does not fix the plan, because padded time tends to be used up: student syndrome and Parkinson's Law, as summarised by Herroelen & Leus. Critical Chain's answer is to put safety at the end (the project buffer) rather than in each task.

## What a less naive simulation would add

Three separate settings, each off by default, each a user-set number rather than a fitted constant.

### 1. Epic-switch setup cost

- **Trigger:** the same test Auto-plan already uses. `lastEpic(pid)` is not `null` and not the ticket's epic. Apply it in the placement gate, not only in Auto-plan, so manual drops pay it too. Because the gate can fill an earlier gap, the precise version compares against the ticket immediately before the chosen slot, not the latest-ending one. Pick one rule and document it.
- **Hard limits:** setup days count toward `Too long` and `Past sprint` if they are added to `days`. Decide whether a switch may push a ticket out of the sprint.
- **Effect:** add `setupDays` of work before the ticket on the bar. Optionally draw it from a range such as 0 to `setupDays`, because resumption times vary widely (Parnin & Rugaber).
- **Relation to gain:** if the setup is included in each candidate's `finish`, gain compares finishes that already include the switch. The switch is then priced, not just discouraged. Gain may then need a lower default.
- **Capacity:** setup days lengthen the bar but are not story points, so the point gate does not see them. Decide explicitly whether setup should consume capacity. The simplest honest choice is "time only" and a visible spill past the sprint end.
- **Size:** no source gives a day value. Tregubov's lower bound used 0.5 h per interruption. Treat any default as a guess and label it.

### 2. Crowding

- **Unit:** use the **epic**. Every ticket has exactly one epic, and epics group work that must integrate. **Features** are optional, can be multi-valued, are missing on untagged tickets, and exist to drive feature flags (see `CONTEXT.md`). Counting people per feature would double-count tickets with several features and ignore untagged ones.
- **First, get merge delay for free.** A Monte Carlo over dependencies (setting 3) already makes joins between different people's tickets late on average. This is the part of "more people, more stochastic delay" that the sources support well.
- **Optional coordination tax:** if `k` distinct teammates hold tickets of one epic in the same sprint, scale variance (or add a small overhead) with `k`. Brooks's n(n-1)/2 is a reason to grow faster than linear, not a number of hours. Present it as an assumption.
- **Keep it separate from TOC multitasking.** Bad multitasking is one person on many epics. That is the epic-switch setting, not crowding.

### 3. Deviation and Monte Carlo

- **Noise per ticket:** multiply `days(pts)` by a lognormal factor with median 1 and a user-set spread. This makes deviation scale with duration. A triangular or PERT range (O, M, P per size) is the alternative if the team prefers three-point input. As an illustration only: a p90/p10 ratio of 3.25 corresponds to a log-σ of ln(3.25) / (2 × 1.2816) ≈ 0.46. That is Landmark's project-level figure, not a default for tickets.
- **What to re-run:** two options, with a trade-off:
  - *Fixed plan:* keep each ticket's assignee and per-person order. Re-time starts as the maximum of the previous ticket's end and the dependencies' ends, skipping blocked days. This answers "how late is this plan?". It is simpler and keeps the assignments the board shows.
  - *Re-plan:* re-run Auto-plan with sampled durations. This answers "how late if we re-planned as we went?". Assignments change between runs, so the result is harder to read.

  I would start with the fixed plan.
- **Output:** p50 and p85 finish per epic and for the sprint, plus the chance of spilling past the sprint end. Do not stretch each bar to its p85. That is padding per ticket, which Parkinson's Law and student syndrome predict will be consumed. The gap between p50 and p85 at the end plays the role of Critical Chain's project buffer.
- **Interactions:** run the switch setup (if random) and the crowding variance inside the same Monte Carlo. Then they widen the finish distribution as well as shifting it. The sources support a shift at merges (Clark, MacCrimmon & Ryavec) and a wide spread in resumption time (Parnin & Rugaber). They do not support any particular size for the widening.

### What I would not put in the model

- **Lab switch costs as day penalties.** 200–1000 ms per trial (Monsell; Rubinstein et al.) does not scale to days.
- **Weinberg's percentages as measured loss.** The author calls them a rule of thumb, and Tregubov et al. found them too high. In any case they describe interleaving projects, which ganttor's one-ticket-at-a-time bars never do.
- **A single "TOC formula" in which more people always make an epic slower.** TOC's multitasking claim is about one resource. Brooks is about people added late. Queueing says more capacity reduces waiting unless coordination or merges eat the gain.
- **A fitted global σ or setup constant.** None of the sources is ticket-level data from this team. Expose the numbers and let the team calibrate them against its own history.

## Sources not verified

- Weinberg, *Quality Software Management Vol. 1* (1992), p. 284: quote via Gärtner, book not opened.
- Goldratt, *Critical Chain* (1997): mechanisms via Herroelen & Leus. The publisher excerpt is a different chapter.
- Parkinson, *The Economist* (1955): page returned 403.
- Kingman (1961): paywalled, no abstract. The VUT form is via Factory Physics Inc. and Standridge, not the *Factory Physics* book.
- MacCrimmon & Ryavec: abstract only. The RAND PDF could not be downloaded, so the 0.63 / 0.69 figures are unverified.
- Malcolm et al. (1959) and Clark (1962): abstracts only. The formulas are via the 1962 Control Data manual and Williams (2005). Clark's quote is via Broadleaf.
- Boehm, *Software Engineering Economics* (1981): cone figures via Little (2006).

## See also

- [Gain](gain-and-skew.md): how Auto-plan chooses between staying on an epic and switching.
- [CONTEXT.md](../CONTEXT.md): **Epic switch**, **Feature**, **Block**.
