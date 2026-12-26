# Feature flags

Feature flags hide tickets whose every feature is off. Untagged tickets stay. A dependency that pointed at a hidden ticket bridges across it.

## Sub-features

- `flag-hide-payments` hides a payments-only ticket from the graph.
- `flag-restore` shows that ticket again when the box is checked.

## How to get to it (user POV)

- Open `Features ▾` above the ticket map and use the `payments` checkbox. It starts checked.
- `3ds` and `upsell` are the other boxes. This recipe uses only `payments`.

## Driving it with the Cursor browser

Preconditions:

- Doctor exits 0.
- Fresh load. `payments` is checked.
- The graph text includes `Card vault integration` (PAY-202, feature `payments` only).

- **Hide the slice.** Uncheck `payments`. Evaluate the graph text. `Card vault integration` is absent. `Design token audit` remains, because that ticket has no features.
- **Restore.** Check `payments`. `Card vault integration` is visible again.
- **Proof.** Save before and after text under `.cursor/skills/verify-ganttor/artifacts/feature-flags/`.

## Gotchas

- PAY-203 has both `payments` and `3ds`. Turning off only `payments` does not hide it while `3ds` is on. Use PAY-202 as the proof ticket.
- Do not treat a missing bar on an empty Gantt as proof. The fresh board has no bars. Read the graph titles.
