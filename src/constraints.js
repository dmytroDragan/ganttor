/** Constraints: what makes the graph or the current plan hard to deliver. Findings are derived, never saved; only the settings are. */
(function (root) {
  // `limit` is the default threshold; a kind without one is only on or off. `min` is the lowest limit allowed when 0 makes sense.
  // `show` is where the finding is drawn: on the ticket, before its bar, or on the person row.
  const KINDS = [
    { id: 'priority', group: 'map', show: 'ticket', label: 'Waits on less urgent work' },
    { id: 'size', group: 'map', show: 'ticket', label: 'Overlarge ticket', sign: '≥', unit: 'pts', limit: 8 },
    { id: 'fanIn', group: 'map', show: 'ticket', label: 'Many inputs', sign: '≥', unit: 'inputs', limit: 3 },
    { id: 'fanOut', group: 'map', show: 'ticket', label: 'Many outputs', sign: '≥', unit: 'outputs', limit: 4 },
    { id: 'degree', group: 'map', show: 'ticket', label: 'Many connections', sign: '≥', unit: 'in + out', limit: 5, off: true },
    { id: 'reach', group: 'map', show: 'ticket', label: 'Much of the backlog waits on it', sign: '≥', unit: '% of tickets', limit: 40 },
    { id: 'onlyOne', group: 'plan', show: 'ticket', label: 'Only one person can do it',
      help: 'One teammate has the role. If they are busy or away, the ticket waits.' },
    { id: 'finishGap', group: 'plan', show: 'bar', label: 'Idle gap before the finish', sign: '≥', unit: 'days', limit: 2,
      help: 'Days when nothing moves the last finish forward.' },
    { id: 'personFull', group: 'plan', show: 'person', label: 'Full person on the finish chain', sign: '≤', unit: 'free days', limit: 1, min: 0,
      help: 'They have no spare days, so any delay moves the last finish.' }
  ];
  // Below this many waiting tickets, a share of a small backlog says nothing.
  const REACH_MIN = 5;
  const EPS = 1e-9;

  function horizonApi() {
    if (typeof SprintHorizon !== 'undefined') return SprintHorizon;
    return require('./sprint-horizon.js');
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const first = (p) => p.name.trim().split(' ')[0] || 'They';

  function normalize(raw) {
    const out = {};
    KINDS.forEach(k => {
      const r = (raw && raw[k.id]) || {};
      out[k.id] = { on: typeof r.on === 'boolean' ? r.on : !k.off };
      if (k.limit != null) out[k.id].limit = typeof r.limit === 'number' && (r.limit > 0 || r.limit === k.min) ? r.limit : k.limit;
    });
    return out;
  }

  // Ticket ids each ticket waits for directly, with every gate replaced by the tickets behind it.
  function inputsOf(tickets, gates) {
    const isTicket = {};
    const gateById = {};
    tickets.forEach(t => { isTicket[t.id] = true; });
    (gates || []).forEach(g => { gateById[g.id] = g; });
    const out = {};
    tickets.forEach(t => {
      const found = new Set();
      const seen = {};
      const walk = (id) => {
        if (seen[id]) return;
        seen[id] = true;
        if (gateById[id]) (gateById[id].deps || []).forEach(walk);
        else if (isTicket[id]) found.add(id);
      };
      (t.deps || []).forEach(walk);
      out[t.id] = [...found];
    });
    return out;
  }

  function endsOf(assign, people, dates) {
    const H = horizonApi();
    const blocked = {};
    people.forEach(p => { blocked[p.id] = H.blockDaySet(p.blocks, dates); });
    const end = {};
    Object.keys(assign).forEach(id => { end[id] = H.partEnds(assign[id].start, assign[id], blocked[assign[id].personId]).end; });
    return { end, blocked };
  }

  /**
   * The tickets that set the last finish, first to last. From the last-finishing ticket, step back to whichever ended
   * latest before it: a ticket it waits for, or the same person's previous ticket (a dependency wins a tie).
   * `gap` is the days in between when nothing on the chain runs.
   */
  function finishChain(input) {
    const { tickets, gates, people, assign, dates } = input;
    const inputs = input.inputs || inputsOf(tickets, gates);
    const end = (input.ends || endsOf(assign, people, dates)).end;
    const placed = tickets.map(t => t.id).filter(id => assign[id]);
    const chain = [];
    const seen = {};
    const latest = (best, id) => (best == null || end[id] > end[best] + EPS ? id : best);
    let id = placed.reduce(latest, null);
    while (id != null && !seen[id]) {
      seen[id] = true;
      const { start, personId } = assign[id];
      const before = (x) => x !== id && assign[x] && end[x] <= start + EPS;
      const prev = inputs[id].filter(before)
        .concat(placed.filter(x => assign[x].personId === personId && before(x)))
        .reduce(latest, null);
      const from = prev == null ? 0 : end[prev];
      chain.unshift({ id, prev, start, end: end[id], from, gap: start - from });
      id = prev;
    }
    return chain;
  }

  function analyze(input) {
    const { config, tickets, gates, people, assign, sprintDays, daysOf, dates } = input;
    const H = horizonApi();
    const out = [];
    const on = (kind) => config[kind].on;
    const limit = (kind) => config[kind].limit;
    const add = (kind, id, badge, text, extra) => out.push(Object.assign({ kind, id, badge, text }, extra));

    const inputs = inputsOf(tickets, gates);
    const outputs = {};
    tickets.forEach(t => { outputs[t.id] = []; });
    tickets.forEach(t => inputs[t.id].forEach(d => outputs[d].push(t.id)));
    const downstream = (id) => {
      const seen = new Set();
      const stack = outputs[id].slice();
      while (stack.length) {
        const x = stack.pop();
        if (x === id || seen.has(x)) continue;
        seen.add(x);
        stack.push(...outputs[x]);
      }
      return seen.size;
    };

    const board = {};
    tickets.forEach(t => { if (assign[t.id]) board[t.id] = assign[t.id]; });
    const ends = endsOf(board, people, dates);
    // What to do about a ticket others wait for, or '' once it starts as soon as its inputs allow.
    const hurry = (id) => {
      if (!board[id]) return 'Do it early.';
      const late = board[id].start - Math.max(0, ...inputs[id].filter(d => board[d]).map(d => ends.end[d]));
      return late > EPS ? `It starts ${plural(late, 'day')} later than it could.` : '';
    };

    // `priority` comes from EpicPriority.audit, so the text explains exactly the tickets that have a red outline.
    const conflicts = (input.priority && input.priority.problem) || {};
    tickets.forEach(t => {
      const low = conflicts[t.id];
      if (on('priority') && low) {
        const { levelOf } = input.priority;
        const gate = (gates || []).find(g => (t.deps || []).indexOf(g.id) >= 0 && (g.deps || []).indexOf(low) >= 0);
        add('priority', t.id, `${low} is only ${levelOf(low)}`,
          `${t.id} is ${levelOf(t.id)} but waits on ${low}${gate ? ` (through ${gate.title})` : ''}, which is only ${levelOf(low)}. Raise ${low} or lower ${t.id}.`);
      }
      const days = daysOf(t.pts);
      const nIn = inputs[t.id].length;
      const nOut = outputs[t.id].length;
      if (on('size') && t.pts >= limit('size')) {
        add('size', t.id, 'large', days > sprintDays
          ? `${t.id} cannot be scheduled: it takes ${plural(days, 'day')} and a sprint has ${sprintDays}. Split it.`
          : `${t.id} is ${plural(t.pts, 'point')}, ${days} of the sprint's ${sprintDays} days. Consider splitting it.`);
      }
      if (on('fanIn') && nIn >= limit('fanIn')) {
        add('fanIn', t.id, `${nIn} in`, `${t.id} waits for ${plural(nIn, 'ticket')}: ${inputs[t.id].join(', ')}. The last one decides when it starts.`);
      }
      const advice = hurry(t.id);
      if (on('fanOut') && nOut >= limit('fanOut') && advice) {
        add('fanOut', t.id, `${nOut} out`, `${plural(nOut, 'ticket')} wait for ${t.id}: ${outputs[t.id].join(', ')}. ${advice}`, { late: !!board[t.id] });
      }
      if (on('degree') && nIn + nOut >= limit('degree')) {
        add('degree', t.id, `${nIn + nOut} links`, `${t.id} has ${nIn} in and ${nOut} out.`);
      }
      if (on('reach') && advice) {
        const n = downstream(t.id);
        const share = n / Math.max(1, tickets.length - 1) * 100;
        if (n >= REACH_MIN && share >= limit('reach') - EPS) {
          add('reach', t.id, `${n} after`, `${n} of the other ${tickets.length - 1} tickets come after ${t.id}, directly or later. ${advice}`, { late: !!board[t.id] });
        }
      }
      const roles = (t.roles || []).filter(Boolean);
      if (on('onlyOne') && roles.length) {
        const able = people.filter(p => (p.roles || []).some(r => roles.indexOf(r) >= 0));
        if (!able.length) add('onlyOne', t.id, 'no one', `Nobody on the team can do ${t.id} (needs ${roles.join(' or ')}).`);
        else if (able.length === 1 && people.length > 1) {
          add('onlyOne', t.id, `only ${first(able[0])}`, `Only ${first(able[0])} has the ${roles.join(' or ')} role that ${t.id} needs. If ${first(able[0])} is busy or away, nobody else can take it.`);
        }
      }
    });

    const placed = Object.keys(board);
    if (!placed.length) return out;
    const ptsOf = {};
    tickets.forEach(t => { ptsOf[t.id] = t.pts; });
    const chain = finishChain({ tickets, gates, people, assign: board, dates, inputs, ends });
    const capIn = (p, si) => H.effectiveCap(p.cap, sprintDays, H.blockedInSprint(ends.blocked[p.id], si, sprintDays));

    if (on('finishGap')) {
      chain.filter(c => c.gap >= limit('finishGap') - EPS).forEach(c => {
        const p = people.find(x => x.id === board[c.id].personId);
        const si = H.sprintIndex(c.from, sprintDays);
        let cause = '';
        let action = '';
        if (H.sprintIndex(c.start, sprintDays) > si) {
          const full = H.usedInSprint(p.id, board, tickets, si, sprintDays) + ptsOf[c.id] > capIn(p, si);
          cause = full ? 'capacity' : 'sprint end';
          action = full
            ? ` ${first(p)} has no points left in sprint ${si + 1}.`
            : ` It does not fit before sprint ${si + 1} ends. Splitting it or turning on Cross sprints may finish the plan sooner.`;
        } else if ([...ends.blocked[p.id]].some(d => d >= c.from - EPS && d < c.start)) {
          cause = 'days off';
          action = ` ${first(p)} is away.`;
        }
        add('finishGap', c.id, `${c.gap}d${cause ? ' · ' + cause : ''}`,
          `${plural(c.gap, 'day')} of waiting before ${c.id}, on the chain that sets the last finish.${action}`,
          { days: c.gap, cause, from: c.from, start: c.start });
      });
    }

    people.forEach(p => {
      const mine = placed.filter(id => board[id].personId === p.id);
      const last = mine.reduce((m, id) => Math.max(m, ends.end[id]), 0);
      for (let si = 0; si * sprintDays < last - EPS; si++) {
        const lo = si * sprintDays;
        const hi = lo + sprintDays;
        const inSprint = (id) => board[id].start < hi - EPS && ends.end[id] > lo + EPS;
        const onChain = chain.filter(c => board[c.id].personId === p.id && inSprint(c.id)).map(c => c.id);
        if (on('personFull') && onChain.length) {
          let free = 0;
          let taken = 0;
          for (let d = lo; d < hi; d++) {
            if (ends.blocked[p.id].has(d)) continue;
            free++;
            if (mine.some(id => board[id].start < d + 1 - EPS && ends.end[id] > d + EPS)) taken++;
          }
          if (free && free - taken <= limit('personFull') + EPS) {
            add('personFull', p.id, `full in sprint ${si + 1}`,
              `${first(p)} has ${plural(free - taken, 'free day')} left in sprint ${si + 1}, and the last finish depends on ${onChain.join(', ')}. A delay there moves the finish.`, { sprint: si });
          }
        }
      }
    });
    return out;
  }

  const api = { KINDS, normalize, inputsOf, finishChain, analyze };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Constraints = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
