const assert = require('assert');
const H = require('../src/sprint-horizon.js');
const AP = require('../src/auto-plan.js');
const PM = require('../src/plan-modes.js');

const daysOf = (pts) => pts;
const SPRINT = 10;

// Seeded backlog generator, so every run sees the same inputs.
function backlog(seed, n) {
  let s = seed * 7919 + 13;
  const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const epics = [
    { id: 'E0', priority: 'highest' }, { id: 'E1', priority: 'high' },
    { id: 'E2', priority: 'medium' }, { id: 'E3', priority: 'medium' }, { id: 'E4', priority: 'low' }
  ];
  const tickets = [];
  for (let i = 0; i < n; i++) {
    const epic = 'E' + Math.floor(r() * 5);
    const same = tickets.filter(t => t.epic === epic);
    const other = tickets.filter(t => t.epic !== epic);
    const deps = [];
    if (same.length && r() < 0.7) deps.push(same[Math.max(0, same.length - 1 - Math.floor(r() * 3))].id);
    if (other.length && r() < 0.12) deps.push(other[Math.floor(r() * other.length)].id);
    const x = r();
    tickets.push({
      id: 'T' + String(i).padStart(3, '0'), epic,
      pts: [1, 2, 3, 3, 5, 5, 8][Math.floor(r() * 7)], deps,
      roles: [x < 0.4 ? 'fe' : x < 0.85 ? 'be' : 'qa']
    });
  }
  const people = [['fe'], ['fe', 'be'], ['be'], ['be'], ['qa', 'fe']].map((ro, i) => ({
    id: 'p' + i, name: 'P' + i, roles: ro, cap: 20
  }));
  return { tickets, people, epics };
}

function compareFor(b, pre, gain) {
  const planFn = (t, pid, a, p) => H.planAssignment(t, pid, a, p, b.tickets, {
    sprintDays: SPRINT, maxSprints: 7, daysOf, strict: true
  });
  return PM.compare({
    tickets: b.tickets, people: b.people, gates: [], epics: b.epics, assign: pre || {},
    sprintDays: SPRINT, daysOf, planFn, gain: gain == null ? 2 : gain
  });
}

function checkRules(assign, b) {
  const byId = {};
  b.tickets.forEach(t => { byId[t.id] = t; });
  const people = {};
  b.people.forEach(p => { people[p.id] = p; });
  Object.keys(assign).forEach(id => {
    const a = assign[id];
    const t = byId[id];
    const roles = t.roles || [];
    if (roles.length) assert.ok(roles.some(r => people[a.personId].roles.includes(r)), id + ' role');
    t.deps.forEach(d => {
      if (!assign[d]) return;
      const end = assign[d].start + assign[d].days;
      assert.ok(a.start >= end, id + ' starts before dependency ' + d + ' ends');
    });
  });
  b.people.forEach(p => {
    const list = Object.keys(assign).filter(id => assign[id].personId === p.id)
      .map(id => [assign[id].start, assign[id].start + assign[id].days]).sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < list.length; i++) assert.ok(list[i][0] >= list[i - 1][1], 'overlap on ' + p.id);
  });
}

const keys = (r) => PM.MODES.map(m => PM.planKey(r.picks[m.id].res.assign));

{
  // Default is plain Auto-plan at the given gain. The other modes keep their own fixed gain.
  const b = backlog(1, 30);
  const r = compareFor(b, {}, 5);
  assert.strictEqual(r.picks.default.gain, 5);
  assert.strictEqual(r.picks.default.order, null);
  const plain = AP.autoPlan({}, b.people, b.tickets, (t, pid, a, p) => H.planAssignment(t, pid, a, p, b.tickets, {
    sprintDays: SPRINT, maxSprints: 7, daysOf, strict: true
  }), { sprintDays: SPRINT, daysOf, gates: [], epics: b.epics, switchGainDays: 5 });
  assert.strictEqual(PM.planKey(r.picks.default.res.assign), PM.planKey(plain.assign));
  PM.MODES.slice(1).forEach(m => r.all.filter(c => c.id.startsWith(m.id + ':'))
    .forEach(c => assert.strictEqual(c.gain, m.gain, c.id + ' uses the fixed gain')));
}

{
  // The same input gives the same picks, and plan ids do not depend on the gain.
  const b = backlog(2, 30);
  assert.deepStrictEqual(keys(compareFor(b)), keys(compareFor(b)));
  assert.deepStrictEqual(compareFor(b, {}, 0).all.map(c => c.id), compareFor(b, {}, 9).all.map(c => c.id));
}

for (let seed = 1; seed <= 6; seed++) {
  const gain = [0, 2, 99][seed % 3];
  const b = backlog(seed, 30);
  const r = compareFor(b, {}, gain);
  // No mode is worse than Default on its own comparison, whatever gain Default uses.
  PM.MODES.slice(1).forEach(m => {
    const worse = PM.lessVector(PM.vector(m.id, r.picks.default.metrics), PM.vector(m.id, r.picks[m.id].metrics));
    assert.ok(!worse, `mode ${m.id} worse than Default on seed ${seed}, gain ${gain}`);
  });
  // Every plan keeps the scheduling rules.
  r.all.forEach(c => checkRules(c.res.assign, b));
}

{
  // Existing assignments are never moved.
  const b = backlog(3, 30);
  const pre = { T000: { personId: 'p0', start: 0, days: b.tickets[0].pts } };
  compareFor(b, pre).all.forEach(c => {
    assert.deepStrictEqual(c.res.assign.T000, pre.T000, 'existing assignment moved in ' + c.id);
  });
}

{
  // Finish features sooner: on 8 generated backlogs, the average epic finish gets earlier than Default on average.
  let base = 0;
  let sooner = 0;
  for (let seed = 10; seed < 18; seed++) {
    const r = compareFor(backlog(seed, 40));
    base += r.picks.default.metrics.avgEpicFinish;
    sooner += r.picks.sooner.metrics.avgEpicFinish;
  }
  assert.ok(sooner < base, 'sooner mode should beat Default on average: ' + sooner + ' vs ' + base);
}

{
  // Points count whole tickets that end in sprint 1, buffer included. Top finish uses the most urgent level present.
  const tk = [
    { id: 'A', epic: 'X', pts: 5, deps: [] }, { id: 'B', epic: 'X', pts: 3, deps: [] }, { id: 'C', epic: 'Y', pts: 2, deps: [] }
  ];
  const input = { tickets: tk, epics: [{ id: 'X', priority: 'high' }, { id: 'Y', priority: 'low' }], sprintDays: SPRINT };
  const A = { personId: 'p1', start: 0, days: 5 };
  const C = { personId: 'p2', start: 0, days: 2 };
  const m = PM.measure({ assign: { A, B: { personId: 'p1', start: 5, days: 3, bufferDays: 3 }, C } }, input);
  assert.strictEqual(m.sprint1Points, 7, 'B ends on day 11, so its 3 points do not count');
  assert.strictEqual(m.topFinish, 8, 'average of A (5) and B (11)');
  assert.strictEqual(PM.measure({ assign: { C } }, input).topFinish, null, 'no top-priority ticket placed');
}

{
  // Measures: an unplaced ticket is counted under its priority and listed.
  const tk = [{ id: 'A', epic: 'X', pts: 2, deps: [], roles: [] }, { id: 'B', epic: 'X', pts: 2, deps: [], roles: [] }];
  const m = PM.measure({ assign: { A: { personId: 'p1', start: 0, days: 2 } } }, {
    tickets: tk, epics: [{ id: 'X', priority: 'high' }], sprintDays: SPRINT
  });
  assert.strictEqual(m.unplaced, 1);
  assert.deepStrictEqual(m.unplacedIds, ['B']);
  assert.strictEqual(m.unplacedBy[1], 1, 'B takes the epic priority, high');
  assert.strictEqual(m.epicFinish.X, null, 'an epic with an unplaced ticket has no finish');
  assert.strictEqual(m.unfinishedEpics, 1);
}

// freeAuto releases auto-placed tickets but keeps what a hand-placed ticket waits for, also through a gate.
{
  const tickets = [
    { id: 'A', deps: [] }, { id: 'B', deps: ['A'] }, { id: 'HAND', deps: ['G'] }, { id: 'C', deps: ['HAND'] }
  ];
  const gates = [{ id: 'G', deps: ['B'] }];
  const assign = { A: { start: 0 }, B: { start: 1 }, HAND: { start: 2 }, C: { start: 3 } };
  assert.deepStrictEqual(Object.keys(PM.freeAuto(assign, ['A', 'B', 'C'], tickets, gates)), ['A', 'B', 'HAND']);
  assert.deepStrictEqual(PM.freeAuto(assign, ['A', 'B', 'HAND', 'C'], tickets, gates), {});
  assert.deepStrictEqual(PM.freeAuto(assign, [], tickets, gates), assign);
}

console.log('plan-modes.test.js: ok');
