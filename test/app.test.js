const assert = require('assert');
const { test } = require('node:test');
const { openApp } = require('./helpers/open-app.js');
const tickets = require('../data/tickets.json');

const ALL = tickets.tickets.map(t => t.id).sort();
const placed = (a) => Object.keys(a.app.state.assign).sort();
const planAll = (a) => a.autoPlan('default', { multi: true });

test('a fresh load shows the sample backlog and an empty board', async () => {
  const a = await openApp();
  assert.deepStrictEqual(a.vals().nodes.map(n => n.id).sort(), ALL.concat('G1').sort());
  assert.deepStrictEqual(placed(a), []);
  assert.strictEqual(a.vals().unassignedCount, ALL.length);
});

test('auto-plan, save, then reload gives the same board', async () => {
  for (const mode of ['default', 'urgent', 'sooner', 'switches']) {
    const a = await openApp();
    a.autoPlan(mode, { multi: true });
    a.vals().savePlan();
    const { name, json } = await a.saved();
    assert.strictEqual(name, 'sprint-plan.json');

    const b = await openApp({ files: { './data/sprint-plan.json': json } });
    assert.deepStrictEqual(b.app.state.assign, a.app.state.assign, mode);
    assert.strictEqual(b.vals().planFile, 'sprint-plan.json');
    assert.strictEqual(b.toast().icon, '✓');
  }
});

// Buffer and switch tax are not in the plan file; they come from tickets.json.
test('reload gives the same board with a buffer and a switch tax', async () => {
  for (const [taskBufferDays, epicTaxDays] of [[1, 0], [0, 1], [1, 1], [2, 2]]) {
    const data = JSON.parse(JSON.stringify(tickets));
    data.sprint.schedule = { taskBufferDays, epicTaxDays };
    const files = { './data/tickets.json': data };
    for (const mode of ['default', 'urgent', 'sooner', 'switches']) {
      const a = await openApp({ files });
      a.autoPlan(mode, { multi: true });
      a.vals().savePlan();
      const b = await openApp({ files: Object.assign({ './data/sprint-plan.json': (await a.saved()).json }, files) });
      assert.deepStrictEqual(b.app.state.assign, a.app.state.assign, `${mode} buffer ${taskBufferDays} tax ${epicTaxDays}`);
    }
  }
});

const rows = (list) => ({ gantt: list.map(([ticket, assigneeId, startDay]) => ({ ticket, assigneeId, startDay })) });
const startDays = (a) => Object.fromEntries(Object.entries(a.app.state.assign).map(([id, x]) => [id, x.start + 1]));

test('loading keeps the saved days, gaps included, and moves only a ticket that no longer fits', async () => {
  // CHK-102 is saved on the same day as the ticket it waits for.
  const plan = rows([['CHK-101', 'p1', 1], ['CHK-103', 'p1', 6], ['PAY-201', 'p2', 3], ['CHK-102', 'p3', 1]]);
  const a = await openApp({ files: { './data/sprint-plan.json': plan } });
  assert.deepStrictEqual(startDays(a), { 'CHK-101': 1, 'CHK-103': 6, 'PAY-201': 3, 'CHK-102': 2 });
});

test('a ticket that waits for a moved one keeps its day when that day still works', async () => {
  // Maya is away on day 4, so CHK-101 cannot start there.
  const plan = rows([['CHK-101', 'p1', 4], ['CHK-103', 'p1', 11]]);
  const a = await openApp({ files: { './data/sprint-plan.json': Object.assign({ sprint: { multiSprint: true } }, plan) } });
  assert.deepStrictEqual(startDays(a), { 'CHK-101': 1, 'CHK-103': 11 });
});

test('a saved plan lists a gate as unmet only while a ticket behind it is not scheduled', async () => {
  const a = await openApp();
  planAll(a);
  a.vals().savePlan();
  const full = (await a.saved()).json;
  assert.deepStrictEqual(full.gantt.filter(g => g.unmetDependencies.length), []);

  delete a.app.state.assign['CHK-102'];
  a.vals().savePlan();
  const partial = (await a.saved()).json;
  assert.deepStrictEqual(partial.gantt.find(g => g.ticket === 'CHK-104').unmetDependencies, ['G1']);
});

test('a plan file with unknown tickets loads the rest and names what it skipped', async () => {
  const plan = {
    capacityPlan: [{ id: 'p1', name: 'Maya', roles: ['frontend'], capacityPts: 21 }],
    gantt: [{ ticket: 'CHK-101', assigneeId: 'p1', startDay: 1 }, { ticket: 'NOPE-1', assigneeId: 'p1', startDay: 1 }]
  };
  const a = await openApp({ files: { './data/sprint-plan.json': plan } });
  assert.deepStrictEqual(placed(a), ['CHK-101']);
  assert.match(a.toast().msg, /skipped NOPE-1/);
});

test('undo and redo walk back and forward through the board', async () => {
  const a = await openApp();
  a.drag('CHK-101', 'p1');
  const one = a.app.state.assign;
  a.drag('CHK-103', 'p1');
  const two = a.app.state.assign;
  assert.deepStrictEqual(Object.keys(two), ['CHK-101', 'CHK-103']);
  a.press('z', { metaKey: true });
  assert.deepStrictEqual(a.app.state.assign, one);
  a.press('z', { metaKey: true });
  assert.deepStrictEqual(a.app.state.assign, {});
  a.press('Z', { metaKey: true, shiftKey: true });
  a.press('Z', { metaKey: true, shiftKey: true });
  assert.deepStrictEqual(a.app.state.assign, two);
});

test('undo also restores the backlog after a graph edit', async () => {
  const a = await openApp();
  a.vals().toggleGraphEdit();
  a.node('CHK-105').onClick();
  a.vals().onSplitTicket();
  assert.ok(a.node('CHK-105-1') && a.node('CHK-105-2') && !a.node('CHK-105'));
  a.vals().undo();
  assert.ok(a.node('CHK-105') && !a.node('CHK-105-1'));
});

test('a drop that breaks a rule is refused with the reason and changes nothing', async () => {
  const a = await openApp();
  a.drag('PAY-201', 'p1');
  assert.match(a.toast().msg, /cannot take PAY-201 \(needs backend\)/);
  a.drag('CHK-102', 'p1');
  assert.match(a.toast().msg, /blocked by CHK-101/);
  assert.deepStrictEqual(placed(a), []);
  assert.strictEqual(a.app.state.past.length, 0);
});

test('unassigning a ticket also returns what waits on it, through a gate', async () => {
  const a = await openApp();
  planAll(a);
  a.bar('CHK-102').onClick();
  const gone = ALL.filter(id => !a.app.state.assign[id]);
  assert.deepStrictEqual(gone, ['CHK-102', 'CHK-104', 'CHK-105', 'CHK-106', 'ORD-305', 'ORD-306']);
  assert.match(a.toast().msg, /CHK-102 returned to the graph · also/);
});

test('turning a feature off hides its tickets, and undo brings them back on the board', async () => {
  const a = await openApp();
  planAll(a);
  a.vals().featureToggles.find(f => f.name === '3ds').onChange({ target: { checked: false } });
  assert.ok(!a.node('PAY-206') && !a.app.state.assign['PAY-206']);
  assert.ok(a.node('PAY-203'), 'payments still shows it');
  a.vals().undo();
  assert.deepStrictEqual(placed(a), ALL);
});

test('removing a teammate returns their tickets and everything after them', async () => {
  const a = await openApp();
  planAll(a);
  a.vals().rows.find(r => r.id === 'p4').onRemove();
  assert.deepStrictEqual(a.vals().rows.map(r => r.id), ['p1', 'p2', 'p3']);
  assert.ok(!a.app.state.assign['ORD-306']);
});

test('turning Multi-sprint off keeps only what finishes in the first sprint', async () => {
  const a = await openApp();
  planAll(a);
  a.vals().toggleMultiSprint();
  assert.strictEqual(a.vals().showBands, false);
  assert.ok(placed(a).length > 0 && placed(a).length < ALL.length);
  assert.ok(a.vals().rows.every(r => r.bars.every(b => b.left + b.width <= 100 + 1e-6)));
});

test('a ticket behind nested gates that share a gate is not marked as breaking its dependency', async () => {
  const data = JSON.parse(JSON.stringify(tickets));
  data.gates = [
    { id: 'G0', title: 'Base', deps: ['CHK-101'] },
    { id: 'GA', title: 'A', deps: ['G0'] },
    { id: 'GB', title: 'B', deps: ['G0'] },
    { id: 'G1', title: 'Both', deps: ['GA', 'GB'] }
  ];
  const a = await openApp({ files: { './data/tickets.json': data } });
  planAll(a);
  assert.strictEqual(a.bar('CHK-104').warn, null);
});

test('Save tickets keeps the full backlog while a feature is off', async () => {
  const a = await openApp();
  a.vals().featureToggles[0].onChange({ target: { checked: false } });
  a.vals().downloadTickets();
  const { name, json } = await a.saved();
  assert.strictEqual(name, 'tickets.json');
  assert.deepStrictEqual(json.tickets.map(t => t.id).sort(), ALL);
  assert.deepStrictEqual(json.gates, tickets.gates);
});
