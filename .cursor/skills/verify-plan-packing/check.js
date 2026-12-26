#!/usr/bin/env node
'use strict';

const assert = require('assert');
const H = require('../../../src/sprint-horizon.js');

const SPRINT = 10;
const CAP = 20;
const SEEDS = 200;
const daysOf = (pts) => pts;
const DATES = Array.from({ length: SPRINT * H.MAX_SPRINTS }, (_, i) => 'd' + String(i).padStart(3, '0'));

function depTickets(t, gateById) {
  const out = new Set();
  const seen = {};
  const walk = (id) => {
    if (seen[id]) return;
    seen[id] = true;
    const g = gateById[id];
    if (g) (g.deps || []).forEach(walk);
    else out.add(id);
  };
  (t.deps || []).forEach(walk);
  return [...out];
}

function check(tickets, assign, people, opts) {
  const o = opts || {};
  const sprintDays = o.sprintDays || SPRINT;
  const maxSprints = o.maxSprints || 1;
  const cross = !!(o.crossSprint && maxSprints > 1);
  const byId = {};
  tickets.forEach((t) => { byId[t.id] = t; });
  const gateById = {};
  (o.gates || []).forEach((g) => { gateById[g.id] = g; });
  const blockedOf = {};
  people.forEach((p) => { blockedOf[p.id] = H.blockDaySet(p.blocks, o.dates); });

  const spansByPerson = {};
  const ptsByPersonSprint = {};
  people.forEach((p) => { spansByPerson[p.id] = []; });

  Object.keys(assign).forEach((id) => {
    const a = assign[id];
    const t = byId[id];
    const blk = blockedOf[a.personId];
    const ends = H.partEnds(a.start, a, blk);
    const si = Math.floor(a.start / sprintDays);

    assert.ok(si >= 0 && si < maxSprints, `${id} starts in sprint ${si}, outside 0..${maxSprints - 1}`);
    const workLimit = cross ? maxSprints * sprintDays : (si + 1) * sprintDays;
    assert.ok(
      ends.workEnd <= workLimit + 1e-9,
      `${id} work ends at ${ends.workEnd}, past limit ${workLimit} (sprint ${si}, cross=${cross})`
    );
    if (blk && blk.size) {
      assert.ok(!blk.has(Math.floor(a.start)), `${id} starts on blocked day ${a.start}`);
    }

    spansByPerson[a.personId].push([a.start, ends.end, id]);
    const key = `${a.personId}:${si}`;
    ptsByPersonSprint[key] = (ptsByPersonSprint[key] || 0) + t.pts;

    depTickets(t, gateById).forEach((d) => {
      assert.ok(assign[d], `${id} placed while dependency ${d} is unscheduled`);
      const da = assign[d];
      const depEnd = H.partEnds(da.start, da, blockedOf[da.personId]).end;
      assert.ok(
        a.start + 1e-9 >= depEnd,
        `${id} starts at ${a.start} before ${d} ends at ${depEnd}`
      );
    });
  });

  people.forEach((p) => {
    const blk = blockedOf[p.id];
    for (let si = 0; si < maxSprints; si++) {
      let blockedCount = 0;
      for (let day = si * sprintDays; day < (si + 1) * sprintDays; day++) {
        if (blk && blk.has(day)) blockedCount++;
      }
      const eCap = Math.floor(p.cap * Math.max(0, sprintDays - blockedCount) / sprintDays);
      const pts = ptsByPersonSprint[`${p.id}:${si}`] || 0;
      assert.ok(pts <= eCap, `${p.id} sprint ${si} planned ${pts} pts over cap ${eCap}`);
    }

    const spans = spansByPerson[p.id].sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < spans.length; i++) {
      assert.ok(
        spans[i][0] + 1e-9 >= spans[i - 1][1],
        `${spans[i][2]} (${spans[i][0]}..${spans[i][1]}) overlaps ${spans[i - 1][2]} (${spans[i - 1][0]}..${spans[i - 1][1]}) on ${p.id}`
      );
    }
  });
}

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Single-person, single-sprint random seeds.
function planOne(tickets) {
  const people = [{ id: 'p1', name: 'Maya Okonkwo', cap: CAP }];
  const o = { sprintDays: SPRINT, maxSprints: 1, daysOf, strict: true };
  const assign = {};
  tickets.forEach((t) => {
    const r = H.planAssignment(t, 'p1', assign, people, tickets, o);
    if (!r.error) assign[t.id] = H.take('p1', r);
  });
  check(tickets, assign, people, o);
}

for (let seed = 1; seed <= SEEDS; seed++) {
  const rnd = mulberry32(seed);
  const n = 2 + Math.floor(rnd() * 4);
  const tickets = [];
  for (let i = 0; i < n; i++) {
    const deps = [];
    if (i > 0 && rnd() < 0.7) deps.push('T' + Math.floor(rnd() * i));
    const pts = 1 + Math.floor(rnd() * 3);
    tickets.push({ id: 'T' + i, pts, deps });
  }
  planOne(tickets);
}

// 2. Multi-person, multi-sprint seeds with gates, buffer, switch tax, sprint crossing, and blocks.
for (let seed = 1; seed <= SEEDS; seed++) {
  const rnd = mulberry32(seed + 10000);
  const maxSprints = seed % 5 === 0 ? 1 : 3;
  const crossSprint = seed % 2 === 0;
  const taskBufferDays = seed % 3;              // 0, 1, 2
  const epicTaxDays = Math.floor(seed / 3) % 3; // 0, 1, 2
  const withBlocks = seed % 4 < 2;
  const bStart = Math.floor(rnd() * (SPRINT * maxSprints));
  const bLen = Math.floor(rnd() * 3);           // 1..3 consecutive blocked days
  const blocks1 = withBlocks ? [{ start: DATES[bStart], end: DATES[Math.min(SPRINT * maxSprints - 1, bStart + bLen)] }] : [];
  const people = [
    { id: 'p1', name: 'Maya Okonkwo', cap: 6 + Math.floor(rnd() * 19), blocks: blocks1 },
    { id: 'p2', name: 'Liam Petrov', cap: 6 + Math.floor(rnd() * 19), blocks: [] }
  ];

  const n = 5 + Math.floor(rnd() * 6); // 5..10 tickets
  const ptsPool = [1, 2, 3, 5, 8];
  const tickets = [];
  const gates = [];
  for (let i = 0; i < n; i++) {
    const deps = [];
    if (i > 0 && rnd() < 0.55) deps.push('T' + Math.floor(rnd() * i));
    if (i > 1 && rnd() < 0.25) {
      const other = 'T' + Math.floor(rnd() * i);
      if (!deps.includes(other)) deps.push(other);
    }
    if (gates.length && rnd() < 0.4) {
      deps.push(gates[Math.floor(rnd() * gates.length)].id);
    }
    const pts = ptsPool[Math.floor(rnd() * ptsPool.length)];
    const epic = rnd() < 0.5 ? 'E1' : 'E2';
    tickets.push({ id: 'T' + i, epic, pts, deps });

    // Fold some earlier tickets (or an earlier gate) into a gate.
    if (i >= 1 && gates.length < 2 && rnd() < 0.45) {
      const members = ['T' + Math.floor(rnd() * (i + 1))];
      const second = gates.length && rnd() < 0.5 ? gates[0].id : 'T' + Math.floor(rnd() * (i + 1));
      if (!members.includes(second)) members.push(second);
      gates.push({ id: 'G' + (gates.length + 1), title: 'Gate ' + (gates.length + 1), deps: members });
    }
  }

  const o = {
    sprintDays: SPRINT,
    maxSprints,
    daysOf,
    strict: true,
    dates: DATES,
    gates,
    taskBufferDays,
    epicTaxDays,
    crossSprint
  };

  // Pass 1 in shuffled order exercises strict blocking (including unmet gates) and leaves gaps
  // when a dependent ticket lands on a person before an independent ticket does.
  // Pass 2 in id order places what was blocked on pass 1 and tries to fill earlier gaps.
  const order = tickets.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }

  const assign = {};
  const gateById = {};
  gates.forEach((g) => { gateById[g.id] = g; });

  const tryPlace = (t, pid) => {
    if (assign[t.id]) return;
    const unmet = depTickets(t, gateById).filter((d) => !assign[d]);
    const r = H.planAssignment(t, pid, assign, people, tickets, o);
    if (unmet.length) {
      assert.ok(r.error, `seed ${seed}: ${t.id} placed despite unmet deps ${unmet.join(', ')}`);
      const person = people.find((x) => x.id === pid);
      if (t.pts <= person.cap && daysOf(t.pts) <= SPRINT) {
        assert.strictEqual(r.hint, 'Blocked', `seed ${seed}: expected Blocked for ${t.id}, got ${r.hint}`);
      }
      return;
    }
    if (!r.error) assign[t.id] = H.take(pid, r);
  };

  order.forEach((t) => tryPlace(t, rnd() < 0.5 ? 'p1' : 'p2'));
  tickets.forEach((t) => tryPlace(t, rnd() < 0.5 ? 'p1' : 'p2'));

  check(tickets, assign, people, o);
}

// 3. Explicit cross-person dependency chain (direct and through a gate with buffer).
{
  const chain = [
    { id: 'A', epic: 'E1', pts: 2, deps: [] },
    { id: 'B', epic: 'E1', pts: 2, deps: ['A'] },
    { id: 'C', epic: 'E2', pts: 2, deps: ['G1'] }
  ];
  const gates = [{ id: 'G1', title: 'Ready', deps: ['A', 'B'] }];
  const people2 = [
    { id: 'p1', name: 'Maya Okonkwo', cap: CAP },
    { id: 'p2', name: 'Liam Petrov', cap: CAP }
  ];
  const o = { sprintDays: SPRINT, maxSprints: 1, daysOf, strict: true, gates, taskBufferDays: 1 };
  const cross = {};
  const blockedC = H.planAssignment(chain[2], 'p1', cross, people2, chain, o);
  assert.ok(blockedC.error && blockedC.hint === 'Blocked', 'gated child is blocked before gate members are placed');

  chain.forEach((t, i) => {
    const pid = i % 2 === 0 ? 'p1' : 'p2';
    const r = H.planAssignment(t, pid, cross, people2, chain, o);
    assert.ok(!r.error, r.error);
    cross[t.id] = H.take(pid, r);
  });
  const aEnd = H.partEnds(cross.A.start, cross.A, null).end;
  const bEnd = H.partEnds(cross.B.start, cross.B, null).end;
  assert.ok(cross.B.start + 1e-9 >= aEnd, 'child on another person waits for the dependency');
  assert.ok(cross.C.start + 1e-9 >= Math.max(aEnd, bEnd), 'gated child waits for the latest gate member including buffer');
  check(chain, cross, people2, o);
}

// 4. Explicit cross-sprint boundary check: sprint 0 has points left but no free day left,
//    while sprint 1 is already at capacity. Crossing must not place a sprint-0-checked ticket into sprint 1.
{
  const people = [{ id: 'p1', name: 'Maya Okonkwo', cap: 8 }];
  const tickets = [
    { id: 'S0', epic: 'E1', pts: 5, deps: [] },
    { id: 'S1', epic: 'E1', pts: 8, deps: [] },
    { id: 'X', epic: 'E1', pts: 3, deps: [] }
  ];
  const o = { sprintDays: SPRINT, maxSprints: 2, daysOf, strict: true, crossSprint: true };
  // S0 occupies all 10 days of sprint 0 via buffer (5 work + 5 buffer) while using 5/8 pts.
  // S1 already fills sprint 1's 8/8 pts while leaving days 15..20 open.
  const assign = {
    S0: { personId: 'p1', start: 0, days: 5, bufferDays: 5 },
    S1: { personId: 'p1', start: 10, days: 5 }
  };
  const r = H.planAssignment(tickets[2], 'p1', assign, people, tickets, o);
  if (!r.error) assign.X = H.take('p1', r);
  check(tickets, assign, people, o);
}

console.log(`ok — plan packing invariants, ${SEEDS} single-sprint + ${SEEDS} horizon seeds`);
