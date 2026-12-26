/** Filled arrowhead at the child end of a dependency edge. */
(function (root) {
  function arrowHead(ctrl, tip, size) {
    const len = size || 8;
    const half = len * 0.32;
    let dx = tip.x - ctrl.x;
    let dy = tip.y - ctrl.y;
    const mag = Math.hypot(dx, dy);
    if (mag < 1e-6) { dx = 0; dy = 1; }
    else { dx /= mag; dy /= mag; }
    const px = -dy;
    const py = dx;
    const inset = Math.min(3, len * 0.25);
    const ox = tip.x - dx * inset;
    const oy = tip.y - dy * inset;
    const bx = ox - dx * len;
    const by = oy - dy * len;
    const pts = [
      [ox, oy],
      [bx + px * half, by + py * half],
      [bx - px * half, by - py * half]
    ];
    return {
      points: pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')
    };
  }

  function cubicAt(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y
    };
  }

  function arrowHeadOnCubic(p0, p1, p2, p3, size) {
    return arrowHead(cubicAt(p0, p1, p2, p3, 0.5), cubicAt(p0, p1, p2, p3, 0.66), size);
  }

  // Evenly spaced x positions along a gate bar, ordered by each node's center.
  // One edge lands in the middle. Several stay inset from the end caps.
  function distributePorts(bar, ids, centerOf) {
    const items = [];
    (ids || []).forEach(id => {
      const x = centerOf(id);
      if (x == null || !isFinite(x)) return;
      items.push({ id, x });
    });
    items.sort((a, b) => a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const n = items.length;
    const pad = Math.min(36, Math.max(12, bar.w * 0.08));
    const inner = Math.max(0, bar.w - pad * 2);
    const out = {};
    items.forEach((it, i) => {
      const t = n === 1 ? 0.5 : i / (n - 1);
      out[it.id] = bar.x + pad + inner * t;
    });
    return out;
  }

  /**
   * Cubic from card A to card B, as [from, control, control, to]. It leaves by the side facing B.
   * `ports` ({ from, to } x positions on a gate bar) forces top and bottom sides.
   */
  function curve(A, B, ports) {
    const a = { x: A.x + A.w / 2, y: A.y + A.h / 2 };
    const b = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (!ports && Math.abs(dx) > Math.abs(dy) * 0.85) {
      const dir = dx > 0 ? 1 : -1;
      const from = { x: dir > 0 ? A.x + A.w : A.x, y: a.y };
      const to = { x: dir > 0 ? B.x : B.x + B.w, y: b.y };
      const pull = dir * Math.min(58, Math.abs(to.x - from.x) * 0.45);
      return [from, { x: from.x + pull, y: from.y }, { x: to.x - pull, y: to.y }, to];
    }
    const down = ports ? dy >= 0 : dy > 0;
    const from = { x: ports ? ports.from : a.x, y: down ? A.y + A.h : A.y };
    const to = { x: ports ? ports.to : b.x, y: down ? B.y : B.y + B.h };
    const pull = (down ? 1 : -1) * Math.min(46, Math.abs(to.y - from.y) * 0.45);
    return [from, { x: from.x, y: from.y + pull }, { x: to.x, y: to.y - pull }, to];
  }

  const api = { arrowHead, arrowHeadOnCubic, distributePorts, curve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GraphEdgeArrow = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
