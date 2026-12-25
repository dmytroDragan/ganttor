const assert = require('assert');
const H = require('../src/sprint-horizon.js');
const AP = require('../src/auto-plan.js');

const daysOf = (pts) => pts;
const people = [
  { id: 'p1', name: 'Ann A', roles: [], cap: 20 },
  { id: 'p2', name: 'Ben B', roles: [], cap: 20 }
];
const t = (id, epic, pts, deps = [], roles = []) => ({ id, epic, pts, deps, roles });

function run(tickets, pre, over, ppl) {
  const planFn = (tk, pid, a, p) => H.planAssignment(tk, pid, a, p, tickets, {
    sprintDays: 10, maxSprints: 1, daysOf, strict: true
  });
  return AP.autoPlan(pre, ppl || people, tickets, planFn, Object.assign({
    sprintDays: 10, daysOf, switchGainDays: 2
  }, over));
}

function switches(assign, tickets) {
  const epic = {};
  tickets.forEach(x => { epic[x.id] = x.epic; });
  let n = 0;
  ['p1', 'p2'].forEach(pid => {
    const ids = Object.keys(assign).filter(k => assign[k].personId === pid)
      .sort((a, b) => assign[a].start - assign[b].start);
    for (let i = 1; i < ids.length; i++) if (epic[ids[i]] !== epic[ids[i - 1]]) n++;
  });
  return n;
}

{
  const tk = [t('A', 'X', 3), t('B', 'X', 2, ['A'])];
  const r = run(tk, {}, {});
  assert.ok(r.assign.A && r.assign.B, 'both tickets planned');
  assert.ok(r.assign.B.start >= r.assign.A.start + r.assign.A.days, 'child starts after parent ends');
}

{
  const tk = [t('T', 'X', 2, [], ['backend'])];
  const ppl = [
    { id: 'fe', name: 'Maya O', roles: ['frontend'], cap: 20 },
    { id: 'be', name: 'Liam P', roles: ['backend'], cap: 20 }
  ];
  const r = run(tk, {}, {}, ppl);
  assert.strictEqual(r.assign.T.personId, 'be', 'role-constrained ticket goes to matching role');
}

{
  const tk = [t('A1', 'A', 2), t('A2', 'A', 2), t('A3', 'A', 2), t('B1', 'B', 2), t('B2', 'B', 2), t('B3', 'B', 2)];
  const sticky = run(tk, {}, { switchGainDays: 99 });
  const eager = run(tk, {}, { switchGainDays: 0 });
  assert.strictEqual(switches(sticky.assign, tk), 0, 'gain keeps each teammate on one epic');
  assert.ok(switches(eager.assign, tk) > 0, 'pure earliest-finish spreads epics across teammates');
}

{
  const tk = [t('Y0', 'Y', 6), t('X0', 'X', 2), t('Y1', 'Y', 2)];
  const pre = { Y0: { personId: 'p1', start: 0, days: 6 }, X0: { personId: 'p2', start: 0, days: 2 } };
  const stays = run(tk, pre, { switchGainDays: 99 });
  const switches2 = run(tk, pre, { switchGainDays: 2 });
  assert.strictEqual(stays.assign.Y1.personId, 'p1', 'gain below threshold keeps sticky teammate');
  assert.strictEqual(switches2.assign.Y1.personId, 'p2', 'gain at/above threshold switches to earlier finish');
}

{
  const tk = [t('Y0', 'Y', 8), t('X0', 'X', 2), t('Y1', 'Y', 2)];
  const pre = { Y0: { personId: 'p1', start: 0, days: 8 }, X0: { personId: 'p2', start: 0, days: 2 } };
  const stays = run(tk, pre, { switchGainDays: 99 });
  assert.strictEqual(stays.assign.Y1.personId, 'p1', 'load imbalance does not override a gain below threshold');
  assert.strictEqual(Object.prototype.hasOwnProperty.call(AP.DEFAULTS, 'maxSkewPct'), false);
}

{
  const tk = [t('X0', 'X', 2), t('X1', 'X', 2)];
  const pre = { X0: { personId: 'p1', start: 0, days: 2 } };
  const before = JSON.parse(JSON.stringify(pre));
  const r = run(tk, pre, {});
  assert.deepStrictEqual(r.assign.X0, before.X0, 'existing assignment untouched');
  assert.deepStrictEqual(pre, before, 'input assign not mutated');
  assert.deepStrictEqual(r.planned, ['X1'], 'only remaining tickets are planned');
}

{
  const small = [
    { id: 'p1', name: 'Ann A', roles: [], cap: 4 },
    { id: 'p2', name: 'Ben B', roles: [], cap: 4 }
  ];
  const tk = [t('BIG', 'X', 5), t('CHILD', 'X', 2, ['BIG']), t('OK', 'X', 2)];
  const r = run(tk, {}, {}, small);
  assert.deepStrictEqual(r.skipped, [
    { id: 'BIG', hint: 'Over capacity' },
    { id: 'CHILD', hint: 'Blocked' }
  ], 'unfit ticket and its dependents are skipped with hints');
  assert.ok(!r.assign.BIG && !r.assign.CHILD, 'skipped tickets absent from assign');
  assert.ok(r.assign.OK, 'fitting ticket still planned');
}

{
  const tk = [t('Y0', 'Y', 6), t('X0', 'X', 2), t('Y1', 'Y', 2)];
  const pre = { Y0: { personId: 'p1', start: 0, days: 6 }, X0: { personId: 'p2', start: 0, days: 2 } };
  const planFn = (ticket, pid, a, p) => H.planAssignment(ticket, pid, a, p, tk, {
    sprintDays: 10, maxSprints: 1, daysOf, strict: true,
    taskBufferDays: 1, epicTaxDays: 1
  });
  const r = AP.autoPlan(pre, people, tk, planFn, {
    sprintDays: 10, daysOf, switchGainDays: 4
  });
  assert.strictEqual(r.assign.Y1.personId, 'p1', 'padded sticky finish inside the gain threshold keeps the ticket');
  assert.strictEqual(r.assign.Y1.bufferDays, 1);
  assert.strictEqual(r.assign.Y1.taxDays, undefined);
}

{
  const tk = [t('A', 'X', 2), t('B', 'Y', 2), t('C', 'X', 2, ['G1'])];
  const gates = [{ id: 'G1', title: 'Ready', deps: ['A', 'B'] }];
  const order = [];
  const planFn = (ticket, pid, a, p) => {
    const r = H.planAssignment(ticket, pid, a, p, tk, {
      sprintDays: 10, maxSprints: 1, daysOf, strict: true, gates
    });
    if (!r.error) order.push(ticket.id);
    return r;
  };
  const r = AP.autoPlan({}, people, tk, planFn, { sprintDays: 10, daysOf, gates });
  assert.ok(r.assign.A && r.assign.B && r.assign.C, 'gate members and the child are planned');
  assert.ok(!r.skipped.some(s => s.id === 'C'), 'child is not skipped while members are still unplaced: ' + JSON.stringify(r.skipped));
  assert.ok(order.indexOf('A') < order.indexOf('C') && order.indexOf('B') < order.indexOf('C'), 'child is placed only after both members, got ' + order.join(','));
  assert.ok(r.assign.C.start >= Math.max(r.assign.A.start + r.assign.A.days, r.assign.B.start + r.assign.B.days));
}

{
  const tk = [t('LOW', 'M', 8), t('HI', 'H', 1)];
  const epics = [{ id: 'H', priority: 'highest' }, { id: 'M', priority: 'medium' }];
  const planFn = (ticket, pid, a, p) => H.planAssignment(ticket, pid, a, p, tk, {
    sprintDays: 10, maxSprints: 1, daysOf, strict: true
  });
  const r = AP.autoPlan({}, people, tk, planFn, { sprintDays: 10, daysOf, epics, switchGainDays: 0 });
  assert.deepStrictEqual(r.planned, ['HI', 'LOW'], 'urgency beats a longer critical path');
}

{
  const tk = [t('FEED', 'X', 1), t('SHORT', 'X', 3), t('AFTER', 'X', 5, ['G1'])];
  const gates = [{ id: 'G1', deps: ['FEED'] }];
  const cp = AP.criticalPath(tk, daysOf, gates);
  assert.ok(cp.FEED > cp.SHORT, 'a gate carries the tail of the ticket that waits on it');
  const planFn = (ticket, pid, a, p) => H.planAssignment(ticket, pid, a, p, tk, {
    sprintDays: 10, maxSprints: 1, daysOf, strict: true, gates
  });
  const r = AP.autoPlan({}, people, tk, planFn, { sprintDays: 10, daysOf, gates, switchGainDays: 0 });
  assert.strictEqual(r.planned[0], 'FEED', 'the gate tail places the feeder before a longer unrelated ticket, got ' + r.planned.join(','));
}

{
  // epicRank orders whole epics first; without it the order is unchanged (ties by id).
  const tk = [t('X1', 'X', 2), t('Y1', 'Y', 2)];
  const plain = run(tk, {}, {});
  assert.strictEqual(plain.planned[0], 'X1', 'without epicRank the id order decides');
  const ranked = run(tk, {}, { epicRank: { Y: 0, X: 1 } });
  assert.strictEqual(ranked.planned[0], 'Y1', 'epicRank puts epic Y first');
}

{
  // The skip reason is the real one, not the wrong-role miss on the first teammate.
  const tk = [t('B1', 'B', 2, [], ['backend'])];
  const ppl = [
    { id: 'fe', name: 'Maya O', roles: ['frontend'], cap: 20 },
    { id: 'be', name: 'Liam P', roles: ['backend'], cap: 1 }
  ];
  const r = run(tk, {}, {}, ppl);
  assert.deepStrictEqual(r.skipped, [{ id: 'B1', hint: 'Over capacity' }], 'the over-capacity teammate explains the skip');
}

console.log('ok — auto-plan');
