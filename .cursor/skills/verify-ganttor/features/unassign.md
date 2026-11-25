# Unassign

Clicking a Gantt bar returns that ticket to the graph and repacks what remains.

## Sub-features

- `unassign-bar` removes one scheduled ticket and lowers that person's planned points.

## How to get to it (user POV)

- Run Auto-plan so bars exist.
- Click a bar. The tooltip on the bar says to click to unassign.

## Driving it with the Cursor browser

Preconditions:

- Doctor exits 0.
- Auto-plan has run on a fresh load, so at least one planned total is above 0 and a bar id is visible.

- **Read a bar.** Note one bar's ticket id and the planned total on its row.
- **Unassign.** Click that bar. The id is no longer a bar. The same row's planned total is lower. The graph still lists the ticket title.
- **Proof.** Save the before and after planned totals and bar ids under `.cursor/skills/verify-ganttor/artifacts/unassign/`.

## Gotchas

- Clicking a bar on an empty board is impossible. Run Auto-plan first, and say so in the proof.
- Unassign repacks other tickets. Assert the clicked id is gone and the planned total fell. Do not assert that every other bar kept its day.
