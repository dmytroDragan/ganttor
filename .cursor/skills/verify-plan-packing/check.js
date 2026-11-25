#!/usr/bin/env node
'use strict';

const assert = require('assert');
const H = require('../../../src/sprint-horizon.js');

const SPRINT = 10;
const CAP = 20;
const SEEDS = 200;
const daysOf = (pts) => pts;

function planAll(tickets) {
  const people = [{ id: 'p1', name: 'Maya Okonkwo', cap: CAP }];
  const assign = {};
  tickets.forEach((t) => {
    const r = H.planAssignment(t, 'p1', assign, people, tickets, {
      sprintDays: SPRINT,
      maxSprints: 1,
      daysOf,
      strict: true
    });
    if (!r.error) assign[t.id] = { personId: 'p1', start: r.start, days: r.days };
  });
  return assign;
}

function check(tickets, assign) {
  const byId = {};
  tickets.forEach((t) => { byId[t.id] = t; });
  let pts = 0;
  const spans = [];
  Object.keys(assign).forEach((id) => {
    const a = assign[id];
    pts += byId[id].pts;
    spans.push([a.start, a.start + a.days, id]);
    (byId[id].deps || []).forEach((d) => {
      if (!assign[d]) return;
      assert.ok(
        a.start + 1e-9 >= assign[d].start + assign[d].days,
        `${id} starts at ${a.start} before ${d} ends at ${assign[d].start + assign[d].days}`
      );
    });
  });
  assert.ok(pts <= CAP, `planned ${pts} pts over cap ${CAP}`);
  spans.sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < spans.length; i++) {
    assert.ok(
      spans[i][0] + 1e-9 >= spans[i - 1][1],
      `${spans[i][2]} overlaps ${spans[i - 1][2]}`
    );
  }
}

function ticketsFor(seed) {
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const n = 2 + Math.floor(rnd() * 4);
  const tickets = [];
  for (let i = 0; i < n; i++) {
    const deps = [];
    if (i > 0 && rnd() < 0.7) deps.push('T' + Math.floor(rnd() * i));
    const pts = 1 + Math.floor(rnd() * 3);
    tickets.push({ id: 'T' + i, pts, deps });
  }
  return tickets;
}

for (let seed = 1; seed <= SEEDS; seed++) {
  const tickets = ticketsFor(seed);
  check(tickets, planAll(tickets));
}

const chain = [
  { id: 'A', pts: 2, deps: [] },
  { id: 'B', pts: 2, deps: ['A'] }
];
const people2 = [
  { id: 'p1', name: 'Maya Okonkwo', cap: CAP },
  { id: 'p2', name: 'Liam Petrov', cap: CAP }
];
const cross = {};
chain.forEach((t, i) => {
  const pid = i === 0 ? 'p1' : 'p2';
  const r = H.planAssignment(t, pid, cross, people2, chain, {
    sprintDays: SPRINT,
    maxSprints: 1,
    daysOf,
    strict: true
  });
  assert.ok(!r.error, r.error);
  cross[t.id] = { personId: pid, start: r.start, days: r.days };
});
assert.ok(cross.B.start + 1e-9 >= cross.A.start + cross.A.days, 'child on another person waits for the dependency');
check(chain, { A: cross.A });

console.log(`ok — plan packing invariants, ${SEEDS} seeds`);
