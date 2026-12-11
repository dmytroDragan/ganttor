const assert = require('assert');
const P = require('../src/epic-priority.js');

assert.strictEqual(P.resolve(undefined).id, 'medium', 'missing is medium');
assert.strictEqual(P.resolve('').id, 'medium', 'blank is medium');
assert.strictEqual(P.resolve('nope').id, 'medium', 'unknown is medium');
assert.strictEqual(P.resolve('HIGH').id, 'high', 'case');

assert.strictEqual(P.next('highest'), 'high');
assert.strictEqual(P.next('high'), 'medium');
assert.strictEqual(P.next('medium'), 'low');
assert.strictEqual(P.next('low'), 'lowest');
assert.strictEqual(P.next('lowest'), 'highest');
assert.strictEqual(P.next(undefined), 'low', 'missing cycles from medium');

assert.strictEqual(P.view('highest').paths.length, 2, 'highest is a double chevron');
assert.strictEqual(P.view('high').paths.length, 1);
assert.ok(P.view('medium').paths[0].d.indexOf('H') >= 0, 'medium is the equals mark');
assert.notStrictEqual(P.view('highest').paths[0].color, P.view('low').paths[0].color);
assert.strictEqual(P.view('lowest').label, 'Lowest');
assert.strictEqual(P.bump('medium'), 'high');
assert.strictEqual(P.bump('highest'), 'highest');
assert.strictEqual(P.drop('high'), 'medium');
assert.strictEqual(P.drop('lowest'), 'lowest');
assert.strictEqual(P.urgency('highest') > P.urgency('low'), true);

const epics = [
  { id: 'CHK', priority: 'highest' },
  { id: 'PAY', priority: 'high' },
  { id: 'ORD', priority: 'medium' }
];
const backlog = [
  { id: 'CHK-104', epic: 'CHK', deps: ['G1'] },
  { id: 'PAY-201', epic: 'PAY', deps: [] },
  { id: 'PAY-202', epic: 'PAY', deps: ['PAY-201'] },
  { id: 'PAY-204', epic: 'PAY', deps: ['PAY-202'] },
  { id: 'ORD-301', epic: 'ORD', deps: [] },
  { id: 'ORD-303', epic: 'ORD', deps: ['ORD-301', 'PAY-204'] }
];
const gates = [{ id: 'G1', deps: ['PAY-201'] }];

const audit = P.audit(backlog, gates, epics);
assert.strictEqual(audit.problem['CHK-104'], 'PAY-201', 'highest ticket flags its lower prerequisite');
assert.strictEqual(audit.edge['PAY-201\0G1'], true);
assert.strictEqual(audit.edge['G1\0CHK-104'], true);
assert.strictEqual(audit.problem['ORD-303'], undefined, 'medium may wait on high');

const raised = P.raiseTickets(backlog, gates, epics, ['ORD-303']);
assert.strictEqual(raised.tickets.find(t => t.id === 'ORD-303').priority, 'high');
assert.strictEqual(raised.tickets.find(t => t.id === 'ORD-301').priority, 'high', 'a prerequisite rises with the ticket');
assert.strictEqual(raised.tickets.find(t => t.id === 'PAY-204').priority, undefined, 'an equal-or-higher prerequisite stays');
assert.strictEqual(raised.tickets.find(t => t.id === 'PAY-201').priority, undefined, 'an unrelated gap is left alone');

const top = P.raiseTickets(raised.tickets, gates, epics, ['ORD-303']);
assert.strictEqual(top.tickets.find(t => t.id === 'ORD-303').priority, 'highest');
assert.strictEqual(top.tickets.find(t => t.id === 'PAY-204').priority, 'highest');
assert.strictEqual(top.tickets.find(t => t.id === 'PAY-201').priority, 'highest', 'the lift walks through the chain');
assert.strictEqual(top.also.indexOf('PAY-201') >= 0, true);

const epicUp = P.raiseEpic(backlog, gates, epics, 'PAY');
assert.strictEqual(epicUp.epics.find(e => e.id === 'PAY').priority, 'highest');
assert.strictEqual(epicUp.tickets.find(t => t.id === 'CHK-104').priority, undefined, 'raising an epic does not raise tickets that wait on it');
assert.strictEqual(P.audit(epicUp.tickets, gates, epicUp.epics).problem['CHK-104'], undefined, 'Payments at highest clears the gate error');

const chain = backlog.concat([{ id: 'CHK-105', epic: 'CHK', deps: ['CHK-104'] }]);
const dropped = P.lowerTickets(chain, gates, epics, ['PAY-201']);
assert.strictEqual(dropped.tickets.find(t => t.id === 'PAY-201').priority, 'medium');
assert.strictEqual(dropped.tickets.find(t => t.id === 'PAY-202').priority, 'medium', 'a ticket that waits on it drops');
assert.strictEqual(dropped.tickets.find(t => t.id === 'PAY-204').priority, 'medium');
assert.strictEqual(dropped.tickets.find(t => t.id === 'CHK-104').priority, 'medium', 'the gate does not hide the drop');
assert.strictEqual(dropped.tickets.find(t => t.id === 'CHK-105').priority, 'medium', 'the drop continues downstream');
assert.strictEqual(dropped.tickets.find(t => t.id === 'ORD-303').priority, undefined, 'an equal downstream stays');

const epicDown = P.lowerEpic(chain, gates, epics, 'PAY');
assert.strictEqual(epicDown.epics.find(e => e.id === 'PAY').priority, 'medium');
assert.strictEqual(epicDown.tickets.find(t => t.id === 'CHK-105').priority, 'medium');
assert.strictEqual(P.lowerEpic(chain, gates, [{ id: 'PAY', priority: 'lowest' }], 'PAY').changed, false);

const through = [
  { id: 'A', epic: 'PAY', deps: [] },
  { id: 'B', epic: 'ORD', deps: ['G1'] },
  { id: 'C', epic: 'CHK', deps: ['G2'] }
];
const twoGates = [{ id: 'G1', deps: ['A'] }, { id: 'G2', deps: ['B'] }];
const mid = P.lowerTickets(through, twoGates, epics, ['A']);
assert.strictEqual(mid.tickets.find(t => t.id === 'B').priority, undefined, 'a ticket already at the new rank stays');
assert.strictEqual(mid.tickets.find(t => t.id === 'C').priority, 'medium', 'the lower rank keeps going through the next gate');

const tighter = [
  { id: 'A', epic: 'PAY', deps: [] },
  { id: 'B', epic: 'ORD', priority: 'low', deps: ['G1'] },
  { id: 'C', epic: 'CHK', deps: ['G2'] }
];
const held = P.lowerTickets(tighter, twoGates, epics, ['A']);
assert.strictEqual(held.tickets.find(t => t.id === 'C').priority, 'low', 'a lower ticket on the far side of a gate tightens the cap');
