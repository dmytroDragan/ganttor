/** Epic Gantt: one span per epic, then one row per feature across epics. */
(function (root) {
  function merge(ranges) {
    const sorted = ranges.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    const out = [];
    sorted.forEach(function (r) {
      const last = out[out.length - 1];
      if (!last || r[0] > last[1]) out.push([r[0], r[1]]);
      else last[1] = Math.max(last[1], r[1]);
    });
    return out;
  }

  function lanePack(segs) {
    const sorted = segs.slice().sort(function (a, b) { return a.start - b.start || a.end - b.end; });
    const ends = [];
    return sorted.map(function (s) {
      let lane = -1;
      for (let i = 0; i < ends.length; i++) if (ends[i] <= s.start) { lane = i; break; }
      if (lane < 0) { lane = ends.length; ends.push(s.end); }
      else ends[lane] = s.end;
      return Object.assign({}, s, { lane: lane });
    });
  }

  function featuresOf(item) {
    return Array.isArray(item.features) ? item.features.filter(Boolean) : [];
  }

  function layout(placed, epics) {
    const items = placed || [];
    const order = (epics || []).slice();
    const known = {};
    order.forEach(function (e) { if (e && e.id) known[e.id] = true; });
    items.forEach(function (p) {
      if (p && p.epic && !known[p.epic]) {
        known[p.epic] = true;
        order.push({ id: p.epic, name: p.epic });
      }
    });

    const epicRows = [];
    order.forEach(function (ep) {
      const list = items.filter(function (p) { return p && p.epic === ep.id; });
      if (!list.length) return;
      let start = list[0].start;
      let end = list[0].end;
      list.forEach(function (p) {
        if (p.start < start) start = p.start;
        if (p.end > end) end = p.end;
      });
      const ids = list.slice().sort(function (a, b) {
        return a.start - b.start || String(a.id).localeCompare(String(b.id));
      }).map(function (p) { return p.id; });
      epicRows.push({ id: ep.id, name: ep.name || ep.id, start: start, end: end, ids: ids });
    });

    const names = [];
    items.forEach(function (p) {
      featuresOf(p).forEach(function (f) { if (names.indexOf(f) < 0) names.push(f); });
    });
    const epicIds = order.map(function (e) { return e.id; });
    const featureRows = names.map(function (name) {
      const members = items.filter(function (p) { return featuresOf(p).indexOf(name) >= 0; });
      const segs = [];
      epicIds.forEach(function (epicId) {
        const list = members.filter(function (p) { return p.epic === epicId; });
        if (!list.length) return;
        merge(list.map(function (p) { return [p.start, p.end]; })).forEach(function (r) {
          segs.push({
            epic: epicId,
            start: r[0],
            end: r[1],
            ids: list.filter(function (p) { return p.start < r[1] && p.end > r[0]; })
              .sort(function (a, b) { return a.start - b.start || String(a.id).localeCompare(String(b.id)); })
              .map(function (p) { return p.id; })
          });
        });
      });
      const segments = lanePack(segs);
      return {
        name: name,
        epics: epicIds.filter(function (id) { return segments.some(function (s) { return s.epic === id; }); }),
        segments: segments
      };
    });

    return { epics: epicRows, features: featureRows };
  }

  const api = { layout: layout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EpicGantt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
