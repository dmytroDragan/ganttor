---
name: verify-plan-packing
description: "Check that ganttor's planAssignment never overlaps one person, never starts a ticket before a scheduled dependency ends, and never exceeds sprint points. Use when a change touches src/sprint-horizon.js placement, dependency ends, or the capacity gate."
---

# Verify plan packing

A placed ticket never starts before a scheduled dependency ends, never overlaps another ticket on the same person, and never pushes that person's sprint points over capacity. A break shows work on the board that cannot happen, and a sprint that looks feasible when it is over capacity.

The check runs the real `planAssignment` in `src/sprint-horizon.js`. JavaScript in this repo has no installed verifier, so the check is a generator over that function rather than a model of it. Read a passing or failing result with `/statechart` only when the check is a TLA+ model. This one is not.

## When a change touches the verified code

The covered code is `planAssignment` in `src/sprint-horizon.js`, plus `partEnds` where a dependency or a busy interval gets its end. Last confirmed against the working tree on top of commit `ca24a9f4d31ff2e80546a44caeadf0d7b1805d04`, after `partEnds` replaced a plain `start + days` end. If those lines change again, re-read them against this skill before trusting a pass. Move the recorded commit forward only after you confirm the check still describes the code at the new commit.

## Run

From the repo root:

```bash
node .cursor/skills/verify-plan-packing/check.js
```

Exit 0 prints `ok — plan packing invariants, 200 seeds`. A failure is an assertion whose message names the ticket ids, the starts, and the ends. No install step. Node is the runtime the tests already use.

## What a failure means

The message is a real placement the function returned.

- `starts at … before … ends` means a child was stored with `start` earlier than the dependency's `start + days`.
- `overlaps` means two intervals on `p1` share time.
- `planned … pts over cap` means the sum of placed `pts` exceeded 20.

A failure after an intended change to the gate is a modeling mismatch only when the new rule is supposed to allow that case. Say so and update the check. Do not loosen the assertion to keep the command green.

## Scope

200 seeds on one person, plus one chain where the child is a different person from the parent. Each seed has 2 to 5 tickets, points 1, 2, or 3, days equal to points, capacity 20, one sprint of 10 days, and dependencies only on earlier ids. The cross-person chain must start B no earlier than A's end. Same-person overlap does not prove that wait, because the busy interval would block B anyway.

Not covered: roles, blocks, multi-sprint, auto-plan's gain rule, feature flags, and the task buffer and switch tax. The random seeds use one person. The one extra chain uses two people only to watch a dependency across them. A pass is this bound, not the whole planner.

## Prove a break reaches the check

To confirm the check can fail, set the dependency end inside `planAssignment` to 0 so a parent on another person does not move the start, run the command, and expect `child on another person waits for the dependency` to fail. Restore the line. The restored command must pass. A same-person overlap still passes that broken line, because the busy interval blocks the child.
