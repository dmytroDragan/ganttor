/** Ticket graph edits + plan refresh after pts/deps changes. */
(function (root) {
  function unassignApi() {
    if (typeof UnassignRecalc !== 'undefined') return UnassignRecalc;
    if (typeof require !== 'undefined') return require('./unassign-recalc.js');
    return {};
  }

  function horizonApi() {
    if (typeof SprintHorizon !== 'undefined') return SprintHorizon;
    if (typeof require !== 'undefined') return require('./sprint-horizon.js');
    return null;
  }

  function sizeKeys(sizes) {
    return Object.keys(sizes || {})
      .map(k => +k)
      .filter(n => !isNaN(n))
      .sort((a, b) => a - b);
  }

  function stepPts(pts, sizes, dir) {
    const keys = sizeKeys(sizes);
    if (!keys.length) return pts;
    const i = keys.indexOf(+pts);
    if (i < 0) {
      const n = +pts;
      if (dir > 0) {
        for (let k = 0; k < keys.length; k++) if (keys[k] > n) return keys[k];
        return keys[keys.length - 1];
      }
      for (let k = keys.length - 1; k >= 0; k--) if (keys[k] < n) return keys[k];
      return keys[0];
    }
    const j = i + (dir > 0 ? 1 : -1);
    if (j < 0 || j >= keys.length) return keys[i];
    return keys[j];
  }

  function cloneTickets(tickets) {
    return (tickets || []).map(t => {
      const next = Object.assign({}, t, { deps: ((t && t.deps) || []).slice() });
      if (t && Array.isArray(t.features)) next.features = t.features.slice();
      if (t && Array.isArray(t.roles)) next.roles = t.roles.slice();
      return next;
    });
  }

  function suggestTicketId(tickets, epicId) {
    const epic = epicId == null ? '' : String(epicId);
    const re = new RegExp('^' + epic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)$');
    let max = 100;
    let found = false;
    (tickets || []).forEach(t => {
      const m = t && t.id != null && String(t.id).match(re);
      if (!m) return;
      found = true;
      const n = +m[1];
      if (n > max) max = n;
    });
    return found ? epic + '-' + (max + 1) : epic + '-101';
  }

  function listFeatureNames(tickets) {
    const set = {};
    (tickets || []).forEach(t => {
      ((t && t.features) || []).forEach(f => { if (f) set[f] = true; });
    });
    return Object.keys(set).sort();
  }

  function createTicket(tickets, input, opts) {
    const list = tickets || [];
    const epicIds = (opts && opts.epicIds) || [];
    const sizeKeys = (opts && opts.sizeKeys) || [];
    const id = input && input.id != null ? String(input.id).trim() : '';
    const title = input && input.title != null ? String(input.title).trim() : '';
    const epic = input && input.epic;
    const pts = input && input.pts;
    if (!title) return { tickets: list, ticket: null, error: 'Title required' };
    if (!id) return { tickets: list, ticket: null, error: 'Id required' };
    if (list.some(t => t.id === id)) return { tickets: list, ticket: null, error: 'Id already exists' };
    if (epicIds.indexOf(epic) < 0) return { tickets: list, ticket: null, error: 'Invalid epic' };
    const ptsNum = +pts;
    const sizeOk = sizeKeys.indexOf(ptsNum) >= 0 || sizeKeys.indexOf(pts) >= 0;
    if (!sizeOk) return { tickets: list, ticket: null, error: 'Invalid points' };
    const deps = ((input && input.deps) || []).slice();
    for (let i = 0; i < deps.length; i++) {
      const d = deps[i];
      if (d === id) return { tickets: list, ticket: null, error: 'Cannot depend on itself' };
      if (!list.some(t => t.id === d)) {
        return { tickets: list, ticket: null, error: 'Unknown dependency: ' + d };
      }
    }
    const ticket = { id, epic, title, pts: ptsNum, deps: deps.slice() };
    const roles = ((input && input.roles) || []).filter(Boolean);
    const features = ((input && input.features) || []).filter(Boolean);
    if (roles.length) ticket.roles = roles.slice();
    if (features.length) ticket.features = features.slice();
    const next = cloneTickets(list);
    const row = Object.assign({}, ticket, { deps: ticket.deps.slice() });
    if (ticket.roles) row.roles = ticket.roles.slice();
    else delete row.roles;
    if (ticket.features) row.features = ticket.features.slice();
    else delete row.features;
    next.push(row);
    for (let i = 0; i < deps.length; i++) {
      if (wouldCycle(next, deps[i], id)) {
        return { tickets: list, ticket: null, error: 'Would cycle: ' + deps[i] + ' → … → ' + id };
      }
    }
    return { tickets: next, ticket: row, error: undefined };
  }

  function portionPair(pts, sizes) {
    const keys = sizeKeys(sizes);
    const total = +pts;
    let best = null;
    for (let i = 0; i < keys.length; i++) {
      for (let j = 0; j < keys.length; j++) {
        const a = keys[i];
        const b = keys[j];
        if (a + b !== total) continue;
        const diff = Math.abs(a - b);
        if (!best || diff < best.diff || (diff === best.diff && a > best.a)) {
          best = { a: a, b: b, diff: diff };
        }
      }
    }
    return best;
  }

  function ticketSlice(src, id, pts, deps) {
    const row = { id: id, epic: src.epic, title: src.title, pts: pts, deps: (deps || []).slice() };
    const roles = (Array.isArray(src.roles) ? src.roles : []).filter(Boolean);
    const features = (Array.isArray(src.features) ? src.features : []).filter(Boolean);
    if (roles.length) row.roles = roles.slice();
    if (features.length) row.features = features.slice();
    if (src.priority) row.priority = src.priority;
    return row;
  }

  function splitTicket(tickets, id, sizes, gates) {
    const list = tickets || [];
    const idx = list.findIndex(t => t && t.id === id);
    if (idx < 0) return { tickets: list, error: 'Missing ticket' };
    const firstId = String(id) + '-1';
    const secondId = String(id) + '-2';
    const clash = list.some(t => t && t.id === firstId) ? firstId
      : (list.some(t => t && t.id === secondId) ? secondId : '');
    if (clash) return { tickets: list, error: 'Id already exists: ' + clash };
    const pair = portionPair(list[idx].pts, sizes);
    if (!pair) return { tickets: list, error: 'Cannot split ' + list[idx].pts + ' pts' };
    const next = cloneTickets(list);
    const src = next[idx];
    const first = ticketSlice(src, firstId, pair.a, src.deps);
    const second = ticketSlice(src, secondId, pair.b, [firstId]);
    next.splice(idx, 1, first, second);
    for (let i = 0; i < next.length; i++) {
      const t = next[i];
      if (t.id === firstId || t.id === secondId) continue;
      if (!t.deps || t.deps.indexOf(id) < 0) continue;
      t.deps = t.deps.map(d => (d === id ? secondId : d));
    }
    const nextGates = (gates || []).map(g => Object.assign({}, g, { deps: (g.deps || []).map(d => (d === id ? secondId : d)) }));
    return { tickets: next, gates: nextGates, error: undefined, firstId: firstId, secondId: secondId };
  }

  function wouldCycle(tickets, parentId, childId, gates) {
    if (parentId === childId) return true;
    const byId = {};
    (tickets || []).forEach(t => { byId[t.id] = t; });
    (gates || []).forEach(g => { byId[g.id] = g; });
    const seen = {};
    const stack = [parentId];
    while (stack.length) {
      const id = stack.pop();
      if (id === childId) return true;
      if (seen[id]) continue;
      seen[id] = true;
      const t = byId[id];
      ((t && t.deps) || []).forEach(d => stack.push(d));
    }
    return false;
  }

  function cycleKey(path) {
    const n = path.length - 1;
    let best = null;
    for (let i = 0; i < n; i++) {
      const parts = [];
      for (let j = 0; j < n; j++) parts.push(path[(i + j) % n]);
      const k = parts.join('\0');
      if (best == null || k < best) best = k;
    }
    return best;
  }

  function rotateCycle(path) {
    const n = path.length - 1;
    let bestI = 0;
    let bestK = null;
    for (let i = 0; i < n; i++) {
      const parts = [];
      for (let j = 0; j < n; j++) parts.push(path[(i + j) % n]);
      const k = parts.join('\0');
      if (bestK == null || k < bestK) {
        bestK = k;
        bestI = i;
      }
    }
    const body = [];
    for (let j = 0; j < n; j++) body.push(path[(bestI + j) % n]);
    return body.concat([body[0]]);
  }

  /** Directed simple cycles following deps (ticket → prerequisite). */
  function findCycles(tickets, gates) {
    const nodes = (tickets || []).concat(gates || []);
    const byId = {};
    nodes.forEach(t => { byId[t.id] = t; });
    const ids = nodes.map(t => t.id).filter(id => byId[id]);
    const index = {};
    ids.forEach((id, i) => { index[id] = i; });
    const cycles = [];
    const seen = {};

    function dfs(start, u, path, inPath) {
      const deps = (byId[u] && byId[u].deps) || [];
      for (let i = 0; i < deps.length; i++) {
        const v = deps[i];
        if (!byId[v]) continue;
        if (v === start) {
          const cyc = path.concat([v]);
          const k = cycleKey(cyc);
          if (!seen[k]) {
            seen[k] = true;
            cycles.push(rotateCycle(cyc));
          }
          continue;
        }
        if (inPath[v]) continue;
        if (index[v] < index[start]) continue;
        inPath[v] = true;
        path.push(v);
        dfs(start, v, path, inPath);
        path.pop();
        inPath[v] = false;
      }
    }

    for (let s = 0; s < ids.length; s++) {
      const start = ids[s];
      const inPath = {};
      inPath[start] = true;
      dfs(start, start, [start], inPath);
    }
    return cycles;
  }

  function formatCycles(cycles) {
    if (!cycles || !cycles.length) return '';
    return cycles.map(c => 'Cycle: ' + c.join(' → ')).join(' · ');
  }

  function addDep(tickets, parentId, childId, gates) {
    const copy = cloneTickets(tickets);
    if (parentId === childId) return { tickets: copy, error: 'self' };
    if (wouldCycle(copy, parentId, childId, gates)) return { tickets: copy, error: 'cycle' };
    const child = copy.find(t => t.id === childId);
    if (!child) return { tickets: copy, error: 'missing' };
    if ((child.deps || []).indexOf(parentId) >= 0) return { tickets: copy, error: 'duplicate' };
    child.deps = (child.deps || []).concat([parentId]);
    return { tickets: copy, error: null };
  }

  function createGate(tickets, gates, childId, title) {
    const list = tickets || [];
    const gateList = gates || [];
    const fail = (error) => ({ tickets: list, gates: gateList, gate: null, error: error });
    const src = list.find(t => t && t.id === childId);
    if (!src) return fail('missing');
    if (!(src.deps || []).length) return fail('empty');
    const used = {};
    list.forEach(t => { used[t.id] = true; });
    gateList.forEach(g => { used[g.id] = true; });
    let n = 1;
    while (used['G' + n]) n++;
    const gate = { id: 'G' + n, title: title, deps: src.deps.slice() };
    const next = cloneTickets(list);
    next.find(t => t.id === childId).deps = [gate.id];
    const nextGates = gateList.map(g => Object.assign({}, g, { deps: (g.deps || []).slice() })).concat([gate]);
    if (wouldCycle(next, gate.id, childId, nextGates)) return fail('cycle');
    return { tickets: next, gates: nextGates, gate: gate, error: null };
  }

  function removeDep(tickets, parentId, childId) {
    return cloneTickets(tickets).map(t => {
      if (t.id !== childId) return t;
      return Object.assign({}, t, { deps: (t.deps || []).filter(d => d !== parentId) });
    });
  }

  function setPts(tickets, id, pts) {
    return cloneTickets(tickets).map(t => (t.id === id ? Object.assign({}, t, { pts: pts }) : t));
  }

  function refreshAssign(assign, people, tickets, planFn, addedDep, gates) {
    const UR = unassignApi();
    const prev = assign || {};
    let kept = {};
    Object.keys(prev).forEach(k => { kept[k] = prev[k]; });

    if (addedDep && addedDep.parentId && addedDep.childId && !prev[addedDep.parentId] && prev[addedDep.childId]) {
      const remove = UR.idsToReturn(addedDep.childId, tickets, prev, gates);
      const nextKept = {};
      Object.keys(kept).forEach(k => { if (!remove.has(k)) nextKept[k] = kept[k]; });
      kept = nextKept;
    }

    const ids = UR.orderForRepack(Object.keys(kept), tickets, kept, gates);
    const next = {};
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const t = tickets.find(x => x.id === id);
      const pid = kept[id].personId;
      const r = planFn(t, pid, next, people);
      if (r && !r.error) next[id] = horizonApi().take(pid, r);
    }

    const returned = Object.keys(prev).filter(id => !next[id]);
    return { assign: next, returned: returned };
  }

  function sizeEntry(v) {
    if (!v || typeof v !== 'object') return { tshirt: 'M', days: 1 };
    return {
      tshirt: v.tshirt || v.t || 'M',
      days: v.days != null ? v.days : (v.d != null ? v.d : 1)
    };
  }

  function exportTickets(sprint, sizes, epics, tickets, gates) {
    const sizesOut = {};
    Object.keys(sizes || {}).forEach(k => { sizesOut[k] = sizeEntry(sizes[k]); });
    const sp = sprint || {};
    const sprintOut = { name: sp.name, start: sp.start, days: sp.days };
    if (sp.autoPlan) sprintOut.autoPlan = sp.autoPlan;
    if (sp.schedule) sprintOut.schedule = sp.schedule;
    if (sp.constraints) sprintOut.constraints = sp.constraints;
    const out = {
      sprint: sprintOut,
      sizes: sizesOut,
      epics: epics || [],
      tickets: (tickets || []).map(t => {
        const row = {
          id: t.id,
          epic: t.epic,
          title: t.title,
          pts: t.pts,
          deps: ((t.deps) || []).slice()
        };
        if (Array.isArray(t.features) && t.features.length) row.features = t.features.slice();
        if (Array.isArray(t.roles) && t.roles.length) row.roles = t.roles.slice();
        if (t.priority) row.priority = t.priority;
        return row;
      })
    };
    if (gates && gates.length) {
      out.gates = gates.map(g => ({ id: g.id, title: g.title, deps: (g.deps || []).slice() }));
    }
    return out;
  }

  const api = {
    stepPts, wouldCycle, findCycles, formatCycles, addDep, removeDep, setPts, cloneTickets, refreshAssign, exportTickets,
    suggestTicketId, listFeatureNames, createTicket, splitTicket, createGate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GraphEdit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
