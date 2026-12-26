/**
 * Template values for the dependency graph: columns, cards, gates, arrows and constraint rings.
 * `m` is the model app.js builds for one render. `app` is the component; handlers only call its actions.
 */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const EP = load('EpicPriority', './epic-priority.js');
  const Arrow = load('GraphEdgeArrow', './graph-edge-arrow.js');

  const RED = 'oklch(0.55 0.17 27)';
  const WIDE = 70; // cards narrower than this show less
  const stepInk = (atEnd) => (atEnd ? '#BDB6A9' : '#514C43');
  const stepCursor = (atEnd) => (atEnd ? 'default' : 'pointer');
  const box = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
  const swallow = (e) => { if (e) { e.stopPropagation(); e.preventDefault(); } };

  /** What is true of a ticket right now; every style below follows from this. */
  function factsOf(m, t) {
    const s = m.state;
    const a = s.assign[t.id];
    const hovered = m.hover ? m.ticketOf(m.hover) : null;
    return {
      placed: !!a,
      ready: !a && t.deps.every(m.depMet),
      person: a ? s.people.find(p => p.id === a.personId) : null,
      lit: m.hover === t.id || !!hovered && (hovered.deps.includes(t.id) || t.deps.includes(m.hover)),
      pending: s.graphEdit && s.pendingParent === t.id,
      editing: !!s.graphEdit,
      lowDep: m.priority.problem[t.id],
      level: EP.ofTicket(t, m.epics),
      marks: m.shown('ticket', t.id).concat(m.shown('bar', t.id))
    };
  }

  function borderOf(f, hue) {
    if (f.pending) return '2px solid #2A2721';
    if (f.lowDep) return `1.5px solid ${RED}`;
    if (f.placed) return `1px dashed oklch(0.84 0.04 ${hue})`;
    return f.ready ? `1.5px solid oklch(0.72 0.12 ${hue})` : `1px solid oklch(0.88 0.06 ${hue})`;
  }

  function shadowOf(f, hue) {
    const lift = `0 10px 22px oklch(0.6 0.09 ${hue} / .22)`;
    if (f.placed) return 'none';
    if (!f.ready) return f.lit ? lift : '0 1px 2px rgba(40,34,22,.06)';
    return f.lit
      ? `0 0 0 2px oklch(0.78 0.1 ${hue} / .4), 0 0 16px oklch(0.65 0.12 ${hue} / .5), ${lift}`
      : `0 0 0 2px oklch(0.78 0.1 ${hue} / .35), 0 0 14px oklch(0.65 0.12 ${hue} / .45)`;
  }

  function mainTip(t, f, size) {
    if (f.editing) return f.pending ? `${t.id} selected · click a child` : `${t.title} · click to link · −/+ to resize`;
    if (f.placed) return `${t.title} — assigned to ${f.person ? f.person.name : ''} · click the bar to unassign`;
    const roles = (t.roles || []).length ? ' · roles ' + t.roles.join(', ') : '';
    const needs = t.deps.length ? ' · needs ' + t.deps.join(', ') : '';
    return `${t.title} · ${t.pts} pts (${size.t}, ${size.d} days)${roles}${needs}`;
  }

  function tipOf(m, t, f, size) {
    const low = f.lowDep && !m.state.constraints.priority.on
      ? ` · ${f.lowDep} is only ${m.levelOf(f.lowDep)}` : '';
    return mainTip(t, f, size) + low + f.marks.map(x => '\n△ ' + x.text).join('');
  }

  function cursorOf(f, fullscreen) {
    if (f.editing || f.placed) return 'pointer';
    return fullscreen ? 'default' : 'grab';
  }

  function priorityOf(t, f) {
    const top = f.level.id === 'highest';
    const bottom = f.level.id === 'lowest';
    const label = `${t.id}, ${f.level.label}`;
    return {
      showPriority: true, priPaths: f.level.paths, priLabel: label,
      priRaiseLabel: top ? label : `${label} — raise`, priCursor: stepCursor(top),
      priDownLabel: `Lower ${t.id}`, priDownColor: stepInk(bottom), priDownCursor: stepCursor(bottom)
    };
  }

  function stepsOf(t, sizes) {
    const keys = Object.keys(sizes).map(k => +k).filter(n => !isNaN(n)).sort((x, y) => x - y);
    const atMin = +t.pts === keys[0];
    const atMax = +t.pts === keys[keys.length - 1];
    return {
      stepDownColor: stepInk(atMin), stepUpColor: stepInk(atMax),
      stepDownCursor: stepCursor(atMin), stepUpCursor: stepCursor(atMax)
    };
  }

  function hoverHandlers(app, id) {
    return {
      onEnter: () => app.setState({ hover: id }),
      onLeave: () => app.setState(st => (st.hover === id ? { hover: null } : null))
    };
  }

  function ticketHandlers(app, t, f) {
    return Object.assign(hoverHandlers(app, t.id), {
      onDragStart: (e) => {
        if (f.placed || f.editing) { e.preventDefault(); return; }
        e.dataTransfer.effectAllowed = 'move';
        app.setState({ dragId: t.id });
      },
      onDragEnd: () => app.setState({ dragId: null, overRow: null }),
      onClick: (e) => {
        if (e) e.stopPropagation();
        if (f.editing) app.onGraphTicketClick(t.id);
        else if (f.placed) app.unassign(t.id);
      },
      onStepDown: (e) => { swallow(e); app.stepEstimate(t.id, -1); },
      onStepUp: (e) => { swallow(e); app.stepEstimate(t.id, 1); },
      onPriority: (e) => { swallow(e); app.raiseTicketPriority(t.id); },
      onPriorityDown: (e) => { swallow(e); app.lowerTicketPriority(t.id); }
    });
  }

  /** What fits on the card at this width. */
  function textOf(t, wide, size) {
    return {
      label: t.id, title: t.title, titleInk: '#3A362F', metaInk: '#8A857B', tshirt: size.t,
      meta: wide ? `${t.pts} pt${t.pts > 1 ? 's' : ''} · ${size.d}d` : `${t.pts}p`,
      ptsLabel: `${t.pts} pts`, pad: wide ? '9px 10px' : '6px 7px', keyFont: wide ? 10 : 8.5,
      showTitle: true, showChip: wide
    };
  }

  function ownerOf(m, person) {
    return {
      owner: person ? m.initials(person.name) : null,
      ownerBg: person ? m.avatar(m.state.people.indexOf(person)) : ''
    };
  }

  const liftOf = (f) => (f.lit && !f.placed && !f.editing ? 'translateY(-3px) scale(1.03)' : 'none');

  function ticketCard(m, t, f, app) {
    const r = m.graph.rects[t.id];
    const size = m.sizes[t.pts] || { t: '?', d: t.pts };
    const fullscreen = m.state.graphFullscreen;
    return Object.assign({
      id: t.id, z: f.pending ? 3 : 1,
      overflow: f.editing ? 'visible' : 'hidden', showSteppers: f.editing, showMeta: !f.editing,
      draggable: !f.placed && !fullscreen && !f.editing,
      cursor: cursorOf(f, fullscreen),
      tip: tipOf(m, t, f, size),
      bg: f.placed ? 'transparent' : `oklch(0.975 0.022 ${r.hue})`,
      border: borderOf(f, r.hue), shadow: shadowOf(f, r.hue),
      opacity: f.placed ? 0.5 : 1, transform: liftOf(f),
      ink: `oklch(0.46 0.11 ${r.hue})`, chipBg: `oklch(0.93 0.05 ${r.hue})`
    }, box(r), textOf(t, r.w >= WIDE, size), ownerOf(m, f.person), priorityOf(t, f), stepsOf(t, m.sizes), ticketHandlers(app, t, f));
  }

  function gateCard(m, g, app) {
    const { graphEdit, pendingParent } = m.state;
    const n = (g.deps || []).length;
    const pending = graphEdit && pendingParent === g.id;
    return Object.assign({
      id: g.id, label: g.title, title: '', titleInk: '#FBFAF8', metaInk: '#C8C1B4', gate: true,
      meta: n + (n === 1 ? ' ticket' : ' tickets'), ptsLabel: '', pad: '8px 12px', keyFont: 12,
      z: pending ? 3 : 2, overflow: 'hidden',
      showTitle: false, showChip: false, showPriority: false, showSteppers: false, showMeta: true,
      draggable: false, cursor: graphEdit ? 'pointer' : 'default',
      tip: g.title + ' · ' + (g.deps || []).join(', '),
      bg: '#2A2721', border: pending ? '2px solid #FBFAF8' : '1px solid #2A2721', shadow: '0 8px 18px rgba(40,34,22,.16)',
      opacity: 1, transform: 'none', ink: '#FBFAF8', chipBg: 'transparent', owner: null, ownerBg: '',
      stepDownColor: stepInk(true), stepUpColor: stepInk(true), stepDownCursor: 'default', stepUpCursor: 'default',
      onDragStart: (e) => { if (e) e.preventDefault(); },
      onDragEnd: () => {},
      onClick: (e) => {
        if (e) e.stopPropagation();
        if (graphEdit) app.onGraphTicketClick(g.id);
      },
      onStepDown: () => {},
      onStepUp: () => {}
    }, box(m.graph.rects[g.id]), hoverHandlers(app, g.id));
  }

  /**
   * The ring around a card: one segment per constraint, clockwise from the top left. Each is a quarter of the way
   * round, so four close the ring; with more than four they share it.
   */
  function constraintRing(marks, r, transform) {
    const { x, y, w: cardW, h: cardH } = box(r);
    const out = 5, rad = 13 + out, w = cardW + 2 * out, h = cardH + 2 * out;
    const around = 2 * (w + h) - 8 * rad + 2 * Math.PI * rad;
    const step = around / Math.max(4, marks.length);
    const arc = (dx, dy) => `a${rad} ${rad} 0 0 1 ${dx} ${dy}`;
    const isAlert = (k) => k.kind === 'priority';
    const ink = (alert) => (alert ? 'var(--alert)' : 'var(--warn)');
    return {
      x, y, w: cardW, h: cardH, transform, labelY: Math.round(r.y + r.h) + 1, labelW: Math.max(cardW + 12, 130),
      ring: `M${rad - out} ${-out}h${w - 2 * rad}${arc(rad, rad)}v${h - 2 * rad}${arc(-rad, rad)}h${2 * rad - w}${arc(-rad, -rad)}v${2 * rad - h}${arc(rad, -rad)}`,
      sign: ink(marks.some(isAlert)),
      marks: marks.map((k, i) => ({
        text: k.badge, ink: ink(isAlert(k)), cls: isAlert(k) ? 'cx-badge alert' : 'cx-badge',
        dash: `0 ${(i * step).toFixed(1)} ${(step - 5).toFixed(1)} ${around.toFixed(1)}`
      }))
    };
  }

  /** Where each edge meets a gate bar, so arrows into and out of a gate stay apart. */
  function gatePorts(m) {
    const { rects } = m.graph;
    const centerOf = (id) => (rects[id] ? rects[id].x + rects[id].w / 2 : null);
    const incoming = {};
    const outgoing = {};
    m.gates.filter(g => rects[g.id]).forEach(g => {
      const kids = m.tickets.concat(m.gates).filter(n => (n.deps || []).indexOf(g.id) >= 0).map(n => n.id);
      incoming[g.id] = Arrow.distributePorts(rects[g.id], g.deps || [], centerOf);
      outgoing[g.id] = Arrow.distributePorts(rects[g.id], kids, centerOf);
    });
    return (parentId, childId) => {
      if (!outgoing[parentId] && !incoming[childId]) return null;
      const at = (ports, id, end) => (ports && ports[id] != null ? ports[id] : centerOf(end));
      return { from: at(outgoing[parentId], childId, parentId), to: at(incoming[childId], parentId, childId) };
    };
  }

  function edgeStroke(m, parentId, childId, lit) {
    if (m.priority.edge[parentId + '\0' + childId]) return RED;
    return lit ? `oklch(0.58 0.12 ${m.graph.rects[childId].hue})` : '#DED8CC';
  }

  function edgeOf(m, parentId, childId, ports, app) {
    const { rects } = m.graph;
    const lit = m.hover === childId || m.hover === parentId;
    const c = Arrow.curve(rects[parentId], rects[childId], ports(parentId, childId));
    const p = c.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`);
    const editing = m.state.graphEdit;
    return {
      d: `M${p[0]} C${p[1]} ${p[2]} ${p[3]}`,
      arrow: Arrow.arrowHeadOnCubic(...c, lit ? 16 : 13).points,
      stroke: edgeStroke(m, parentId, childId, lit), sw: lit ? 2 : 1.3, dash: m.depMet(parentId) ? '5 6' : '0',
      hitEvents: editing ? 'stroke' : 'none', cursor: editing ? 'pointer' : 'default',
      onClick: (e) => app.onEdgeClick(parentId, childId, e)
    };
  }

  /** The Split / Gate / priority bubble above the selected ticket. */
  function selectionOf(m, cards, app) {
    const id = m.state.graphEdit && m.state.pendingParent;
    const sel = id ? cards.find(n => n.id === id && !n.gate) : null;
    return {
      showNodeActions: !!sel, sel: sel || {},
      showGateBtn: !!sel && !!((app.sourceTicket(sel.id) || {}).deps || []).length,
      actionsLeft: sel ? sel.x + sel.w / 2 : 0, actionsTop: sel ? sel.y - 4 : 0,
      onSplitTicket: (e) => { swallow(e); app.splitSelected(); },
      onMakeGate: (e) => { swallow(e); app.makeGate(); }
    };
  }

  function view(m, app) {
    const { rects, columns, graphW, graphH } = m.graph;
    const zoom = m.state.graphZoom || 1;
    const tickets = m.tickets.filter(t => rects[t.id]).map(t => ({ t, f: factsOf(m, t) }));
    const nodes = tickets.map(({ t, f }) => ticketCard(m, t, f, app))
      .concat(m.gates.filter(g => rects[g.id]).map(g => gateCard(m, g, app)));
    const ports = gatePorts(m);
    const edges = m.tickets.concat(m.gates).flatMap(n => (n.deps || [])
      .filter(d => rects[d] && rects[n.id]).map(d => edgeOf(m, d, n.id, ports, app)));
    return Object.assign({
      columns: columns.map(c => Object.assign({ id: c.id, name: c.name, x: c.x, w: c.w, ink: `oklch(0.46 0.11 ${c.hue})` }, app.priorityView(c.id))),
      nodes, edges, graphW, graphH,
      graphScaledW: Math.ceil(graphW * zoom), graphScaledH: Math.ceil(graphH * zoom),
      graphTransform: zoom === 1 ? 'none' : `scale(${zoom})`,
      constraintBadges: tickets.filter(({ f }) => f.marks.length).map(({ t, f }) => constraintRing(f.marks, rects[t.id], liftOf(f)))
    }, selectionOf(m, nodes, app));
  }

  const api = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GraphView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
