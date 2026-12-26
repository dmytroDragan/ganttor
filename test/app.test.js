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
  assert.strictEqual(a.vals().tray.length, ALL.length);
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
  a.vals().toggleTeamEdit();
  a.vals().rows.find(r => r.id === 'p4').onRemove();
  assert.deepStrictEqual(a.vals().rows.map(r => r.id), ['p1', 'p2', 'p3']);
  assert.ok(!a.app.state.assign['ORD-306']);
});

test('turning Multi-sprint off keeps only what finishes in the first sprint', async () => {
  const a = await openApp();
  planAll(a);
  a.rule('Multi sprint').onChange();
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

test('Export only the tickets keeps the full backlog while a feature is off', async () => {
  const a = await openApp();
  a.vals().featureToggles[0].onChange({ target: { checked: false } });
  a.vals().downloadTickets();
  const { name, json } = await a.saved();
  assert.strictEqual(name, 'tickets.json');
  assert.deepStrictEqual(json.tickets.map(t => t.id).sort(), ALL);
  assert.deepStrictEqual(json.gates, tickets.gates);
});

test('a saved project reopens as the same board, with the settings it was planned with', async () => {
  const a = await openApp();
  a.autoPlan('default', { multi: true, buffer: 1, tax: 1 });
  assert.strictEqual(a.vals().savedNote, '● Unsaved changes');
  await a.app.saveProject();
  const { name, json } = await a.saved();
  assert.strictEqual(name, 'sprint-24-checkout-revamp.ganttor.json');
  assert.strictEqual(a.vals().savedNote, `Saved in ${name}`);

  const b = await openApp();
  await b.open({ [name]: json });
  assert.deepStrictEqual(b.app.state.assign, a.app.state.assign);
  assert.deepStrictEqual([b.app.state.scheduleOpts.taskBufferDays, b.app.state.scheduleOpts.epicTaxDays], [1, 1]);
  assert.strictEqual(b.vals().savedNote, 'No changes yet');
});

test('opening new tickets keeps the planned days, and asks before losing unsaved changes', async () => {
  const a = await openApp();
  planAll(a);
  const before = a.app.state.assign;
  window.confirm = () => false;
  await a.open({ 'tickets.json': tickets });
  assert.strictEqual(a.app.state.past.length, 1, 'refused, so the history is still there');

  window.confirm = () => true;
  await a.open({ 'tickets.json': tickets });
  assert.deepStrictEqual(a.app.state.assign, before);
  assert.strictEqual(a.app.state.past.length, 0);
  assert.match(a.toast().msg, /the plan stays/);
});

test('a file that is not ganttor data is refused and changes nothing', async () => {
  const a = await openApp();
  await a.open({ 'notes.json': { hello: 1 } });
  assert.match(a.toast().msg, /Not a ganttor file: notes\.json/);
  assert.strictEqual(a.vals().savedNote, 'No changes yet');
});

test('the Guide follows the plan: what is left, and what the plan causes', async () => {
  const a = await openApp();
  a.vals().toggleGuide();
  assert.strictEqual(a.vals().showGuide, true);
  const status = () => a.vals().guideSteps.map(g => g.status);
  assert.strictEqual(status()[3], `${ALL.length} left`);
  assert.strictEqual(status()[4], '');
  planAll(a);
  assert.strictEqual(status()[3], 'all planned');
  assert.notStrictEqual(status()[4], '');
  assert.deepStrictEqual(a.vals().tray, []);
});

test('Escape closes an open menu before it leaves the Timeline view', async () => {
  const a = await openApp();
  a.vals().viewPlan();
  a.vals().menuFile();
  a.press('Escape');
  assert.deepStrictEqual([a.vals().showFile, a.vals().showGraph], [false, false]);
  a.press('Escape');
  assert.strictEqual(a.vals().showGraph, true);
});

const person = (a, id) => a.vals().rows.find(r => r.id === id);

test('the team changes only while Edit team is on', async () => {
  const a = await openApp();
  const before = a.app.state.people;
  const tryAll = () => {
    person(a, 'p1').onName({ target: { value: 'Ann' } });
    person(a, 'p1').onCap({ target: { value: '9' } });
    person(a, 'p1').roleOpts.find(o => o.name === 'backend').onChange({ target: { checked: true } });
    person(a, 'p4').onRemove();
    a.vals().addPerson();
  };
  tryAll();
  assert.strictEqual(a.app.state.people, before);
  assert.strictEqual(a.vals().showCreatePersonModal, false);
  assert.deepStrictEqual(person(a, 'p1').dayToggles, []);

  a.vals().toggleTeamEdit();
  tryAll();
  assert.deepStrictEqual([person(a, 'p1').name, person(a, 'p1').cap, person(a, 'p1').rolesLabel], ['Ann', 9, 'frontend, backend']);
  assert.ok(!person(a, 'p4'));
  assert.strictEqual(a.vals().showCreatePersonModal, true);
});

test('taking away a role returns the tickets that need it, and undo restores both', async () => {
  const a = await openApp();
  a.drag('PAY-201', 'p2');
  a.vals().toggleTeamEdit();
  // With another role left, Liam is not someone who can take anything.
  person(a, 'p2').roleOpts.find(o => o.name === 'qa').onChange({ target: { checked: true } });
  person(a, 'p2').roleOpts.find(o => o.name === 'backend').onChange({ target: { checked: false } });
  assert.deepStrictEqual(placed(a), []);
  assert.match(a.toast().msg, /PAY-201 left the board/);
  a.vals().undo();
  assert.deepStrictEqual(placed(a), ['PAY-201']);
  assert.strictEqual(person(a, 'p2').rolesLabel, 'backend, qa');
});

test('blocking the day a ticket starts moves it, and the blocked day is saved', async () => {
  const a = await openApp();
  a.drag('CHK-101', 'p1');
  a.vals().toggleTeamEdit();
  assert.deepStrictEqual(person(a, 'p1').dayToggles, [], 'days are not clickable until Block days is on');
  a.vals().toggleBlockEdit();
  person(a, 'p1').dayToggles[0].onClick();
  assert.strictEqual(startDays(a)['CHK-101'], 2);
  assert.match(a.toast().msg, /CHK-101 moved/);
  assert.strictEqual(person(a, 'p1').dayToggles[0].pressed, 'true');
  await a.app.saveProject();
  const day = a.app.model().isos[0];
  assert.ok((await a.saved()).json.team.team[0].blocks.some(b => b.start === day && b.end === day));
});

test('By epic and the next Guide step leave Edit team', async () => {
  const a = await openApp();
  a.vals().toggleTeamEdit();
  a.vals().showEpicAxis();
  assert.strictEqual(a.vals().teamEdit, false);
  a.vals().toggleTeamEdit();
  assert.strictEqual(a.vals().showTeam, true);
  a.vals().toggleBlockEdit();
  a.vals().toggleTeamEdit();
  a.vals().toggleTeamEdit();
  assert.strictEqual(a.vals().blockEditPressed, 'false', 'Block days starts off again');
  a.app.openStep(3);
  assert.strictEqual(a.vals().teamEdit, false);
});

test('Constraints All, None, and Defaults toggle every check', async () => {
  const a = await openApp();
  a.vals().noConstraints();
  assert.ok(Object.values(a.app.state.constraints).every(c => !c.on));
  assert.strictEqual(a.vals().constraintCount, '0');
  a.vals().allConstraints();
  assert.ok(Object.values(a.app.state.constraints).every(c => c.on));
  a.vals().resetConstraints();
  assert.deepStrictEqual(a.app.state.constraints, globalThis.Constraints.normalize());
});
