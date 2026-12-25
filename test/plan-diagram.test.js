const assert = require('assert');
const PM = require('../src/plan-modes.js');
const PD = require('../src/plan-diagram.js');

const axis = (key) => PD.AXES.find(a => a.key === key);
const facts = (extra) => Object.assign({
  lastFinish: 40, unfinishedEpics: 0, avgEpicFinish: 30, topFinish: 20, switches: 6, sprint1Points: 17, unplaced: 0
}, extra);
const plan = (id, metrics, start) => ({ id, metrics, res: { assign: { A: { personId: 'p', start: start || 0 } }, skipped: [] } });
const compared = (metricsByMode) => {
  const picks = {};
  PM.MODES.forEach((m, i) => { picks[m.id] = plan(m.id, metricsByMode[m.id] || facts(), i); });
  return { picks, all: [picks.default].concat(PM.MODES.slice(1).map(m => plan(m.id + ':X', picks[m.id].metrics))) };
};
const place = (plans, x, y) => PD.layout(plans, x, y, PM.MODES, PM.planKey);

{
  // Less is better for days, switches and unplaced tickets. More is better for points.
  assert.deepStrictEqual(PD.versus(axis('last'), facts({ lastFinish: 38 }), facts()), { word: 'better', text: 'better by 2 days' });
  assert.deepStrictEqual(PD.versus(axis('switches'), facts({ switches: 8 }), facts()), { word: 'worse', text: 'worse by 2' });
  assert.deepStrictEqual(PD.versus(axis('points'), facts({ sprint1Points: 19 }), facts()), { word: 'better', text: 'better by 2' });
  assert.strictEqual(PD.versus(axis('points'), facts({ sprint1Points: 10 }), facts()).word, 'worse');
  assert.strictEqual(PD.versus(axis('avg'), facts(), facts()).word, 'same');
}

{
  // A plan that leaves tickets out is not rated on finish days or switches, only on the fair measures.
  const short = facts({ unplaced: 2, unfinishedEpics: 1, lastFinish: 10, switches: 1 });
  ['last', 'avg', 'top', 'switches'].forEach(k => {
    assert.strictEqual(PD.versus(axis(k), short, facts()), null, k);
    assert.strictEqual(PD.versus(axis(k), facts(), short), null, k + ' when Default is the short one');
  });
  assert.strictEqual(PD.versus(axis('unplaced'), facts(), short).text, 'better by 2');
  assert.ok(PD.versus(axis('points'), short, facts()));
}

PD.AXES.forEach(ax => {
  // On every axis the better plan is further along (right or up).
  const lo = { metrics: facts({ lastFinish: 10, avgEpicFinish: 10, topFinish: 10, switches: 1, sprint1Points: 1, unplaced: 0 }) };
  const hi = { metrics: facts({ lastFinish: 50, avgEpicFinish: 50, topFinish: 50, switches: 9, sprint1Points: 30, unplaced: 4 }) };
  const d = PD.domain(ax, [lo, hi]);
  const f = (c) => PD.toFraction(ax, ax.get(c.metrics), d);
  assert.ok(ax.more ? f(hi) > f(lo) : f(lo) > f(hi), ax.key + ' points the better way');
  [lo, hi].forEach(c => assert.ok(f(c) > 0 && f(c) < 1, ax.key + ' stays inside the plot'));
});

{
  // A plan with no value on an axis is parked at the worse end, clear of every real value, and says why.
  const plans = compared({ default: facts({ unplaced: 2, unfinishedEpics: 1 }), sooner: facts({ avgEpicFinish: 20 }) });
  const T = place(plans, 'avg', 'switches');
  const f = (id) => PD.toFraction(axis('avg'), T.dots[id].x, T.x);
  assert.strictEqual(T.x.strip, 1);
  assert.ok(f('default') < 0.1 && f('urgent') > 0.1 && f('sooner') > f('urgent'));
  assert.deepStrictEqual(T.labels.default.notes.map(n => n.text), ['2 unplaced']);
  assert.deepStrictEqual(T.labels.sooner.notes, [{ text: 'all tickets placed', word: 'better' }]);
  assert.strictEqual(T.zone, 0, 'no better/worse zones around a plan that is not comparable');
}

{
  // No plan has a value on the axis: everything is parked and nothing becomes NaN.
  const none = facts({ unplaced: 1, unfinishedEpics: 1 });
  const T = place(compared({ default: none, urgent: none, sooner: none, switches: none }), 'avg', 'switches');
  Object.values(T.dots).forEach(d => assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y)));
}

{
  // Plans on the same point share one label: "=" for the same plan, "/" for a different one.
  const plans = compared({});
  plans.picks.urgent.res = plans.picks.default.res;
  const T = place(plans, 'avg', 'switches');
  assert.strictEqual(T.labels.default.name, 'Default = Urgent first / Finish features sooner / Fewest switches');
}

{
  // The card shows a value with its unit and the verdict, and never NaN.
  const plans = compared({ urgent: facts({ avgEpicFinish: 19.3, switches: 8, sprint1Points: 19 }) });
  const svg = PD.spider(plans, 'urgent');
  ['day 19.3 · better by 10.7 days', '8 switches · worse by 2', '19 points · better by 2', 'Default 17 points'].forEach(t => assert.ok(svg.includes(t), t));
  assert.ok(!svg.includes('NaN') && !PD.spider(plans, 'default').includes('better'));
}

console.log('plan-diagram.test.js: ok');
