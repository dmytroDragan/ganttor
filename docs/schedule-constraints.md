# Schedule constraints

This note asks what ganttor could highlight about the **current plan**: which rule limits it, where, and whether a rule is broken. It covers the scheduler only. Ticket size, fan-in and fan-out are a separate topic.

It is research, not a spec. Nothing here is implemented. Code was checked at v0.25.0. **Fact** means read in a source or in code, or measured. **Inference** means my reading. "Abstract only" means I did not read the full paper.

A **placement rule** is a hard rule in `planAssignment()`. (A **Gate** is something else, a node in the graph, see [CONTEXT.md](../CONTEXT.md).) A **violation** means a finished board breaks a rule. **Binding** means the rule is obeyed, and it is what stops a ticket from starting earlier.

**Update (v0.26.0):** the constraints panel and the bug fixes were built after this note. What shipped is in the [README](../README.md#constraints); the text below describes v0.25.0.

## Short answer

- **With buffer 0 and switch tax 0, the scheduler breaks no rule.** Fact: 0 violations on 3,000 random boards. With a buffer or a tax it does, because of two bugs in gap filling. The other loopholes are edits that do not re-plan.
- **So most useful findings are binding ones.** The best single signal is the **finish chain with its gaps**: the tickets that set the last finish, and the days when nothing on that chain runs.
- **On the sample backlog that is precise.** The finish is day 38: 29 days of work and 9 days of gap, all from the sprint boundary, before ORD-304 (2 days) and ORD-306 (7 days). Of the 16 tickets that can be split, only those two shorten a new Auto-plan: to day 29 and day 33.
- **Points are the wrong measure of "nearly full" here.** A person has 13 to 26 points per sprint but only 10 days, and 1 point is 1 day. Days run out first. Nobody passes 62% of points, even when every day is taken.
- **No source gives a threshold number.** Every default below is a guess, chosen to flag a few things.

## 1. Placement rules, and whether a finished board can break them

Code is `src/sprint-horizon.js` unless named. "Random boards" are described in [Method](#method).

| Rule | Where | Hint | Can a finished board break it? |
|------|-------|------|--------------------------------|
| Role | `:189-194` | `Wrong role` | **No** in the UI. Roles of a person or ticket change only in JSON, before planning |
| Longest ticket is one sprint | `:196`, with tax `:295` | `Too long` | **Only** by Undo after Load plan (loophole 4) |
| Points per person per sprint | `:199`, `:281` | `Over capacity` | **Yes**, by lowering a person's capacity (loophole 3) |
| Blocked days: no start on one, and points shrink | `:143`, `:111-115` | none | **Only** by Undo after Load plan. Work may straddle a block by design |
| One ticket at a time per person | `:150-162` | none | **Yes**, a buffer can overlap the next ticket (loophole 1). Work overlaps work only by loophole 4 |
| Dependencies and Gates | `:205-239` | `Blocked` | **Only** with `strictDependencies` false (`index.html:1154`), Undo after Load plan, or a Split that empties a Gate (loophole 5) |
| Work ends inside its sprint | `:166-173` | `Past sprint` | **Only** by Undo after Load plan. Off by design with Cross sprints (`:251`) |
| Horizon: 1 or 7 sprints | `:3`, `:274`, `:319` | `Past sprint` | **Only** by Undo after Load plan (by reading). A buffer may run past the end by design |
| Task buffer | `:248`, `:313` | none | Past the sprint end is allowed by design, so it is not a violation |
| Switch tax | `:252-269`, `:293` | none | **Yes**, it can be missing or stale (loophole 2) |

### The loopholes

Fact: each was reproduced in Node with the real modules, calling the same functions as `index.html`. I did not click through the UI.

1. **Buffer overlaps the next ticket.** The gap check uses tax plus work and leaves out the buffer (`:157-158`, called with `fit` at `:298`). Example, buffer 1: A sits on Ann from day 2. B (2 points) goes into the gap at day 0 and holds Ann until day 3. On the sample, buffer 2 puts ORD-302 at 8 to 12 on Liam while PAY-202 starts at 10. Random boards: 188 of 200 auto-planned boards with buffer 1, and 200 of 200 with buffer 2.
2. **Switch tax goes stale.** Tax is fixed when a ticket is placed. A later ticket that lands just before it can create an epic switch that nobody pays for. On the sample with tax 1, CHK-102 and CHK-106 miss a day each. Random boards: 200 of 200.
3. **Lower capacity.** The capacity field commits without a repack (`index.html:2552-2556`). Maya from 21 to 5 gives 6 points against 4 in sprint 1. With several sprints the row stays green, because it compares 11 points with the whole horizon, 19 (`index.html:2473`). Renaming is harmless.
4. **Undo after Load plan.** Load plan replaces the sprint start and length (`index.html:809`). The undo snapshot does not hold them (`index.html:1182-1199`). The old bars then stand on the wrong sprint length or on other blocked days.
5. **Split of a ticket inside a Gate.** `splitTicket` rewrites ticket `deps`, not Gate `deps` (`src/graph-edit.js:142-165`). After splitting CHK-102, the projected Gate waits only for PAY-201. The rule still runs, but on a wrong list. A check of the board cannot see this one.

- Checked and **safe**, apart from loopholes 1 and 2: loading a plan, editing points or dependencies, removing a person and feature flags all repack, though a repack has [its own bug](#bugs-found-on-the-way) (`index.html:849`, `:1483`, `:1873`, `:1777`). Turning Multi-sprint off removes later tickets (`:1704`). Turning Cross sprints on keeps every bar.
- Cross sprints counts all points in the start sprint. That is the stated rule, not a violation. It does mean that the next sprint can already have days taken that its points do not show.
- **Owner's point, confirmed with one exception.** "Person is over capacity" is not a useful finding for a plan the scheduler made. It is useful after a capacity edit, per sprint.

## 2. Why does this ticket start here?

- Fact: a serial scheme builds *active* schedules, where no activity "can be started earlier without delaying some other activity" ([Kolisch & Hartmann 1999](https://www.hsba.de/fileadmin/user_upload/bereiche/_dokumente/6-forschung/profs-publikationen/Hartmann_1999_Heuristic_Algorithms_for_solving_the_resource-constrained_project_scheduling_problem.pdf), §2.1). [Auto-plan is such a scheme](priority-packing.md#what-fits-ganttor).
- Inference: so the honest sentence is "**with everything else where it is, and on this person**, it cannot start earlier because of X". It must not say "X is why the plan is late", or that no better plan exists.
- "Maya is busy with CHK-103" is often really "CHK-103 was placed first". The finished board does not show the order.

### The classifier

Take one ticket off the finished board, keep the rest, and replay the search for its start. Record each jump. The **last jump** is the cause. A ticket on day 0 has none.

| Cause | Meaning | Typical action |
|-------|---------|----------------|
| Dependency | starts when a dependency or Gate ends; names the ticket behind the Gate | shorten or split that ticket |
| Person busy | the person's previous ticket ends here | another person, or another order |
| Sprint boundary | does not fit in the days left | split it, or use Cross sprints |
| Capacity | no points left in that sprint | raise capacity, or move work |
| Blocked days | the person is away | another person |
| Switch tax | fits without the tax, not with it | keep the epic together |

- **No trace from the engine is needed**, only the finished assignment and the settings. Fact: the replay gave the real start for all 7,216 tickets on 181 boards with buffer 0 and tax 0. When it gives a different start, a rule is broken or stale. That makes it a second check for violations.
- **Ties are common.** On the sample, 7 of 18 tickets have a dependency and the person's previous ticket ending on the same day. Removing only one often does not help. Show both: "waits for PAY-202, and Liam is busy until then". My prototype names the dependency first. That order is a choice, not a fact.
- **Buffer is not a cause of its own.** It makes the dependency or the busy person end later. Report it as "of which 1 day is buffer".
- **Another person** is a separate question. With gain 2, nobody else could finish any sample ticket sooner. In Fewest switches (gain 99), 5 of 18 could. That is the price of that mode, not a fault.

### All 18 sample tickets

Fact: Auto-plan, Multi-sprint, gain 2, no buffer or tax. Days count from 0. "Ready" is when the last dependency ends. "Slack" is how far the ticket can slip without moving the last finish, with people and order fixed.

| Ticket | Person | Days | Ready | Cause | Also | Slack |
|--------|--------|------|-------|-------|------|-------|
| CHK-101 | Maya | 0-1 | 0 | day 0 | | 11 |
| ORD-301 | Sofia | 0-1 | 0 | day 0 | | 11 |
| **PAY-201** | Liam | 0-2 | 0 | day 0 | | 0 |
| CHK-102 | Sofia | 1-4 | 1 | dependency CHK-101 | busy, ORD-301 | 11 |
| CHK-103 | Maya | 1-8 | 1 | dependency CHK-101 | busy, CHK-101 | 14 |
| **PAY-202** | Liam | 2-10 | 2 | dependency PAY-201 | busy, PAY-201 | 0 |
| CHK-104 | Sofia | 4-9 | 4 | dependency CHK-102, through G1 | busy, CHK-102 | 11 |
| CHK-105 | Maya | 10-13 | 9 | sprint boundary, 1 day | | 12 |
| **PAY-203** | Liam | 10-15 | 10 | dependency PAY-202 | busy, PAY-202 | 5 |
| PAY-205 | Sofia | 10-12 | 2 | sprint boundary, 1 day | busy for 7 days before | 12 |
| CHK-106 | Sofia | 13-15 | 13 | dependency CHK-105 | | 12 |
| ORD-305 | Maya | 13-15 | 13 | dependency CHK-105 | busy, CHK-105 | 23 |
| PAY-204 | Sofia | 15-18 | 10 | person busy, CHK-106 | | 12 |
| **PAY-206** | Liam | 15-18 | 15 | dependency PAY-203 | busy, PAY-203 | 9 |
| ORD-302 | Sofia | 18-20 | 1 | person busy, PAY-204 | | 13 |
| ORD-303 | Sofia | 20-25 | 18 | person busy, ORD-302 | | 13 |
| **ORD-304** | Liam | 20-23 | 18 | **sprint boundary, 2 days** | | 7 |
| **ORD-306** | Dev | 30-38 | 23 | **sprint boundary, 7 days** | | 0 |

Bold tickets form the finish chain. Causes: dependency 8, sprint boundary 4, person busy 3, day 0 3. CHK-103 spans Maya's block on 13 and 14 August, so 5 days of work take 7. The block is never the *cause* of a start here. **Slack and the chain disagree, and both are right.** Three chain tickets have slack 5, 9 and 7, because the sprint boundary absorbs their delay. Slack answers "what may slip?". The chain answers "what must change to finish sooner?".

## 3. Other scheduler signals

| Signal | Exact definition | Suggests | False alarm when |
|--------|------------------|----------|------------------|
| **Finish chain and gaps** | From the last-finishing ticket, step back to the dependency or same-person ticket that set its start. Gap = start minus the end of the ticket before it. Work + gaps = finish | Split or move the ticket after a gap; shorten work where there is none | Several chains tie; I follow one. Another order gives another chain |
| **Person full** | Days taken / days not blocked, per person and sprint | Move work off that person | Often. A full person off the finish chain delays nothing |
| **Role short** | For each set of roles: days of work only those people can do / their free days in the window. Report the worst set | Add a skill, or cut scope | Multi-sprint: the window grows with the plan, so it stays low |
| **Only one person can do it** | Exactly one person has a role the ticket accepts | Cross-train, protect that person's days | A small team where this is accepted |
| Long wait | Start minus ready, split by cause | Look at the cause | Low-priority work waits by design |
| Idle time | Unblocked free days before a person's last ticket | Pull work forward | Someone with a late specialist ticket: Dev is idle 30 of 38 days |
| Epic switches; epics open at once | Neighbouring tickets of different epics; epics between first start and last end | Try Fewest switches; limit open epics | [No source prices a switch in days](schedule-realism.md#1-context-switch-penalty). All 3 sample epics are open at once |
| Ends on the sprint's last day | End equals a sprint boundary | Add buffer | Packing full sprints does this on purpose |

**Role load is double-counted today.** Fact: `src/role-load.js:15-26` adds a person's whole capacity to every role they hold. In one sprint the three roles show 34 + 44 + 13 = 91 points for a team with 73. The planned number is counted the same way: the backend strip shows 44 planned of 34 needed, because Sofia's frontend tickets count as backend. The set-based ratio above avoids both.

**Unplaced tickets: better, not solved.** Fact: the problem in [scheduling problem fit](scheduling-problem-fit.md#what-data-exists-today) is fixed. `src/auto-plan.js:110-130` now prefers any reason over `Wrong role`, and PAY-203 reads `Past sprint`. Three gaps remain:

- **`Past sprint` hides the cause.** In one sprint it covers PAY-203 and PAY-204 (dependency ends on day 10), CHK-105 (one day left, three needed), and PAY-205 and ORD-302 (both backend people busy until day 9 or 10).
- **The first suitable teammate still wins.** If Ann lacks points and Ben lacks days, the hint is Ann's.
- **Six of 11 are only `Blocked`** by another unplaced ticket. The toast lists three tickets (`index.html:1644-1649`), and two of those are `Blocked`. Report the five root tickets, and count the rest under them.

## 4. What the sources support

- **Critical path breaks when people are limited.** "The usual concepts of 'critical path' and 'job slack' … lose their normal meaning", and a "critical sequence" replaces it ([Wiest 1964](https://doi.org/10.1287/opre.12.3.395), abstract only). Critical chain is the same idea: it takes "into account both precedence and resource dependencies" ([Herroelen & Leus 2000, open copy](https://lirias.kuleuven.be/retrieve/e15b0b03-5edb-4405-954c-fe78393c4cfe), §2).
- **It belongs to one schedule.** There may be more than one, and they are "entirely dependent on how the baseline schedule has been generated" (same, §2.4.1). [Bowers 1995](https://doi.org/10.1057/jors.1995.9) calls resource-constrained float "a useful single measure of an activity's importance", but "conditional on the particular resource allocation employed" (abstract only).
- **Links between a person's tickets must be explicit.** Ordinary resource-limited tools "do not provide the correct floats and critical path", because they neglect resource dependencies ([Nisar, Yamamoto & Suzuki 2013](https://www.jstage.jst.go.jp/article/jscejcm/69/4/69_I_97/_pdf), abstract).
- **The busiest is not always the bottleneck.** In a simulated transport system, "improving the machine with the largest utilization does not improve the overall system" ([Roser, Nakano & Tanaka 2002](https://www.allaboutlean.com/wp-content/uploads/2015/02/2002_LSS-AGV-Utilization-vs.-Throughput-Bottleneck-Detection-Preprint.pdf)). Inference: flag a full person only when they hold a chain ticket. One factory-type case, not software. For why high load means waiting, see [Kingman](schedule-realism.md#what-queueing-says).
- **Resource measures describe instances, not plans.** Resource strength compares availability with peak demand in the earliest-start schedule. Resource constrainedness is average demand over availability. They were made to predict how hard a problem is to *solve*, and authors disagree on which is better ([Demeulemeester, Vanhoucke & Herroelen 2003](https://lirias.kuleuven.be/retrieve/c225f72a-35a4-43c9-91cb-837770d579d1), citing [Kolisch, Sprecher & Drexl 1995](https://doi.org/10.1287/mnsc.41.10.1693)). Inference: do not show them to users.
- **More skills help, with a limit.** On 59,400 generated 30-activity projects, a lower share of multi-skilled people gave a longer plan, and beyond some number of skills the plan stopped improving ([Snauwaert & Vanhoucke 2023](https://biblio.ugent.be/publication/01GVDS1W7TQ1JG1HT81PB61THW/file/01GVDW4DDCP7XP0MF3XBZETKNZ.pdf), §6.2.2). This supports showing roles with one holder. It gives no team-level threshold.
- **Explanations should be few and causal.** One framework explains why a schedule is or is not feasible, efficient, or in line with fixed decisions. It asks for explanations that "combine few causal relationships" ([Čyras et al. 2019](https://arxiv.org/pdf/1811.05437)). I found no opened study of "why does this activity start now" for named people.
- **No evidence for any number.** I found no source for "90% full", "wait of 5 days" or "slack of 2 days" as a warning level.

## 5. What other tools flag

Facts from vendor docs. The last column is my reading.

| Tool | What it shows | Configurable? | Violation apart from binding? |
|------|---------------|---------------|-------------------------------|
| MS Project | [Task Inspector](https://learn.microsoft.com/en-us/office/vba/api/project.application.taskinspector): "factors that affect the task start date", plus warnings. The [start driver](https://learn.microsoft.com/en-us/office/vba/api/project.startdriver) lists predecessor, calendar and over-allocated drivers. [Warnings](https://learn.microsoft.com/en-us/office/vba/api/project.pjtaskwarnings) are a separate list | Critical = slack [at or below a number you set](https://support.microsoft.com/en-us/project/show-the-critical-path-of-your-project-in-project) | **Yes**, closest to this note |
| Jira Plans | [Warnings](https://support.atlassian.com/jira-software-cloud/docs/troubleshoot-warnings-on-your-timeline-in-advanced-roadmaps/) for date conflicts and tickets outside their sprint. Capacity bars [turn red](https://support.atlassian.com/jira-software-cloud/docs/monitor-capacity-on-your-advanced-roadmaps-timeline/) above capacity | Each warning [on or off](https://support.atlassian.com/jira-software-cloud/docs/what-are-warnings-in-advanced-roadmaps/). No threshold on the pages I read | Violations only |
| Primavera P6 | Critical by [float limit or longest path](https://docs.oracle.com/cd/F51303_01/client_help/en_US/define_critical_activities.htm), traced back through "driving relationships" | Yes, the float limit | Binding only, on that page |
| Timefold | [Score analysis](https://docs.timefold.ai/timefold-solver/latest/constraints-and-score/understanding-the-score): which constraints are broken, how often, and by which entities | Developer code | Hard against soft score. Not "why not earlier" |

## 6. Measured at the suggested defaults

| Plan | Placed | Finish | Violations | Chain gaps ≥ 2 days | Full person on chain | One person only | Role short |
|------|--------|--------|------------|---------------------|----------------------|-----------------|------------|
| Sample, one sprint | 7 / 18 | 10 | 0 | 0 | 1 of 4 | 1 | **yes**, frontend + backend: 54 days of work, 28 free |
| Sample, Multi-sprint | 18 | **38** | 0 | 2: ORD-304, ORD-306 | 1 of 16 | 1 | no |
| + buffer 1 | 18 | 49 | 0 | 1: ORD-306 | 4 of 20 | 1 | no |
| + tax 1 | 18 | 38 | **2** tax | 2: ORD-304, ORD-306 | 1 of 16 | 1 | no |
| + buffer 1, tax 1 | 18 | 49 | **2** tax | 1: ORD-306 | 4 of 20 | 1 | no |
| + buffer 2, tax 1 | 18 | 50 | **2** overlap, **1** tax | 2: PAY-202, ORD-306 | 3 of 20 | 1 | no |
| + Cross sprints | 18 | **29** | 0 | 0 | 3 of 12 | 1 | no |
| Capacity 8 for everyone | 18 | 48 | 0 | 4, three from capacity | 0 of 20 | 1 | no |
| Made-up, 80 tickets | 80 | 68 | 0 | 3 | 3 of 49 | 0 | no |
| Made-up, 100 | 100 | 70 | 0 | 1 | 6 of 49 | 0 | no |

- **The day 38 claim still holds** at v0.25.0. The older note adds that splitting ORD-306 gives day 33. It did not try ORD-304, which gives day 29, equal to the critical path. The gap signal points at both.
- **Noisy without a filter.** "Waited 5 days or more" fires on 4 of 18 sample tickets, but 29 of 80 and 42 of 100. "90% of days taken" fires on 26 of 49 person-sprints at 100 tickets, and on 6 once limited to the chain. Slack of 2 days or less is unstable: 11 of 80 tickets, but 71 of 100.
- **Points at 85%**, today's amber level (`index.html:2546`), fires on none of these plans except capacity 8, where it fires on 7 of 20. The rule works once capacity is below the days in a sprint.
- **Runtime** of the unoptimized prototype, all signals: 1 ms for 18 tickets, 14 ms for 80, 24 ms for 100. Fine for the shown board. Do not run it for every plan on the Auto-plan diagram.

### Method

Throwaway Node scripts on an Apple M3 Pro, calling the modules in `src/`. A separate checker tested every rule in section 1. **Random boards:** 200 backlogs of 40 tickets per setting, planned three ways: Auto-plan, random hand drops with some unassigns, and a repack. The 3,000 clean boards are five settings without buffer or tax. **Made-up backlogs:** one seed; sizes 1, 2, 3, 5, 8 weighted 15, 25, 30, 20, 10; 65% chance of a dependency in the same epic, 20% of a second, 10% of one in another epic; 7 people, two with days off. An illustration, not a benchmark. I checked slack by delaying each ticket by its slack, and by one day more.

## 7. Showing it

Cues already in use (`index.html`):

| Place | Taken | Free |
|-------|-------|------|
| Bar | fill and border = epic color (`:2504`, `:2507`); hatch = tax and buffer (`:424-425`); `!` at the right = dependency violation (`:435`); shadow and lift = hover (`:2509`); dashed border = drop preview (`:2531`) | a line under the bar, the space before the bar, a left edge mark, tooltip text |
| Person row | capacity bar green, amber, red (`:400`, `:2546`); gray wash = blocked (`:417`); shake and tint = rejected drop (`:388`) | one small text label under the roles (`:396`), a mark per sprint |
| Header role strips | planned, needed, capacity, fill (`:107-131`) | a short word after the fill |
| Gate line; Epic view | dashed dark line, diamond, name (`:358-359`, `:382-383`); plain spans (`:508`) | leave both alone at first |

Use **shape and words first, color second**:

| Kind | Mark | Example text |
|------|------|--------------|
| **Violation** | the existing `!`, with a solid red outline | "Overlaps PAY-202 by 2 days" |
| **Binding** | a thin bracket in the empty space *before* the bar, with a number. Neutral ink | "2d · sprint end" |
| **Near limit** | a small open triangle and a word on the person row, no change to the bars | "△ full in sprint 1" |

- Draw the finish chain as a dark underline on its bars, on request. It is a fact, not a warning. Put the cause of every ticket in the tooltip. Mark only what passes a threshold.
- Fact: the red fill on the header strips can never show. Fill is capped at 100 (`src/role-load.js:32`, `index.html:2631`) and red needs more than 100 (`:2643`, `:2705`).

## 8. Recommendation

All inference. In order:

1. **Check for broken rules**, always on, no threshold: overlap, capacity per sprint, dependencies, sprint end, tax. Fix loopholes 1 and 2 first, or the check mostly reports ganttor's own bugs.
2. **Finish chain with gaps**, default 2 days. The strongest signal here, quiet at every size tested, and it leads to a clear action.
3. **Cause in each ticket's tooltip**, and the same replay for unplaced tickets with root causes only.
4. **Only one person can do it**, and **role short** for a single sprint.
5. **Person full**, in days, at 90%, only with a chain ticket in that sprint.

**Leave out:** points near the limit (days run out first), slack as a flag (unstable), epic switches and open epics (no level to defend), idle time (often correct), ends on the last day (normal packing). Keep long wait available but off.

Smallest config:

```json
"constraints": {
  "brokenRule": { "on": true }, "finishGap":  { "on": true, "minDays": 2 },
  "onlyOne":    { "on": true }, "roleShort":  { "on": true, "minRatio": 1 },
  "personFull": { "on": true, "minDayFill": 0.9 }, "longWait": { "on": false, "minDays": 5 }
}
```

- **`tickets.json`**: `sprint.constraints`, beside `autoPlan` and `schedule`, the same kind of setting. The loader keeps it (`index.html:722`). **Save tickets drops it** until `exportTickets` copies it (`src/graph-edit.js:345-347`).
- **`team.json`**: nothing now. Later, a limit for one person. The app never writes this file.
- **`sprint-plan.json`**: nothing. `applyPlan` reads a fixed set of fields, and findings are derived, so never save them.

### Bugs found on the way

Reproduced in Node unless marked. Nothing was changed.

- **Repack loses tickets behind a Gate.** `orderForRepack` ignores Gates (`src/unassign-recalc.js:40`), so CHK-104 is tried before CHK-102 and rejected. Loading the sample's own plan drops CHK-104, CHK-105, CHK-106, ORD-305 and ORD-306. So does any graph edit, and unassigning ORD-305. With one Gate, 150 of 200 random boards lost tickets. Without one, none did. **This is the most serious one.**
- Loopholes 1, 2, 4 and 5 above. Also, `unmetDependencies` in a saved plan always lists a Gate, because it looks the Gate up as a ticket (`index.html:900-903`; by reading only).
- With Cross sprints, a bar pushed out by blocked days can end after the last visible sprint, because `visibleSprintCount` ignores blocks (`src/sprint-horizon.js:27`).

### Decisions for the owner

- Should a buffer block a gap, or may it overlap? CONTEXT.md says it "still blocks that person".
- When a new ticket creates an epic switch for a later one, should the later one move, or should the drop be refused?
- Should lowering capacity repack, or only warn?
- Is capacity meant to be a real limit? At 13 to 26 points for 10 days it does almost nothing.

## Sources not verified

- Wiest 1964, Bowers 1995, and Kolisch, Sprecher & Drexl 1995: abstracts only, through OpenAlex. The definitions of resource strength and constrainedness come from Demeulemeester et al. 2003.
- Sprecher, Kolisch & Drexl 1995 on semi-active and active schedules ([doi](https://doi.org/10.1016/0377-2217(93)e0294-8)): the open copy was behind a bot check. The definition is from Kolisch & Hartmann.
- Not opened: Goldratt, *The Goal* and *Critical Chain* (taken from Herroelen & Leus), and Kim & de la Garza's resource-constrained critical path method, the closest published match to the finish chain.
- Nisar et al. 2013: abstract and a skim of the method. Roser et al. 2002: a preprint, one simulated system. **Search limits:** web search was not available. I used known sources, OpenAlex and vendor sites, so "I found none" means none in that search. Vendor docs were read on 26 December 2026.

## See also

- [Scheduling problem fit](scheduling-problem-fit.md): the day 38 result, and which data exists.
- [Schedule realism](schedule-realism.md): load and waiting, merge bias, switch cost.
- [Planning approaches](planning-approaches.md#5-constraints-queues-and-simulation): bottlenecks when real status data exists.
