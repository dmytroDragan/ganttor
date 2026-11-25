# Graph edit

Graph edit changes story points on a ticket and can create a ticket. The new ticket is in memory until Save tickets.

## Sub-features

- `edit-open` shows `+ New ticket` only while Edit is on.
- `edit-create` adds a ticket that appears in the graph.

## How to get to it (user POV)

- Choose `Edit` in the graph toolbar.
- Choose `+ New ticket`.
- Fill epic, id, title, and points, then create.

## Driving it with the Cursor browser

Preconditions:

- Doctor exits 0.
- Fresh load. The button `+ New ticket` is not in the snapshot.

- **Turn edit on.** Click `Edit`. The snapshot now has a button named `+ New ticket`.
- **Create.** Click `+ New ticket`. Choose epic `CHK — Checkout Flow Rebuild`, set the title to `Verify ticket`, keep the suggested id, and submit the create button in the dialog. The graph text contains `Verify ticket`.
- **Proof.** Save the closed-toolbar snapshot, the open-dialog snapshot, and the graph text after create under `.cursor/skills/verify-ganttor/artifacts/graph-edit/`.

## Gotchas

- `+ New ticket` is absent while Edit is off. A missing button before the click is the precondition, not a failure.
- The suggested id changes when the epic changes. Assert the title `Verify ticket`, not a hard-coded id.
- Save tickets is a browser download. This recipe does not need the file. The proof is the graph text.
