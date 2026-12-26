/**
 * Template values for the Gantt: day columns, sprint bands, gate lines, teammate rows and epic rows.
 * `m` is the model app.js builds for one render. `app` is the component; handlers only call its actions.
 */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const H = load('SprintHorizon', './sprint-horizon.js');
  const EpicGantt = load('EpicGantt', './epic-gantt.js');
  const orderEpicColumns = load('GraphEpicOrder', './graph-epic-order.js').orderEpicColumns;

  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const RED_INK = 'oklch(0.5 0.16 27)';
  const BAR_TOP = 11, LANE_H = 46, ROW_H = 62;
  const FLOW = 'height:100%;display:flex;align-items:center;gap:6px;padding:0 9px;box-sizing:border-box';

  const shortStamp = (d) => (d ? `${d.getDate()} ${MON[d.getMonth()]}` : '');
  const stamp = (d) => (d ? `${DOW[d.getDay()]} ${shortStamp(d)}` : '');
  const barColors = (hue) => ({ border: `1px solid oklch(0.84 0.08 ${hue})`, ink: `oklch(0.4 0.11 ${hue})` });

  function dayLine(d, i, sprint) {
    if (i > 0 && i % sprint === 0) return '#D8D2C6';
    return i > 0 && d.getDay() === 1 ? '#E4DFD5' : '#F4F0E9';
  }

  function bandsOf(m) {
    const width = m.sprint * m.dayPx;
    return Array.from({ length: m.sprints }, (_, i) => ({
      label: `Sprint ${i + 1} · ${shortStamp(m.dates[i * m.sprint])}–${shortStamp(m.dates[(i + 1) * m.sprint - 1])}`,
      flex: `1 0 ${width}px`, minW: `${width}px`, bg: i % 2 ? '#F4F0E9' : '#FAF7F1'
    }));
  }

  /** One dashed line per gate whose tickets are all scheduled. Gates that finish together stack. */
  function gateMarksOf(m) {
    const met = m.gates.map(g => ({ g, end: m.depFinish(g.id) })).filter(x => x.end != null);
    const stack = H.sameEndStack(met.map(x => x.end));
    return met.map(({ g, end }, i) => {
      const left = end / m.totalDays < 0.5;
      return {
        title: g.title, frac: (end / m.totalDays).toFixed(4), tip: `${g.title} opens after its tickets finish`,
        chipSide: left ? 'left:8px' : 'right:10px', chipTop: 4 + stack[i] * 22, diamondLeft: stack[i] * (left ? 18 : -18)
      };
    });
  }

  /** A bar's parts as percentages: switch tax and buffer are hatched, the work between them is solid. */
  function segments(a, blocked, hue) {
    const { taxEnd, workEnd, end } = H.partEnds(a.start, a, blocked);
    const span = end - a.start;
    const share = (days) => (span > 1e-9 ? (days / span) * 100 : 0);
    const taxPct = share(taxEnd - a.start);
    const bufPct = share(end - workEnd);
    const showHatch = taxPct > 1e-6 || bufPct > 1e-6;
    return {
      end, showHatch, taxPct, bufPct,
      workLeft: taxPct, workPct: Math.max(0, 100 - taxPct - bufPct),
      hatch: `repeating-linear-gradient(-45deg, oklch(0.965 0.03 ${hue}) 0 4px, oklch(0.99 0.012 ${hue}) 4px 8px)`,
      solid: `oklch(0.93 0.055 ${hue})`,
      labelStyle: showHatch
        ? `position:absolute;z-index:1;left:${taxPct}%;right:${bufPct}%;top:0;bottom:0;display:flex;align-items:center;gap:6px;padding:0 9px;box-sizing:border-box;overflow:hidden`
        : 'position:relative;z-index:1;' + FLOW
    };
  }

  function barTip(m, t, a, end, late) {
    const si = H.sprintIndex(a.start, m.sprint);
    const notes = [`${a.days}d work`];
    if (a.taxDays) notes.push(`${a.taxDays}d switch tax`);
    if (a.bufferDays) notes.push(`${a.bufferDays}d buffer`);
    const where = `${H.dayLabel(a.start, m.sprint)}–${H.dayNumber(end - si * m.sprint)}`;
    const spans = end - a.start > H.occupiedDays(a) + 1e-9 ? ' · spans block' : '';
    return `${t.id} · ${t.title} — ${t.pts} pts, ${notes.join(', ')}, ${where}${spans}. Click to unassign.${late ? ' ⚠ ' + late : ''}`;
  }

  function barOf(m, id, blocked, app) {
    const a = m.state.assign[id];
    const t = m.ticketOf(id);
    const hue = m.hueOf(t.epic);
    const seg = segments(a, blocked, hue);
    const width = ((seg.end - a.start) / m.totalDays) * 100;
    const lit = m.hover === id;
    const late = m.late(id);
    return Object.assign({
      id, title: t.title, left: (a.start / m.totalDays) * 100, width,
      showLabel: width > 6.5, showTitle: true, bg: seg.solid,
      showHatch: seg.showHatch, taxPct: seg.taxPct, bufPct: seg.bufPct, hatch: seg.hatch, labelStyle: seg.labelStyle,
      shadow: lit ? `0 8px 18px oklch(0.6 0.09 ${hue} / .3)` : '0 1px 2px rgba(40,34,22,.07)',
      transform: lit ? 'translateY(-2px)' : 'none',
      warn: late, tip: barTip(m, t, a, seg.end, late),
      onClick: () => app.unassign(id),
      onEnter: () => app.setState({ hover: id }),
      onLeave: () => app.setState(st => (st.hover === id ? { hover: null } : null))
    }, barColors(hue));
  }

  /** While a ticket is dragged over a row: where it would land, or why it cannot. */
  function dropHint(m, p, blockedDays, app) {
    const s = m.state;
    const t = s.dragId && s.overRow === p.id ? m.ticketOf(s.dragId) : null;
    if (!t || s.assign[t.id]) return { preview: null, blocked: null };
    const r = app.plan(t, p.id);
    if (r.error) return { preview: null, blocked: r.hint + ' · ' + t.id };
    const hue = m.hueOf(t.epic);
    const seg = segments(r, blockedDays, hue);
    return {
      blocked: null,
      preview: {
        left: (r.start / m.totalDays) * 100, width: ((seg.end - r.start) / m.totalDays) * 100,
        bg: seg.showHatch ? 'transparent' : `oklch(0.97 0.03 ${hue} / .85)`,
        border: `1.5px dashed oklch(0.7 0.1 ${hue})`, ink: `oklch(0.45 0.11 ${hue})`,
        label: H.dayLabel(r.start, m.sprint).replace(/^sprint (\d+) day /, 's$1 d'),
        showHatch: seg.showHatch, taxPct: seg.taxPct, bufPct: seg.bufPct,
        workLeft: seg.workLeft, workPct: seg.workPct, hatch: seg.hatch, solid: seg.solid
      }
    };
  }

  function loadOf(m, p) {
    const used = m.usedBy(p.id);
    const den = m.capOf(p);
    const over = used > den;
    const empty = used > 0 ? 100 : 0;
    const pct = den > 0 ? Math.min(100, (used / den) * 100) : empty;
    const calm = pct > 85 ? 'oklch(0.72 0.14 75)' : 'oklch(0.66 0.11 155)';
    return { used, den, pct, capColor: over ? 'oklch(0.6 0.16 27)' : calm, capInk: over ? RED_INK : '#514C43' };
  }

  function rowBg(over, blocked) {
    if (!over) return '#FFFFFF';
    return blocked ? 'oklch(0.985 0.012 27)' : 'oklch(0.985 0.012 155)';
  }

  function rowHandlers(m, p, app) {
    return {
      onName: (e) => app.editPerson(p.id, { name: e.target.value }),
      onCap: (e) => app.editPerson(p.id, { cap: Math.max(0, parseInt(e.target.value, 10) || 0) }),
      onRemove: () => app.removePerson(p.id),
      roleOpts: m.roleCatalog.map(name => ({
        name, on: (p.roles || []).includes(name), onChange: (e) => app.togglePersonRole(p, name, !!e.target.checked)
      })),
      onDragOver: (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (m.state.overRow !== p.id) app.setState({ overRow: p.id });
      },
      onDragLeave: (e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        app.setState(st => (st.overRow === p.id ? { overRow: null } : null));
      },
      onDrop: (e) => { e.preventDefault(); app.drop(p.id); }
    };
  }

  /** While Block days is on: one button per working day that blocks or frees it. */
  function dayToggles(m, p, blockedDays, app) {
    if (!m.state.teamEdit || !m.state.blockEdit) return [];
    return m.isos.map((iso, i) => {
      const on = blockedDays.has(i);
      return {
        left: (i / m.totalDays) * 100, width: 100 / m.totalDays, pressed: on ? 'true' : 'false',
        label: `${on ? 'Free' : 'Block'} ${stamp(m.dates[i])} for ${p.name}`,
        onClick: () => app.changePerson(p.id, { blocks: H.toggleBlockDay(p.blocks, iso) })
      };
    });
  }

  function personRow(m, p, i, app) {
    const s = m.state;
    const share = (days) => (days / m.totalDays) * 100;
    const blockedDays = H.blockDaySet(p.blocks, m.isos);
    const mine = Object.keys(s.assign).filter(id => s.assign[id].personId === p.id);
    const hint = dropHint(m, p, blockedDays, app);
    return Object.assign({
      id: p.id, name: p.name, cap: p.cap, rolesLabel: (p.roles || []).join(', ') || null,
      initials: m.initials(p.name), avatarBg: m.avatar(i),
      rowBg: rowBg(s.overRow === p.id, hint.blocked), anim: s.shake === p.id ? 'shakeRow .5s ease both' : 'none',
      bars: mine.map(id => barOf(m, id, blockedDays, app)),
      blockWashes: [...blockedDays].map(d => ({ left: share(d), width: share(1) })),
      dayToggles: dayToggles(m, p, blockedDays, app),
      gaps: m.found.filter(f => f.kind === 'finishGap' && s.assign[f.id].personId === p.id)
        .map(f => ({ badge: f.badge, text: f.text, left: share(f.from), width: share(f.days) })),
      marks: m.shown('person', p.id).map(f => ({ label: '△ ' + f.badge, text: f.text }))
    }, hint, loadOf(m, p), rowHandlers(m, p, app));
  }

  function epicRowsOf(m, app) {
    const { assign, people } = m.state;
    const columns = orderEpicColumns(m.epics, m.tickets, m.gates);
    const placed = m.tickets.filter(t => assign[t.id]).map(t => {
      const { end } = H.dependencyEnd(t.id, { assign, people, gates: [], dates: m.isos });
      return { id: t.id, epic: t.epic, features: t.features || [], start: assign[t.id].start, end };
    });
    const board = EpicGantt.layout(placed, columns);
    const plain = { isHead: false, isBar: true, showSwatch: false, showPriority: false };
    const head = (label) => Object.assign({}, plain, { isHead: true, isBar: false, label, bars: [], name: '', sub: '', trackH: 0 });
    const span = (seg, hue, tip, label, lane) => {
      const width = ((seg.end - seg.start) / m.totalDays) * 100;
      return Object.assign({
        left: (seg.start / m.totalDays) * 100, width, top: BAR_TOP + lane * LANE_H,
        bg: `oklch(0.93 0.055 ${hue})`, label, showLabel: !!label && width > 6.5, tip
      }, barColors(hue));
    };
    const epics = board.epics.map(row => Object.assign({}, plain, {
      showSwatch: true, showPriority: true, name: row.name,
      sub: row.id + ' · ' + row.ids.length + (row.ids.length === 1 ? ' ticket' : ' tickets'),
      swatch: `oklch(0.55 0.12 ${m.hueOf(row.id)})`, trackH: ROW_H,
      bars: [span(row, m.hueOf(row.id), row.name + ' · ' + row.ids.join(', '), '', 0)]
    }, app.priorityView(row.id)));
    const features = board.features.map(row => Object.assign({}, plain, {
      name: row.name, sub: row.epics.join(' · '),
      trackH: 2 * BAR_TOP + LANE_H * row.segments.reduce((n, seg) => Math.max(n, seg.lane + 1), 1),
      bars: row.segments.map(seg => span(seg, m.hueOf(seg.epic), `${row.name} · ${seg.epic} · ${seg.ids.join(', ')}`,
        row.epics.length > 1 ? seg.epic : '', seg.lane))
    }));
    return [head('Epics'), ...epics, head('Features'), ...features];
  }

  function view(m, app) {
    const range = `${stamp(m.dates[0])} – ${stamp(m.dates[m.dates.length - 1])}`;
    return {
      days: m.dates.map((d, i) => ({ dow: DOW[d.getDay()], date: d.getDate(), line: dayLine(d, i, m.sprint) })),
      sprintSub: `${range}${m.sprints > 1 ? ` · ${m.sprints} sprints` : ''} · ${m.totalDays} working days · ${m.state.source}`,
      bands: bandsOf(m), showBands: m.sprints > 1,
      gateMarks: gateMarksOf(m),
      rows: m.state.people.map((p, i) => personRow(m, p, i, app)),
      epicRows: epicRowsOf(m, app),
      rowH: ROW_H, barTop: BAR_TOP, barH: 40, dayPx: m.dayPx, ganttMinW: 232 + m.totalDays * m.dayPx
    };
  }

  const api = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GanttView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
