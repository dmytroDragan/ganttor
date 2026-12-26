/** Tickets not on the board yet, ready ones first, each with the unplanned tickets it still waits for. */
(function (root) {
  function list(tickets, gates, assign) {
    const gateById = {};
    (gates || []).forEach(g => { gateById[g.id] = g; });
    const waitsFor = (t) => {
      const out = new Set();
      const seen = {};
      const walk = (id) => {
        if (seen[id]) return;
        seen[id] = true;
        if (gateById[id]) (gateById[id].deps || []).forEach(walk);
        else if (!assign[id]) out.add(id);
      };
      (t.deps || []).forEach(walk);
      return [...out];
    };
    const rows = tickets.filter(t => !assign[t.id]).map(t => ({ ticket: t, waitsFor: waitsFor(t) }));
    return rows.filter(r => !r.waitsFor.length).concat(rows.filter(r => r.waitsFor.length));
  }

  const api = { list };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Unplanned = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
