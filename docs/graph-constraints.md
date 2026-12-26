# Graph constraints

This note asks which **constraints** can be read from the dependency graph alone, before anything is scheduled: tickets that are too large, that wait on many others, or that hold many others up. It suggests a default threshold for each and says how well it is supported.

It is research, not a spec. Nothing here is implemented. Code was checked at v0.25.0. **Fact** means read in a source or in code, or measured. **Inference** means my reading. "Abstract only" means I did not read the full paper. Constraints that need people or dates belong to the scheduler side; here I only mark the overlap.

**Update (v0.26.0):** the constraints panel and the bug fixes were built after this note. What shipped is in the [README](../README.md#constraints); the text below describes v0.25.0.

## Short answer

- **Ship four signals:** size over half a sprint, 3 or more inputs, 4 or more outputs, and a large share of the backlog downstream. On the sample they flag 4 of 18 tickets.
- **Count through gates.** A gate folds many arrows into one but removes no waiting. Counting arrows alone hides the fan-in it was made for.
- **No source gives a threshold for tickets.** The closest is one study of *epics* at one company, where delay grew faster above 4 dependencies. All defaults here are judgement.
- **Leave out** total degree, betweenness, articulation points, cross-epic edges and "top 10%" rules. They repeat other signals, miss the important ticket, or always flag something.
- **Fix first:** Split breaks a gate that waits on the split ticket (see [Surprises](#surprises-in-the-code)). "Split it" is the main advice for a large ticket, so this matters.

## 1. Definitions

All counts use the current projection, because that is what the map draws. Three ways to count:

- **Direct:** ids in `deps`. A gate counts as one.
- **Effective:** gates replaced by their tickets, through nested gates, stopping at the first ticket. `prereqTickets` already does this (`src/epic-priority.js:78`), but it is not exported.
- **Transitive:** everything upstream or downstream, at any distance.

| Signal | Definition here | What it means for a planner | Action | False alarm when |
|--------|-----------------|-----------------------------|--------|------------------|
| Overlarge | days(pts) > share x sprint days | hard to fit; one late ticket is a big delay | split | the work cannot be divided |
| Fan-in | effective inputs >= n | starts only when the *last* input is done | drop a dep, start inputs early | inputs are tiny or already done |
| Fan-out | effective outputs >= n | if it slips, n tickets slip | do it early, give it a sure owner | it is tiny and has slack |
| Downstream reach | transitive dependents >= share of backlog | much of the plan stands on it | same as fan-out | it is far from the longest chain |
| Total degree | inputs + outputs | "a busy ticket" | unclear | often |
| Redundant dep | A→C when A→B→…→C also exists | an arrow that changes no date | remove it | the middle dep may be removed later |
| Longest chain | tickets with zero slack, ignoring people | the plan cannot be shorter than this | split or reorder along it | people, not deps, are the limit |
| Articulation ticket | removing it cuts the undirected graph in two | "single point of failure" | none clear | it only holds one leaf |
| Cross-epic edge | effective edge between two epics | possible handover | agree on the order early | the same person does both |
| Betweenness | share of shortest paths through a ticket | "in the middle" | none clear | always relative |
| Isolated | no inputs and no outputs | maybe a forgotten dep | check it | the work really is independent |

Two limits of the existing tools (fact):

- **Split helps size only.** The first half keeps every input and all dependents move to the second half (`src/graph-edit.js:155-162`). Fan-in and fan-out stay the same.
- **Gate helps reading only.** `createGate` moves the deps into the gate (`src/graph-edit.js:275-293`). The ticket still waits for all of them.

### What the hard rules already cover

| Rule | Where | Is a graph finding still useful? |
|------|-------|----------------------------------|
| Cycle | blocked on edit, warned on load (`src/graph-edit.js:167`, `index.html:777`) | No. Do not repeat it. |
| Urgent waits on less urgent | red edge and red border (`index.html:2408`, `:2258-2259`) | No. |
| Longer than a sprint | `src/sprint-horizon.js:196-197` | Yes, **before** scheduling: today you learn it only on a drop or in Auto-plan. Say "cannot be scheduled", not "large". |
| More points than a person's cap | `src/sprint-horizon.js:199` | Scheduler side. It depends on who is eligible. |

## 2. Evidence

### Number of dependencies and delay

- **Strongest source.** Kula et al. modelled 2,208 epics from 185 teams at ING. The number of dependencies was among the most important of 13 measures; the model explained 67% of the variation in schedule deviation. The fitted curve bends at **4**: deviation rises 0.0138 per dependency below 4 and 0.045 above ([Kula et al. 2021, *IEEE TSE* 48(9)](https://doi.org/10.1109/tse.2021.3101192), §4.5 and Table 4).
- **Limits (inference).** These are epics between teams, not tickets in one team. It is one company, and an association, not a cause. The bend is a fitted value, not a recommended limit. The paper counts "outgoing" dependencies and does not say which direction that is, so it supports "many dependencies", not fan-out in particular.
- In the same study, people named task dependencies as a top cause of delay, through "hand-offs and waiting times between dependent teams" (§4.3).
- Relations between tasks also help to *predict* delay: adding them improved precision by 49% and recall by 28% over treating each task alone ([Choetkiertikul et al. 2015](https://doi.org/10.1109/ase.2015.55), abstract only). It gives no limit per task.

### Fan-in and merge bias

A ticket with several inputs starts at the latest finish. See [merge bias](schedule-realism.md#merge-bias). My arithmetic, for equal and independent normal inputs with standard deviation σ: the expected wait beyond the mean is 0.56σ for 2 inputs, 0.85σ for 3, 1.03σ for 4 and 1.16σ for 5. Inference: the direction is solid, but each extra input adds *less*. The theory gives no natural cut-off.

### Coordination

- "Congruence between coordination requirements and coordination activities shortened development time" ([Cataldo et al. 2006](https://doi.org/10.1145/1180875.1180929), abstract only). A later study of two companies found the same direction ([Cataldo & Herbsleb 2012](https://doi.org/10.1109/tse.2012.32)).
- More workflow dependencies went with more field defects in source files ([Cataldo et al. 2009](https://doi.org/10.1109/tse.2009.42), §6).
- Inference: these studies are about *people* who must talk to each other. An epic is not a person, so a cross-epic edge is a weak stand-in. The better test is "the two tickets have different assignees", which is scheduler side.

### Ticket size

- The Scrum Guide says items that "can be Done by the Scrum Team within one Sprint are deemed ready for selection" ([2020](https://scrumguides.org/scrum-guide.html)). That is a limit of one sprint per *team*, not half a sprint per person.
- INVEST says stories are "at most a few person-weeks" and some teams use "a few person-days" ([Wake 2003](https://xp123.com/invest-in-good-stories-and-smart-tasks/)). This is advice, not a measurement.
- Points are a rough guide to time. Over 37,440 stories in 37 projects, the correlation was strong in only 7% of projects ([Tawosi et al. 2022](https://doi.org/10.1145/3544902.3546238), abstract only). Inference: a size flag is a prompt to look, not a forecast.

### Measures that do not transfer

- **Network complexity.** The coefficient of network complexity (arcs per node) "fails to discriminate between easy and hard instances". Order strength (share of all possible precedence pairs) works better ([Demeulemeester et al. 2003, RanGen, open copy](https://lirias.kuleuven.be/retrieve/c225f72a-35a4-43c9-91cb-837770d579d1), §2). In a later study the serial/parallel indicator discriminated best of the four network measures tested ([Vanhoucke & Coelho 2021, open copy](https://biblio.ugent.be/publication/8744610/file/8745605.pdf), §5.3). All describe a *whole project* and how hard it is for a solver. None points at a ticket.
- **Code coupling.** Henry & Kafura's information-flow metrics correlated with changes in UNIX code ([1981](https://doi.org/10.1109/tse.1981.231113), abstract only). They measure data flow between procedures. I found nothing that carries this over to tickets. Only the words "fan-in" and "fan-out" transfer.

## 3. What other tools do

Facts from vendor docs, read on 26 December 2026.

| Tool | What it shows | Threshold you can set? |
|------|---------------|------------------------|
| Jira Plans | [Number of dependencies](https://support.atlassian.com/jira-software-cloud/docs/change-how-advanced-roadmaps-displays-dependencies) on a badge; line turns red when dates conflict; [warnings](https://support.atlassian.com/jira-software-cloud/docs/what-are-warnings-in-advanced-roadmaps) for off-track dependencies | Each warning on/off. No limit on the count. |
| Azure DevOps | Boards: [card style rules](https://learn.microsoft.com/en-us/azure/devops/boards/boards/customize-cards), with "Large work items: Story Points >= 20" as an example. Delivery Plans: [red icon](https://learn.microsoft.com/en-us/azure/devops/boards/plans/track-dependencies) for date conflicts | **Yes for size**, by rule. Not shown for counts. |
| Linear | [Blue line](https://linear.app/docs/project-dependencies), red when violated; filters for blocking and blocked projects | No |
| GitHub | ["Blocked" icon](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-issue-dependencies) "so you can easily identify bottlenecks" | No |
| MS Project | [Critical path](https://support.microsoft.com/en-us/project/show-the-critical-path-of-your-project-in-project) in red; "Tasks are critical if slack is less than or equal to" a number | **Yes for slack** |

Inference: tools flag *date conflicts*. On these pages none flags a high dependency count. Configurable limits exist for size and slack, so a small settings panel is normal.

## 4. Thresholds

- **Relative rules fail on this data.** Counts are small whole numbers, so there are many ties. "Top 10% by inputs" flags 6 of 18 sample tickets, all with just 2 inputs. A relative rule also flags something in a healthy backlog.
- **Absolute counts** mean the same in every backlog, and a user can predict them. **Size** is better derived from the sprint length.

| Signal | Suggested default | Basis |
|--------|-------------------|-------|
| Overlarge | days > **0.5** x sprint days | Judgement, with a reason: two such tickets never fit in one person's sprint (with Cross sprints off) |
| Fan-in | effective inputs >= **3** | Judgement. Direction backed by merge bias, number not |
| Fan-out | effective outputs >= **4** | Judgement. 3 flagged 13% of a typical synthetic backlog, 4 flagged 5% |
| Reach | >= **40%** of the other tickets, and at least **5** | Judgement. No source found |

The size rule depends on the sprint length. With the sample tickets, a 10 or 15 day sprint flags 2 and a 20 day sprint flags none. A 5 day sprint flags 11 of 18, and 2 of those are rejected by the scheduler anyway. A one-week team needs a higher share. Size against the smallest eligible person's capacity answers "who can take this?", so it belongs to the scheduler side.

## 5. Measured check

Fact: I ran a throwaway script on `data/tickets.json` through the real projection code. One backlog of 18 tickets is an illustration.

| Signal at default | All flags on (18) | `3ds` off (17) | `payments` off (16) | Both off (14) |
|-------------------|-------------------|----------------|---------------------|---------------|
| Overlarge | PAY-202, ORD-306 | PAY-202, ORD-306 | ORD-306 | ORD-306 |
| Fan-in >= 3 | none | **ORD-304** | none | **ORD-304** |
| Fan-out >= 4 | none | none | **PAY-201** | **PAY-201** |
| Reach >= 40% | CHK-101, PAY-201 | same | same | same |
| Redundant deps | 0 | 0 | 0 | 1: PAY-201→ORD-304 |
| Longest chain | 6 tickets, 29 days | 5, 26 days | 6, 22 days | 6, 22 days |
| Articulation | CHK-105, ORD-301 | same | same | same |
| Tickets with a cross-epic input | 5 | 5 | 5 | 5 |
| Betweenness, top 10% | CHK-104, CHK-105, PAY-206 | CHK-104, CHK-105 | CHK-104, CHK-105 | CHK-104, CHK-105 |

Total degree >= 5 and isolated tickets: none in any column. Direct and effective counts give the same flags here. They differ on one ticket: CHK-104 has 1 direct input and 2 effective ones, through gate G1.

What this shows:

- **PAY-201 is the best finding.** 12 of the other 17 tickets are downstream and it has no slack. It is only 2 points, so it is drawn small. Its one red edge is about priority, and nothing shows how much stands on it. Betweenness gives it **0**, because nothing comes before it.
- **CHK-101 is a mild false alarm.** It has 7 tickets downstream but 7 days of slack. Showing the slack in the tooltip would help.
- **Turning a feature off can create a finding.** With `3ds` off, PAY-206 is hidden and ORD-304 inherits its two inputs. The finding is true for the plan, but the user cannot remove a bridged dep (`index.html:1587`). The text should say "through a hidden ticket".
- **Overlarge does not mean "splitting helps".** Splitting ORD-306 shortened the plan and splitting PAY-202 did not ([measured earlier](scheduling-problem-fit.md#what-the-sample-backlog-shows)).

### Synthetic backlogs

Generated, not real. 6 epics, sizes 1/2/3/5/8 with weights 15/25/30/20/10%. Each dep goes to one of the last 6 tickets of the same epic (80%) or to any earlier ticket of another epic (20%). "Typical" tickets have 0/1/2/3/4 deps with weights 20/50/22/6/2%, "dense" 10/35/30/15/10%. The widest tickets were folded into gates, one per 25 tickets. 50 seeds, 80 tickets, median % of tickets flagged (min to max):

| Signal | Typical | Dense |
|--------|---------|-------|
| Overlarge | 10 (4-19) | 10 (4-19) |
| Fan-in >= 3, effective | 8 (0-15) | 24 (14-31) |
| Fan-out >= 4 | 5 (0-9) | 13 (8-20) |
| Reach >= 40% | 0 (0-4) | 5 (0-14) |
| Longest chain | 9 (6-28) | 11 (8-25) |
| Articulation | 30 (15-48) | 13 (1-24) |
| Cross-epic input | 23 (13-33) | 35 (24-45) |
| Fan-in, top 10% | 26 (11-34) | 19 (11-31) |
| **Any of the four defaults (mean)** | **21** | **42** |

- 60 and 100 tickets gave the same 21% and 42%. In a dense backlog the defaults are too noisy. Raising fan-in to 4 cuts it from 23% to 9% (means). This is why the numbers must be editable.
- Gates hid about 3 fan-in findings per backlog from the direct count. Total degree adds almost nothing. With limits of 3 and 4, a ticket flagged by neither has at most 2 + 3 = 5 connections.

## 6. Showing it on the map

Cues already in use (fact, `index.html`):

| Cue | Meaning | Lines |
|-----|---------|-------|
| Hue of fill, border, text | epic | 2097, 2255, 2274 |
| Node area; vertical position | points; depth in the graph | 1990, legend 238; 2002-2007 |
| Coloured glow and stronger border | ready | 2262-2263, 2267-2270 |
| Red border, red edge | priority problem | 2258-2259, 2408 |
| Dashed border, half opacity, owner badge | scheduled | 2260-2261, 2272, 2276 |
| Dark border; lift and thicker coloured edge | selected in Edit; hover | 2256-2257; 2273, 2408-2409 |
| Dashed edge | parent is scheduled | 2410, legend 224-229 |
| Top left / top right | priority icon and id / T-shirt size | 280-292, 294-296 |
| Bottom row; dark bar | points and days, or steppers in Edit; gate | 302-311; 2321 |

Colour, border style, glow, opacity and dashes are all taken. Still free: a small **text badge** on the bottom edge of the node, and a mark on an edge.

- **Badge with a number and a word:** `3 in`, `4 out`, `12 after`, `8d of 10`. Neutral ink on white, no new colour. At most one badge per node; the tooltip lists the rest and the suggested action.
- **Why text.** WCAG: "Color is not used as the only visual means of conveying information" ([1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). Graphics needed to understand the content need 3:1 contrast ([1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)). The existing ink `#514C43` on white is 8.5:1. The default edge colour is only 1.4:1, so do not use an edge tint.
- **Draw it above the node, not inside.** Nodes clip their content outside Edit (`index.html:2232`) and a scheduled node is half transparent. The Split bubble (`index.html:320`) already uses a separate layer. A 1-point node is only 52 px wide.
- **Not "!",** which the Gantt uses for a dependency warning (`index.html:435`). **On hover,** light up the counted tickets *through* the gate. Otherwise "3 in" next to one arrow looks wrong.
- **Redundant dep:** a small "not needed" label on the edge, in Edit mode only, where a click already removes it.

## 7. Recommendation

All inference. In this order:

1. **Overlarge**, with separate wording when the ticket is longer than a sprint. Cheap, clear action.
2. **Fan-in, effective.** The best theory behind it, and the gate makes it invisible today.
3. **Reach.** Found the most important ticket on the sample, and is the quietest signal.
4. **Fan-out.** Easy to explain and close to the ING evidence, but fired on nothing in the full sample.
5. **Redundant deps, in Edit mode only.** A clean-up hint, not a constraint. Off by default.

Left out:

- **Total degree:** adds only the "2 in, 3 out" case.
- **Betweenness and percentiles:** always flag something, and betweenness misses PAY-201.
- **Articulation:** up to half the map in the synthetic runs. ORD-301 fires only because of the leaf ORD-302.
- **Cross-epic edges:** a quarter to a third of tickets, and columns already show them. "Different assignees" is the better test.
- **Longest chain:** useful as a highlighted *path* on demand, not as a mark per ticket. It overlaps with the scheduler side.
- **Isolated:** normal for small independent work.

Smallest config:

```json
"constraints": {
  "size": { "on": true, "sprintShare": 0.5 }, "fanIn": { "on": true, "min": 3 }, "fanOut": { "on": true, "min": 4 },
  "reach": { "on": true, "share": 0.4, "min": 5 }, "redundant": { "on": false }
}
```

**Where it has to live** (fact): `exportTickets` writes only `sprint`, `sizes`, `epics`, `tickets` and `gates`. Inside `sprint` it keeps only `name`, `start`, `days`, `autoPlan` and `schedule` (`src/graph-edit.js:345-351`). A `constraints` block anywhere else in `tickets.json` is lost on **Save tickets**. So it needs one new line there, or its own file. Undo also copies a fixed list of fields (`index.html:1182-1199`), so threshold edits would not be undoable without a change.

## Surprises in the code

Found while checking. Not fixed. Tested by calling the modules, not in the browser.

- **Split breaks gates.** `splitTicket` rewrites the deps of tickets but not of gates (`src/graph-edit.js:159-163`), and the caller passes no gates (`index.html:1505-1515`). After splitting CHK-102, gate G1 still names `CHK-102`. The projection drops unknown ids, so G1 waits only for PAY-201 and CHK-104 silently loses a prerequisite. The dead id is also saved.
- **Split drops the ticket's own priority.** `ticketSlice` copies roles and features, not `priority` (`src/graph-edit.js:133-140`). Both halves fall back to the epic's rank.
- **Bridged edges are never red.** The priority check runs on the source backlog (`index.html:2207`), but edges are drawn from the projection. With `3ds` off and ORD-304 set to highest, the edges from PAY-203 and PAY-205 break the rule and stay grey.

## Open decisions

- Count the projection (what the map shows) or the source backlog (what the user can edit)? I assume the projection.
- Should a redundant input count towards fan-in? With both flags off, ORD-304 has 3 inputs, one of them redundant.
- Are thresholds a property of the backlog (saved with it) or of the viewer?
- Is one badge per node enough, or should all findings show?

## Sources not verified

- **Search limits:** web search was not available. I used known sources, [OpenAlex](https://openalex.org) and direct requests, so "I found none" means none in that search.
- **Abstract only:** every source marked so. The journal version of the delay study, [Choetkiertikul et al. 2017](https://doi.org/10.1007/s10664-016-9496-7), was not reachable. It may contain results per risk factor.
- **De Reyck & Herroelen 1996**, **Mastor 1970** and **Kolisch, Sprecher & Drexl 1995** (network measures): not opened, described through RanGen. **Vanhoucke et al. 2008** (serial/parallel indicator): through Vanhoucke & Coelho 2021.
- **GAO Schedule Assessment Guide** and the **DCMA 14-point check**: they may contain practice limits for long tasks and merge points. GAO returned 403 and I did not find a first-party DCMA copy, so I quote no numbers from either. **Oracle Primavera P6** and **Deltek Acumen Fuse** may offer configurable schedule checks. I could not open the relevant pages.

## See also

- [Schedule realism](schedule-realism.md): merge bias and estimate error.
- [Scheduling problem fit](scheduling-problem-fit.md): which ticket is worth splitting, and what data is missing.
- [Planning approaches](planning-approaches.md): bottlenecks and queues. [CONTEXT.md](../CONTEXT.md): **Gate**, **Projection**.
