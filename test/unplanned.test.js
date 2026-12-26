const assert = require('assert');
const { list } = require('../src/unplanned.js');

const tickets = [
  { id: 'A', deps: [] },
  { id: 'B', deps: ['A'] },
  { id: 'C', deps: ['G'] },
  { id: 'D', deps: [] }
];
const gates = [{ id: 'G', deps: ['A', 'H'] }, { id: 'H', deps: ['D', 'G'] }];
const brief = (assign) => list(tickets, gates, assign).map(r => [r.ticket.id, r.waitsFor]);

assert.deepStrictEqual(brief({}), [['A', []], ['D', []], ['B', ['A']], ['C', ['A', 'D']]], 'ready first; a gate counts as the tickets behind it, even in a loop');
assert.deepStrictEqual(brief({ A: {} }), [['B', []], ['D', []], ['C', ['D']]], 'a planned ticket leaves the list and frees the next');
assert.deepStrictEqual(brief({ A: {}, B: {}, C: {}, D: {} }), []);
