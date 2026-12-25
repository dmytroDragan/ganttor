# Planning approaches

This note asks how else a tool can help a team of 3 to 15 people, apart from assigning every ticket to a named person on a calendar. The goals are the same as in [scheduling problem fit](scheduling-problem-fit.md): **A** speed, **B** predictability, **C** more value from the same team, **D** seeing bottlenecks.

It is research, not a spec. It starts from the problem, not from ganttor's code. Algorithms for building schedules (constraint programming, genetic algorithms) are out of scope. **Fact** means read in the linked source. **Inference** means my reading. "Abstract only" means I did not read the full paper.

## Short answer

All of this is inference from the sections below.

- **The approaches answer different questions.** What to do (selection), in which order (economics), when to start (WIP limit), who takes the next ticket (dispatching), when it will be done (forecast), and what limits us (bottleneck analysis). They are layers, not rivals.
- **Recommended core:** an ordered list of features, a WIP limit, and a rule that proposes the next ticket when a person is free. A simulation of that same rule gives date ranges and shows the bottleneck. Firm assignments exist only for the next few days.
- **Auto mode picks a policy, not a calendar.** The user chooses a goal. The tool compares a few policies by simulation, then shows the gain and the cost on the other goals.
- **The evidence is uneven.** The ordering rule is proven, but only for a simplified problem. Evidence for WIP limits and forecasting is a few case studies. I found no controlled trial of any approach in software teams.

## Comparison

"Strength" is my judgement.

| Approach | Decides | Goal | Strength of evidence | Main weakness |
|----------|---------|------|----------------------|---------------|
| 1 Pull, WIP limits, dispatching | when to start; next ticket | A, D | Medium: case studies, simulation | no dates by itself; best limit unknown |
| 2 CD3 / WSJF | order of features | C, A | Strong theory, weak field data | needs a cost of delay; dependencies break the proof |
| 3 Next release selection | what is in or out | C, B | Strong on solving, weak on outcomes | value and cost are guesses |
| 4 Throughput forecast | nothing; predicts dates | B | Low to medium: small studies | cannot see order, skills or dependencies |
| 5 Bottleneck analysis, simulation | what to change in the team | D, A, B | Medium in other fields, weak in software | needs status history |
| 6 Rolling horizon | how far ahead to commit | B, A | Medium: experiments on project networks | plans keep changing |

## 1. Pull systems and dynamic dispatching

**Decision.** Do not start new work until there is capacity. When a person is free, choose the best ready ticket at that moment.

**Facts**

- Kanban: members "should start work on an item (pull or select) only when there is a clear signal that there is capacity to do so" ([Kanban Guide, May 2025](https://kanbanguides.org/the-kanban-guide/2025.5/)).
- CONWIP is a "pull-based production system". Its authors support it with theoretical arguments and simulation ([Spearman, Woodruff & Hopp 1990](https://doi.org/10.1080/00207549008942761), abstract only). Inference: for a team, this is one limit on open work for the whole team instead of one per column.
- The most direct study I found covers 8,000+ work items, five teams and four years in one company. Lower WIP went with shorter lead time. But higher WIP went with *higher* productivity, against the usual claim. The author says an optimal limit is hard to name ([Sjøberg 2018](https://doi.org/10.1145/3239235.3239238), abstract only).
- A nine-person BBC team improved lead time by 37% and consistency by 47% over 12 months ([Middleton & Joyce](https://doi.org/10.1109/tem.2010.2081675), abstract only). Several practices changed together and there was no control group.
- A simulator fed with data from Microsoft and a Chinese firm found that a WIP limit can reduce average completion time ([Concas et al. 2013](https://doi.org/10.1002/smr.1599), abstract only).
- When durations are uncertain, theory describes the solution as a policy, not a schedule: "a set of rules that prescribe how to dynamically schedule the activities in each possible scenario" ([Rostami, Creemers & Leus, open copy](https://lirias.kuleuven.be/retrieve/b00b8fa1-9c71-4475-b5a5-5a483b1e038c)).
- No dispatch rule wins everywhere. On 1,260 generated projects the performance of rules "differs significantly according to the objectives used" ([Wang et al. 2017, open copy](https://discovery.ucl.ac.uk/10122703/1/Wang%20et%20al%2C%20CIE%2C%202017%20-%20Working%20Paper%20Version.pdf.pdf), §7).

**Data.** Status with dates, ready or blocked, skills, a feature order, a WIP limit. Estimates are optional.

**Auto mode.** "Ann is free: take PAY-203. It unblocks the oldest open feature." Or: "Start nothing new, help with review."

**Weakness.** It gives no date, and a greedy choice can use a rare specialist on minor work just before an important ticket arrives.

## 2. Sequencing by economics

**Decision.** The order of features, by value lost per week of delay divided by duration.

**Facts**

- CD3 is "Cost of Delay Divided by Duration" and is "one specific form" of WSJF ([Black Swan Farming](https://blackswanfarming.com/cost-of-delay-divided-by-duration/)). SAFe uses *relative* cost of delay over *relative* duration ([SAFe](https://framework.scaledagile.com/wsjf/), public part only).
- It is Smith's rule with cost of delay as the weight. On one machine, ordering by weight over processing time "is known to be optimal [Smith 1956]". This extends to random durations when expected values are used [Rothkopf 1966]. On parallel machines it is no longer optimal in general ([Möhring, Schulz & Uetz, open copy](https://depositonce.tu-berlin.de/items/66e784f6-a25f-4f1b-bc24-4bc6321541fc), §1).
- With precedence constraints even the one-machine problem is strongly NP-hard ([Jäger & Warode 2023](https://arxiv.org/pdf/2309.12031), §1).
- Maersk Line's worked example has three features: total delay cost falls from 69 to 27, about 60%, by order alone. I checked the sum. It is an illustration, not a measurement.
- In the field, average cycle time at Maersk fell from 208 to 108 days in one system. The authors say this was "not solely down to" CD3 ([Arnold & Yüce 2013](https://blackswanfarming.com/black-swan-farming-using-cost-of-delay/)). They introduced the method, so this is not independent evidence.

**Inference**

- The proof fits a team that finishes one feature at a time. With several skills and shared tickets, CD3 is a good starting order, not an optimum.
- With equal weights the rule becomes "shortest feature first". That gives a speed mode that needs no value data.
- Two equal features of one week each finish in weeks 1 and 2 in sequence, but both finish around week 2 when interleaved. Value usually arrives only when a feature is complete, so finishing beats starting.

**Data.** Cost of delay per feature (money or a relative score), remaining effort, deadline if there is one.

**Auto mode.** "Most value": the tool orders the features and shows the delay cost of any manual change.

**Weakness.** Wrong scores give a precise-looking wrong order. Small features can push a large one back forever.

## 3. Choosing what to do

**Decision.** Which features go into the next release, and which do not.

**Facts**

- The Next Release Problem was formulated by Bagnall et al. in 2001: choose a subset of requirements within limited resources. It is similar to the knapsack problem ([Li 2016](https://discovery.ucl.ac.uk/1575501/1/Li_bare_conf.pdf)).
- Solving it is no longer the hard part. Large single-objective instances "can be solved exactly very quickly" with integer linear programming ([Veerapen et al. 2015](https://dspace.stir.ac.uk/handle/1893/21762), abstract only).
- Selection and scheduling can be combined in one model that maximizes revenue and keeps the project on time ([Li et al. 2010](https://doi.org/10.1007/s00766-010-0104-x), abstract only).
- These papers test solution quality on datasets. I found none that measured whether teams delivered more value.

**Data.** Value and cost per feature, capacity until the date, dependencies between features, must-have flags.

**Auto mode.** "Fit the date": given 1 March, the tool proposes what is in, what is out, and the first item to drop if work runs late.

**Weakness.** It assumes a fixed box of capacity. With continuous delivery, an order plus a cut line does the same job more simply (inference).

## 4. Forecasting from history

**Decision.** None. It answers "when will these N items be done?" or "how many by that date?"

**Facts**

- The closest accuracy study I found compared Monte Carlo forecasts with real outcomes. The mean relative error of delivery dates was 32% over 10 projects. For effort it was 20% over 5 runs, against 134% for developers' estimates. Accuracy was better with 20 or more historical data points ([Miranda et al. 2021](https://doi.org/10.1145/3412841.3442030), abstract only).
- The Kanban Guide defines a service level expectation as a time plus a probability, for example "85% of work items will be finished in eight days or less" (link in section 1).

**Data.** Finish dates of past items and a count of remaining items. No estimates, skills or assignees.

**Auto mode.** "Checkout: 50% by 12 March, 85% by 26 March." It updates each time a ticket is finished.

**Weakness.** It assumes the future resembles the past. It cannot say what happens if the order changes or the only backend developer leaves. A 32% error is better than false precision, but not small.

## 5. Constraints, queues and simulation

**Decision.** Where to act: add a skill, limit intake, split work, or protect a date with a buffer.

**Facts**

- **Queues.** Product development can be modelled as a network where engineers are "workstations" and projects are "jobs" that are "either receiving service or queueing". The authors say this shows which data to collect ([Adler et al. 1995](https://doi.org/10.1287/mnsc.41.3.458), abstract only).
- **Skills.** Limited flexibility "configured in the right way, yields most of the benefits of total flexibility" ([Jordan & Graves 1995](https://doi.org/10.1287/mnsc.41.4.577), abstract only). This is about factories. For worker cross-training on production lines, overlapping skill chains also did well in models ([Hopp, Tekin & Van Oyen 2004](https://doi.org/10.1287/mnsc.1030.0166), abstract only).
- **Theory of constraints in software.** A 2017 review found that all analyzed papers using it to identify bottlenecks were about manufacturing or logistics ([review, §5.1](https://www.jsoftware.us/vol12/245-JSW15216.pdf)). That is a gap in evidence, not proof that it fails.
- **Critical chain.** Protecting a plan with buffers is "sound", but the method oversimplifies. In a factorial experiment, updating the schedule at each decision point gave the best estimates *and* the shortest projects ([Herroelen & Leus 2000, open copy](https://lirias.kuleuven.be/retrieve/e15b0b03-5edb-4405-954c-fe78393c4cfe), §4).

**Data.** Time in each status, reason for waiting, skill needed per ticket, skills and availability per person, a range for each size.

**Auto mode.** "Work waits longest for review. One more reviewer moves the 85% date from 26 to 15 March." (Invented numbers.) The user can test "Ben is away for two weeks" or "limit open features to 2".

**Weakness.** A simulation is only as good as its rules and data. Check that it reproduces past lead times before trusting it.

## 6. Rolling horizon

**Decision.** How far ahead to be precise. Near work is fixed, later work is a rough order.

**Facts**

- Herroelen & Leus (section 5) support re-planning at each decision point, on generated project networks.
- Frequent re-planning has a price. In production planning, changes to planned quantities are called "nervousness" ([rolling horizon study, 2016](https://doi.org/10.1080/00207543.2016.1165356), abstract only).
- Timefold's guide gives a practical form: history, a published part that normal planning does not change, and a draft that can change ([continuous planning](https://docs.timefold.ai/timefold-solver/latest/responding-to-change/continuous-planning)). It warns that the draft must extend well beyond the published part, so that rare skills are not used up too early.

**Data.** Current status, a freeze date or pinned tickets, the last published plan.

**Auto mode.** "This week is fixed. After that you see order and date ranges." Each re-plan lists what moved and why.

**Weakness.** If everything moves daily, people stop looking at the plan. A change must be worth its disruption.

## What existing products say

Facts from the vendors' own docs. None of these pages gives evidence of better delivery.

| Product | How automatic planning works | Notable limit |
|---------|------------------------------|---------------|
| [Jira Plans](https://support.atlassian.com/jira-software-cloud/docs/how-does-the-auto-scheduler-in-advanced-roadmaps-work/) | Starts at the top of the plan and works down by rank. Uses estimates, team capacity and velocity, sprints, releases, dependencies. Results are [previewed before accepting](https://support.atlassian.com/jira-software-cloud/docs/auto-schedule-issues-on-your-advanced-roadmaps-timeline/). | Sets team, sprint and release. Active sprints are not rescheduled. [Capacity](https://support.atlassian.com/jira-software-cloud/docs/assign-capacity-from-your-timeline/) assumes equal team members. |
| [LiquidPlanner](https://help.tempo.io/portfoliomanager/latest/introduction-to-schedule-bars), now Tempo Portfolio Manager | Best-to-worst estimates, [priority order from top to bottom](https://help.tempo.io/portfoliomanager/latest/priority-views), dependencies, availability. Monte Carlo over the whole portfolio gives a 50% and a 90% date. | The user sets the priority. The ranges come from people's estimates. |
| [Motion](https://www.usemotion.com/help/time-management/auto-scheduling/reference-auto-scheduling/how-auto-scheduling-works-behind-the-scenes) | Places tasks in free calendar time by deadline, priority and duration. Moves them when meetings or priorities change. | Needs a duration. The docs list "tasks keep moving" as a known behaviour. |
| [Timefold Task Scheduling](https://docs.timefold.ai/job-scheduling/latest/introduction) (preview) | A solver assigns jobs to machines and employees. [Goals are weights](https://docs.timefold.ai/job-scheduling/latest/user-guide/metrics-and-optimization-goals) on constraints. Supports skills, dependencies, priorities, pinned jobs. | A building block for developers, not a team tool. |

Inference: Jira, LiquidPlanner and Motion ask the user for the priority and then compute dates. On the pages I read, none proposes the order from value, or advises starting less work. That is the open space.

## Recommendation

All inference.

### One tool, four layers

1. **Select and order** (2, 3). One ordered list of features with a cut line. The goal sets the ordering rule.
2. **Control starts** (1). A limit on open features for the whole team. Start with one limit, not one per column.
3. **Dispatch** (1, 6). When a person is free, propose the best ready ticket they can do. Pin only started work and the next few days.
4. **Predict and explain** (4, 5). Simulate layers 1 to 3 many times. Report date ranges, waiting time by cause, and the effect of what-if changes.

Layer 4 must run the *same* rules as layers 1 to 3. Then the forecast describes how the team really works, and different goals can be compared fairly.

### What the user picks

| Goal | Order | Starts | The tool must also show |
|------|-------|--------|-------------------------|
| Finish features sooner | least remaining work first | low limit | large features that keep waiting |
| Most value | CD3 | low limit | how sensitive the order is to the scores |
| Keep a date | must-haves first, then least slack | cut scope until the 85% date fits | what was cut |
| Unblock the team | work that feeds or relieves the bottleneck | hold work that would queue there | who is idle, and why that is fine |

Without value data, "Most value" should be unavailable, not guessed.

### What fits together and what does not

- **Fits:** ordering with WIP limits; dispatching with a rolling horizon; selection with a forecast (choose the scope that fits the 85% date); a throughput forecast as a check on the simulation.
- **Conflicts:**
  - A WIP limit and "keep everyone busy". Pull accepts idle time; a utilization goal removes it.
  - Dispatching and a promised person and date for every ticket. Dates far ahead can only be forecasts.
  - Constant re-planning and a stable published plan. Pinning is the compromise.
  - Shortest first and fixed deadlines. A long feature with a date will be late unless it has its own rule.
  - Two safety margins. Do not add a critical chain buffer on top of an 85% date; both cover the same risk.
  - One blended score for all goals. It hides the trade-off the user should decide.

### Minimal data model

| Item | Fields | Needed for |
|------|--------|------------|
| Feature | rank, done rule, optional cost of delay, optional deadline, must-have flag | 2, 3 |
| Ticket | feature, skill needed, dependencies, size (range or class) | 1, 2, 5 |
| Status event | ticket, new status, timestamp, person, reason if blocked | 1, 4, 5, 6 |
| Person | skills, availability | 1, 5 |
| Policy | goal, WIP limit, freeze period | 1, 6 |
| Forecast snapshot | date made, feature, 50% and 85% dates | checking B |

The **status event** matters most. Throughput, cycle time, WIP, waiting time and bottlenecks can all be computed from it. Finish dates alone give only throughput. The **forecast snapshot** is the only way to learn whether the 85% dates hold 85% of the time.

### Suggested order

1. Record status events, and show WIP, age and waiting time. Useful with no planning at all.
2. Add the feature order, the WIP limit and next-ticket advice.
3. Add the throughput forecast after about 20 finished items.
4. Add simulation and what-if questions, checked against history.
5. Add value-based ordering and scope selection for teams that can give a cost of delay.

## Sources not verified

- **Original papers not opened:** Smith 1956 (publisher returned 403), Rothkopf 1966, Bagnall et al. 2001. Their results are quoted through the open papers linked above.
- **Abstract only:** every source marked so. I read the abstracts through [OpenAlex](https://openalex.org), Semantic Scholar or the repository page, not on the DOI pages. The numbers for Sjøberg, the BBC team and Miranda et al. are therefore not checked against the full text.
- **Reinertsen**, *The Principles of Product Development Flow*: the main source for cost of delay in product development. Not opened.
- **Sjøberg, Johnsen & Solberg 2012**, "Quantifying the effect of using Kanban versus Scrum" ([doi](https://doi.org/10.1109/ms.2012.110)): the abstract gives no result figures, so I give none.
- **Svahnberg et al.**, systematic review of release planning models ([doi](https://doi.org/10.1016/j.infsof.2009.11.006)): no abstract available. It may contain evidence on industrial use that I missed.
- **Search limits:** web search was not available. I used known sources and OpenAlex, so "I found none" means none in that search. Vendor docs were read on 25 December 2026 and can change.

## See also

- [Scheduling problem fit](scheduling-problem-fit.md): Little's Law, DORA, and which data ganttor has today.
- [Schedule realism](schedule-realism.md): utilization and queues, merge bias, estimate error, critical chain in more detail.
