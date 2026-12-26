/** The JSON files: read tickets.json, team.json and sprint-plan.json into board data, and write sprint-plan.json. */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const H = load('SprintHorizon', './sprint-horizon.js');
  const B = load('Board', './board.js');
  const AP = load('AutoPlan', './auto-plan.js');
  const C = load('Constraints', './constraints.js');

  const listOr = (x, fallback) => (Array.isArray(x) ? x : fallback);
  const plainObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

  /** tickets.json. `epics`, `sizes` and `tickets` are absent when the file has none, so the caller keeps its own. */
  function readBacklog(d, sprintNow) {
    const sprint = Object.assign({}, sprintNow, d.sprint);
    const sch = sprint.schedule || {};
    const out = {
      sprint,
      settings: {
        autoPlanOpts: Object.assign({}, AP.DEFAULTS, sprint.autoPlan),
        constraints: C.normalize(sprint.constraints),
        scheduleOpts: { taskBufferDays: H.wholeDays(sch.taskBufferDays), epicTaxDays: H.wholeDays(sch.epicTaxDays) }
      },
      gates: listOr(d.gates, []).filter(g => g && g.id).map(g => ({ id: g.id, title: g.title || g.id, deps: listOr(g.deps, []).slice() }))
    };
    if (listOr(d.epics, []).length) out.epics = d.epics;
    if (d.sizes) {
      out.sizes = {};
      Object.keys(d.sizes).forEach(k => { out.sizes[k] = { t: d.sizes[k].tshirt, d: d.sizes[k].days }; });
    }
    if (listOr(d.tickets, []).length) {
      out.tickets = d.tickets.map(t => Object.assign({ deps: [], roles: [] }, t, { pts: t.pts == null ? 1 : t.pts, roles: listOr(t.roles, []) }));
    }
    return out;
  }

  /** team.json: a bare list, or { roles, team }. Empty parts are absent. */
  function readTeam(d) {
    const out = {};
    if (listOr(d.roles, []).length) out.roles = d.roles.filter(Boolean);
    const list = listOr(d, null) || d.team || d.people || [];
    if (list.length) {
      out.people = list.map((p, i) => ({
        id: p.id || ('p' + (i + 1)),
        name: p.name || 'Teammate',
        roles: listOr(p.roles, []),
        cap: p.capacity ?? p.cap ?? 20,
        blocks: listOr(p.blocks, [])
      }));
    }
    return out;
  }

  function planPeople(rows, current) {
    return rows.map((p, i) => {
      const id = p.id || ('p' + (i + 1));
      const prev = current.find(x => x.id === id) || {};
      return {
        id,
        name: p.name || 'Teammate',
        roles: listOr(p.roles, prev.roles || []),
        cap: p.capacityPts ?? p.capacity ?? p.cap ?? 20,
        blocks: listOr(p.blocks, prev.blocks || [])
      };
    });
  }

  function planSprint(s, now) {
    if (!s) return now;
    return Object.assign({}, now, {
      name: s.name || now.name, start: s.start || now.start, days: s.workingDays || s.days || now.days
    });
  }

  /** Who has what from when. Length always comes from the current sizes, never from the file. */
  function planAssign(rows, people, tickets, daysOf) {
    const key = (name) => (name || '').trim().toLowerCase();
    const byId = {};
    const byName = {};
    people.forEach(p => { byId[p.id] = p; byName[key(p.name)] = p; });
    const assign = {};
    const skipped = [];
    rows.forEach(g => {
      const t = tickets.find(x => x.id === g.ticket);
      const p = byId[g.assigneeId] || byName[key(g.assignee)];
      if (!t || !p) { skipped.push(g.ticket || '?'); return; }
      assign[t.id] = { personId: p.id, start: g.startDay != null ? Math.max(0, g.startDay - 1) : (g.start ?? 0), days: daysOf(t.pts) };
      if (g.switchTaxDays != null) assign[t.id].taxDays = g.switchTaxDays;
    });
    return { assign, skipped };
  }

  /**
   * sprint-plan.json onto a board. Returns { error }, or { sprint, patch, skipped, gone }:
   * `skipped` rows match no ticket or person, `gone` tickets no longer fit anywhere.
   */
  function readPlan(data, board, sprintNow, rulesFor) {
    if (!plainObject(data)) return { error: 'is not a plan object' };
    const gantt = listOr(data.gantt, []);
    const rows = listOr(data.capacityPlan, []);
    if (!gantt.length && !rows.length) return { error: 'has no gantt or capacityPlan' };

    const sprint = planSprint(data.sprint, sprintNow);
    const rules = rulesFor(sprint);
    const meta = data.sprint || {};
    const people = rows.length ? planPeople(rows, board.people) : board.people;
    const { assign, skipped } = planAssign(gantt, people, board.tickets, rules.daysOf);
    const next = Object.assign({}, board, {
      people, assign,
      multiSprint: !!meta.multiSprint,
      featureFlags: plainObject(data.featureFlags) ? Object.assign({}, data.featureFlags) : {},
      scheduleOpts: Object.assign({}, board.scheduleOpts, { crossSprint: !!meta.crossSprint })
    });
    const shown = new Set(B.visible(next).tickets.map(t => t.id));
    Object.keys(assign).forEach(id => { if (!shown.has(id)) delete assign[id]; });
    let packed = B.restore(next, rules);
    if (!next.multiSprint) packed = H.stripLaterSprints(packed, rules.sprintDays);
    return {
      sprint, skipped,
      gone: Object.keys(assign).filter(id => !packed[id]),
      patch: {
        people, assign: packed, multiSprint: next.multiSprint, featureFlags: next.featureFlags, autoRun: null,
        scheduleOpts: next.scheduleOpts
      }
    };
  }

  function ganttRow(id, ctx) {
    const { board, tickets, dates, placed } = ctx;
    const a = board.assign[id];
    const t = tickets.find(x => x.id === id) || board.tickets.find(x => x.id === id);
    const person = board.people.find(p => p.id === a.personId);
    const { end } = H.dependencyEnd(id, placed);
    const iso = (offset) => {
      const d = dates[Math.min(dates.length - 1, Math.max(0, Math.floor(offset)))];
      return !d || isNaN(d.getTime()) ? null : H.isoDate(d);
    };
    return {
      ticket: id, epic: t.epic, title: t.title, points: t.pts,
      assignee: person ? person.name : null, assigneeId: a.personId,
      startDay: +(a.start + 1).toFixed(2), endDay: +end.toFixed(2),
      durationDays: a.days, startDate: iso(a.start), endDate: iso(end - 0.01),
      dependencies: t.deps, unmetDependencies: B.unmetDeps(t, a.start, placed)
    };
  }

  function capacityRow(p, cap, gantt) {
    const mine = gantt.filter(g => g.assigneeId === p.id);
    const used = mine.reduce((n, g) => n + g.points, 0);
    return {
      id: p.id, name: p.name, roles: p.roles || [], capacityPts: p.cap, plannedPts: used,
      remainingPts: cap - used,
      utilization: cap ? +((used / cap) * 100).toFixed(1) : null,
      overCommitted: used > cap,
      blocks: listOr(p.blocks, []),
      tickets: mine.map(g => g.ticket)
    };
  }

  /** The board as sprint-plan.json, or the plan part of a project file. */
  function writePlan(board, sprint, rules) {
    const sprints = B.shownSprints(board, rules);
    const view = B.visible(board);
    const dates = H.workingDays(rules.start, rules.sprintDays * sprints);
    const isos = dates.map(H.isoDate);
    const placed = { assign: board.assign, people: board.people, gates: view.gates, dates: isos };
    const taxSet = !!(board.scheduleOpts && board.scheduleOpts.epicTaxDays);
    const gantt = Object.keys(board.assign).sort((a, b) => board.assign[a].start - board.assign[b].start).map(id => {
      const row = ganttRow(id, { board, tickets: view.tickets, dates, placed });
      // With a switch tax set, record who paid it: the order tickets were placed in is not saved.
      return taxSet ? Object.assign(row, { switchTaxDays: board.assign[id].taxDays || 0 }) : row;
    });
    const caps = board.people.map(p => H.horizonCap(p, sprints, rules.sprintDays, isos));
    return {
      sprint: {
        name: sprint.name, start: sprint.start, workingDays: rules.sprintDays,
        multiSprint: !!board.multiSprint, crossSprint: !!(board.scheduleOpts && board.scheduleOpts.crossSprint)
      },
      featureFlags: Object.assign({}, board.featureFlags),
      totals: {
        backlogPts: view.tickets.reduce((n, t) => n + t.pts, 0),
        plannedPts: gantt.reduce((n, g) => n + g.points, 0),
        teamCapacityPts: caps.reduce((n, c) => n + c, 0),
        unplannedTickets: view.tickets.filter(t => !board.assign[t.id]).map(t => t.id)
      },
      capacityPlan: board.people.map((p, i) => capacityRow(p, caps[i], gantt)),
      gantt
    };
  }

  const api = { readBacklog, readTeam, readPlan, writePlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlanFile = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
