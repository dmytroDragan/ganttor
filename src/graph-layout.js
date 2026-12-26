/** Where every ticket, gate and epic column sits on the dependency graph. A child is always below everything it waits for. */
(function (root) {
  const load = (name, file) => root[name] || require(file);
  const orderEpicColumns = load('GraphEpicOrder', './graph-epic-order.js').orderEpicColumns;
  const orderRows = load('GraphRowOrder', './graph-row-order.js').orderDepthRowsByBarycenter;

  const GAP_Y = 28, GAP_X = 18, LANE_GAP = 24, PAD = 28, TOP = 56, GATE_H = 40, UNIT = 52;

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /** Runs `pass` until it reports no change. The bound stops a dependency cycle from looping forever. */
  function settle(count, pass) {
    let guard = count * count + 1;
    while (guard-- > 0 && pass());
  }

  /** Steps from the first ticket, over all deps, cross-epic included. A child's depth is above every parent's. */
  function depths(nodes) {
    const byId = {};
    nodes.slice().reverse().forEach(n => { byId[n.id] = n; });
    const depth = {};
    const visiting = {};
    const visit = (id) => {
      if (depth[id] != null) return depth[id];
      if (visiting[id]) return 0;
      const n = byId[id];
      if (!n) { depth[id] = 0; return 0; }
      visiting[id] = true;
      const parents = n.deps || [];
      depth[id] = parents.length ? 1 + Math.max(0, ...parents.map(visit)) : 0;
      delete visiting[id];
      return depth[id];
    };
    nodes.forEach(n => visit(n.id));
    settle(nodes.length, () => {
      let changed = false;
      nodes.forEach(n => (n.deps || []).forEach(p => {
        if (depth[p] == null || depth[n.id] > depth[p]) return;
        depth[n.id] = depth[p] + 1;
        changed = true;
      }));
      return changed;
    });
    return depth;
  }

  /** The top of each depth's band, so a parent and a child never share a row across epics. */
  function bandTops(tickets, depth, sideOf, nominal) {
    const last = tickets.reduce((m, t) => Math.max(m, depth[t.id] || 0), 0);
    const tops = [];
    let y = TOP;
    for (let d = 0; d <= last; d++) {
      tops[d] = y;
      const h = tickets.reduce((m, t) => (depth[t.id] === d ? Math.max(m, sideOf(t)) : m), 0);
      y += (h || nominal) + GAP_Y;
    }
    return tops;
  }

  /** One epic's tickets with the links inside that epic. */
  function epicGraph(tickets, epicId) {
    const own = tickets.filter(t => t.epic === epicId);
    const at = {};
    const parents = {};
    const children = {};
    own.forEach((t, i) => { at[t.id] = i; parents[t.id] = []; children[t.id] = []; });
    own.forEach(t => (t.deps || []).forEach(d => {
      if (at[d] == null) return;
      parents[t.id].push(d);
      children[d].push(t.id);
    }));
    const byOrder = (a, b) => at[a] - at[b] || cmp(a, b);
    const outside = (id) => (own[at[id]].deps || []).some(d => at[d] == null);
    return { own, parents, children, byOrder, outside };
  }

  /** Groups of linked tickets, one lane each. Lanes that wait on another epic go left, nearer to it. */
  function lanes({ own, parents, children, byOrder, outside }) {
    const seen = {};
    const out = [];
    own.forEach(t => {
      if (seen[t.id]) return;
      const stack = [t.id];
      const lane = [];
      seen[t.id] = true;
      while (stack.length) {
        const id = stack.pop();
        lane.push(id);
        parents[id].concat(children[id]).forEach(n => { if (!seen[n]) { seen[n] = true; stack.push(n); } });
      }
      out.push(lane.sort(byOrder));
    });
    const rank = (lane) => (lane.some(outside) ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || byOrder(a[0], b[0]));
  }

  /** Places one lane's rows, centred on each other. Returns the lane's width. */
  function placeLane(lane, graph, laneX, ctx) {
    const { depth, sides, tops, rects, hue } = ctx;
    const byDepth = {};
    lane.forEach(id => { (byDepth[depth[id]] = byDepth[depth[id]] || []).push(id); });
    const rows = Object.keys(byDepth).map(Number).sort((a, b) => a - b);
    rows.forEach(d => byDepth[d].sort(graph.byOrder));
    orderRows(byDepth, graph.parents, graph.children, 4);

    const widthOf = (row) => row.reduce((s, id) => s + sides[id], 0) + GAP_X * Math.max(0, row.length - 1);
    const width = Math.max(0, ...rows.map(d => widthOf(byDepth[d]))) + PAD;
    rows.forEach(d => {
      let x = laneX + (width - widthOf(byDepth[d])) / 2;
      byDepth[d].forEach(id => {
        rects[id] = { x, y: tops[d], w: sides[id], h: sides[id], hue };
        x += sides[id] + GAP_X;
      });
    });
    return width;
  }

  /** Moves every child below its parents. */
  function pushBelowParents(nodes, rects) {
    settle(nodes.length, () => {
      let changed = false;
      nodes.forEach(n => (n.deps || []).forEach(p => {
        const child = rects[n.id];
        const parent = rects[p];
        if (!child || !parent) return;
        const minY = parent.y + parent.h + GAP_Y;
        if (child.y >= minY) return;
        child.y = minY;
        changed = true;
      }));
      return changed;
    });
  }

  /** A gate is a bar under the tickets it waits for, as wide as they are. */
  function placeGate(g, rects) {
    const deps = g.deps || [];
    const members = deps.map(id => rects[id]).filter(Boolean);
    if (!members.length) return;
    const x = Math.min(...members.map(r => r.x));
    const right = Math.max(...members.map(r => r.x + r.w));
    let y = Math.max(...members.map(r => r.y + r.h)) + GAP_Y;
    Object.values(rects).forEach(r => {
      if (r.gate && r.x < right && r.x + r.w > x && r.y + r.h + GAP_Y > y) y = r.y + r.h + GAP_Y;
    });
    const w = Math.max(160, right - x);
    const floor = y + GATE_H + GAP_Y;
    Object.keys(rects).forEach(id => {
      const r = rects[id];
      if (r.gate || deps.indexOf(id) >= 0) return;
      if (r.y < floor && r.y + r.h > y && r.x < x + w && r.x + r.w > x) r.y = floor;
    });
    rects[g.id] = { x, y, w, h: GATE_H, hue: 40, gate: true };
  }

  /** → { rects: { id: { x, y, w, h, hue, gate? } }, columns: [{ id, name, hue, x, w }], graphW, graphH } */
  function layout({ tickets, gates, epics, scale = 1 }) {
    const nodes = tickets.concat(gates);
    const sideOf = (t) => UNIT * Math.sqrt(t.pts == null ? 1 : t.pts) * scale;
    const sides = {};
    tickets.forEach(t => { sides[t.id] = sideOf(t); });
    const depth = depths(nodes);
    const tops = bandTops(tickets, depth, sideOf, UNIT * scale);
    const rects = {};
    const columns = [];
    let x = 0;
    orderEpicColumns(epics, tickets, gates).forEach(ep => {
      const graph = epicGraph(tickets, ep.id);
      let laneX = x + PAD / 2;
      let right = x;
      lanes(graph).forEach(lane => {
        right = laneX + placeLane(lane, graph, laneX, { depth, sides, tops, rects, hue: ep.hue });
        laneX = right + LANE_GAP;
      });
      const widest = Math.max(0, ...graph.own.map(t => sides[t.id]));
      const w = Math.max(right - x + PAD / 2, widest + 56);
      columns.push({ id: ep.id, name: ep.name, hue: ep.hue, x, w });
      x += w;
    });
    pushBelowParents(tickets, rects);
    gates.forEach(g => placeGate(g, rects));
    pushBelowParents(nodes, rects);
    const bottom = Object.values(rects).reduce((m, r) => Math.max(m, r.y + r.h + GAP_Y), TOP);
    return { rects, columns, graphW: x, graphH: bottom + 10 };
  }

  /** Spreads the graph over a wider screen. Cards keep their size. */
  function stretch(g, width) {
    if (width <= g.graphW) return g;
    const k = width / g.graphW;
    const rects = {};
    Object.keys(g.rects).forEach(id => { rects[id] = Object.assign({}, g.rects[id], { x: g.rects[id].x * k }); });
    return { rects, columns: g.columns.map(c => Object.assign({}, c, { x: c.x * k, w: c.w * k })), graphW: width, graphH: g.graphH };
  }

  const api = { layout, stretch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GraphLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
