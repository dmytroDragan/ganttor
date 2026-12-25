/** Auto-plan modes: measure candidate plans and pick one per mode by a fixed order (no weights). */
(function (root) {
  const LEVELS = ['highest', 'high', 'medium', 'low', 'lowest'];
  // Default runs once with the user's gain. Every other mode tries epic orders at its own fixed gain.
  const MODES = [
    { id: 'default', label: 'Default' },
    { id: 'urgent', label: 'Urgent first', gain: 2 },
    { id: 'sooner', label: 'Finish features sooner', gain: 0 },
    { id: 'switches', label: 'Fewest switches', gain: 99 }
  ];
  const MAX_PERMUTED_EPICS = 5;
  const MAX_SEARCH = 200000;

  function dep(globalName, file) {
    if (typeof globalThis[globalName] !== 'undefined') return globalThis[globalName];
    return require(file);
  }

  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const uniq = (xs) => xs.filter((x, i) => xs.indexOf(x) === i);

  function endOfDefault(a) {
    return a.start + (a.taxDays || 0) + (a.days || 0) + (a.bufferDays || 0);
  }

  // Facts about one plan. Every value is "lower is better" or a fact shown as-is.
  function measure(res, input) {
    const EP = dep('EpicPriority', './epic-priority.js');
    const epicById = {};
    (input.epics || []).forEach(e => { if (e && e.id) epicById[e.id] = e; });
    const endOf = input.endOf || ((id, a) => endOfDefault(a));
    const tickets = input.tickets;
    const assign = res.assign;
    const levelOf = {};
    const finish = {};
    tickets.forEach(t => {
      levelOf[t.id] = EP.levelId(t, epicById);
      if (assign[t.id]) finish[t.id] = endOf(t.id, assign[t.id]);
    });
    const unplacedIds = tickets.filter(t => !assign[t.id]).map(t => t.id);
    const unplacedBy = LEVELS.map(l => unplacedIds.filter(id => levelOf[id] === l).length);

    const epicIds = uniq(tickets.map(t => t.epic));
    const epicFinish = {};
    epicIds.forEach(e => {
      const ts = tickets.filter(t => t.epic === e);
      epicFinish[e] = ts.every(t => finish[t.id] != null) ? Math.max(...ts.map(t => finish[t.id])) : null;
    });
    const doneEpics = epicIds.filter(e => epicFinish[e] != null);

    const avgByLevel = LEVELS.map(l => mean(tickets
      .filter(t => levelOf[t.id] === l && finish[t.id] != null)
      .map(t => finish[t.id])));
    // Average finish at the most urgent level this backlog has. Null when none of those tickets is placed.
    const topLevel = LEVELS.find(l => tickets.some(t => levelOf[t.id] === l));
    const topFinishes = tickets.filter(t => levelOf[t.id] === topLevel && finish[t.id] != null).map(t => finish[t.id]);
    const placedFinish = tickets.map(t => finish[t.id]).filter(x => x != null);

    const byPerson = {};
    tickets.forEach(t => {
      const a = assign[t.id];
      if (!a) return;
      (byPerson[a.personId] = byPerson[a.personId] || []).push({ start: a.start, epic: t.epic });
    });
    let switches = 0;
    Object.keys(byPerson).forEach(pid => {
      const list = byPerson[pid].sort((x, y) => x.start - y.start);
      for (let i = 1; i < list.length; i++) if (list[i].epic !== list[i - 1].epic) switches++;
    });

    return {
      unplaced: unplacedIds.length,
      unplacedIds,
      unplacedBy,
      epicFinish,
      unfinishedEpics: epicIds.length - doneEpics.length,
      avgEpicFinish: mean(doneEpics.map(e => epicFinish[e])),
      avgByLevel,
      lastFinish: placedFinish.length ? Math.max(...placedFinish) : 0,
      topFinish: topFinishes.length ? mean(topFinishes) : null,
      sprint1Points: tickets.filter(t => finish[t.id] != null && finish[t.id] <= input.sprintDays + 1e-9)
        .reduce((n, t) => n + t.pts, 0),
      switches
    };
  }

  // The vector each mode compares, in order. Lexicographic: first difference decides.
  function vector(mode, m) {
    if (mode === 'urgent') return [...m.unplacedBy, ...m.avgByLevel, m.lastFinish];
    if (mode === 'sooner') return [m.unfinishedEpics, m.avgEpicFinish, m.unplaced, m.lastFinish];
    if (mode === 'switches') return [m.unplaced, m.switches, m.avgEpicFinish];
    throw new Error('unknown mode ' + mode);
  }

  function lessVector(a, b) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
  }

  function permutations(xs) {
    if (xs.length < 2) return [xs];
    return xs.flatMap((x, i) => permutations(xs.slice(0, i).concat(xs.slice(i + 1))).map(p => [x, ...p]));
  }

  // Epic orders to try: every order while that stays quick, else four fixed orders.
  // One run costs about tickets squared, so orders x tickets^2 is capped: 40 tickets with 5 epics, 90 with 4, 180 with 3.
  // The diagram recalculates on every settings change, so a slow search would freeze it.
  function epicOrders(epicIds, epics, tickets) {
    if (epicIds.length <= MAX_PERMUTED_EPICS) {
      const all = permutations(epicIds);
      if (all.length * tickets.length * tickets.length <= MAX_SEARCH) return all;
    }
    const EP = dep('EpicPriority', './epic-priority.js');
    const byId = {};
    (epics || []).forEach(e => { if (e && e.id) byId[e.id] = e; });
    const count = {};
    tickets.forEach(t => { count[t.epic] = (count[t.epic] || 0) + 1; });
    const byUrgency = epicIds.slice().sort((a, b) =>
      EP.urgency(byId[b] ? byId[b].priority : undefined) - EP.urgency(byId[a] ? byId[a].priority : undefined) ||
      (a < b ? -1 : 1));
    return [
      byUrgency,
      byUrgency.slice().reverse(),
      epicIds.slice().sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1)),
      epicIds.slice().sort((a, b) => count[a] - count[b] || (a < b ? -1 : 1))
    ];
  }

  function planKey(assign) {
    return JSON.stringify(Object.keys(assign).sort().map(k => [k, assign[k].personId, assign[k].start]));
  }

  // The board without what Auto-plan placed, so a new run can place it again. Hand-placed tickets stay,
  // and so does every ticket they wait for (also through gates), so no dependency breaks.
  function freeAuto(assign, autoIds, tickets, gates) {
    const auto = new Set(autoIds);
    const byId = {};
    (gates || []).concat(tickets).forEach(x => { byId[x.id] = x; });
    const keep = new Set();
    const visit = (id) => {
      if (keep.has(id)) return;
      keep.add(id);
      ((byId[id] && byId[id].deps) || []).forEach(visit);
    };
    Object.keys(assign).filter(id => !auto.has(id)).forEach(visit);
    const next = {};
    Object.keys(assign).forEach(id => { if (keep.has(id)) next[id] = assign[id]; });
    return next;
  }

  // Pick the best candidate for one mode. Ties keep the earlier one.
  function best(mode, cands) {
    let b = cands[0];
    cands.forEach(c => { if (lessVector(vector(mode, c.metrics), vector(mode, b.metrics))) b = c; });
    return b;
  }

  // One plan per mode, plus every plan that was compared. `all` ids are stable across settings, so a plan can be followed.
  // Default is a candidate of every mode, so no mode is worse than Default on its own comparison, and Default wins a tie.
  function compare(input) {
    const AP = dep('AutoPlan', './auto-plan.js');
    const run = (id, order, gain, extra) => {
      const res = AP.autoPlan(input.assign, input.people, input.tickets, input.planFn, Object.assign({
        sprintDays: input.sprintDays, daysOf: input.daysOf, gates: input.gates, epics: input.epics, switchGainDays: gain
      }, extra));
      return { id, order, gain, res, metrics: measure(res, input) };
    };
    const base = run('default', null, input.gain == null ? AP.DEFAULTS.switchGainDays : input.gain);
    const epicIds = uniq((input.epics || []).map(e => e.id).concat(input.tickets.map(t => t.epic)))
      .filter(e => input.tickets.some(t => t.epic === e));
    const orders = epicOrders(epicIds, input.epics, input.tickets);
    const picks = { default: base };
    const all = [base];
    MODES.slice(1).forEach(mode => {
      const cands = orders.map(order => {
        const epicRank = {};
        order.forEach((e, i) => { epicRank[e] = i; });
        return run(mode.id + ':' + order.join(' > '), order, mode.gain, { epicRank });
      });
      all.push(...cands);
      picks[mode.id] = best(mode.id, [base].concat(cands));
    });
    return { picks, all };
  }

  const api = { LEVELS, MODES, measure, vector, lessVector, best, compare, planKey, freeAuto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlanModes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
