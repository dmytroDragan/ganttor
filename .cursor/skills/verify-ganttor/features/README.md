# Ganttor verification map

This directory is the maintained source for verifying the user-facing behavior of ganttor. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch with `.cursor/skills/verify-ganttor/scripts/launch.sh` so the app is at `http://127.0.0.1:8765/`.
- Run `.cursor/skills/verify-ganttor/scripts/doctor.sh` and require exit 0.
- The page is the sample checkout backlog from `data/tickets.json` and `data/team.json`.
- Never drive port 8000 or any server this run did not start.

## Driving conventions

- Start every recipe from a fresh load of `http://127.0.0.1:8765/` unless its preconditions say otherwise.
- Prefer accessible names from the browser snapshot over coordinates.
- A planned total of 0 is the fresh board. Auto-plan is what fills it.

## Proof and skip reporting

- Capture the text before the action and the text after it.
- Record the feature id with the artifacts under `.cursor/skills/verify-ganttor/artifacts/<feature-id>/`.
- Report an unreachable control with the name you looked for. Do not mark a different control as that entry point.

## Features

- [Auto-plan](./auto-plan.md) schedules every remaining ticket from the header button.
- [Feature flags](./feature-flags.md) hide a slice and bridge dependencies.
- [Graph edit](./graph-edit.md) changes points and can add a ticket.
- [Unassign](./unassign.md) returns a scheduled ticket to the graph.
