const assert = require('assert');
const H = require('../src/sprint-horizon.js');

const tickets = [
  { id: 'A', pts: 5, deps: [] },
  { id: 'B', pts: 5, deps: ['A'] },
  { id: 'C', pts: 3, deps: [] },
  { id: 'LONG', pts: 8, deps: [] },
  { id: 'XS', pts: 1, deps: [] }
];
const people = [{ id: 'p1', name: 'Maya Okonkwo', cap: 20 }];
const tight = [{ id: 'p1', name: 'Maya Okonkwo', cap: 8 }];
const daysOf = (pts) => ({ 1: 1, 2: 2, 3: 3, 5: 5, 8: 8 }[pts]);
const opts = (over) => Object.assign({
  sprintDays: 10,
  maxSprints: 1,
  daysOf,
  strict: true
}, over);

function plan(t, pid, assign, maxSprints) {
  return H.planAssignment(t, pid, assign, people, tickets, opts({ maxSprints: maxSprints == null ? 1 : maxSprints }));
}

assert.strictEqual(H.MAX_SPRINTS, 7);
assert.deepStrictEqual(H.GANTT_DAY_PX, [28, 40, 58, 76, 96]);
assert.deepStrictEqual(H.GRAPH_ZOOM, [0.6, 0.8, 1, 1.25, 1.6]);
assert.strictEqual(H.sprintIndex(0, 10), 0);
assert.strictEqual(H.sprintIndex(9.9, 10), 0);
assert.strictEqual(H.sprintIndex(10, 10), 1);

assert.strictEqual(H.visibleSprintCount({}, 10, 7), 1);
assert.strictEqual(H.visibleSprintCount({ A: { start: 0, days: 10 } }, 10, 7), 1, 'exact sprint end stays at 1');
assert.strictEqual(H.visibleSprintCount({ A: { start: 10, days: 3 } }, 10, 7), 2);
assert.strictEqual(H.visibleSprintCount({ A: { start: 60, days: 5 } }, 10, 7), 7, 'cap at maxSprints');

assert.strictEqual(H.stepDayPx(58, 1), 76);
assert.strictEqual(H.stepDayPx(58, -1), 40);
assert.strictEqual(H.stepDayPx(28, -1), 28);
assert.strictEqual(H.stepDayPx(96, 1), 96);
assert.strictEqual(H.stepDayPx(999, 1), 76, 'unknown gantt width snaps to middle then steps up');
assert.strictEqual(H.stepDayPx(999, -1), 40, 'unknown gantt width snaps to middle then steps down');

assert.strictEqual(H.stepGraphZoom(1, 1), 1.25);
assert.strictEqual(H.stepGraphZoom(1, -1), 0.8);
assert.strictEqual(H.stepGraphZoom(0.6, -1), 0.6, 'graph zoom clamps at min');
assert.strictEqual(H.stepGraphZoom(1.6, 1), 1.6, 'graph zoom clamps at max');
assert.strictEqual(H.stepGraphZoom(999, 1), 1.25, 'unknown graph zoom snaps to middle then steps up');
assert.strictEqual(H.stepGraphZoom(undefined, -1), 0.8, 'unknown graph zoom snaps to middle then steps down');
assert.strictEqual(H.stepLadder([10, 20, 30], 99, 0), 20, 'shared ladder snaps unknown to middle');

const stripped = H.stripLaterSprints({
  A: { personId: 'p1', start: 0, days: 5 },
  B: { personId: 'p1', start: 10, days: 5 }
}, 10);
assert.ok(stripped.A);
assert.strictEqual(stripped.B, undefined);

{
  const r = plan(tickets[0], 'p1', {}, 1);
  assert.strictEqual(r.start, 0);
  assert.strictEqual(r.days, 5);
}

{
  const assign = { A: { personId: 'p1', start: 0, days: 5 } };
  const r = plan(tickets[1], 'p1', assign, 1);
  assert.strictEqual(r.start, 5, 'after predecessor + busy');
}

{
  const assign = { A: { personId: 'p1', start: 0, days: 5 } };
  const r = H.planAssignment({ id: 'C', pts: 5, deps: [] }, 'p1', assign, tight, tickets, opts({ maxSprints: 1 }));
  assert.ok(r.error, '5+5 pts on cap 8 in one sprint');
  assert.strictEqual(r.hint, 'Over capacity');
}

{
  const r = plan(tickets[1], 'p1', {}, 1);
  assert.ok(r.error, 'strict missing dep');
  assert.strictEqual(r.hint, 'Blocked');
}

{
  // 3pt bar occupies days 3–6; 5-day ticket cannot use the opening gap and cannot finish by day 10
  const assign = { C: { personId: 'p1', start: 3, days: 3 } };
  const r = plan(tickets[0], 'p1', assign, 1);
  assert.ok(r.error, 'would finish past sprint 1');
  assert.strictEqual(r.hint, 'Past sprint');
}

{
  const assign = { C: { personId: 'p1', start: 3, days: 3 } };
  const r = plan(tickets[0], 'p1', assign, 7);
  assert.ok(!r.error, 'shifts to next sprint instead of splitting');
  assert.strictEqual(r.start, 10);
  assert.ok(r.start + r.days <= 20);
}

{
  const assign = { A: { personId: 'p1', start: 0, days: 5 }, C: { personId: 'p1', start: 5, days: 3 } };
  const r = H.planAssignment({ id: 'B', pts: 5, deps: ['A'] }, 'p1', assign, tight, tickets, opts({ maxSprints: 7 }));
  assert.ok(!r.error, 'capacity reset next sprint');
  assert.strictEqual(r.start, 10);
}

{
  const r = plan(tickets.find(t => t.id === 'LONG'), 'p1', {}, 1);
  // 8 days fits in 10-day sprint
  assert.ok(!r.error);
  const shortSprint = H.planAssignment(
    tickets.find(t => t.id === 'LONG'), 'p1', {}, people, tickets,
    opts({ sprintDays: 5, maxSprints: 7 })
  );
  assert.ok(shortSprint.error);
  assert.strictEqual(shortSprint.hint, 'Too long');
}

{
  const assign = {};
  // fill 7 sprints with 5pt+3pt? cap 8, one 8pt? Use 5-day blocks filling each sprint start
  const packed = {};
  for (let i = 0; i < 7; i++) {
    packed['S' + i] = { personId: 'p1', start: i * 10, days: 8 };
  }
  const extraTickets = tickets.concat(
    Object.keys(packed).map(id => ({ id, pts: 8, deps: [] }))
  );
  const r = H.planAssignment(
    { id: 'XS', pts: 1, deps: [] }, 'p1', packed, tight, extraTickets,
    opts({ maxSprints: 7 })
  );
  assert.ok(r.error, 'no room in 7 sprints');
  assert.strictEqual(r.hint, 'Over capacity');
}

{
  const assign = { A: { personId: 'p1', start: 10, days: 5 } };
  const r = plan({ id: 'B', pts: 5, deps: ['A'] }, 'p1', assign, 7);
  assert.strictEqual(r.start, 15, 'depsEnd in sprint 2');
}

{
  const bare = plan(tickets[0], 'p1', {}, 1);
  const zero = H.planAssignment(tickets[0], 'p1', {}, people, tickets, opts({
    taskBufferDays: 0, epicTaxDays: 0
  }));
  assert.strictEqual(bare.taxDays, undefined, '0 days omits taxDays');
  assert.strictEqual(bare.bufferDays, undefined, '0 days omits bufferDays');
  assert.strictEqual(zero.taxDays, undefined);
  assert.strictEqual(zero.bufferDays, undefined);
  assert.deepStrictEqual(H.take('p1', bare), { personId: 'p1', start: bare.start, days: bare.days });
  assert.deepStrictEqual(H.take('p1', zero), H.take('p1', bare));
}

{
  const work = { id: 'W', pts: 2, deps: [], epic: 'A' };
  const follow = { id: 'F', pts: 1, deps: [], epic: 'A' };
  const child = { id: 'K', pts: 1, deps: ['W'], epic: 'A' };
  const list = [work, follow, child];
  const both = people.concat([{ id: 'p2', name: 'Liam Petrov', cap: 20 }]);
  const r = H.planAssignment(work, 'p1', {}, both, list, opts({ taskBufferDays: 1 }));
  assert.strictEqual(r.days, 2);
  assert.strictEqual(r.bufferDays, 1);
  assert.strictEqual(r.taxDays, undefined);
  const stored = H.take('p1', r);
  assert.strictEqual(stored.bufferDays, 1);
  assert.strictEqual(r.end, 3);
  const next = H.planAssignment(follow, 'p1', { W: stored }, both, list, opts({ taskBufferDays: 1 }));
  assert.strictEqual(next.start, r.end, 'follower starts at the buffer end');
  const kid = H.planAssignment(child, 'p2', { W: stored }, both, list, opts({ taskBufferDays: 1 }));
  assert.strictEqual(kid.start, r.end, 'child waits for the buffer end');
}

{
  const hold = { id: 'H', epic: 'A', pts: 8, deps: [] };
  const work = { id: 'W', epic: 'A', pts: 2, deps: [] };
  const extra = { id: 'Z', epic: 'A', pts: 1, deps: [] };
  const list = [hold, work, extra];
  const assign = { H: { personId: 'p1', start: 0, days: 8 } };
  const cap10 = [{ id: 'p1', name: 'Maya Okonkwo', cap: 10 }];
  const r = H.planAssignment(work, 'p1', assign, cap10, list, opts({ taskBufferDays: 1, maxSprints: 2 }));
  assert.ok(!r.error, 'buffer does not consume the last points');
  assert.strictEqual(r.start, 8, 'work that fits at the sprint end still starts there');
  assert.strictEqual(r.days, 2);
  assert.strictEqual(r.bufferDays, 1);
  assert.ok(r.end > 10, 'buffer crosses the sprint boundary');
  const stored = H.take('p1', r);
  const more = H.planAssignment(extra, 'p1', Object.assign({}, assign, { W: stored }), cap10, list, opts({
    taskBufferDays: 1, maxSprints: 1
  }));
  assert.strictEqual(more.hint, 'Over capacity', 'the estimate points fill the sprint');
  assert.strictEqual(H.visibleSprintCount({ W: stored }, 10, 7), 2);
}

{
  const list = [
    { id: 'A1', epic: 'X', pts: 2, deps: [] },
    { id: 'B1', epic: 'Y', pts: 2, deps: [] },
    { id: 'C1', epic: 'X', pts: 2, deps: [] }
  ];
  const o = opts({ epicTaxDays: 1 });
  const empty = H.planAssignment(list[0], 'p1', {}, people, list, o);
  assert.strictEqual(empty.taxDays, undefined, 'empty person pays no tax');
  assert.strictEqual(empty.start, 0);
  const held = { A1: H.take('p1', empty) };
  const switched = H.planAssignment(list[1], 'p1', held, people, list, o);
  assert.strictEqual(switched.taxDays, 1, 'epic switch pays tax');
  assert.strictEqual(switched.start, 2);
  assert.strictEqual(switched.days, 2);
  assert.strictEqual(switched.end, 5);
  const same = H.planAssignment(list[2], 'p1', held, people, list, o);
  assert.strictEqual(same.taxDays, undefined, 'same epic pays no tax');
  assert.strictEqual(same.start, 2);
  assert.strictEqual(same.end, 4);
}

{
  assert.strictEqual(H.wholeDays(0.5), 1, 'a fraction of a day rounds up');
  assert.strictEqual(H.wholeDays(0), 0);
  assert.strictEqual(H.wholeDays(2), 2);
  const one = { id: 'ONE', epic: 'X', pts: 1, deps: [] };
  const padded = H.planAssignment(one, 'p1', {}, people, [one], opts({ taskBufferDays: 1 }));
  assert.strictEqual(padded.days, 1);
  assert.strictEqual(padded.bufferDays, 1);
  const plain = H.planAssignment(one, 'p1', {}, people, [one], opts({ taskBufferDays: 0 }));
  assert.strictEqual(plain.bufferDays, undefined);
}

{
  const list = [
    { id: 'A1', epic: 'X', pts: 2, deps: [] },
    { id: 'B1', epic: 'Y', pts: 8, deps: [] }
  ];
  const first = H.planAssignment(list[0], 'p1', {}, people, list, opts({ epicTaxDays: 3 }));
  const r = H.planAssignment(list[1], 'p1', { A1: H.take('p1', first) }, people, list, opts({
    epicTaxDays: 3, maxSprints: 3
  }));
  assert.ok(r.error);
  assert.strictEqual(r.hint, 'Too long');
}

// Sprint crossing: a ticket may end in the next sprint, but must start inside one.
{
  const pick = (ticket, assign, over) => H.planAssignment(ticket, 'p1', assign, people, [ticket], Object.assign({
    sprintDays: 10, maxSprints: 7, daysOf: (p) => p, strict: true
  }, over));
  const holds = { C: { personId: 'p1', start: 0, days: 7 } };
  const five = { id: 'X', pts: 5, deps: [] };

  const off = pick(five, holds, {});
  assert.strictEqual(off.start, 10, 'without crossing a 5-day ticket waits for sprint 2');

  const on = pick(five, holds, { crossSprint: true });
  assert.strictEqual(on.start, 7, 'with crossing it starts in sprint 1 and ends in sprint 2');
  assert.strictEqual(on.end, 12);

  const atEnd = pick(five, { C: { personId: 'p1', start: 0, days: 10 } }, { crossSprint: true });
  assert.strictEqual(atEnd.start, 10, 'a start on the sprint boundary is not a start in sprint 1');

  const capped = H.planAssignment(five, 'p1', holds, [{ id: 'p1', name: 'Maya Okonkwo', cap: 7 }],
    [five, { id: 'C', pts: 3, deps: [] }], { sprintDays: 10, maxSprints: 7, daysOf: (p) => p, strict: true, crossSprint: true });
  assert.strictEqual(capped.start, 10, 'points count in the sprint where the ticket starts: 3 + 5 > 7');

  const dates = Array.from({ length: 70 }, (_, i) => 'd' + String(i).padStart(3, '0'));
  const blockedDay = H.planAssignment(five, 'p1', holds, [{ id: 'p1', name: 'Maya Okonkwo', cap: 20, blocks: [{ start: 'd008', end: 'd008' }] }],
    [five], { sprintDays: 10, maxSprints: 7, daysOf: (p) => p, strict: true, crossSprint: true, dates });
  assert.strictEqual(blockedDay.start, 7, 'blocked days are skipped, not worked');
  assert.strictEqual(blockedDay.end, 13, 'the blocked day pushes the end out by one day');

  const single = pick(five, holds, { crossSprint: true, maxSprints: 1 });
  assert.strictEqual(single.hint, 'Past sprint', 'one sprint on the board means no crossing');

  const long = pick({ id: 'L', pts: 11, deps: [] }, {}, { crossSprint: true, daysOf: (p) => p });
  assert.strictEqual(long.hint, 'Too long', 'a ticket longer than one sprint is still rejected');
}

// Turning multi-sprint off keeps only what fits in sprint 1: a ticket that starts in sprint 1
// and ends in sprint 2 (crossing) is removed too, while a ticket that fits stays.
{
  const ppl = [{ id: 'p1', blocks: [] }];
  const assign = {
    A: { personId: 'p1', start: 0, days: 5, taxDays: 0, bufferDays: 0 },
    B: { personId: 'p1', start: 8, days: 5, taxDays: 0, bufferDays: 0 },
    C: { personId: 'p1', start: 12, days: 2, taxDays: 0, bufferDays: 0 }
  };
  const dates = Array.from({ length: 70 }, (_, i) => 'd' + String(i).padStart(3, '0'));
  const kept = H.stripLaterSprints(assign, 10);
  assert.deepStrictEqual(Object.keys(kept).sort(), ['A', 'B'], 'strip removes the ticket that starts in sprint 2');
  assert.deepStrictEqual(H.endsPastSprint(kept, ppl, dates, 10), ['B'], 'the crossing ticket ends past sprint 1');
  assert.deepStrictEqual(H.endsPastSprint({ A: assign.A }, ppl, dates, 10), [], 'a ticket inside sprint 1 stays');
}

console.log('sprint-horizon.test.js: ok');
