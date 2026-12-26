---
name: verify-plan-packing
description: "Check that ganttor's planAssignment never overlaps one person, never starts a ticket before a scheduled dependency or gate ends, never exceeds effective sprint points, and respects sprint boundaries. Use when a change touches src/sprint-horizon.js placement, gates, dependency ends, sprint crossing, buffer/switch-tax packing, or the capacity gate."
---

# Verify plan packing

A placed ticket never starts before a scheduled dependency or gate member ends (including its switch tax, work, buffer, and blocked days via `partEnds`), never overlaps another ticket on the same person, never starts on a blocked day, never pushes that person's effective sprint points over capacity in the sprint where it starts, and never lets work+tax run past its sprint end (or past the horizon end when `crossSprint` is on with `maxSprints > 1`). Under `strict: true`, a ticket with any unscheduled direct or gated dependency is rejected rather than placed. A break shows work on the board that cannot happen, or a sprint that looks feasible when it is over capacity.

The check runs the real `planAssignment` in `src/sprint-horizon.js`. JavaScript in this repo has no installed verifier, so the check is a deterministic seed generator and invariant checker over that function rather than a separate model of it. Read a passing or failing result with `/statechart` only when the check is a TLA+ model. This one is not.

## When a change touches the verified code

The covered code is `planAssignment`, `placeInSprint`, `partEnds`, `spanEnd`, `skipBlocked`, `usedInSprint`, `effectiveCap`, `blockDaySet`, `blockedInSprint`, `dependencyEnd` (where a dependency gets its end), and `take` in `src/sprint-horizon.js`. Last confirmed against commit `d9c6481b276c7d735b394332a1384465cea10bf7` (after gates `8f6e48b`, sprint crossing `8958f53`, and buffer-aware gap overlap checking `cc823b1`; `dependencyEnd` moved out of `planAssignment` later and was confirmed then). If those functions change again, re-read them against this skill before trusting a pass. Move the recorded commit forward only after you confirm the check still describes the code at the new commit.

## Run

From the repo root:

```bash
node .cursor/skills/verify-plan-packing/check.js
```

Exit 0 prints `ok — plan packing invariants, 200 single-sprint + 200 horizon seeds`. A failure is an assertion whose message names the ticket ids, sprint index, person, starts, and ends. No install step. Node is the runtime the tests already use.

## What a failure means

The message is a real placement (or missed rejection) the function returned.

- `starts at … before … ends at …` means a child was stored with `start` earlier than a direct or gated dependency's `partEnds(...).end`.
- `placed despite unmet deps` or `placed while dependency … is unscheduled` means `strict: true` failed to block an unscheduled ticket or gate member.
- `overlaps` means two occupied `[start, partEnds.end]` intervals on the same person share time.
- `planned … pts over cap` means the sum of placed `pts` starting in that sprint exceeded `effectiveCap`.
- `work ends at …, past limit` or `starts in sprint … outside` means work+tax ran past the allowed sprint or horizon limit.
- `starts on blocked day` means a ticket started on a blocked calendar day.

A failure after an intended change to a rule is a modeling mismatch only when the new rule is supposed to allow that case. Say so and update the check. Do not loosen the assertion to keep the command green.

## Scope

- **200 single-sprint seeds** on one person (`cap` 20, 1 sprint of 10 days, 2–5 tickets, points 1–3, `daysOf(pts) = pts`, dependencies on earlier ids).
- **200 multi-sprint horizon seeds** on two people (`cap` 6–24, 1 or 3 sprints of 10 days, 5–10 tickets with points 1/2/3/5/8 across 2 epics, direct deps and up to 2 gates including nested gates, `taskBufferDays` 0–2, `epicTaxDays` 0–2, `crossSprint` on/off, 1–3 blocked days on `p1` in half the seeds, placed in a shuffled pass then an id-ordered pass to exercise strict blocking and gap-filling).
- **Explicit cross-person direct + gated chain** with `taskBufferDays: 1` (proves waiting on another person's work+buffer through a gate and strict blocking when a gate member is unplaced).
- **Explicit cross-sprint capacity-boundary case** (sprint 0 calendar-full via buffer with points left, sprint 1 at point capacity with days left; proves crossing cannot bypass sprint 1's capacity gate).

Not covered: roles, `strict: false`, non-integer `daysOf`, `endsPastSprint`, `AutoPlan.autoPlan` (priority/critical-path/switch-gain selection), `UnassignRecalc.repackAssign`, `GraphEdit.refreshAssign`, feature-flag projection, and `src/constraints.js`. A pass is this bound, not the whole planner.

## Prove a break reaches the check

To confirm the check can fail, temporarily apply any of these breaks in `src/sprint-horizon.js`, run the command, expect exit 1, and restore the file so the command passes again:

1. In `placeInSprint`, change `spanEnd(cursor, dur + buffer, blocked)` to `spanEnd(cursor, dur, blocked)` → fails with `overlaps`.
2. In `planAssignment`'s `depEnd`, comment out the `(g.deps || []).forEach(...)` loop → fails with `placed despite unmet deps`.
3. In `placeInSprint`, remove `if (stop !== sprintEnd && cursor >= sprintEnd) return null;` → fails with `planned … pts over cap`.
4. In `planAssignment`'s `depEnd`, return `0` instead of `partEnds(a.start, a, depBlocked).end` → fails with `starts at … before … ends at …`.
