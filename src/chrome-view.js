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
  const zoomInk = (atEnd) => (atEnd ? '#BDB6A9' : '#514C43');

  /** An on/off button: dark when on. Keys are prefixed, e.g. multiBg. */
  function toggle(prefix, on) {
    return {
      [prefix + 'Border']: on ? '#2A2721' : '#E4DFD5',
      [prefix + 'Bg']: on ? '#2A2721' : '#FFF',
      [prefix + 'Hover']: on ? '#413C33' : '#F7F4EE',
      [prefix + 'Ink']: on ? '#FBFAF8' : '#514C43'
    };
  }

  function knob(prefix, on) {
    return Object.assign(toggle(prefix, on), {
      [prefix + 'KnobTrack']: on ? '#FBFAF8' : '#E4DFD5',
      [prefix + 'Knob']: on ? '#2A2721' : '#FFFFFF',
      [prefix + 'KnobLeft']: on ? '11px' : '1px'
    });
  }

  function loads(m) {
    const { assign, people } = m.state;
    const plannedPts = Object.keys(assign).reduce((n, id) => n + m.ticketOf(id).pts, 0);
    const teamCap = people.reduce((n, p) => n + m.capOf(p), 0);
    const fillPct = teamCap ? Math.min(100, (plannedPts / teamCap) * 100) : 0;
    const perRole = m.roleCatalog.length > 1;
    return {
      plannedPts, usedPts: plannedPts, teamCap, totalPts: m.tickets.reduce((n, t) => n + t.pts, 0),
      fillPct, fillColor: fillColor(fillPct),
      showTeamLoad: !perRole, showRoleLoads: perRole,
      roleLoads: !perRole ? [] : RoleLoad.summarize(m.roleCatalog, people, m.tickets, assign, m.capOf)
        .map(r => Object.assign({}, r, { fillColor: fillColor(r.fillPct) })),
      unassignedCount: m.tickets.length - Object.keys(assign).length
    };
  }

  function mode(m, app) {
    const { autoRun, autoPlanOpts } = m.state;
    return {
      modeName: autoRun ? PM.MODES.find(x => x.id === autoRun.mode).label : 'none yet',
      modeInk: autoRun ? '#1B1A17' : '#A29C90',
      modeTitle: autoRun
        ? 'The Auto-plan mode this board was planned with. Changing the settings beside it re-plans the board in this mode; tickets you placed by hand keep their teammate.'
        : 'No Auto-plan on this board yet. Changing buffer or switch tax only shifts the tickets already placed.',
      showGain: !!autoRun && autoRun.mode === 'default',
      gainDays: autoPlanOpts.switchGainDays, onGainDays: app.onGainDays
    };
  }

  function schedule(m, app) {
    const { scheduleOpts, multiSprint } = m.state;
    const sch = scheduleOpts || {};
    return Object.assign({
      bufferDays: sch.taskBufferDays || 0, taxDays: sch.epicTaxDays || 0,
      onBufferDays: (e) => app.onScheduleDays('taskBufferDays', e.target.value),
      onTaxDays: (e) => app.onScheduleDays('epicTaxDays', e.target.value),
      multiTitle: multiSprint ? 'Turn off multi-sprint' : 'Plan across up to 7 sprints',
      crossLabel: sch.crossSprint ? 'on' : 'off'
    }, knob('multi', !!multiSprint), toggle('cross', !!sch.crossSprint));
  }

  function graphChrome(m, app) {
    const s = m.state;
    const zoom = s.graphZoom || 1;
    const full = !!s.graphFullscreen;
    const features = FF.listFeatures(m.source.tickets);
    return Object.assign({
      showFeatures: features.length > 0,
      featureToggles: features.map(name => ({
        name, on: s.featureFlags[name] !== false, onChange: (e) => app.setFeatureFlag(name, checked(e))
      })),
      graphZoomOutColor: zoomInk(zoom <= H.GRAPH_ZOOM[0]), graphZoomInColor: zoomInk(zoom >= last(H.GRAPH_ZOOM)),
      graphFullscreen: full, showGantt: !full, showSplitBar: !full,
      graphFsTitle: full ? 'Exit fullscreen' : 'Expand graph', graphFsIcon: full ? '✕' : '⛶',
      graphSectionFlex: full ? '1 1 auto' : `0 0 ${s.graphWidthPx || 640}px`, graphSectionBorder: 'none', graphMinW: '0',
      splitBarBg: s.resizingSplit ? '#B5AEA1' : '#EBE7DF', splitGripBg: s.resizingSplit ? '#8A857B' : '#D8D2C6',
      editTitle: s.graphEdit ? 'Exit edit mode' : 'Edit estimates and dependencies',
      showCreateTicketBtn: !!s.graphEdit
    }, knob('edit', !!s.graphEdit));
  }

  function ganttChrome(m) {
    const epic = m.state.ganttAxis === 'epic';
    const axis = (prefix, on) => ({
      [prefix + 'Pressed']: on ? 'true' : 'false',
      [prefix + 'AxisBg']: on ? '#FFF' : 'transparent',
      [prefix + 'AxisInk']: on ? '#1B1A17' : '#6B655A'
    });
    return Object.assign({
      showTeam: !epic, showEpic: epic, showZoom: !!m.state.multiSprint,
      zoomOutColor: zoomInk(m.dayPx <= H.GANTT_DAY_PX[0]), zoomInColor: zoomInk(m.dayPx >= last(H.GANTT_DAY_PX))
    }, axis('team', !epic), axis('epic', epic));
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
      constraintCount: String(m.found.length), constraintCountCls: m.found.length ? 'cx-hit' : '',
      showConstraints: open, constraintsExpanded: open ? 'true' : 'false', constraintsBorder: open ? '#2A2721' : '#E4DFD5',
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

  function status(m) {
    const { toast, savedAt, past, future, planFile } = m.state;
    return {
      planFile, showPlanFile: !!planFile,
      savedNote: savedAt ? 'Saved ' + savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null,
      undoColor: past.length ? '#1B1A17' : '#BDB6A9', redoColor: future.length ? '#1B1A17' : '#BDB6A9',
      toast: toast ? Object.assign({ msg: toast.msg, sticky: !!toast.sticky }, TONE[toast.kind] || TONE.info) : null
    };
  }

  // Component methods the template binds directly.
  const ACTIONS = [
    'undo', 'redo', 'clearAll', 'addPerson', 'autoPlan', 'toggleConstraints', 'resetConstraints', 'savePlan', 'loadPlan',
    'downloadTickets', 'dismissToast', 'toggleGraphFullscreen', 'toggleGraphEdit', 'openCreateTicket', 'closeCreateTicket',
    'stopCreateTicketBubble', 'submitCreateTicket', 'closeCreatePerson', 'submitCreatePerson', 'onCreatePersonName',
    'onCreateEpic', 'onCreateId', 'onCreateTitle', 'onCreatePts', 'onGraphBgClick', 'onSplitPointerDown',
    'toggleMultiSprint', 'toggleCrossSprint', 'zoomIn', 'zoomOut', 'graphZoomIn', 'graphZoomOut', 'showTeamAxis', 'showEpicAxis'
  ];

  function view(m, app) {
    const actions = {};
    ACTIONS.forEach(name => { actions[name] = app[name]; });
    return Object.assign(actions, loads(m), mode(m, app), schedule(m, app), graphChrome(m, app), ganttChrome(m),
      constraints(m, app), createTicket(m, app), createPerson(m, app), status(m));
  }

  const api = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChromeView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
