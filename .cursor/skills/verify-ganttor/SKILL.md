---
name: verify-ganttor
description: "Drive the ganttor web UI the way a user does and prove a board change. Use when a change touches the sprint board, auto-plan, feature flags, graph edit, or Gantt bars, and when a test pass is not enough to show the screen."
---

# Verify ganttor

Ganttor is a local web sprint planner. The user touches one page, `index.html`, served as static files. There is no login and no database. Sample data is `data/tickets.json` and `data/team.json`.

Do not drive a server you did not start. The user often already has one on port 8000. Verification uses port 8765.

## Launch

From the repo root:

```bash
.cursor/skills/verify-ganttor/scripts/launch.sh
```

The script starts `node server.js` with `PORT=8765`, writes the pid to `.cursor/skills/verify-ganttor/run/server.pid`, and waits until `http://127.0.0.1:8765/` returns HTML that contains `ganttor`. Ready means that page, not merely an open socket. If the shell that runs the script kills background children when it exits, start `PORT=8765 node server.js` as its own long-running command instead, write that pid into `run/server.pid`, and then run doctor.

Tear down with the Cleanup section. Do not leave this server running.

## Doctor

```bash
.cursor/skills/verify-ganttor/scripts/doctor.sh
```

Doctor is read-only. It exits 0 only when port 8765 answers with the ganttor page and the listener pid is the pid in `run/server.pid`. Run it before any drive. If it fails, launch again. Do not reuse port 8000.

## Drive

Use the Cursor browser tools against `http://127.0.0.1:8765/`.

1. `browser_navigate` to that URL.
2. `browser_lock` before clicks. `browser_lock` unlock when the drive is finished.
3. Prefer the accessible name from `browser_snapshot`. Known names on a fresh load: buttons `Auto-plan…`, `Plan settings ▾`, `Guide`, `Edit tickets` and `Edit team` (both shown as `Edit`), view buttons `Map`, `Both`, `Timeline`, button `+ New ticket` only while editing, checkboxes `3ds`, `payments`, `upsell` inside the `Features ▾` menu.
4. After a click, read the resulting text with `browser_cdp` `Runtime.evaluate`, not only a screenshot. The header total looks like `12 of 63 pts planned`; its menu has the total per role.

One fresh load starts with every planned total at 0. Auto-plan fills them. Feature checkboxes start checked.

## Evidence

Write proof under `.cursor/skills/verify-ganttor/artifacts/<feature-id>/`. Cleanup must not delete that directory.

A proof contains both the action and the resulting state:

- The snapshot or the evaluated text from before the action.
- The snapshot or the evaluated text from after the action.
- A screenshot of the changed region when the browser tool can take one.

Exercise the page. Do not call page setters, and do not treat `npm test` as this proof. The sample JSON is the production data for this app, so using it is not a mock.

## Cleanup

```bash
.cursor/skills/verify-ganttor/scripts/cleanup.sh
```

The script kills only the pid in `run/server.pid`, then removes `run/`. It does not delete `artifacts/`. After cleanup, confirm the evidence files are still on disk and that port 8765 no longer accepts connections.

## Helpers

- `.cursor/skills/verify-ganttor/scripts/launch.sh`
- `.cursor/skills/verify-ganttor/scripts/doctor.sh`
- `.cursor/skills/verify-ganttor/scripts/cleanup.sh`

Run them from the repo root. They are executable.
