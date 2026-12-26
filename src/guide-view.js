/**
 * Template values for the Guide panel and the "Not planned yet" tray.
 * `m` is the model app.js builds for one render. `app` is the component; handlers only call its actions.
 */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const U = load('Unplanned', './unplanned.js');

  const toLookAt = (list) => (list.length ? `${list.length} to look at` : 'clear');

  function trayRow(m, app, { ticket: t, waitsFor }) {
    const hue = m.hueOf(t.epic);
    const ready = !waitsFor.length;
    return {
      id: t.id, title: t.title, pts: `${t.pts} pts`, aria: `Drag ${t.id}`,
      note: ready ? 'ready, drag to a person' : `after ${waitsFor.join(', ')}`,
      tip: (t.roles || []).length ? `Needs ${t.roles.join(' or ')}` : 'Anyone can take it',
      ink: `oklch(0.46 0.11 ${hue})`,
      bg: ready ? `oklch(0.975 0.022 ${hue})` : '#FFF',
      border: ready ? `1.5px solid oklch(0.72 0.12 ${hue})` : `1px solid oklch(0.88 0.04 ${hue})`,
      onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; app.setState({ dragId: t.id }); },
      onDragEnd: () => app.setState({ dragId: null, overRow: null })
    };
  }

  /** What the two checking steps list. What the plan causes is checked after planning; the rest can be fixed on the map before it. */
  function checks(m, anyPlanned) {
    const fromPlan = (f) => f.late || m.showOf[f.kind] !== 'ticket';
    const map = m.found.filter(f => !fromPlan(f));
    const plan = m.found.filter(fromPlan);
    const planIntro = plan.length ? 'These can delay the plan. Point at one to find it.' : 'Nothing to look at.';
    return {
      found: { checkMap: map, checkPlan: plan },
      intro: {
        checkMap: map.length ? 'Look at these before you plan. Point at one to find it.' : 'Nothing to look at. Ready to plan.',
        checkPlan: anyPlanned ? planIntro : 'Plan some work first.'
      },
      status: { checkMap: toLookAt(map), checkPlan: anyPlanned ? toLookAt(plan) : '' }
    };
  }

  function steps(m, app, left) {
    const s = m.state;
    const check = checks(m, left < m.tickets.length);
    const status = Object.assign({
      backlog: `${m.tickets.length} tickets`, team: `${s.people.length} people`,
      plan: left ? `${left} left` : 'all planned', save: app.isDirty() ? 'unsaved' : ''
    }, check.status);
    return app.GUIDE.map((g, i) => {
      const open = s.guideStep === i + 1;
      return {
        n: i + 1, label: g.label, status: status[g.id], expanded: open ? 'true' : 'false',
        onOpen: () => app.openStep(i + 1),
        backlog: false, team: false, checkMap: false, plan: false, save: false,
        [g.id]: open,
        check: !!check.found[g.id] && open,
        intro: check.intro[g.id],
        items: (check.found[g.id] || []).map(f => ({
          text: f.text, cls: f.kind === 'priority' ? 'find alert' : 'find',
          onEnter: () => app.setState({ hover: app.ticket(f.id) ? f.id : null }),
          onLeave: () => app.setState({ hover: null })
        }))
      };
    });
  }

  function view(m, app) {
    const s = m.state;
    const tray = U.list(m.tickets, m.gates, s.assign).map(row => trayRow(m, app, row));
    const planning = !s.guide || app.GUIDE[s.guideStep - 1].id === 'plan';
    return {
      tray, guideSteps: steps(m, app, tray.length),
      showTray: s.view === 'plan' && tray.length > 0 && planning,
      showGuide: s.guide, noGuide: !s.guide, guidePressed: s.guide ? 'true' : 'false'
    };
  }

  const api = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GuideView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
