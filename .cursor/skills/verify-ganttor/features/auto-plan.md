# Auto-plan

Auto-plan schedules every remaining visible ticket onto the team. One click fills the planned totals and draws Gantt bars. One undo clears that run.

## Sub-features

- `auto-plan-run` places the sample backlog and raises the planned totals above 0.
- `auto-plan-undo` restores the empty board with one Undo click.

## How to get to it (user POV)

- Load the app and choose the header button `Auto-plan…`.
- After a run, choose the header button `↺ Undo`.

## Driving it with the Cursor browser

Preconditions:

- Doctor exits 0 for `http://127.0.0.1:8765/`.
- A fresh load shows `0 of 63 pts planned` in the header.

- **Read the empty board.** Snapshot the page. The header total is 0.
- **Run auto-plan.** Click the button named `Auto-plan…`, choose a mode, then Apply. Evaluate the body text. The header total is greater than 0, and a Gantt bar id such as `CHK-101` or `PAY-201` is present.
- **Undo.** Click `↺ Undo`. The header total returns to 0.
- **Proof.** Save the before text, the after text, and a screenshot under `.cursor/skills/verify-ganttor/artifacts/auto-plan/`.

## Gotchas

- A board that is already planned does not prove the button. Reload before the run.
- The gain input is in the diagram and in `Plan settings ▾`. Do not change it for this recipe. The default is 2.
- Undo restores the whole run. A second Undo is a different history step.
