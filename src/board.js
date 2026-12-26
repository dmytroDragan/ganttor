/**
 * What each board action does to the plan. No screen, no messages: every function takes a board and returns what changed.
 *
 * board: { tickets, gates, epics, people, assign, multiSprint, featureFlags, scheduleOpts, autoPlanOpts, autoRun }
 * rules: { start, sprintDays, daysOf, strict }
 */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const H = load('SprintHorizon', './sprint-horizon.js');
  const FF = load('FeatureFlags', './feature-flags.js');
  const UR = load('UnassignRecalc', './unassign-recalc.js');
  const GE = load('GraphEdit', './graph-edit.js');
  const PM = load('PlanModes', './plan-modes.js');

  function cloneGates(gates) {
    return (gates || []).map(g => ({ id: g.id, title: g.title, deps: (g.deps || []).slice() }));
  }

  /** A copy that later edits cannot reach; one undo step. */
  function snapshot(b) {
    const sch = b.scheduleOpts || {};
    return {
      people: b.people,
      assign: b.assign,
      multiSprint: !!b.multiSprint,
      featureFlags: Object.assign({}, b.featureFlags),
      scheduleOpts: {
        taskBufferDays: sch.taskBufferDays || 0,
        epicTaxDays: sch.epicTaxDays || 0,
        crossSprint: !!sch.crossSprint
      },
      autoPlanOpts: b.autoPlanOpts,
      autoRun: b.autoRun,
      tickets: GE.cloneTickets(b.tickets),
      gates: cloneGates(b.gates),
      epics: b.epics.map(e => Object.assign({}, e))
    };
  }

  /** Tickets and gates with the switched-off features taken out. */
  function visible(b) {
    const flags = b.featureFlags || {};
    return {
      tickets: FF.projectTickets(b.tickets, flags, b.gates),
      gates: FF.projectGates(b.gates, b.tickets, flags)
    };
  }

  const sprintLimit = (b) => (b.multiSprint ? H.MAX_SPRINTS : 1);

  /** ISO working days the planner may use. */
  function planDates(b, rules, sprints = sprintLimit(b)) {
    return H.workingDays(rules.start, rules.sprintDays * sprints).map(H.isoDate);
  }

  function shownSprints(b, rules) {
    return b.multiSprint ? H.visibleSprintCount(b.assign, rules.sprintDays, H.MAX_SPRINTS) : 1;
  }

  /** The one placement rule: a drop, a repack and Auto-plan all go through it. */
  function planner(b, rules, dates = planDates(b, rules), view = visible(b), saved = {}) {
    const sch = b.scheduleOpts || {};
    const opts = Object.assign({
      sprintDays: rules.sprintDays, maxSprints: sprintLimit(b), daysOf: rules.daysOf, strict: rules.strict, dates,
      taskBufferDays: sch.taskBufferDays || 0, epicTaxDays: sch.epicTaxDays || 0, crossSprint: !!sch.crossSprint,
      gates: view.gates
    }, saved);
    return (t, pid, assign, people) => H.planAssignment(t, pid, assign, people, view.tickets, opts);
  }

  function plan(b, rules, ticket, pid) {
    return planner(b, rules)(ticket, pid, b.assign, b.people);
  }

  /** Place every scheduled ticket again under the board's current rules. What no longer fits is left out. */
  function repack(b, rules, dates) {
    const view = visible(b);
    return UR.repackAssign(b.assign, b.people, view.tickets, planner(b, rules, dates, view), view.gates);
  }

  /**
   * Put scheduled tickets back on the days they have, as a saved plan lists them. Only a ticket that breaks a rule
   * there moves, to the first day that works.
   */
  function restore(b, rules) {
    const view = visible(b);
    const dates = planDates(b, rules);
    const next = {};
    const place = (id, saved) => {
      const t = view.tickets.find(x => x.id === id);
      return planner(b, rules, dates, view, saved)(t, b.assign[id].personId, next, b.people);
    };
    const put = (id, r) => { if (!r.error) next[id] = H.take(b.assign[id].personId, r); };
    // A file rounds days to two decimals.
    const sameDay = (id, r) => !r.error && Math.abs(r.start - b.assign[id].start) < 0.01;
    const keep = (id) => {
      const { start, taxDays } = b.assign[id];
      const r = place(id, { notBefore: start, taxed: taxDays == null ? null : taxDays > 0 });
      if (sameDay(id, r)) put(id, r);
    };
    Object.keys(b.assign).sort((x, y) => b.assign[x].start - b.assign[y].start).forEach(keep);
    const left = Object.keys(b.assign).filter(id => !next[id]);
    // One that waited for a moved ticket may still fit on its own day, so try that again first.
    UR.orderForRepack(left, view.tickets, b.assign, view.gates).forEach(id => {
      keep(id);
      if (!next[id]) put(id, place(id));
    });
    return next;
  }

  /** Dependencies of `t` that are not scheduled, or finish after `start`. A gate counts as the tickets behind it. */
  function unmetDeps(t, start, placed) {
    return (t.deps || []).filter(d => {
      const dep = H.dependencyEnd(d, placed);
      return dep.unmet.length || dep.end > start + 1e-9;
    });
  }

  function setFeature(b, rules, name, on) {
    const featureFlags = Object.assign({}, b.featureFlags, { [name]: !!on });
    const next = Object.assign({}, b, { featureFlags });
    const assign = {};
    const shown = new Set(visible(next).tickets.map(t => t.id));
    Object.keys(b.assign).forEach(id => { if (shown.has(id)) assign[id] = b.assign[id]; });
    return { featureFlags, assign: repack(Object.assign(next, { assign }), rules) };
  }

  /** Buffer, switch tax or sprint crossing changed. `gone` names the tickets that no longer fit. */
  function reschedule(b, rules, patch) {
    const scheduleOpts = Object.assign({ taskBufferDays: 0, epicTaxDays: 0 }, b.scheduleOpts, patch);
    const assign = repack(Object.assign({}, b, { scheduleOpts }), rules);
    return { scheduleOpts, assign, gone: Object.keys(b.assign).filter(id => !assign[id]) };
  }

  function unassign(b, rules, id) {
    const view = visible(b);
    return UR.applyUnassign(id, b.assign, b.people, view.tickets, planner(b, rules, undefined, view), view.gates);
  }

  function removePerson(b, rules, pid) {
    const people = b.people.filter(p => p.id !== pid);
    const view = visible(b);
    const remove = new Set();
    Object.keys(b.assign).filter(id => b.assign[id].personId === pid).forEach(id => {
      UR.idsToReturn(id, view.tickets, b.assign, view.gates).forEach(x => remove.add(x));
    });
    const assign = {};
    Object.keys(b.assign).forEach(id => { if (!remove.has(id)) assign[id] = b.assign[id]; });
    return { people, assign: repack(Object.assign({}, b, { people, assign }), rules) };
  }

  /** A teammate's roles or blocked days changed. Tickets keep their days unless one no longer fits; `gone` left the board. */
  function changePerson(b, rules, pid, patch) {
    const people = b.people.map(p => (p.id === pid ? Object.assign({}, p, patch) : p));
    const assign = restore(Object.assign({}, b, { people }), rules);
    const ids = Object.keys(b.assign);
    return {
      people, assign, gone: ids.filter(id => !assign[id]),
      moved: ids.filter(id => assign[id] && Math.abs(assign[id].start - b.assign[id].start) > 0.01)
    };
  }

  /** The backlog changed: `b` already holds the new tickets and gates. */
  function refresh(b, rules, addedDep) {
    const view = visible(b);
    return GE.refreshAssign(b.assign, b.people, view.tickets, planner(b, rules, undefined, view), addedDep || null, view.gates);
  }

  /** Only what also finishes inside the first sprint, counted on the planner's working days. */
  function firstSprintOnly(b, rules) {
    const next = H.stripLaterSprints(b.assign, rules.sprintDays);
    H.endsPastSprint(next, b.people, planDates(b, rules, H.MAX_SPRINTS), rules.sprintDays).forEach(id => { delete next[id]; });
    return next;
  }

  /**
   * Every mode's plan for these settings. Tickets an earlier Auto-plan placed are planned again; the rest of the board
   * is treated as if its own controls had been changed the same way: turning Multi-sprint off returns later tickets,
   * and a new buffer or switch tax re-packs what is already scheduled.
   */
  function autoPlans(b, rules, set) {
    const was = b.scheduleOpts || {};
    const dates = planDates(b, rules, H.MAX_SPRINTS);
    const next = Object.assign({}, b, {
      multiSprint: set.multi,
      scheduleOpts: Object.assign({}, was, { taskBufferDays: set.buffer, epicTaxDays: set.tax })
    });
    const view = visible(next);
    if (b.multiSprint && !set.multi) next.assign = firstSprintOnly(b, rules);
    if (b.autoRun) next.assign = PM.freeAuto(next.assign, b.autoRun.ids, view.tickets, view.gates);
    if (set.buffer !== (was.taskBufferDays || 0) || set.tax !== (was.epicTaxDays || 0)) next.assign = repack(next, rules, dates);
    const blocked = {};
    b.people.forEach(p => { blocked[p.id] = H.blockDaySet(p.blocks, dates); });
    return PM.compare({
      tickets: view.tickets, people: b.people, gates: view.gates, epics: b.epics, assign: next.assign,
      sprintDays: rules.sprintDays, daysOf: rules.daysOf, planFn: planner(next, rules, dates, view), gain: set.gain,
      endOf: (id, a) => H.partEnds(a.start, a, blocked[a.personId]).end
    });
  }

  const api = {
    cloneGates, snapshot, visible, planDates, shownSprints, plan, repack, restore, unmetDeps,
    setFeature, reschedule, unassign, removePerson, changePerson, refresh, firstSprintOnly, autoPlans
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Board = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
