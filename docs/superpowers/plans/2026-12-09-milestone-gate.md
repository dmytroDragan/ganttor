# Milestone gate

A gate stands in for a set of tickets. A later ticket depends on the gate instead of listing every ticket in the set. The graph draws the gate as one horizontal bar under those tickets. The Gantt draws a diamond and one dashed vertical line on the day the last of them finishes.

The look is span and hairline. The other two studies are in `scratch/milestone-gate/index.html`. That page is throwaway. Do not ship it.

Three PRs, in this order. `gate-graph` and `gate-gantt` both edit `index.html`, so they stay in series. `gate-graph` and `gate-gantt` change an interaction and wait for review before merge.

1. `gate-schedule` branches from trunk.
2. `gate-graph` waits for `gate-schedule`.
3. `gate-gantt` waits for `gate-graph`.

## Term

A **gate** has an id, a title, and `deps`. The deps are ticket ids or other gate ids. A gate has no points, no epic, no roles, and no assignee. Tickets may name a gate id in `deps`.

Do not call it a block. A block is a person's unavailable days.

The date is not stored. It is the latest finish among the deps, using the same end a ticket already uses, including buffer and switch tax. A dep with no assignment means the gate is unmet. A ticket that depends on the gate may start at that finish and no earlier.

## Out of scope

Folding a subset of one ticket's deps. Rewriting a second ticket that happened to share the same deps. A per-person mark instead of the full-height line. A milestone row.

---

### gate-schedule

- [ ] Depends on trunk.
- [ ] Files: `src/sprint-horizon.js`, `src/graph-edit.js`, `src/feature-flags.js`, `test/gates.test.js`, `package.json`, `CONTEXT.md`.
- [ ] Bump `package.json` from `0.13.0` to `0.14.0` and add `test/gates.test.js` to the `test` script.
- [ ] Add `CONTEXT.md` term **Gate** with the meaning above. Avoid the word block for this object.

The change. `tickets.json` gains a `gates` array beside `tickets`. Each gate is `{ id, title, deps }`.

`GraphEdit.createGate(tickets, gates, childId, title)` builds the next gate id (`G1`, `G2`, …), rejects an id that matches a ticket, copies that child's `deps` onto the gate, and sets the child's `deps` to the gate id only. `wouldCycle` and `findCycles` walk tickets and gates as one graph. `exportTickets` writes `gates` and omits the key when the array is empty.

`SprintHorizon.planAssignment` reads `opts.gates`. A dep that is a gate id contributes the max finish of that gate's deps, not `assign[gateId]`. An unscheduled member is unmet. The blocked text names the gate title and the unscheduled member ids. Auto-plan does not grow a second path. It already calls `planAssignment`.

`FeatureFlags.projectGates(gates, tickets, featureFlags)` bridges hidden members the same way `bridgeParents` bridges hidden tickets. A gate id on a ticket stays. A gate is always in the projection. Hidden members do not.

- [x] Unit. `npm test` covers these cases. A child of a gate cannot start before the latest member finish. An unscheduled member blocks the child and names that member. Buffer on a member pushes the gate. A gate folded from a child does not cycle. A gate id that matches a ticket id is rejected. A hidden member is bridged inside the gate, and the child still depends on the gate.
- [x] Live. No screen in this PR. The pass is the unit list above, run with `npm test`. 12 files, 0 failures.
- [x] Perf. On a 40-member fixture, time 1000 calls of `planAssignment` for the trunk shape (the child lists 40 tickets) and then the gate shape (the child lists the gate). Fail if the gate median is more than 1.5 times the trunk median. Measured trunk 14250 ns, gate 9083 ns.

### gate-graph

- [ ] Depends on `gate-schedule`.
- [ ] Files: `index.html`, `test/graph-edit.test.js` if the fold action needs another assertion, `data/tickets.json` only when a load fixture is required for the live check.

The change. Load and save `gates` with the backlog. In Edit, a selected ticket that has deps shows **Gate**. Activating it asks for a title and runs `createGate`. The graph then shows one bar and the child has one incoming edge.

Layout. A gate's depth is one past its deepest dep. Its bar spans the left of its leftmost member to the right of its rightmost member, in that depth band, and sits below every member. Two gates that would overlap stack. The gate is a node in the existing `nodes` list with `kind: "gate"`, not a second overlay. The edge loop resolves gate ids the same way it resolves ticket ids.

- [ ] Unit. `npm test` still passes. The fold action's result is already covered in `gate-schedule`. Add a test only if this PR changes that result.
- [ ] Live. Serve with the verify-ganttor launch on port 8765. Turn Edit on, select a ticket that has deps, activate **Gate**, enter a title. Pass when that ticket lists only the new gate id, the gate lists the old deps, and the screen shows one horizontal bar under those tickets with one edge into the child. Drive it in the browser. A screenshot alone is not the pass.
- [ ] Perf. Time `layout()` on 100 tickets, then on the same tickets plus one gate of 40 members. Fail if the gate median is more than 1.5 times the trunk median, or if the gate rect overlaps a member rect.

### gate-gantt

- [ ] Depends on `gate-graph`.
- [ ] Files: `index.html`, `README.md`.

The change. For each gate whose every projected member is assigned, compute the same finish `planAssignment` uses. Draw one diamond in the day header and one dashed vertical line through the day tracks at that x. The line is one element per gate, not one per person. A chip with the title sits to the left of the line. An unmet gate draws nothing. A child bar starts on that line.

Update `README.md` with the gate, the **Gate** control, and the Gantt line.

- [ ] Unit. `npm test` still passes.
- [ ] Live. On port 8765, assign every member of a gate and then the child. Pass when `getBoundingClientRect` says the line's x equals the child bar's left and equals the latest member bar's right, within 2px. A person who is not in the gate still has the line across their row. Clear one member and the line is gone.
- [ ] Perf. Fail if the DOM has more line nodes than gates. Do not add a render-time budget beyond that.

## Still unproven

Packing a gate on the real board. That is the live box on `gate-gantt`. Chip collision when two gates fall on the same day. Folding a subset of deps.
