const assert = require('assert');
const P = require('../src/project-file.js');
const tickets = require('../data/tickets.json');
const team = require('../data/team.json');

const plan = { gantt: [{ ticket: 'CHK-101', assigneeId: 'p1', startDay: 1 }], capacityPlan: [] };

assert.deepStrictEqual(P.parts(tickets), { tickets }, 'tickets.json');
assert.deepStrictEqual(P.parts(team), { team }, 'team.json');
assert.deepStrictEqual(P.parts(team.team), { team: { team: team.team } }, 'bare team array');
assert.deepStrictEqual(P.parts(plan), { plan }, 'sprint-plan.json');

const saved = JSON.parse(JSON.stringify(P.build({ tickets, team, plan })));
assert.deepStrictEqual(P.parts(saved), { tickets, team, plan }, 'a project file gives back every part');
assert.deepStrictEqual(P.parts({ ganttor: 1, tickets }), { tickets }, 'a part may be missing');
assert.deepStrictEqual(P.parts({ ganttor: 1, tickets: { nope: 1 } }), {}, 'a broken part is not accepted');

[null, 1, 'x', {}, [], [1], { ganttor: 1 }].forEach(bad =>
  assert.deepStrictEqual(P.parts(bad), {}, 'not a ganttor file: ' + JSON.stringify(bad)));

assert.strictEqual(P.fileName('Sprint 24 — Checkout Revamp'), 'sprint-24-checkout-revamp.ganttor.json');
assert.strictEqual(P.fileName('Спринт 3'), 'спринт-3.ganttor.json');
assert.strictEqual(P.fileName(' / '), 'sprint.ganttor.json');
