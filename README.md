<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="ganttor logo" width="32" height="32" align="absmiddle">
  </picture>
  ganttor
</h1>

[![npm version](https://img.shields.io/npm/v/ganttor?style=flat-square)](https://www.npmjs.com/package/ganttor)
[![GitHub release](https://img.shields.io/github/v/release/dmytroDragan/ganttor?style=flat-square)](https://github.com/dmytroDragan/ganttor/releases)

Most sprint planning tools miss the link between dependencies and capacity — that is why **ganttor** exists.

Local sprint planner: drag tickets from a dependency graph onto teammates and watch capacity fill on a Gantt board.

![ganttor: an auto-planned board with the ticket map on the left and the team timeline on the right](assets/demo.png)

## See it

**Guide** — six steps from backlog to saved plan. Check the map before planning, then check the plan:

![The Guide rail lists map constraints, runs Auto-plan, then lists what the plan causes](assets/guide.gif)

**Auto-plan modes** — compare whole plans before anything changes. Each dot is a plan, up and right is always better, and every number is better or worse than Default:

![Auto-plan: the dots move as Multi sprint and the buffer change, a click on a mode opens its card, and Apply fills the board](assets/auto-plan.gif)

The card shows what a mode gains and what it costs:

<img src="assets/auto-plan-card.png" width="560" alt="Spider card for Fewest switches: green where it beats Default, red where it is worse">

**Constraints** — see what makes the graph or the plan hard to deliver, with the reason in words. A longer ring means more constraints:

![Tickets with amber and red warning rings, and the Constraints panel with thresholds and findings](assets/constraints.png)

**Epic Gantt** — see the board by epic and feature instead of by teammate:

![Epic Gantt with one bar per epic and per feature](assets/epic-gantt.png)

**Drag and drop** — tickets glow when their dependencies are already scheduled. Drop one on a teammate and the next ones light up:

![Dragging ready tickets from the dependency graph onto teammates](assets/drag-and-drop.gif)

**Edit mode and priority** — step story points (−/+), or select a ticket to raise or lower its priority, split it, or fold its dependencies into a gate. A red arrow means urgent work waits on something less urgent:

<img src="assets/graph-edit.png" width="560" alt="Graph edit mode with priority icons, points steppers and a red arrow through the Checkout ready gate">

**Feature flags** — turn a slice off; those tickets leave the map and deps bridge across the gap:

![Feature flags on the dependency graph](assets/feature-flags.png)

**Timeline and capacity** — bars across working days, utilization per teammate, and the tickets not planned yet beside them:

![Timeline view with the not-planned-yet tray and per-person capacity](assets/gantt-capacity.png)

## What you get

- **Three views** — **Map**, **Both** and **Timeline** in the header. Timeline gives the Gantt the whole window and lists the tickets not planned yet beside it, ready ones first, so you can still drag them onto people. Esc returns to Both  
- **Guide** — an optional rail that walks through six steps: shape the backlog, set up the team, check the map, plan the work, check the plan, save or open. The map check lists what to look at before planning; the plan check lists what the plan itself causes, such as idle gaps, full people and late starts. The screen follows the step; the controls are the same ones  
- **One file** — the menu under the sprint name has **Open** and **Save** (⌘S). One `.ganttor.json` file holds the tickets, the team and the plan. The header shows when there are unsaved changes  
- **Dependency graph** — tickets by epic, arrows for parent → child, pending vs scheduled deps  
- **Ready-ticket highlight** — unblocked work glows so you know what can go next  
- **Feature flags** — optional `features` on tickets; toggle slices off the map/Gantt (deps bridge across gaps)  
- **Role limits** — optional `roles` on tickets; only teammates sharing a role can take them (unconstrained = anyone); with multiple roles in `team.json`, the **pts planned** menu shows planned points and room **per role**  
- **Edit team** — **Edit** above the timeline (**By person**), or in the Guide's team step. Only while it is on can you change a teammate's name, roles and points per sprint, and add or remove teammates. Turn on **Block days** there to block or free a day by clicking it in a teammate's row. Changing roles or blocked days keeps every ticket on its day if it still fits; otherwise it moves, or leaves the board, and a message names it. While **Block days** is on, a click on a bar changes the day under it instead of unassigning the ticket  
- **Add teammate** — in **Edit team**, opens a popup for a name and roles from the `team.json` catalog; leave every role unchecked for an unconstrained teammate  

- **Drag-and-drop assign** — drop onto a teammate; start day respects capacity, gaps, deps, and roles  
- **Block day ranges** — optional per-person calendar `blocks` in `team.json`; gray on the Gantt, work can straddle (like weekends), effective capacity shrinks for those days  
- **Auto-plan** — opens a full-screen diagram that compares **Default** (Auto-plan with your `gain`) with three modes: **Urgent first**, **Finish features sooner** and **Fewest switches**. Each dot is one plan, both axes are selectable, and up and right is always better. Click a mode for its spider card: green is better than Default, red is worse. Gain, buffer, switch tax and Multi sprint can be tried on the diagram, and the dots move as you change them. A plan that leaves tickets out moves to a grey **not all fits** strip. Nothing changes until **Apply**, which also applies those settings and is one ⌘Z step; **Cancel** changes nothing. Every mode schedules every remaining ticket onto the team (roles, capacity, deps respected). Ready tickets go by priority, then critical path. A gate counts in that path. Teammates stay on one epic unless switching finishes at least `gain` days earlier. **Plan settings** then shows the applied **mode** with its settings: buffer, switch tax, and gain when the mode is Default. Changing one re-plans the board in that mode. Tickets placed by hand keep their teammate  
- **Task buffer and switch tax.** Day counts in **Plan settings** (**Buffer**, **Switch tax**), both default 0. Buffer adds that many days after the estimate on every ticket. Switch tax adds that many days before the estimate when the previous ticket on that person is another epic. Neither counts as story points. **Save** keeps them in the project file. `sprint.schedule` in `tickets.json` stores the pair.
- **Graph Edit** — step story points, add/remove deps (cycles blocked), **Split** (bubble on the selected ticket) breaks it into two smaller chained tickets, **Gate** (bubble on a selected ticket that already has deps) folds those deps into one gate, **+ New ticket** popup (epic, id, title, pts, roles, features, deps); plan refreshes after each change; new tickets are included in **Save**
- **Gate** — a named finish with no story points. The graph draws one bar under the tickets it waits on; the Gantt draws one dashed line on the day the last of them finishes, across every row. A ticket that depends on the gate cannot start earlier. The sample backlog has **Checkout ready**: CHK-104 waits on that gate instead of listing CHK-102 and PAY-201 itself.  

- **Gantt + capacity** — per-person bars, utilization, planned vs team capacity  
- **Epic priority** — each epic is highest, high, medium, low, or lowest, shown as a chevron (equals for medium) on the graph column and the Epic Gantt row. A ticket with no priority uses its epic. In **Edit**, the icon raises a ticket or an epic one step, and **−** lowers it. For a ticket, both sit above the selected card, next to **Split** and **Gate**; for an epic, they stay in its header or row. Raising also raises anything that ticket waits on. Lowering also lowers every ticket that waits on it. A gate has no rank, so that rank keeps going through the gate, including past a ticket that is already low enough. An edge that already breaks that rule is red. **Save** writes `epics[].priority` and `tickets[].priority`. Auto-plan places a higher rank first.
- **Epic Gantt** — **By person | By epic** above the timeline. Epic rows are one span from the first scheduled day of that epic to the last. Each feature is then its own row, collecting every scheduled ticket with that name from any epic; the bar color is the epic. A ticket with two features appears on both rows. Untagged tickets stay on the epic span. The gate line stays. Capacity, blocked days, and drop-to-assign stay on By person.  
- **Constraints** — the header button shows how many things make the graph or the plan hard to deliver, and opens a panel to switch each check on or off and set its threshold. Tickets on the map get a label for each constraint and a ring with one segment per constraint, so a longer ring means more of them. Amber is a warning; red is a priority conflict. Idle days before the last finish get a bracket on the Gantt, and a teammate with no spare days gets a `△` label. It only points things out: it never blocks a drop or changes a plan. **Save** keeps the settings. See [Constraints](#constraints)  
- **Cross sprints** (in **Plan settings**, with Multi sprint on) — a ticket may start in one sprint and end in the next. It must still start inside a sprint with enough points left, and its points count in that start sprint. Off by default; saved as `sprint.crossSprint` in `sprint-plan.json`.
- **Multi sprint, undo/redo, save/load** — plan beyond one sprint, ⌘Z history, one project file, and separate exports of `sprint-plan.json` / `tickets.json`
- **Zoom** — **− / +** above the ticket map scales the whole map; **− / +** above the timeline makes the day columns narrower or wider. Days always fill the window, so **−** changes nothing once they all fit

## Try it

With Node 22.13 or later, in the folder that holds your files:

```bash
npx ganttor
```

Then open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). Only your machine can reach it.

ganttor picks up its files from that folder:

- your project file, `<name>.ganttor.json`, when there is exactly one;
- otherwise `tickets.json`, `team.json` and `sprint-plan.json`.

Without any you get the sample backlog and team. Flags point at other files, and win over the folder:

```bash
npx ganttor --project release.ganttor.json
npx ganttor --tickets t.json --team asa.json --plan week-32.json
```

In Chrome or Edge, **Save** the project file into that folder once; later saves update it, and a reload shows it.

From a clone: `npm install` once, then `npm start` (flags go after `--`). `PORT` changes the port. React is served locally; only Google Fonts uses the network.

1. Sample checkout backlog ships in `data/tickets.json` and `data/team.json` — reload to fetch. Your own files replace it, as above.  
2. Drag a glowing (ready) ticket onto a teammate; click a Gantt bar to unassign.
3. Click **Auto-plan…** to open the diagram. Try gain, buffer, switch tax or Multi sprint, click a mode to read its card, then **Apply** or **Cancel**. Teammates stay on one epic unless switching finishes at least `gain` days earlier (see [docs/gain-and-skew.md](docs/gain-and-skew.md)). `buffer` and `switch tax` are day counts in **Plan settings**. One ⌘Z undoes the whole run, and one ⌘Z also undoes a buffer or switch-tax change.
4. Use the **Features** menu above the map to hide a slice (e.g. turn off `3ds`); deps bridge across hidden tickets.  
5. Choose **Edit** above the map to change estimates or dependencies, or **+ New ticket** for a new backlog row.  
6. Turn on **Multi sprint** in **Plan settings** when work won’t fit in one sprint.  
7. **Save** (⌘S) keeps everything in one file. Not sure where to start? Choose **Guide**.

## Data files

| File | Role |
|------|------|
| `data/tickets.json` | Sprint meta (optional `sprint.autoPlan.switchGainDays`, optional `sprint.schedule.taskBufferDays` and `sprint.schedule.epicTaxDays`, optional `sprint.constraints`), epics (`id`, `name`, `hue`, optional `priority`), sizes, tickets (`id`, `epic`, `title`, `pts`, `deps`, optional `priority`, optional `features`, optional `roles`), optional `gates` (`id`, `title`, `deps`) |
| `data/team.json` | Role catalog (`roles` ids) + people (`id`, `name`, `roles`, `capacity`, optional `blocks: [{ start, end }]` ISO dates) |
| `<sprint>.ganttor.json` | What **Save** writes: `{ ganttor: 1, tickets, team, plan }`, each part in the format of its own file |
| `sprint-plan.json` | Optional saved schedule (`gantt`, `capacityPlan`, totals, optional `featureFlags`) |

Reload reads from disk as described under [Try it](#try-it). **Export only the tickets** / **Export only the plan** download the separate files — move them into that folder when you want a reload to pick them up. If the JSON files cannot be read, the app falls back to built-in sample data.

**Save writes one file.** In browsers that can write files (Chrome, Edge) the first Save asks where to put it and later ones update that file. Elsewhere each Save downloads a copy.

**Exports do not replace the originals.** An export only creates a new file in your browser's download folder. The app never overwrites `data/tickets.json` or `sprint-plan.json`; copying a downloaded file over the original (or keeping both) is left to you.

### Save / load (short)

- **Open** (or dropping files anywhere on the page) takes a project file, or any mix of the separate tickets, team and plan files, and recognises each by its content. Opening tickets or a team starts a fresh undo history and asks first when there are unsaved changes. Opened without a plan, they keep the current schedule where its tickets and people still exist. A plan on its own is one ⌘Z step.  
- The project file also keeps buffer, switch tax and gain as they are set now, so the plan reopens as it was. The applied mode name is not saved.  
- Tickets with no `roles` (or `[]`) can go to anyone; otherwise the teammate must share **at least one** role id. Mismatch hard-blocks assign (same as over-capacity). Edit a ticket's roles in JSON and a teammate's in **Edit team**; the Gantt shows person roles and ticket tooltips show required roles.  
- Optional person `blocks` (`start`/`end` ISO dates, same day = one day) gray that row on the Gantt; work may straddle; effective capacity is `floor(cap × availableWorkingDays / sprintDays)`. Edit blocks with **Block days** in **Edit team**, or in JSON.  
- The plan stores **who/when** (and `featureFlags`), not the backlog. `tickets.json` stays source of truth for titles, pts, deps, `features`, and `roles`.  
- On load, **duration is recomputed** from current story points → days (saved `durationDays` is ignored). Buffer and switch tax amounts come from `tickets.json`; with a tax set, the plan records which tickets paid it (`switchTaxDays`).  
- Rows that don’t match a ticket or person are skipped. Every ticket **stays on its saved day**; one that no longer fits there (role, capacity, deps, blocked days, a longer estimate) moves to the first day that works, or leaves the board if none does.  
- **Save** and **Export only the tickets** always write the full backlog: every ticket with its original `deps`, `features`, and `roles`, whether features are on or off, plus `gates` when the backlog has any. Plan totals still omit hidden tickets and use bridged deps.  
- Auto-plan gain comes from `sprint.autoPlan.switchGainDays` in `tickets.json` (default `2`). Change it on the Auto-plan diagram, or in **Plan settings** while the mode is Default; it affects only Default. The other modes use a fixed gain (`2`, `0`, `99`). The tickets export keeps the JSON `sprint.autoPlan`.
- Task buffer and switch tax come from `sprint.schedule` in `tickets.json` (`taskBufferDays`, `epicTaxDays`, each default `0`). Edits in **Plan settings** are written to the project file, but not to the tickets export, which keeps the JSON `sprint.schedule`. On an auto-planned board, changing either day count re-plans it in the shown mode. Otherwise it repacks the board, and a ticket that no longer fits leaves it. The mode name is not saved in `sprint-plan.json`, so a loaded plan starts with none.
- Constraint settings come from `sprint.constraints` in `tickets.json`. Panel edits last for the session, and **Save** and the tickets export write them. The findings are worked out from the current board and never saved.
- Put an exported `sprint-plan.json` in the folder ganttor runs from to auto-load it on startup, or use **Open**.
- The menu under the sprint name shows `Plan: <file name>` for the last loaded plan, so you can tell several saved plans apart.

### Constraints

Set in the panel, or in `tickets.json` under `sprint.constraints`. A missing or invalid value uses the default.

```json
"constraints": { "size": { "on": true, "limit": 8 }, "degree": { "on": false, "limit": 5 } }
```

| Key | Flags | Default `limit` |
|-----|-------|-----------------|
| `priority` | A ticket that waits on a less urgent one, directly or through a gate. Explains the red outline and arrows, which stay when this is off | none |
| `size` | A ticket with this many story points or more | 8 (points) |
| `fanIn` | A ticket that waits directly for this many tickets | 3 |
| `fanOut` | A ticket this many tickets wait for directly. Cleared once it starts as early as its inputs allow | 4 |
| `degree` | Inputs plus outputs. Off by default | 5 |
| `reach` | A ticket that this share of the other tickets comes after, directly or later (at least 5 tickets). Cleared once it starts as early as its inputs allow | 40 (% of tickets) |
| `onlyOne` | A ticket only one teammate, or nobody, has the role for | none |
| `finishGap` | Idle days on the chain of tickets that sets the last finish, with the cause when it is known: sprint end, capacity or days off | 2 (days) |
| `personFull` | A teammate on that chain with this many free days or fewer left in a sprint (0 is allowed) | 1 (free day) |

Tickets behind a gate count as direct inputs. Hidden tickets do not count. The thresholds are judgement, not measured limits; the reasoning is in [docs/graph-constraints.md](docs/graph-constraints.md) and [docs/schedule-constraints.md](docs/schedule-constraints.md).

## Tests

```bash
npm install            # once: React, plus lint and browser-test tools
npm test               # logic, and the whole component without a browser
npm run test:browser   # drag and drop, dialogs and downloads in your installed Chrome
npm run lint           # complexity limit of 15, undefined and unused names
```

CI runs all three on every pull request. Functions that were already over the limit are listed in `eslint-suppressions.json`; the list should only get shorter.

## Code map

`index.html` is the template only. There is no build step: it loads the files in `src/` as plain scripts, and the tests load the same files in Node.

| Files | What they do |
|-------|--------------|
| `sprint-horizon.js`, `auto-plan.js`, `plan-modes.js`, `unassign-recalc.js` | Placement rules and Auto-plan |
| `graph-edit.js`, `feature-flags.js`, `epic-priority.js`, `constraints.js` | Backlog edits and checks |
| `board.js` | What each board action does to the plan |
| `plan-file.js`, `project-file.js` | Reading and writing the JSON files |
| `graph-layout.js`, `graph-*-order.js`, `graph-edge-arrow.js`, `epic-gantt.js`, `role-load.js`, `unplanned.js` | Positions and totals |
| `graph-view.js`, `gantt-view.js`, `guide-view.js`, `chrome-view.js`, `plan-diagram.js` | What the screen shows |
| `app.js` | The component: state, user actions, messages |
| `runtime.js` | Template renderer (`<x-dc>`, `<sc-if>`, `<sc-for>`, React 18) |

## Releasing

Set the new version in the PR with `npm version <x.y.z> --no-git-tag-version`, then merge. On merge to `main`, `.github/workflows/release.yml` creates the tag `v<x.y.z>` and a GitHub Release when that version is not tagged yet, then runs the checks and publishes to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers), so no token is stored. A merge without a new version does nothing. Pushing a `v*` tag by hand still runs `.github/workflows/publish.yml`.

## License

MIT — see [LICENSE](LICENSE).
