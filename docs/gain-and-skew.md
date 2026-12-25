# Gain

Gain is the knob of Auto-plan's **Default** mode. The other modes use a fixed gain: Urgent first `2`, Finish features sooner `0`, Fewest switches `99`. It decides when a teammate who is already working on an epic should be passed over for a teammate who can finish the ticket sooner. It only affects Auto-plan. Manual drag-and-drop ignores it.

Source: `src/auto-plan.js` (`DEFAULTS`, `place()`). Design: [auto-plan design](superpowers/specs/2026-10-12-auto-plan-design.md).

The load-balance knob (header `skew >`) was removed in v0.11.0. Over-capacity is still a hard reject in the placement gate.

## The knob

| Knob | Input | `tickets.json` key | Default | Switch when |
|------|--------------|--------------------|---------|-------------|
| Gain | **Default gain** on the Auto-plan diagram | `sprint.autoPlan.switchGainDays` | `2` days | the sticky teammate would finish at least this many days later than the best candidate (`≥`) |

Gain is a non-negative number. "Sticky" means a teammate whose latest-ending ticket is on the same epic as the ticket being placed.

## How a ticket is placed

For each unassigned ticket, highest priority first and then critical path, Auto-plan does this:

1. Ask every teammate for a placement that respects roles, capacity, dependencies and the sprint horizon.
2. `best` is the candidate with the earliest finish. Ties go to same-epic teammates, then to lower sprint load, then to team order.
3. `stay` is the earliest-finishing teammate already on this epic. If there is none, or `stay` is `best`, Auto-plan takes `best`.
4. Otherwise Auto-plan takes `stay` when `stay.finish − best.finish < switchGainDays`, and `best` when the gap is at least the gain.

Gain compares finishes that already include task buffer and switch tax.

`switchGainDays = 0` is pure earliest finish, because `best` finishes no later than `stay`. The examples below use buffer 0 and switch tax 0.

## Example 1: gain decides

Setup: Ann and Ben both have capacity 20. Ann is on epic `Y` and finishes `Y0` (6 pts) on day 6. Ben is on epic `X` and finishes `X0` (2 pts) on day 2. Next is `Y1` (epic `Y`, 2 pts, no dependencies).

| Candidate | Start | Finish | Epic |
|-----------|-------|--------|------|
| Ann | day 6 | day 8 | same (`stay`) |
| Ben | day 2 | day 4 | switch (`best`) |

The finish gap is 4 days.

| Gain | Result |
|------|--------|
| `99` | Ann, day 6. The gap is below 99. Ann's higher load does not matter. |
| `2` | Ben, day 2. The gap of 4 is at least 2. |
| `4` | Ben, day 2. Equal counts as "at least". |

## Example 2: gain at zero

Ann finishes `Y0` (8 pts) on day 8. Ben finishes `X0` (2 pts) on day 2. Next is `Y1` (2 pts). The gap is 6 days. Gain `0` gives the ticket to Ben.

## Example 3: roles can block the switch

Ann has the `frontend` role and holds `Y0`. Ben has `backend`. `Y1` needs `frontend`.

With gain `0`, Ann still gets `Y1`. Ben cannot take a frontend ticket, so Ann is the only candidate. Gain can only move work between teammates who are both allowed to do it.

## Things that do not happen

- **Existing assignments do not move.** Auto-plan only appends.
- **A ticket that is too big for every teammate is skipped,** not forced onto the sticky teammate. The skipped summary shows the hint (`Over capacity`, `Blocked`, `Past sprint`, `Wrong role`).
- **Manual drops ignore gain.** Drag-and-drop uses the normal earliest-start rule.

## Where the value comes from

- `src/auto-plan.js` default: gain `2`.
- `data/tickets.json` may set `sprint.autoPlan.switchGainDays`. A missing key falls back to `2`.
- The Auto-plan diagram starts from that value. **Apply** keeps a changed gain for the session; **Cancel** drops it. While the board's mode is Default, the header has the same gain field, and changing it re-plans the board. Save tickets keeps `sprint.autoPlan` from the JSON.

## Tests

`test/auto-plan.test.js` covers stickiness, gain, and the rule that existing assignments are untouched. `test/plan-modes.test.js` covers the modes and their constraints, and `test/plan-diagram.test.js` the comparison shown on the diagram. Run them with `npm test`.

## See also

- [README](../README.md): Auto-plan overview.
- [CONTEXT.md](../CONTEXT.md): definitions of **Auto-plan** and **Epic switch**.
