const assert = require('assert');
const C = require('../src/constraints.js');
const H = require('../src/sprint-horizon.js');
const AP = require('../src/auto-plan.js');
const FF = require('../src/feature-flags.js');
const GE = require('../src/graph-edit.js');
const EP = require('../src/epic-priority.js');
const data = require('../data/tickets.json');
const team = require('../data/team.json');

const people = team.team.map(p => ({ id: p.id, name: p.name, roles: p.roles, cap: p.capacity, blocks: p.blocks || [] }));
const daysOf = (pts) => data.sizes[pts].days;
const dates = [];
for (const d = new Date(data.sprint.start + 'T00:00:00Z'); dates.length < 70; d.setUTCDate(d.getUTCDate() + 1)) {
  if (d.getUTCDay() % 6) dates.push(d.toISOString().slice(0, 10));
}
const run = (over) => C.analyze(Object.assign({
  config: C.normalize(), tickets: data.tickets, gates: data.gates, people, assign: {}, sprintDays: 10, daysOf, dates
}, over));
const priorityOf = (tickets) => ({
  problem: EP.audit(tickets, data.gates, data.epics).problem,
  levelOf: (id) => EP.ofTicket(tickets.find(t => t.id === id), data.epics).label
});
const ids = (found, kind) => found.filter(f => f.kind === kind).map(f => f.id).sort();
const only = (kind, limit) => {
  const cfg = C.normalize();
  Object.keys(cfg).forEach(k => { cfg[k].on = k === kind; });
  if (limit != null) cfg[kind].limit = limit;
  return cfg;
};
const board = (maxSprints) => AP.autoPlan({}, people, data.tickets, (t, pid, a, p) => H.planAssignment(t, pid, a, p, data.tickets, {
  sprintDays: 10, maxSprints, daysOf, strict: true, gates: data.gates, dates
}), { sprintDays: 10, daysOf, gates: data.gates, epics: data.epics }).assign;

// Settings: missing or broken values fall back to defaults, and unknown keys are dropped.
{
  const d = C.normalize();
  assert.strictEqual(d.degree.on, false, 'total degree is off by default');
  assert.deepStrictEqual(d.fanIn, { on: true, limit: 3 });
  assert.deepStrictEqual(d.onlyOne, { on: true }, 'a constraint without a threshold has no limit');
  const c = C.normalize({ fanIn: { on: false, limit: 5 }, fanOut: { limit: 'x' }, size: { limit: -1 }, junk: { on: true } });
  assert.deepStrictEqual(c.fanIn, { on: false, limit: 5 });
  assert.deepStrictEqual(c.fanOut, { on: true, limit: 4 });
  assert.deepStrictEqual(c.size, { on: true, limit: 8 });
  assert.strictEqual(C.normalize({ personFull: { limit: 0 } }).personFull.limit, 0, 'no free days left is a valid limit');
  assert.strictEqual(C.normalize({ size: { limit: 0 } }).size.limit, 8);
  assert.strictEqual(C.normalize({ overCapacity: { on: true } }).overCapacity, undefined, 'a removed check in an old file is dropped');
  assert.strictEqual(c.junk, undefined);
  assert.deepStrictEqual(C.normalize(JSON.parse(JSON.stringify(c))), c, 'settings survive a save and load');
}

// Save tickets keeps the settings.
{
  const constraints = C.normalize({ fanIn: { on: true, limit: 6 } });
  const out = GE.exportTickets(Object.assign({}, data.sprint, { constraints }), data.sizes, data.epics, data.tickets, data.gates);
  assert.deepStrictEqual(C.normalize(JSON.parse(JSON.stringify(out)).sprint.constraints), constraints);
}

// The sample map, with every feature on and with one off.
{
  const f = run();
  assert.deepStrictEqual(ids(f, 'size'), ['ORD-306', 'PAY-202']);
  const five = run({ config: C.normalize({ size: { limit: 5 } }) }).filter(x => x.kind === 'size').map(x => x.id).sort();
  assert.deepStrictEqual(five, data.tickets.filter(t => t.pts >= 5).map(t => t.id).sort(), 'the limit is in points');
  assert.deepStrictEqual(ids(f, 'fanIn'), []);
  assert.deepStrictEqual(ids(f, 'fanOut'), []);
  assert.deepStrictEqual(ids(f, 'reach'), ['CHK-101', 'PAY-201']);
  assert.deepStrictEqual(ids(f, 'onlyOne'), ['ORD-306']);
  const off = (flags) => ({ tickets: FF.projectTickets(data.tickets, flags, data.gates), gates: FF.projectGates(data.gates, data.tickets, flags) });
  assert.deepStrictEqual(ids(run(off({ '3ds': false })), 'fanIn'), ['ORD-304']);
  assert.deepStrictEqual(ids(run(off({ payments: false })), 'fanOut'), ['PAY-201']);
}

// A gate counts as the tickets behind it, also when nested, and a shared ticket counts once.
{
  const t = (id, deps) => ({ id, pts: 1, deps: deps || [] });
  const f = run({
    config: only('fanIn', 3),
    tickets: [t('A'), t('B'), t('D'), t('C', ['G2', 'A'])],
    gates: [{ id: 'G1', title: 'in', deps: ['A', 'B'] }, { id: 'G2', title: 'out', deps: ['G1', 'D'] }]
  });
  assert.deepStrictEqual(f.map(x => [x.id, x.badge]), [['C', '3 in']]);
  const deg = run({ config: only('degree', 2), tickets: [t('A'), t('B', ['A']), t('C', ['B'])], gates: [] });
  assert.deepStrictEqual(deg.map(x => x.id), ['B'], 'degree is inputs plus outputs');
}

// A priority conflict names both tickets, their levels and the gate in between, and goes away when it is resolved.
{
  const f = run({ config: only('priority'), priority: priorityOf(data.tickets) });
  assert.deepStrictEqual(f.map(x => [x.id, x.badge, x.text]), [['CHK-104', 'PAY-201 is only High',
    'CHK-104 is Highest but waits on PAY-201 (through Checkout ready), which is only High. Raise PAY-201 or lower CHK-104.']]);
  const raised = data.tickets.map(t => t.id === 'PAY-201' ? Object.assign({}, t, { priority: 'highest' }) : t);
  assert.deepStrictEqual(run({ config: only('priority'), tickets: raised, priority: priorityOf(raised) }), []);
}

// A ticket longer than a sprint says so.
{
  const config = only('size');
  config.size.limit = 5;
  const f = run({ config, sprintDays: 5 });
  assert.ok(/cannot be scheduled/.test(f.find(x => x.id === 'ORD-306').text));
  assert.ok(!/cannot be scheduled/.test(f.find(x => x.id === 'CHK-103').text));
}

// A dependency cycle does not hang the analysis.
assert.doesNotThrow(() => run({ tickets: [{ id: 'A', pts: 1, deps: ['B'] }, { id: 'B', pts: 1, deps: ['A'] }], gates: [] }));

// The finish chain of the sample: 29 days of work and 9 days of gap.
{
  const assign = board(7);
  const chain = C.finishChain({ tickets: data.tickets, gates: data.gates, people, assign, dates });
  assert.deepStrictEqual(chain.map(x => x.id), ['PAY-201', 'PAY-202', 'PAY-203', 'PAY-206', 'ORD-304', 'ORD-306']);
  assert.strictEqual(chain[chain.length - 1].end, 38);
  assert.strictEqual(chain.reduce((n, x) => n + x.gap, 0), 9);
  const f = run({ assign });
  const gaps = f.filter(x => x.kind === 'finishGap');
  assert.deepStrictEqual(gaps.map(x => [x.id, x.days, x.cause]), [['ORD-304', 2, 'sprint end'], ['ORD-306', 7, 'sprint end']]);
  assert.deepStrictEqual(f.filter(x => x.kind === 'personFull').map(x => [x.id, x.sprint]), [['p2', 0]]);
}

// Capacity pushes a chain ticket to the next sprint.
{
  const list = [{ id: 'A', pts: 5, deps: [] }, { id: 'B', pts: 3, deps: ['A'] }];
  const f = run({
    config: only('finishGap'), tickets: list, gates: [], people: [{ id: 'p', name: 'Ann', cap: 6, blocks: [] }],
    assign: { A: { personId: 'p', start: 0, days: 5 }, B: { personId: 'p', start: 10, days: 3 } }
  });
  assert.deepStrictEqual(f.map(x => [x.id, x.days, x.cause]), [['B', 5, 'capacity']]);
}

// "Do it early" goes away once the ticket starts as soon as it can, and counts the days when it does not.
{
  const list = [{ id: 'R', pts: 1, deps: [] }].concat([1, 2, 3, 4, 5].map(i => ({ id: 'K' + i, pts: 1, deps: ['R'] })));
  const at = (start) => ['reach', 'fanOut'].map(kind => run({
    config: only(kind), tickets: list, gates: [], assign: start == null ? {} : { R: { personId: 'p1', start, days: 1 } }
  }));
  at(null).forEach(f => assert.ok(/Do it early\.$/.test(f[0].text) && !f[0].late, 'not on the plan yet'));
  assert.deepStrictEqual(at(0), [[], []], 'it starts on the first day');
  at(3).forEach(f => assert.ok(/starts 3 days later than it could\.$/.test(f[0].text) && f[0].late, f[0].text));
  const sample = run({ assign: board(7) });
  assert.deepStrictEqual(ids(sample, 'reach'), [], 'Auto-plan starts CHK-101 and PAY-201 on the first day');
}

// Everything off finds nothing.
assert.deepStrictEqual(run({ config: Object.fromEntries(C.KINDS.map(k => [k.id, { on: false, limit: k.limit }])), assign: board(7) }), []);

console.log('constraints.test.js: ok');
