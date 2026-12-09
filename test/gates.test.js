const assert = require('assert');
const H = require('../src/sprint-horizon.js');
const GE = require('../src/graph-edit.js');
const FF = require('../src/feature-flags.js');

const daysOf = (pts) => ({ 1: 1, 2: 2, 3: 3, 5: 5, 8: 8 }[pts]);
const people = [
  { id: 'p1', name: 'Maya Okonkwo', cap: 20 },
  { id: 'p2', name: 'Lee Park', cap: 20 },
  { id: 'p3', name: 'Ana Ruiz', cap: 20 }
];
const opts = (over) => Object.assign({
  sprintDays: 10,
  maxSprints: 1,
  daysOf,
  strict: true
}, over);

const tickets = [
  { id: 'A', pts: 2, deps: [] },
  { id: 'B', pts: 5, deps: [] },
  { id: 'C', pts: 1, deps: ['G1'] }
];
const gates = [{ id: 'G1', title: 'Beta', deps: ['A', 'B'] }];

{
  const assign = {
    A: { personId: 'p1', start: 0, days: 2 },
    B: { personId: 'p2', start: 0, days: 5 }
  };
  const r = H.planAssignment(tickets[2], 'p3', assign, people, tickets, opts({ gates }));
  assert.strictEqual(r.error, undefined);
  assert.strictEqual(r.start, 5, 'child starts at the latest member finish');
}

{
  const assign = { A: { personId: 'p1', start: 0, days: 2 } };
  const r = H.planAssignment(tickets[2], 'p3', assign, people, tickets, opts({ gates }));
  assert.strictEqual(r.hint, 'Blocked');
  assert.ok(r.error.includes('Beta'), r.error);
  assert.ok(r.error.includes('B'), r.error);
  assert.ok(!r.error.includes('G1'), 'gate id is not listed as missing: ' + r.error);
}

{
  const plain = {
    A: { personId: 'p1', start: 0, days: 2 },
    B: { personId: 'p2', start: 0, days: 2 }
  };
  const buffered = {
    A: { personId: 'p1', start: 0, days: 2, bufferDays: 3 },
    B: { personId: 'p2', start: 0, days: 2 }
  };
  const a = H.planAssignment(tickets[2], 'p3', plain, people, tickets, opts({ gates }));
  const b = H.planAssignment(tickets[2], 'p3', buffered, people, tickets, opts({ gates }));
  assert.strictEqual(a.start, 2);
  assert.strictEqual(b.start - a.start, 3, 'member buffer pushes the child');
}

{
  const src = [
    { id: 'A', pts: 2, deps: [] },
    { id: 'B', pts: 5, deps: [] },
    { id: 'C', pts: 1, deps: ['A', 'B'] }
  ];
  const before = JSON.stringify(src);
  const r = GE.createGate(src, [], 'C', 'Beta');
  assert.strictEqual(r.error, null);
  assert.deepStrictEqual(r.gate, { id: 'G1', title: 'Beta', deps: ['A', 'B'] });
  assert.deepStrictEqual(r.tickets.find(t => t.id === 'C').deps, ['G1']);
  assert.deepStrictEqual(r.gates, [r.gate]);
  assert.strictEqual(GE.wouldCycle(r.tickets, 'G1', 'C', r.gates), false);
  assert.deepStrictEqual(GE.findCycles(r.tickets, r.gates), []);
  assert.strictEqual(JSON.stringify(src), before, 'inputs unchanged');
  assert.strictEqual(GE.createGate(src, [], 'Z', 'x').error, 'missing');
  assert.strictEqual(GE.createGate(src, [], 'A', 'x').error, 'empty');
}

{
  const src = [
    { id: 'G1', pts: 2, deps: [] },
    { id: 'C', pts: 1, deps: ['G1'] }
  ];
  const r = GE.createGate(src, [], 'C', 'Beta');
  assert.strictEqual(r.gate.id, 'G2');
  const ticketIds = r.tickets.map(t => t.id);
  r.gates.forEach(g => assert.ok(ticketIds.indexOf(g.id) < 0, 'gate id matches a ticket: ' + g.id));
}

{
  const src = [
    { id: 'A', pts: 2, deps: ['C'] },
    { id: 'C', pts: 1, deps: ['A'] }
  ];
  const gs = [];
  const r = GE.createGate(src, gs, 'C', 'Loop');
  assert.strictEqual(r.error, 'cycle');
  assert.strictEqual(r.tickets, src);
  assert.strictEqual(r.gates, gs);
  assert.deepStrictEqual(src[1].deps, ['A']);
}

{
  const src = [
    { id: 'A', pts: 2, deps: [] },
    { id: 'H', pts: 2, deps: ['A'], features: ['x'] },
    { id: 'C', pts: 1, deps: ['G1'] }
  ];
  const gs = [{ id: 'G1', title: 'Beta', deps: ['H'] }];
  const flags = { x: false };
  const before = JSON.stringify([src, gs]);
  const pg = FF.projectGates(gs, src, flags);
  const pt = FF.projectTickets(src, flags, gs);
  assert.deepStrictEqual(pg, [{ id: 'G1', title: 'Beta', deps: ['A'] }]);
  assert.deepStrictEqual(pt.map(t => t.id), ['A', 'C']);
  assert.deepStrictEqual(pt.find(t => t.id === 'C').deps, ['G1']);
  assert.strictEqual(JSON.stringify([src, gs]), before, 'inputs unchanged');
}

{
  const nested = [
    { id: 'G1', title: 'Inner', deps: ['A', 'B'] },
    { id: 'G2', title: 'Outer', deps: ['G1'] }
  ];
  const child = { id: 'C', pts: 1, deps: ['G2'] };
  const assign = {
    A: { personId: 'p1', start: 0, days: 2 },
    B: { personId: 'p2', start: 0, days: 5 }
  };
  const r = H.planAssignment(child, 'p3', assign, people, tickets, opts({ gates: nested }));
  assert.strictEqual(r.start, 5, 'outer gate uses the inner gate finish');
  assert.strictEqual(GE.wouldCycle(tickets, 'G2', 'C', nested), false);
}

{
  const n = 40;
  const crowd = [{ id: 'p0', name: 'Child Owner', cap: 20 }];
  const members = [];
  const assign = {};
  for (let i = 0; i < n; i++) {
    const id = 'M' + i;
    crowd.push({ id: 'q' + i, name: 'Person ' + i, cap: 20 });
    members.push({ id, pts: 2, deps: [] });
    assign[id] = { personId: 'q' + i, start: 0, days: 1 + (i % 3) };
  }
  const memberIds = members.map(t => t.id);
  const trunkChild = { id: 'C', pts: 1, deps: memberIds.slice() };
  const gateChild = { id: 'C', pts: 1, deps: ['G1'] };
  const all = members.concat([trunkChild]);
  const trunkOpts = opts({});
  const gateOpts = opts({ gates: [{ id: 'G1', title: 'Big', deps: memberIds.slice() }] });
  const call = (child, o) => H.planAssignment(child, 'p0', assign, crowd, all, o);
  assert.strictEqual(call(trunkChild, trunkOpts).start, call(gateChild, gateOpts).start);

  const median = (child, o) => {
    for (let i = 0; i < 200; i++) call(child, o);
    const samples = [];
    for (let i = 0; i < 1000; i++) {
      const t0 = process.hrtime.bigint();
      call(child, o);
      samples.push(Number(process.hrtime.bigint() - t0));
    }
    samples.sort((a, b) => a - b);
    return samples[500];
  };
  const trunk = median(trunkChild, trunkOpts);
  const gate = median(gateChild, gateOpts);
  assert.ok(gate <= trunk * 1.5, `gate median ${gate}ns vs trunk median ${trunk}ns`);
  console.log(`perf: trunk median ${trunk}ns, gate median ${gate}ns`);
}

{
  assert.deepStrictEqual(H.sameEndStack([]), []);
  assert.deepStrictEqual(H.sameEndStack([5, 3, 7]), [0, 0, 0], 'distinct finishes do not stack');
  assert.deepStrictEqual(H.sameEndStack([5, 3, 5, 5, 3]), [0, 0, 1, 2, 1], 'same-day gates stack in order');
  assert.deepStrictEqual(H.sameEndStack([2, 2.00001]), [0, 1], 'float noise counts as the same day');
}

console.log('gates tests ok');
