/** Epic and ticket priority. Raising a ticket lifts any prerequisite that would stay less urgent. */
(function (root) {
  const LEVELS = [
    { id: 'highest', label: 'Highest', color: '#FF5630', paths: ['M3.5 6.8 L8 2.6 L12.5 6.8', 'M3.5 12.4 L8 8.2 L12.5 12.4'] },
    { id: 'high', label: 'High', color: '#FF7452', paths: ['M3.5 11 L8 4.6 L12.5 11'] },
    { id: 'medium', label: 'Medium', color: '#FFAB00', paths: ['M3.2 6.1 H12.8', 'M3.2 9.9 H12.8'] },
    { id: 'low', label: 'Low', color: '#0065FF', paths: ['M3.5 5 L8 11.4 L12.5 5'] },
    { id: 'lowest', label: 'Lowest', color: '#2684FF', paths: ['M3.5 3.6 L8 7.8 L12.5 3.6', 'M3.5 8.6 L8 12.8 L12.5 8.6'] }
  ];

  function resolve(priority) {
    const id = String(priority || '').toLowerCase();
    for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return LEVELS[i];
    return LEVELS[2];
  }

  function indexOf(priority) {
    const id = resolve(priority).id;
    for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return i;
    return 2;
  }

  // Highest is the top. A bigger number is more urgent.
  function urgency(priority) {
    return LEVELS.length - 1 - indexOf(priority);
  }

  function bump(priority) {
    const i = indexOf(priority);
    return LEVELS[i === 0 ? 0 : i - 1].id;
  }

  function drop(priority) {
    const i = indexOf(priority);
    return LEVELS[i === LEVELS.length - 1 ? i : i + 1].id;
  }

  function next(priority) {
    return LEVELS[(indexOf(priority) + 1) % LEVELS.length].id;
  }

  function view(priority) {
    const level = resolve(priority);
    return {
      id: level.id,
      label: level.label,
      paths: level.paths.map(d => ({ d: d, color: level.color }))
    };
  }

  function cloneTickets(tickets) {
    return (tickets || []).map(t => {
      const nextTicket = Object.assign({}, t, { deps: ((t && t.deps) || []).slice() });
      if (t && Array.isArray(t.features)) nextTicket.features = t.features.slice();
      if (t && Array.isArray(t.roles)) nextTicket.roles = t.roles.slice();
      return nextTicket;
    });
  }

  function index(tickets, gates, epics) {
    const byId = {};
    const gateById = {};
    const epicById = {};
    (tickets || []).forEach(t => { if (t && t.id) byId[t.id] = t; });
    (gates || []).forEach(g => { if (g && g.id) gateById[g.id] = g; });
    (epics || []).forEach(e => { if (e && e.id) epicById[e.id] = e; });
    return { byId: byId, gateById: gateById, epicById: epicById };
  }

  function levelId(ticket, epicById) {
    if (ticket && ticket.priority) return resolve(ticket.priority).id;
    const ep = ticket && epicById[ticket.epic];
    if (ep && ep.priority) return resolve(ep.priority).id;
    return 'medium';
  }

  // Ticket ids a node waits on. Gates expand. Direct tickets are not walked further.
  function prereqTickets(id, byId, gateById, seen) {
    if (seen[id]) return [];
    seen[id] = true;
    const node = byId[id] || gateById[id];
    if (!node) return [];
    const out = [];
    (node.deps || []).forEach(d => {
      if (byId[d]) out.push(d);
      else prereqTickets(d, byId, gateById, seen).forEach(x => { if (out.indexOf(x) < 0) out.push(x); });
    });
    return out;
  }

  function liftFrom(tickets, gates, epics, roots) {
    const ctx = index(tickets, gates, epics);
    const queue = (roots || []).slice();
    const guardMax = (tickets || []).length * LEVELS.length + 1;
    let guard = 0;
    while (queue.length && guard++ < guardMax) {
      const id = queue.shift();
      const t = ctx.byId[id];
      if (!t) continue;
      const needId = levelId(t, ctx.epicById);
      const need = urgency(needId);
      prereqTickets(t.id, ctx.byId, ctx.gateById, {}).forEach(pid => {
        const p = ctx.byId[pid];
        if (urgency(levelId(p, ctx.epicById)) < need) {
          p.priority = needId;
          queue.push(pid);
        }
      });
    }
    return tickets;
  }

  function dependentMap(tickets, byId, gateById) {
    const map = {};
    (tickets || []).forEach(t => {
      prereqTickets(t.id, byId, gateById, {}).forEach(pid => {
        const list = map[pid] || (map[pid] = []);
        if (list.indexOf(t.id) < 0) list.push(t.id);
      });
    });
    return map;
  }

  function lessUrgent(a, b) {
    return urgency(a) <= urgency(b) ? a : b;
  }

  // A gate has no rank, so the cap walks through it. A ticket already at or
  // under the cap does not stop the walk; a lower ticket tightens the cap.
  function lowerFrom(tickets, gates, epics, roots) {
    const ctx = index(tickets, gates, epics);
    const deps = dependentMap(tickets, ctx.byId, ctx.gateById);
    const capAt = {};
    const queue = [];
    (roots || []).forEach(id => {
      const t = ctx.byId[id];
      if (!t) return;
      capAt[id] = levelId(t, ctx.epicById);
      queue.push(id);
    });
    const guardMax = ((tickets || []).length + 1) * (LEVELS.length + 1);
    let guard = 0;
    while (queue.length && guard++ < guardMax) {
      const id = queue.shift();
      const capId = capAt[id];
      (deps[id] || []).forEach(did => {
        const d = ctx.byId[did];
        if (!d) return;
        if (urgency(levelId(d, ctx.epicById)) > urgency(capId)) d.priority = capId;
        const pass = lessUrgent(capId, levelId(d, ctx.epicById));
        if (capAt[did] == null || urgency(pass) < urgency(capAt[did])) {
          capAt[did] = pass;
          queue.push(did);
        }
      });
    }
    return tickets;
  }

  function raiseTickets(tickets, gates, epics, ids) {
    const next = cloneTickets(tickets);
    const ctx = index(next, gates, epics);
    let changed = false;
    const bumped = [];
    (ids || []).forEach(id => {
      const t = ctx.byId[id];
      if (!t) return;
      const cur = levelId(t, ctx.epicById);
      const up = bump(cur);
      if (up !== cur) {
        t.priority = up;
        bumped.push(id);
        changed = true;
      }
    });
    const before = {};
    next.forEach(t => { before[t.id] = t.priority || ''; });
    liftFrom(next, gates, epics, bumped);
    const also = [];
    next.forEach(t => {
      if ((t.priority || '') !== before[t.id] && (ids || []).indexOf(t.id) < 0) also.push(t.id);
    });
    if (also.length) changed = true;
    const seed = (ids || [])[0];
    const seedTicket = seed && ctx.byId[seed];
    return {
      tickets: next,
      changed: changed,
      also: also,
      label: seedTicket ? resolve(levelId(seedTicket, ctx.epicById)).label : ''
    };
  }

  function raiseEpic(tickets, gates, epics, epicId) {
    const nextEpics = (epics || []).map(e => Object.assign({}, e));
    const ep = nextEpics.find(e => e.id === epicId);
    if (!ep) return { tickets: tickets || [], epics: nextEpics, changed: false, also: [], label: '' };
    const up = bump(ep.priority);
    if (up === resolve(ep.priority).id) {
      return { tickets: tickets || [], epics: epics || [], changed: false, also: [], label: resolve(up).label };
    }
    ep.priority = up;
    const next = cloneTickets(tickets);
    const ctx = index(next, gates, nextEpics);
    const roots = [];
    next.forEach(t => {
      if (t.epic !== epicId) return;
      roots.push(t.id);
      if (urgency(levelId(t, ctx.epicById)) < urgency(up)) t.priority = up;
    });
    const before = {};
    next.forEach(t => { before[t.id] = t.priority || ''; });
    liftFrom(next, gates, nextEpics, roots);
    const also = [];
    next.forEach(t => {
      if (t.epic === epicId) return;
      if ((t.priority || '') !== before[t.id]) also.push(t.id);
    });
    return {
      tickets: next,
      epics: nextEpics,
      changed: true,
      also: also,
      label: resolve(up).label
    };
  }

  function lowerTickets(tickets, gates, epics, ids) {
    const next = cloneTickets(tickets);
    const ctx = index(next, gates, epics);
    let changed = false;
    const dropped = [];
    (ids || []).forEach(id => {
      const t = ctx.byId[id];
      if (!t) return;
      const cur = levelId(t, ctx.epicById);
      const down = drop(cur);
      if (down !== cur) {
        t.priority = down;
        dropped.push(id);
        changed = true;
      }
    });
    const before = {};
    next.forEach(t => { before[t.id] = t.priority || ''; });
    lowerFrom(next, gates, epics, dropped);
    const also = [];
    next.forEach(t => {
      if ((t.priority || '') !== before[t.id] && (ids || []).indexOf(t.id) < 0) also.push(t.id);
    });
    if (also.length) changed = true;
    const seed = (ids || [])[0];
    const seedTicket = seed && ctx.byId[seed];
    return {
      tickets: next,
      changed: changed,
      also: also,
      label: seedTicket ? resolve(levelId(seedTicket, ctx.epicById)).label : ''
    };
  }

  function lowerEpic(tickets, gates, epics, epicId) {
    const nextEpics = (epics || []).map(e => Object.assign({}, e));
    const ep = nextEpics.find(e => e.id === epicId);
    if (!ep) return { tickets: tickets || [], epics: nextEpics, changed: false, also: [], label: '' };
    const down = drop(ep.priority);
    if (down === resolve(ep.priority).id) {
      return { tickets: tickets || [], epics: epics || [], changed: false, also: [], label: resolve(down).label };
    }
    ep.priority = down;
    const next = cloneTickets(tickets);
    const ctx = index(next, gates, nextEpics);
    const roots = [];
    next.forEach(t => {
      if (t.epic !== epicId) return;
      roots.push(t.id);
      if (urgency(levelId(t, ctx.epicById)) > urgency(down)) t.priority = down;
    });
    const before = {};
    next.forEach(t => { before[t.id] = t.priority || ''; });
    lowerFrom(next, gates, nextEpics, roots);
    const also = [];
    next.forEach(t => {
      if (t.epic === epicId) return;
      if ((t.priority || '') !== before[t.id]) also.push(t.id);
    });
    return {
      tickets: next,
      epics: nextEpics,
      changed: true,
      also: also,
      label: resolve(down).label
    };
  }

  function audit(tickets, gates, epics) {
    const ctx = index(tickets, gates, epics);
    const problem = {};
    (tickets || []).forEach(t => {
      const need = urgency(levelId(t, ctx.epicById));
      let worst = null;
      prereqTickets(t.id, ctx.byId, ctx.gateById, {}).forEach(pid => {
        const p = ctx.byId[pid];
        const u = urgency(levelId(p, ctx.epicById));
        if (u < need && (!worst || u < worst.u)) worst = { id: pid, u: u };
      });
      if (worst) problem[t.id] = worst.id;
    });
    const waits = {};
    (tickets || []).forEach(t => {
      const seen = {};
      const walk = (id) => {
        if (seen[id]) return;
        seen[id] = true;
        const node = ctx.byId[id] || ctx.gateById[id];
        if (!node) return;
        (node.deps || []).forEach(d => {
          if (ctx.gateById[d]) {
            (waits[d] = waits[d] || []).push(t.id);
            walk(d);
          } else walk(d);
        });
      };
      walk(t.id);
    });
    const edge = {};
    const consider = (parentId, childId) => {
      const up = upstreamUrgency(parentId, ctx);
      const down = downstreamUrgency(childId, ctx, waits);
      if (up < down) edge[parentId + '\0' + childId] = true;
    };
    (tickets || []).forEach(t => (t.deps || []).forEach(d => consider(d, t.id)));
    (gates || []).forEach(g => (g.deps || []).forEach(d => consider(d, g.id)));
    return { problem: problem, edge: edge };
  }

  function upstreamUrgency(id, ctx) {
    if (ctx.byId[id]) return urgency(levelId(ctx.byId[id], ctx.epicById));
    const ps = prereqTickets(id, ctx.byId, ctx.gateById, {});
    if (!ps.length) return LEVELS.length;
    let min = LEVELS.length;
    ps.forEach(pid => {
      const u = urgency(levelId(ctx.byId[pid], ctx.epicById));
      if (u < min) min = u;
    });
    return min;
  }

  function downstreamUrgency(id, ctx, waits) {
    if (ctx.byId[id]) return urgency(levelId(ctx.byId[id], ctx.epicById));
    const ds = waits[id] || [];
    if (!ds.length) return -1;
    let max = -1;
    ds.forEach(tid => {
      const u = urgency(levelId(ctx.byId[tid], ctx.epicById));
      if (u > max) max = u;
    });
    return max;
  }

  function ofTicket(ticket, epics) {
    const epicById = {};
    (epics || []).forEach(e => { if (e && e.id) epicById[e.id] = e; });
    return view(levelId(ticket, epicById));
  }

  const api = {
    LEVELS, resolve, urgency, bump, drop, next, view, ofTicket,
    raiseTickets, raiseEpic, lowerTickets, lowerEpic, audit, levelId
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EpicPriority = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
