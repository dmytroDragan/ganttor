const assert = require('assert');
const E = require('../src/epic-gantt.js');

const epics = [
  { id: 'CHK', name: 'Checkout' },
  { id: 'PAY', name: 'Payments' },
  { id: 'ORD', name: 'Order' }
];

{
  const board = E.layout([
    { id: 'ORD-301', epic: 'ORD', features: [], start: 8, end: 9 },
    { id: 'ORD-305', epic: 'ORD', features: ['upsell'], start: 13, end: 15 }
  ], epics);
  assert.deepStrictEqual(board.epics, [{
    id: 'ORD', name: 'Order', start: 8, end: 15, ids: ['ORD-301', 'ORD-305']
  }], 'epic span runs across the empty days');
  assert.deepStrictEqual(board.features, [{
    name: 'upsell',
    epics: ['ORD'],
    segments: [{ epic: 'ORD', start: 13, end: 15, ids: ['ORD-305'], lane: 0 }]
  }], 'untagged work does not grow a feature row');
}

{
  const board = E.layout([
    { id: 'PAY-202', epic: 'PAY', features: ['payments'], start: 2, end: 10 },
    { id: 'CHK-104', epic: 'CHK', features: ['payments'], start: 4, end: 9 },
    { id: 'PAY-203', epic: 'PAY', features: ['payments', '3ds'], start: 10, end: 15 },
    { id: 'PAY-1', epic: 'PAY', features: ['payments'], start: 0, end: 2 },
    { id: 'PAY-9', epic: 'PAY', features: ['payments'], start: 20, end: 22 }
  ], epics);
  const payments = board.features.find(function (f) { return f.name === 'payments'; });
  assert.deepStrictEqual(payments.epics, ['CHK', 'PAY'], 'feature row lists every epic, in epic order');
  const paySegs = payments.segments.filter(function (s) { return s.epic === 'PAY'; });
  assert.deepStrictEqual(paySegs.map(function (s) { return [s.start, s.end, s.ids]; }), [
    [0, 15, ['PAY-1', 'PAY-202', 'PAY-203']],
    [20, 22, ['PAY-9']]
  ], 'touching work on one epic merges; a gap stays two segments');
  const chk = payments.segments.find(function (s) { return s.epic === 'CHK'; });
  const overlapping = paySegs.find(function (s) { return s.start < chk.end && s.end > chk.start; });
  assert.notStrictEqual(chk.lane, overlapping.lane, 'two epics on the same days stack');
  const threeDs = board.features.find(function (f) { return f.name === '3ds'; });
  assert.deepStrictEqual(threeDs.segments[0].ids, ['PAY-203'], 'a second feature gets its own row');
}

{
  const board = E.layout([], epics);
  assert.deepStrictEqual(board, { epics: [], features: [] });
}

{
  const board = E.layout([
    { id: 'X', epic: 'NEW', start: 1, end: 2 }
  ], epics);
  assert.strictEqual(board.epics[0].id, 'NEW', 'an epic missing from the catalog still gets a span');
}
