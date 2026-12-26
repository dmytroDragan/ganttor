const assert = require('assert');
const H = require('../src/sprint-horizon.js');
const AP = require('../src/auto-plan.js');
const UR = require('../src/unassign-recalc.js');
const GE = require('../src/graph-edit.js');
const FF = require('../src/feature-flags.js');
const data = require('../data/tickets.json');
const team = require('../data/team.json');

const people = team.team.map(p => ({ id: p.id, name: p.name, roles: p.roles, cap: p.capacity, blocks: p.blocks || [] }));
const daysOf = (pts) => data.sizes[pts].days;
const planner = (tickets, gates, over) => (t, pid, a, p) => H.planAssignment(t, pid, a, p, tickets, Object.assign({
  sprintDays: 10, maxSprints: 7, daysOf, strict: true, gates
}, over));
const board = (tickets, gates, over) => AP.autoPlan({}, people, tickets, planner(tickets, gates, over), {
  sprintDays: 10, daysOf, gates, epics: data.epics
}).assign;

const T = data.tickets;
const G = data.gates;
const full = board(T, G);
assert.strictEqual(Object.keys(full).length, T.length, 'Auto-plan places the whole sample');

// Loading a plan repacks it. Tickets behind a gate must be tried after the tickets the gate waits for.
{
  const packed = UR.repackAssign(full, people, T, planner(T, G), G);
  assert.deepStrictEqual(Object.keys(full).filter(id => !packed[id]), [], 'a repack keeps tickets behind a gate');
}

// Any graph edit refreshes the board the same way.
{
  const r = GE.refreshAssign(full, people, T, planner(T, G), null, G);
  assert.deepStrictEqual(r.returned, [], 'a graph edit keeps tickets behind a gate');
}

// Unassigning a leaf returns only that leaf.
{
  const r = UR.applyUnassign('ORD-305', full, people, T, planner(T, G), G);
  assert.deepStrictEqual(Object.keys(full).filter(id => !r.assign[id]), ['ORD-305']);
}

// Unassigning a gate member also returns what waits on the gate, and names tickets only.
{
  const ids = UR.idsToReturn('CHK-102', T, full, G);
  assert.ok(ids.has('CHK-104') && ids.has('CHK-105'), 'dependents behind the gate return');
  assert.ok(!ids.has('G1'), 'a gate is not a ticket on the board');
  assert.ok(!ids.has('PAY-201'), 'the other gate member stays');
}

// Nested gates order the same way.
{
  const ts = [{ id: 'Z', pts: 1, deps: [] }, { id: 'A', pts: 1, deps: ['G2'] }];
  const gs = [{ id: 'G1', title: 'in', deps: ['Z'] }, { id: 'G2', title: 'out', deps: ['G1'] }];
  const a = { A: { personId: 'p1', start: 0, days: 1 }, Z: { personId: 'p1', start: 0, days: 1 } };
  assert.deepStrictEqual(UR.orderForRepack(['A', 'Z'], ts, a, gs), ['Z', 'A']);
}

// Splitting a gate member: the gate waits for the second half.
{
  const before = JSON.stringify(G);
  const r = GE.splitTicket(T, 'CHK-102', data.sizes, G);
  assert.strictEqual(r.error, undefined);
  assert.deepStrictEqual(r.gates.find(g => g.id === 'G1').deps, ['CHK-102-2', 'PAY-201']);
  assert.deepStrictEqual(FF.projectGates(r.gates, r.tickets, {})[0].deps, ['CHK-102-2', 'PAY-201']);
  assert.strictEqual(JSON.stringify(G), before, 'inputs unchanged');
}

// A buffer occupies the person, so a ticket goes into a gap only when its buffer fits there too.
{
  const list = [{ id: 'A', epic: 'X', pts: 3, deps: [] }, { id: 'B', epic: 'X', pts: 2, deps: [] }];
  const one = [{ id: 'p1', name: 'Ann', cap: 20 }];
  const held = { A: { personId: 'p1', start: 2, days: 3, bufferDays: 1 } };
  const at = (buf) => H.planAssignment(list[1], 'p1', held, one, list, {
    sprintDays: 10, maxSprints: 1, daysOf: (p) => p, strict: true, taskBufferDays: buf
  }).start;
  assert.strictEqual(at(0), 0, 'without a buffer it fills the gap');
  assert.strictEqual(at(1), 6, 'with a buffer it waits until the person is free');
}

// On the sample, no buffer or tax makes one person hold two tickets at once.
[1, 2, 3].forEach(buf => [0, 1].forEach(tax => {
  const a = board(T, G, { taskBufferDays: buf, epicTaxDays: tax });
  people.forEach(p => {
    const mine = Object.keys(a).filter(id => a[id].personId === p.id).sort((x, y) => a[x].start - a[y].start);
    for (let i = 1; i < mine.length; i++) {
      const end = H.partEnds(a[mine[i - 1]].start, a[mine[i - 1]], null).end;
      assert.ok(end <= a[mine[i]].start, `buffer ${buf} tax ${tax}: ${mine[i - 1]} ends ${end}, ${mine[i]} starts ${a[mine[i]].start}`);
    }
  });
}));

console.log('gate-repack.test.js: ok');
