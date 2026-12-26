/** Multi-sprint horizon + no-split assignment packing for sprint planner. */
(function (root) {
  const MAX_SPRINTS = 7;
  const GANTT_DAY_PX = [28, 40, 58, 76, 96];
  const GRAPH_ZOOM = [0.6, 0.8, 1, 1.25, 1.6];

  function sprintIndex(start, sprintDays) {
    return Math.floor(start / sprintDays);
  }

  function wholeDays(n) {
    const v = Number(n);
    if (!(v > 0)) return 0;
    return Math.ceil(v - 1e-12);
  }

  function occupiedDays(a) {
    return (a.taxDays || 0) + (a.days || 0) + (a.bufferDays || 0);
  }

  function visibleSprintCount(assign, sprintDays, maxSprints) {
    const cap = maxSprints == null ? MAX_SPRINTS : maxSprints;
    let n = 1;
    Object.keys(assign || {}).forEach(id => {
      const a = assign[id];
      if (!a) return;
      const end = a.start + occupiedDays(a);
      n = Math.max(n, Math.floor((end - 1e-9) / sprintDays) + 1);
    });
    return Math.min(Math.max(1, n), cap);
  }

  function stepLadder(ladder, current, dir) {
    const i = ladder.indexOf(current);
    const at = i < 0 ? Math.floor(ladder.length / 2) : i;
    const j = Math.max(0, Math.min(ladder.length - 1, at + dir));
    return ladder[j];
  }

  function stepDayPx(current, dir) {
    return stepLadder(GANTT_DAY_PX, current, dir);
  }

  function stepGraphZoom(current, dir) {
    return stepLadder(GRAPH_ZOOM, current, dir);
  }

  /** For each end, how many earlier entries share it; same-day gate marks stack by this. */
  function sameEndStack(ends) {
    const seen = {};
    return ends.map(e => {
      const k = Number(e).toFixed(4);
      seen[k] = (seen[k] || 0) + 1;
      return seen[k] - 1;
    });
  }

  function stripLaterSprints(assign, sprintDays) {
    const next = {};
    Object.keys(assign || {}).forEach(k => {
      if (assign[k].start < sprintDays) next[k] = assign[k];
    });
    return next;
  }

  // Ids whose work or buffer runs past one sprint's end, counted on the planner's working days.
  function endsPastSprint(assign, people, dates, sprintDays) {
    const byId = {};
    (people || []).forEach(p => { byId[p.id] = p; });
    return Object.keys(assign || {}).filter(id => {
      const a = assign[id];
      const p = byId[a.personId];
      return partEnds(a.start, a, blockDaySet(p && p.blocks, dates)).end > sprintDays + 1e-9;
    });
  }

  function ticketPts(tickets, id) {
    const t = tickets.find(x => x.id === id);
    return t ? t.pts : 0;
  }

  function usedInSprint(pid, assign, tickets, si, sprintDays) {
    const lo = si * sprintDays;
    const hi = lo + sprintDays;
    return Object.keys(assign).filter(k => {
      const a = assign[k];
      return a.personId === pid && a.start >= lo && a.start < hi;
    }).reduce((s, k) => s + ticketPts(tickets, k), 0);
  }

  function blockDaySet(blocks, dates) {
    const set = new Set();
    if (!dates || !dates.length) return set;
    (blocks || []).forEach(b => {
      if (!b || !b.start) return;
      const lo = b.start;
      const hi = b.end || b.start;
      dates.forEach((d, i) => { if (d >= lo && d <= hi) set.add(i); });
    });
    return set;
  }

  /** Blocks one day, or frees it. Freeing a day inside a longer block keeps the days around it blocked. */
  function toggleBlockDay(blocks, day) {
    const holds = (b) => !!b && !!b.start && b.start <= day && day <= (b.end || b.start);
    if (!(blocks || []).some(holds)) return [...(blocks || []), { start: day, end: day }];
    const near = (n) => {
      const d = new Date(day + 'T00:00:00');
      d.setDate(d.getDate() + n);
      return isoDate(d);
    };
    return blocks.flatMap(b => (!holds(b) ? [b] : [
      Object.assign({}, b, { start: b.start, end: near(-1) }),
      Object.assign({}, b, { start: near(1), end: b.end || b.start })
    ].filter(part => part.start <= part.end)));
  }

  function blockedInSprint(blocked, si, sprintDays) {
    let n = 0;
    const lo = si * sprintDays;
    const hi = lo + sprintDays;
    (blocked || []).forEach(i => { if (i >= lo && i < hi) n++; });
    return n;
  }

  function effectiveCap(cap, sprintDays, blockedCount) {
    if (sprintDays <= 0) return 0;
    const avail = Math.max(0, sprintDays - blockedCount);
    return Math.floor(cap * avail / sprintDays);
  }

  /** Points a person can take over the first `sprints` sprints, less their blocked days. */
  function horizonCap(p, sprints, sprintDays, dates) {
    const blocked = blockDaySet(p.blocks, dates);
    let sum = 0;
    for (let si = 0; si < sprints; si++) sum += effectiveCap(p.cap, sprintDays, blockedInSprint(blocked, si, sprintDays));
    return sum;
  }

  /** The first `count` weekdays from an ISO start date. */
  function workingDays(start, count) {
    const out = [];
    const d = new Date(start + 'T00:00:00');
    let guard = 0;
    while (out.length < count && guard++ < 800) {
      const dow = d.getDay();
      if (dow !== 0 && dow !== 6) out.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  function isoDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** 1-based day as people read it: `day 3`, or `sprint 2 day 1.5` past the first sprint. */
  function dayLabel(start, sprintDays) {
    const si = sprintIndex(start, sprintDays);
    return `${si > 0 ? `sprint ${si + 1} ` : ''}day ${dayNumber(start - si * sprintDays + 1)}`;
  }

  function dayNumber(n) {
    return n.toFixed(n % 1 ? 1 : 0);
  }

  function spanEnd(start, workDays, blocked) {
    let work = 0;
    let i = start;
    const extra = blocked && typeof blocked.size === 'number' ? blocked.size : 0;
    const guard = start + workDays + extra + 2;
    while (work < workDays && i < guard) {
      if (!blocked || !blocked.has(i)) work++;
      i++;
    }
    return i;
  }

  function partEnds(start, a, blocked) {
    const taxEnd = spanEnd(start, (a && a.taxDays) || 0, blocked);
    const workEnd = spanEnd(taxEnd, (a && a.days) || 0, blocked);
    const end = spanEnd(workEnd, (a && a.bufferDays) || 0, blocked);
    return { taxEnd, workEnd, end };
  }

  /**
   * The day a dependency finishes: a ticket's own end, or the latest end among the tickets behind a gate.
   * `unmet` names the tickets that are not on the board yet; while it has any, `end` covers only the rest.
   */
  function dependencyEnd(id, board) {
    const { assign, people, gates, dates } = board;
    const unmet = [];
    const seen = {};
    const walk = (d) => {
      const g = (gates || []).find(x => x.id === d);
      if (!g) {
        const a = assign[d];
        if (!a) { unmet.push(d); return 0; }
        const owner = people.find(x => x.id === a.personId);
        return partEnds(a.start, a, blockDaySet(owner && owner.blocks, dates)).end;
      }
      if (seen[d]) return 0;
      seen[d] = true;
      return (g.deps || []).reduce((end, m) => Math.max(end, walk(m)), 0);
    };
    const end = walk(id);
    return { end, unmet };
  }

  function take(pid, r) {
    const a = { personId: pid, start: r.start, days: r.days };
    if (r.taxDays) a.taxDays = r.taxDays;
    if (r.bufferDays) a.bufferDays = r.bufferDays;
    return a;
  }

  function skipBlocked(cursor, blocked, sprintEnd) {
    let c = cursor;
    while (blocked && blocked.has(Math.floor(c)) && c < sprintEnd) c++;
    return c;
  }

  // The start must fall inside [sprintStart, sprintEnd). The end may run to `limit` (sprintEnd unless sprints may be crossed).
  // `buffer` holds the person too, so it must fit before their next ticket, but it may run past the sprint end.
  function placeInSprint(cursor, dur, buffer, blocked, busy, sprintStart, sprintEnd, limit) {
    const stop = limit == null ? sprintEnd : limit;
    cursor = Math.max(cursor, sprintStart);
    cursor = skipBlocked(cursor, blocked, stop);
    for (let guard = 0; guard < busy.length + 5; guard++) {
      let moved = false;
      for (const [s, e] of busy) {
        const end = spanEnd(cursor, dur + buffer, blocked);
        if (end <= s + 1e-9) break;
        if (e > cursor) {
          cursor = skipBlocked(e, blocked, stop);
          moved = true;
        }
      }
      if (moved) continue;

      let work = 0;
      for (let i = cursor; i < stop && work < dur; i++) {
        if (!blocked || !blocked.has(i)) work++;
      }
      if (work < dur - 1e-9) return null;
      if (stop !== sprintEnd && cursor >= sprintEnd) return null;
      const end = spanEnd(cursor, dur, blocked);
      if (end > stop + 1e-9) return null;
      return cursor;
    }
    return null;
  }

  function planAssignment(t, pid, assign, people, tickets, opts) {
    const sprintDays = opts.sprintDays;
    const maxSprints = opts.maxSprints;
    const daysOf = opts.daysOf;
    const strict = opts.strict;
    const p = people.find(x => x.id === pid);
    const first = (p.name.trim().split(' ')[0] || 'They');
    const dur = daysOf(t.pts);
    const blocked = blockDaySet(p.blocks, opts.dates);
    const needed = (t.roles || []).filter(Boolean);
    if (needed.length) {
      const have = new Set((p.roles || []).filter(Boolean));
      if (!needed.some(r => have.has(r))) {
        return { error: `${first} cannot take ${t.id} (needs ${needed.join(', ')}).`, hint: 'Wrong role' };
      }
    }

    if (dur > sprintDays + 1e-9) {
      return { error: `${t.id} needs ${dur} days — a sprint is only ${sprintDays}.`, hint: 'Too long' };
    }
    if (t.pts > p.cap) {
      return { error: `${first} has ${p.cap} pts per sprint — ${t.id} needs ${t.pts}.`, hint: 'Over capacity' };
    }

    const gateById = {};
    (opts.gates || []).forEach(g => { gateById[g.id] = g; });
    const board = { assign, people, gates: opts.gates, dates: opts.dates };
    let depsEnd = 0;
    const missing = [];
    const unmetGates = [];
    (t.deps || []).forEach(d => {
      const { end, unmet } = dependencyEnd(d, board);
      depsEnd = Math.max(depsEnd, end);
      if (!gateById[d]) missing.push(...unmet);
      else if (unmet.length) unmetGates.push({ title: gateById[d].title || d, ids: unmet });
    });
    if (missing.length && strict) {
      return { error: `${t.id} is blocked by ${missing.join(' + ')} — schedule ${missing.length > 1 ? 'those' : 'that'} first.`, hint: 'Blocked' };
    }
    if (unmetGates.length && strict) {
      const g = unmetGates[0];
      return { error: `${t.id} is blocked by gate ${g.title}: ${g.ids.join(' + ')} — schedule ${g.ids.length > 1 ? 'those' : 'that'} first.`, hint: 'Blocked' };
    }
    unmetGates.forEach(g => g.ids.forEach(id => { if (missing.indexOf(id) < 0) missing.push(id); }));

    const busy = Object.keys(assign).filter(k => assign[k].personId === pid)
      .map(k => {
        const a = assign[k];
        return [a.start, partEnds(a.start, a, blocked).end];
      }).sort((a, b) => a[0] - b[0]);

    const bufferDays = wholeDays(opts.taskBufferDays);
    const epicTaxDays = wholeDays(opts.epicTaxDays);
    // Crossing only means something with more than one sprint on the board.
    const crossLimit = opts.crossSprint && maxSprints > 1 ? maxSprints * sprintDays : undefined;
    const taxDaysAt = (cursor) => {
      // A saved plan already says who paid it.
      if (opts.taxed != null) return opts.taxed ? epicTaxDays : 0;
      let bestEnd = -1;
      let epic;
      let found = false;
      Object.keys(assign).forEach(id => {
        const a = assign[id];
        if (!a || a.personId !== pid) return;
        const end = partEnds(a.start, a, blocked).end;
        if (end <= cursor + 1e-9 && (!found || end > bestEnd)) {
          bestEnd = end;
          const prev = tickets.find(x => x.id === id);
          epic = prev ? prev.epic : undefined;
          found = true;
        }
      });
      if (!found || epic === t.epic) return 0;
      return epicTaxDays;
    };

    let start = Math.max(depsEnd, opts.notBefore || 0);
    for (let guard = 0; guard < maxSprints + 2; guard++) {
      const si = Math.floor(start / sprintDays);
      if (si < 0 || si >= maxSprints) {
        return { error: `${t.id} would finish on day ${(start + dur).toFixed(1)} — past the sprint end.`, hint: 'Past sprint' };
      }
      const sprintStart = si * sprintDays;
      const sprintEnd = sprintStart + sprintDays;
      const eCap = effectiveCap(p.cap, sprintDays, blockedInSprint(blocked, si, sprintDays));
      const used = usedInSprint(pid, assign, tickets, si, sprintDays);
      if (used + t.pts > eCap) {
        if (si + 1 >= maxSprints) {
          return { error: `${first} has ${Math.max(0, eCap - used)} pts left — ${t.id} needs ${t.pts}.`, hint: 'Over capacity' };
        }
        start = sprintEnd;
        continue;
      }
      let cursor = Math.max(start, sprintStart);
      let placed = null;
      let taxDays = 0;
      const retryCap = busy.length + 4;
      for (let retry = 0; retry < retryCap; retry++) {
        taxDays = taxDaysAt(cursor);
        const fit = taxDays + dur;
        if (fit > sprintDays + 1e-9) {
          return { error: `${t.id} needs ${fit} days — a sprint is only ${sprintDays}.`, hint: 'Too long' };
        }
        const next = placeInSprint(cursor, fit, bufferDays, blocked, busy, sprintStart, sprintEnd, crossLimit);
        if (next == null) { placed = null; break; }
        const taxNext = taxDaysAt(next);
        if (next > cursor + 1e-9 && taxNext !== taxDays) {
          cursor = next;
          continue;
        }
        placed = next;
        taxDays = taxNext;
        break;
      }
      if (placed == null) {
        start = sprintEnd;
        continue;
      }
      const end = partEnds(placed, { days: dur, taxDays, bufferDays }, blocked).end;
      const out = { start: placed, days: dur, end, warn: missing.length ? `Scheduled before ${missing.join(', ')}` : null };
      if (taxDays) out.taxDays = taxDays;
      if (bufferDays) out.bufferDays = bufferDays;
      return out;
    }
    return { error: `${t.id} would finish on day ${(start + dur).toFixed(1)} — past the sprint end.`, hint: 'Past sprint' };
  }

  const api = {
    MAX_SPRINTS, GANTT_DAY_PX, GRAPH_ZOOM,
    sprintIndex, visibleSprintCount, stepLadder, stepDayPx, stepGraphZoom, sameEndStack, stripLaterSprints, endsPastSprint, planAssignment,
    usedInSprint, blockDaySet, toggleBlockDay, blockedInSprint, effectiveCap, horizonCap, spanEnd,
    workingDays, isoDate, dayLabel, dayNumber,
    wholeDays, occupiedDays, partEnds, dependencyEnd, take
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SprintHorizon = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
