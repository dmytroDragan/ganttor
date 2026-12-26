/** One file for the tickets, the team and the plan. Also recognises the three separate files by their shape. */
(function (root) {
  const isObject = (d) => !!d && typeof d === 'object' && !Array.isArray(d);

  function build(parts) {
    return { ganttor: 1, tickets: parts.tickets, team: parts.team, plan: parts.plan };
  }

  // Which parts a parsed JSON file holds. An empty object means it is not a ganttor file.
  function parts(data) {
    if (Array.isArray(data)) return data.length && data.every(p => isObject(p) && p.name) ? { team: { team: data } } : {};
    if (!isObject(data)) return {};
    if (data.ganttor) {
      const out = {};
      ['tickets', 'team', 'plan'].forEach(k => { if (isObject(data[k])) Object.assign(out, parts(data[k])); });
      return out;
    }
    if (Array.isArray(data.gantt) || Array.isArray(data.capacityPlan)) return { plan: data };
    if (Array.isArray(data.tickets)) return { tickets: data };
    if (Array.isArray(data.team) || Array.isArray(data.people)) return { team: data };
    return {};
  }

  function fileName(sprintName) {
    const slug = String(sprintName || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
    return (slug || 'sprint') + '.ganttor.json';
  }

  const api = { build, parts, fileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ProjectFile = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
