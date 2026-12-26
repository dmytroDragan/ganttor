/**
 * Template values for everything around the graph and the Gantt: header, buttons, constraints panel, popups and toast.
 * `m` is the model app.js builds for one render. `app` is the component; handlers only call its actions.
 */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const H = load('SprintHorizon', './sprint-horizon.js');
  const RoleLoad = load('RoleLoad', './role-load.js');
  const FF = load('FeatureFlags', './feature-flags.js');
  const GE = load('GraphEdit', './graph-edit.js');
  const PM = load('PlanModes', './plan-modes.js');
  const C = load('Constraints', './constraints.js');

  const TONE = {
    error: { bg: 'oklch(0.97 0.028 27)', border: '1px solid oklch(0.86 0.08 27)', ink: 'oklch(0.45 0.16 27)', icon: '!' },
    warn: { bg: 'oklch(0.975 0.03 75)', border: '1px solid oklch(0.87 0.08 75)', ink: 'oklch(0.45 0.13 75)', icon: '!' },
    ok: { bg: 'oklch(0.975 0.028 155)', border: '1px solid oklch(0.86 0.07 155)', ink: 'oklch(0.42 0.12 155)', icon: '✓' },
    info: { bg: '#FFFFFF', border: '1px solid #E4DFD5', ink: '#514C43', icon: '·' }
  };
  const fillColor = (pct) => (pct > 100 ? 'oklch(0.6 0.16 27)' : 'oklch(0.66 0.11 155)');
  const checked = (e) => !!(e && e.target && e.target.checked);
  const last = (xs) => xs[xs.length - 1];
  const pressed = (on) => (on ? 'true' : 'false');

  function loads(m) {
    const { assign, people } = m.state;
    const planned = Object.keys(assign).reduce((n, id) => n + m.ticketOf(id).pts, 0);
    const demand = m.tickets.reduce((n, t) => n + t.pts, 0);
    const capacity = people.reduce((n, p) => n + m.capOf(p), 0);
    const fillPct = capacity ? Math.min(100, (planned / capacity) * 100) : 0;
    const rows = m.roleCatalog.length > 1
      ? RoleLoad.summarize(m.roleCatalog, people, m.tickets, assign, m.capOf)
      : [{ id: 'team', planned, demand, capacity, fillPct }];
    return {
      plannedLabel: `${planned} of ${demand} pts planned`,
      loads: rows.map(r => Object.assign({}, r, { fillColor: fillColor(r.fillPct) }))
    };
  }

  const rule = (o) => Object.assign({ help: null, isCheck: false, isNum: false, on: false, off: false, value: 0, step: 1, cls: o.off ? 'rule off' : 'rule' }, o);

  /** The rows of Plan settings, shown in the header menu and in the Guide. */
  function planRules(m, app) {
    const { scheduleOpts, multiSprint, autoRun, autoPlanOpts } = m.state;
    const sch = scheduleOpts || {};
    const multi = !!multiSprint;
    const gainOn = !!autoRun && autoRun.mode === 'default';
    const days = (key) => ({ isNum: true, value: sch[key] || 0, onChange: (e) => app.onScheduleDays(key, e.target.value) });
    return [
      rule({ isCheck: true, label: 'Multi sprint', on: multi, onChange: app.toggleMultiSprint, help: 'Work that does not fit moves to the next sprint.' }),
      rule({ isCheck: true, label: 'Cross sprints', on: !!sch.crossSprint, off: !multi, onChange: app.toggleCrossSprint, help: multi ? 'A ticket may run into the next sprint.' : 'A ticket may run into the next sprint. Needs Multi sprint.' }),
      rule(Object.assign({ label: 'Buffer', help: 'Spare days after every ticket. Adds time, not points.' }, days('taskBufferDays'))),
      rule(Object.assign({ label: 'Switch tax', help: 'Extra days when a person changes epic.' }, days('epicTaxDays'))),
      rule({ isNum: true, step: 0.5, off: !gainOn, label: 'Gain', help: gainOn ? 'Change epic only if it finishes this many days sooner.' : 'Change epic only if it finishes this many days sooner. Used by Auto-plan in Default mode.', value: autoPlanOpts.switchGainDays, onChange: app.onGainDays })
    ];
  }

  function mode(m) {
    const { autoRun } = m.state;
    return {
      modeName: autoRun ? PM.MODES.find(x => x.id === autoRun.mode).label : 'none yet',
      modeInk: autoRun ? '#1B1A17' : '#A29C90',
      modeTitle: autoRun
        ? 'The Auto-plan mode this board was planned with. Changing the settings beside it re-plans the board in this mode; tickets you placed by hand keep their teammate.'
        : 'No Auto-plan on this board yet. Changing buffer or switch tax only shifts the tickets already placed.'
    };
  }

  function features(m, app) {
    const toggles = FF.listFeatures(m.source.tickets).map(name => ({
      name, on: m.state.featureFlags[name] !== false, onChange: (e) => app.setFeatureFlag(name, checked(e))
    }));
    const off = toggles.filter(f => !f.on).length;
    return {
      showFeatures: toggles.length > 0, featureToggles: toggles,
      featuresLabel: off ? `Features (${off} hidden)` : 'Features'
    };
  }

  function graphChrome(m) {
    const s = m.state;
    const zoom = s.graphZoom || 1;
    return {
      graphAtMin: zoom <= H.GRAPH_ZOOM[0], graphAtMax: zoom >= last(H.GRAPH_ZOOM),
      showGraph: s.view !== 'plan', showGantt: s.view !== 'map', showSplitBar: s.view === 'split',
      graphSectionFlex: s.view === 'map' ? '1 1 auto' : `0 0 ${s.graphWidthPx || 640}px`, graphSectionBorder: 'none', graphMinW: '0',
      splitBarBg: s.resizingSplit ? '#B5AEA1' : '#EBE7DF', splitGripBg: s.resizingSplit ? '#8A857B' : '#D8D2C6',
      editPressed: pressed(s.graphEdit), editLabel: s.graphEdit ? 'Done editing tickets' : 'Edit tickets', editShort: s.graphEdit ? 'Done' : 'Edit',
      showCreateTicketBtn: !!s.graphEdit
    };
  }

  function ganttChrome(m) {
    const epic = m.state.ganttAxis === 'epic';
    const { teamEdit } = m.state;
    return {
      teamEdit, teamView: !teamEdit, teamEditPressed: pressed(teamEdit), teamEditLabel: teamEdit ? 'Done editing team' : 'Edit team',
      blockEditPressed: pressed(teamEdit && m.state.blockEdit),
      teamEditShort: teamEdit ? 'Done' : 'Edit',
      showTeam: !epic, showEpic: epic, teamPressed: pressed(!epic), epicPressed: pressed(epic),
      rowsHead: epic ? 'Epics and features' : 'People',
      daysAtMin: m.dayPx <= H.GANTT_DAY_PX[0], daysAtMax: m.dayPx >= last(H.GANTT_DAY_PX)
    };
  }

  /** The view switch and the menus: which is open, and what each button does. */
  function menus(m, app) {
    const { view: shown, menu } = m.state;
    const out = {};
    ['map', 'split', 'plan'].forEach(v => {
      out[v + 'Pressed'] = pressed(shown === v);
      out['view' + v[0].toUpperCase() + v.slice(1)] = () => app.setView(v);
    });
    [['file', 'showFile'], ['load', 'showLoad'], ['rules', 'showRules'], ['features', 'showFeatureMenu'], ['legend', 'showLegend']].forEach(([name, show]) => {
      out['menu' + name[0].toUpperCase() + name.slice(1)] = () => app.toggleMenu(name);
      out[name + 'Open'] = pressed(menu === name);
      out[show] = menu === name;
    });
    return out;
  }

  function constraintRow(m, k, app) {
    const cfg = m.state.constraints[k.id];
    const mine = m.found.filter(f => f.kind === k.id);
    const min = k.min == null ? 1 : k.min;
    return {
      label: k.label, sign: k.sign, unit: k.unit, on: cfg.on, min, help: k.help || null,
      hasLimit: k.limit != null, limit: cfg.limit, limitLabel: `${k.label}, threshold in ${k.unit}`,
      count: cfg.on ? String(mine.length) : '–', countCls: mine.length ? 'cx-n cx-hit' : 'cx-n',
      onToggle: (e) => app.setConstraint(k.id, { on: !!e.target.checked }),
      onLimit: (e) => { const v = parseFloat(e.target.value); if (v > 0 || v === k.min) app.setConstraint(k.id, { limit: v }); },
      items: mine.map(f => ({
        text: f.text,
        onEnter: () => app.setState({ hover: app.ticket(f.id) ? f.id : null }),
        onLeave: () => app.setState({ hover: null })
      }))
    };
  }

  function constraints(m, app) {
    const open = !!m.state.constraintsOpen;
    const groups = [['map', 'On the map'], ['plan', 'In the plan']];
    return {
      constraintCount: String(m.found.length),
      showConstraints: open, constraintsExpanded: pressed(open),
      constraintGroups: !open ? [] : groups.map(([id, label]) => ({
        label, rows: C.KINDS.filter(k => k.group === id).map(k => constraintRow(m, k, app))
      }))
    };
  }

  function sizeOption(pts, size) {
    return { value: String(pts), label: size && size.t ? `${pts} (${size.t})` : String(pts) };
  }

  function createTicket(m, app) {
    const draft = m.state.createDraft;
    const d = draft || { epic: '', id: '', title: '', pts: '' };
    const boxes = (field, names) => names.map(name => ({
      name, on: !!(d[field] && d[field][name]), onChange: (e) => app.toggleCreateFlag(field, name, checked(e))
    }));
    return {
      showCreateTicketModal: !!(m.state.createTicketOpen && draft),
      createEpic: d.epic, createId: d.id, createTitle: d.title, createPts: String(d.pts),
      createEpicOpts: m.epics.map(e => ({ id: e.id, label: e.id + ' — ' + e.name })),
      createPtsOpts: app.sizeKeys().map(n => sizeOption(n, m.sizes[n])),
      createRoleOpts: boxes('roles', m.roleCatalog),
      createFeatureOpts: boxes('features', GE.listFeatureNames(m.source.tickets)),
      createDepOpts: boxes('deps', m.source.tickets.map(t => t.id))
    };
  }

  function createPerson(m, app) {
    const d = m.state.createPersonDraft;
    return {
      showCreatePersonModal: !!(m.state.createPersonOpen && d),
      createPersonName: d ? d.name : '',
      createPersonRoleOpts: m.roleCatalog.map(name => ({
        name, on: !!(d && d.roles[name]), onChange: (e) => app.toggleCreatePersonRole(name, checked(e))
      }))
    };
  }

  function status(m, app) {
    const { toast, savedIn, past, future, planFile } = m.state;
    const dirty = app.isDirty();
    return {
      planFile, showPlanFile: !!planFile,
      savedNote: dirty ? '● Unsaved changes' : (savedIn ? `Saved in ${savedIn}` : 'No changes yet'),
      savedInk: dirty ? 'oklch(0.52 0.13 55)' : '#6B655A',
      noUndo: !past.length, noRedo: !future.length,
      toast: toast ? Object.assign({ msg: toast.msg, sticky: !!toast.sticky }, TONE[toast.kind] || TONE.info) : null
    };
  }

  // Component methods the template binds directly.
  const ACTIONS = [
    'undo', 'redo', 'clearAll', 'addPerson', 'autoPlan', 'toggleConstraints', 'resetConstraints', 'allConstraints', 'noConstraints', 'openFile', 'saveProject',
    'savePlan', 'downloadTickets', 'dismissToast', 'toggleGuide', 'toggleGraphEdit', 'toggleTeamEdit', 'toggleBlockEdit', 'openCreateTicket', 'closeCreateTicket',
    'stopCreateTicketBubble', 'submitCreateTicket', 'closeCreatePerson', 'submitCreatePerson', 'onCreatePersonName',
    'onCreateEpic', 'onCreateId', 'onCreateTitle', 'onCreatePts', 'onGraphBgClick', 'onSplitPointerDown',
    'zoomIn', 'zoomOut', 'graphZoomIn', 'graphZoomOut', 'showTeamAxis', 'showEpicAxis'
  ];

  function view(m, app) {
    const actions = {};
    ACTIONS.forEach(name => { actions[name] = app[name]; });
    return Object.assign(actions, loads(m), { planRules: planRules(m, app) }, mode(m), features(m, app), graphChrome(m),
      ganttChrome(m), menus(m, app), constraints(m, app), createTicket(m, app), createPerson(m, app), status(m, app));
  }

  const api = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChromeView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
