/** Auto-plan: priority-then-critical-path list scheduler with same-epic stickiness. */
(function (root) {
  const DEFAULTS = { switchGainDays: 2 };
  const KIND_RANK = { same: 0, idle: 1, switch: 2 };

  function horizonApi() {
    if (typeof SprintHorizon !== 'undefined') return SprintHorizon;
    if (typeof require !== 'undefined') return require('./sprint-horizon.js');
    return null;
  }

  function priorityApi() {
    if (typeof EpicPriority !== 'undefined') return EpicPriority;
    if (typeof require !== 'undefined') return require('./epic-priority.js');
    return null;
  }

  // A gate has no duration. Its deps still carry the tail of whatever waits on it.
  function criticalPath(tickets, daysOf, gates) {
    const dur = {};
    const children = {};
    const add = (id, deps, own) => {
      dur[id] = own;
      (deps || []).forEach(d => { (children[d] = children[d] || []).push(id); });
    };
    (tickets || []).forEach(t => { if (t && t.id) add(t.id, t.deps, daysOf(t.pts)); });
    (gates || []).forEach(g => { if (g && g.id) add(g.id, g.deps, 0); });
    const memo = {};
    const seen = {};
    const cp = (id) => {
      if (memo[id] != null) return memo[id];
      if (seen[id]) return 0;
      seen[id] = true;
      const tail = (children[id] || []).reduce((m, k) => Math.max(m, cp(k)), 0);
      memo[id] = (dur[id] || 0) + tail;
      return memo[id];
    };
    (tickets || []).forEach(t => { if (t && t.id) cp(t.id); });
    return memo;
  }

  function loadIn(pid, assign, ptsOf, si, sprintDays) {
    const lo = si * sprintDays;
    const hi = lo + sprintDays;
    return Object.keys(assign).reduce((s, k) => {
      const a = assign[k];
      return a.personId === pid && a.start >= lo && a.start < hi ? s + (ptsOf[k] || 0) : s;
    }, 0);
  }

  function lastEpic(pid, assign, epicOf) {
    let best = null;
    const occ = horizonApi().occupiedDays;
    Object.keys(assign).forEach(k => {
      const a = assign[k];
      if (a.personId !== pid) return;
      const end = a.start + occ(a);
      if (!best || end > best.end) best = { end, epic: epicOf[k] };
    });
    return best ? best.epic : null;
  }

  function autoPlan(assign, people, tickets, planFn, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const sprintDays = o.sprintDays;
    const daysOf = o.daysOf || (pts => pts);
    const next = Object.assign({}, assign);
    const epicOf = {};
    const ptsOf = {};
    const tickById = {};
    tickets.forEach(t => {
      epicOf[t.id] = t.epic;
      ptsOf[t.id] = t.pts;
      tickById[t.id] = t;
    });
    const cp = criticalPath(tickets, daysOf, o.gates);
    const pri = priorityApi();
    const epicById = {};
    (o.epics || []).forEach(e => { if (e && e.id) epicById[e.id] = e; });
    const urg = (t) => pri ? pri.urgency(pri.levelId(t, epicById)) : 0;
    // epicRank (optional) orders whole epics first; without it every rank is 0 and the order is unchanged.
    const rankOf = (t) => (o.epicRank && o.epicRank[t.epic] != null ? o.epicRank[t.epic] : 0);
    const byPriority = (a, b) => rankOf(a) - rankOf(b) || urg(b) - urg(a) || cp[b.id] - cp[a.id] || b.pts - a.pts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const pending = new Set(tickets.filter(t => !assign[t.id]).map(t => t.id));
    const planned = [];
    const skipped = [];
    const gateById = {};
    (o.gates || []).forEach(g => { if (g && g.id) gateById[g.id] = g; });
    // A gate is not a ticket, so it is never pending. Walk through it to the
    // tickets it stands for, or a child looks ready while those are unplaced.
    const blockedBy = (id, seen) => {
      if (seen[id]) return false;
      const g = gateById[id];
      if (!g) return pending.has(id);
      seen[id] = true;
      return (g.deps || []).some(d => blockedBy(d, seen));
    };
    const unmet = (id, seen) => {
      if (seen[id]) return false;
      const g = gateById[id];
      if (!g) return !!(tickById[id] && !next[id]);
      seen[id] = true;
      return (g.deps || []).some(d => unmet(d, seen));
    };

    // Earliest finish among teammates, but a teammate already on this epic is kept
    // unless another one finishes at least switchGainDays earlier.
    const place = (t) => {
      const cands = [];
      let firstErr = null;
      let roleErr = null;
      people.forEach((p, order) => {
        const r = planFn(t, p.id, next, people);
        // A wrong-role teammate is not the real reason when someone else failed for another reason.
        if (r.error) {
          if (r.hint === 'Wrong role') { if (!roleErr) roleErr = r; }
          else if (!firstErr) firstErr = r;
          return;
        }
        const si = Math.floor(r.start / sprintDays);
        const prev = lastEpic(p.id, next, epicOf);
        const kind = prev === null ? 'idle' : prev === t.epic ? 'same' : 'switch';
        cands.push({
          pid: p.id, start: r.start, days: r.days,
          taxDays: r.taxDays, bufferDays: r.bufferDays,
          finish: r.end,
          kind, load: loadIn(p.id, next, ptsOf, si, sprintDays), order
        });
      });
      if (!cands.length) return { hint: (firstErr || roleErr).hint };
      cands.sort((a, b) => a.finish - b.finish || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.load - b.load || a.order - b.order);
      const best = cands[0];
      const stay = cands.find(c => c.kind === 'same');
      const pick = stay && stay !== best && stay.finish - best.finish < o.switchGainDays ? stay : best;
      return { pid: pick.pid, start: pick.start, days: pick.days, taxDays: pick.taxDays, bufferDays: pick.bufferDays };
    };

    while (pending.size) {
      const ready = [...pending].map(id => tickById[id])
        .filter(t => !(t.deps || []).some(d => blockedBy(d, {})));
      if (!ready.length) {
        // Dependency cycle: nothing can start.
        [...pending].forEach(id => skipped.push({ id, hint: 'Blocked' }));
        break;
      }
      const orphans = ready.filter(t => (t.deps || []).some(d => unmet(d, {})));
      if (orphans.length) {
        orphans.forEach(t => { pending.delete(t.id); skipped.push({ id: t.id, hint: 'Blocked' }); });
        continue;
      }
      const t = ready.slice().sort(byPriority)[0];
      pending.delete(t.id);
      const r = place(t);
      if (r.hint) skipped.push({ id: t.id, hint: r.hint });
      else {
        next[t.id] = horizonApi().take(r.pid, r);
        planned.push(t.id);
      }
    }

    return { assign: next, planned, skipped };
  }

  const api = { DEFAULTS, criticalPath, autoPlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AutoPlan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
