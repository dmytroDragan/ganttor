# ganttor

Local sprint planner: dependency graph of tickets scheduled onto teammates with capacity on a Gantt board.

## Language

**Ticket**:
A unit of work with id, epic, title, story points, and dependency ids.
_Avoid_: Issue, card, story (unless quoting external tools)

**Role**:
A catalog id that names who may do work (e.g. `frontend`). Stored as `roles` string arrays on tickets and people.
_Avoid_: Job title, permission, label (labels are features)

**Unconstrained ticket**:
A ticket with missing or empty `roles`; any teammate may take it.
_Avoid_: Open ticket, unassigned role

**Dependency**:
A directed prerequisite edge: child ticket lists parent ids in `deps` (parent must be done before child).
_Avoid_: Link, blocker (unless UI copy)

**Gate**:
A stand-in for a set of tickets, stored in a `gates` array beside `tickets` as `{ id, title, deps }`. Deps are ticket ids or other gate ids, and a ticket may name a gate id in its `deps`. A gate has no points, epic, roles, or assignee. Its finish is not stored: it is the latest end among its deps, including buffer and switch tax. A dep with no assignment leaves the gate unmet. A ticket that depends on the gate may start at that finish and no earlier.
_Avoid_: Block (a block is a person's unavailable days), ticket (a gate carries no work)

**Feature**:
A named slice tag on a ticket (`features` string array). Used only for feature flags, not for epic grouping.
_Avoid_: Tag, label, epic (epic is a separate grouping)

**Priority**:
A rank on an epic or a ticket: highest, high, medium, low, or lowest. A ticket with no rank uses its epic's rank. A missing epic rank is medium. A ticket must not be more urgent than a ticket it waits on.
_Avoid_: Rank, severity, feature flag

**Feature flag**:
On/off state for one feature name in the current plan (`featureFlags`). When off, tickets whose features are all off are hidden from the working view.
_Avoid_: Toggle, filter (unless describing UI chrome)

**Projection**:
The derived ticket list for the current flags: hidden tickets omitted, deps bridged across gaps. Source backlog is unchanged.
_Avoid_: Filter result, view model (implementation jargon)

**Untagged ticket**:
A ticket with missing or empty `features`; always present in every projection.
_Avoid_: Global ticket, default feature

**Auto-plan**:
A one-click pass that schedules every remaining visible ticket onto the team through the same gate as a manual drop. Opens a diagram of the compared plans first; nothing changes until Apply. Never moves an assignment made by hand or loaded from a file. Tickets an earlier Auto-plan placed are planned again, except those a hand-placed ticket waits for.
_Avoid_: Auto-assign, optimizer, solver (implementation jargon)

**Mode**:
One way Auto-plan chooses a plan: **Default**, **Urgent first**, **Finish features sooner**, or **Fewest switches**. Default is a single run with the user's gain. Each other mode tries several epic orders at its own fixed gain, compares measured facts in a fixed order with no weights, and keeps Default's plan when nothing beats it. No mode changes a team rule. **Plan settings** names the mode the board was last planned with; changing gain (Default only), buffer or switch tax there re-plans in that mode.
_Avoid_: Strategy, profile, objective

**Constraint**:
Something that makes the graph or the current plan hard to deliver, such as an overlarge ticket or idle days before the last finish. Each kind has an on/off setting and most have a threshold, stored in `sprint.constraints`. What a kind finds is derived from the visible tickets and the board, and is never stored. A constraint is a hint: it never blocks a placement or changes a plan.
_Avoid_: Gate (a node in the graph), blocker, violation (a board that breaks a placement rule)

**Sprint crossing**:
A team setting, off by default, that works only with Multi-sprint on. A ticket may end in the next sprint if it starts inside a sprint with enough points left. A ticket longer than one sprint is still rejected.
_Avoid_: Spill, overflow

**Epic switch**:
A teammate's most recently ending scheduled ticket belongs to a different epic than the ticket being placed. Auto-plan avoids these unless the gain threshold overrides.
_Avoid_: Context switch (unless describing the goal)

**Task buffer**:
Extra working days after the estimate on every ticket. The value in **Plan settings** is a number of days, the same for every ticket. The default is 0. These days are not story points. The buffer may run past the sprint end, and it still blocks that person and dependent tickets.
_Avoid_: Padding, slack, story points

**Switch tax**:
Extra working days before the estimate when the ticket just before this placement on the same person belongs to another epic. The first ticket on a person pays none. The same epic pays none. The value in **Plan settings** is a number of days. The default is 0. These days are not story points. The tax plus the estimate must fit in the sprint.
_Avoid_: Context switch

**Block**:
A per-person inclusive calendar date range (`blocks[].start` / `end`) when that teammate cannot take work. Mapped onto working-day columns; tickets may straddle a block (work before and after). Authored capacity is unchanged; effective capacity shrinks by blocked working days in the sprint.
_Avoid_: Holiday (team-wide), busy (other tickets), dependency block
