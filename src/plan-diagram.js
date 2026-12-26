/** Auto-plan diagram: every compared plan is a dot, better is always right and up. Click a mode for its spider card. */
(function (root) {
  // `fair` measures stay comparable when a plan leaves tickets out. Finish days and switches do not: less work looks better.
  const AXES = [
    { key: 'last', label: 'Last finish', short: 'Last finish', days: true, get: m => m.lastFinish },
    { key: 'avg', label: 'Avg epic finish', short: 'Avg epic finish', days: true, get: m => (m.unfinishedEpics ? null : m.avgEpicFinish) },
    { key: 'top', label: 'Highest-priority tickets, avg finish', short: 'Top-priority finish', days: true, get: m => m.topFinish },
    { key: 'switches', label: 'Epic switches', short: 'Epic switches', noun: ['switch', 'switches'], get: m => m.switches },
    { key: 'points', label: 'Story points done in sprint 1', short: 'Points done in sprint 1', noun: ['point', 'points'], more: true, fair: true, get: m => m.sprint1Points },
    { key: 'unplaced', label: 'Unplaced tickets', short: 'Unplaced tickets', noun: ['ticket', 'tickets'], fair: true, get: m => m.unplaced }
  ];
  const COLOR = { better: '#2F7A4B', worse: '#C0392B', same: '#8A857B' };
  const INK = '#1B1A17';
  const STRIP = 0.1;
  const TWEEN_MS = 800;
  const RECALC_MS = 150;

  const axisOf = (key) => AXES.find(a => a.key === key);
  const num = (v) => String(Math.round(v * 10) / 10);
  const withUnit = (ax, v) => (v == null ? 'n/a' : ax.days ? 'day ' + num(v) : `${num(v)} ${ax.noun[v === 1 ? 0 : 1]}`);
  const goal = (ax) => (ax.days ? 'earlier is better' : ax.more ? 'more is better' : 'fewer is better');
  const esc = (x) => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lerp = (a, b, t) => a + (b - a) * t;

  // Better, worse or same against Default. Null when the two plans cannot be compared on this measure.
  function versus(ax, m, base) {
    const v = ax.get(m), b = ax.get(base);
    if (v == null || b == null) return null;
    if (!ax.fair && (m.unplaced || base.unplaced)) return null;
    const d = v - b;
    if (Math.abs(d) < 0.05) return { word: 'same', text: 'same' };
    const word = !!ax.more === (d > 0) ? 'better' : 'worse';
    return { word, text: `${word} by ${num(Math.abs(d))}${ax.days ? ' days' : ''}` };
  }

  function range(ax, all) {
    const vals = all.map(c => ax.get(c.metrics)).filter(v => v != null);
    return vals.length ? [Math.min(...vals), Math.max(...vals)] : null;
  }

  // 0 is the worse end of an axis, 1 is the better end.
  const toFraction = (ax, v, d) => (ax.more ? v - d.lo : d.hi - v) / (d.hi - d.lo);
  const fromFraction = (ax, f, d) => (ax.more ? d.lo + f * (d.hi - d.lo) : d.hi - f * (d.hi - d.lo));

  // Visible span of one axis. `strip` keeps room at the worse end for plans with no value there.
  function domain(ax, all, prev) {
    const r = range(ax, all);
    if (!r) return Object.assign({ key: ax.key, lo: 0, hi: 1, step: 1 }, prev && prev.key === ax.key ? prev : null, { strip: 1 });
    const parked = all.some(c => ax.get(c.metrics) == null);
    const pad = r[0] === r[1] ? 1 : (r[1] - r[0]) * 0.1;
    const extra = parked ? (r[1] - r[0] || 1) * 0.15 : 0;
    const lo = r[0] - pad - (ax.more ? extra : 0), hi = r[1] + pad + (ax.more ? 0 : extra);
    const raw = (hi - lo) / 6, p10 = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map(m => m * p10).find(x => x >= raw - 1e-9);
    return { key: ax.key, lo, hi, step: ax.days ? step : Math.max(1, step), strip: parked ? 1 : 0 };
  }

  // Where every dot and label belongs for these plans and axes.
  function layout(plans, xKey, yKey, modes, planKey, prev) {
    const xa = axisOf(xKey), ya = axisOf(yKey);
    const T = { x: domain(xa, plans.all, prev && prev.x), y: domain(ya, plans.all, prev && prev.y), dots: {}, labels: {} };
    const at = (ax, d, m) => { const v = ax.get(m); return v == null ? fromFraction(ax, STRIP / 2, d) : v; };
    const put = (id, m) => { T.dots[id] = { x: at(xa, T.x, m), y: at(ya, T.y, m), unplaced: m.unplaced, label: 0 }; };
    plans.all.forEach(c => put(c.id, c.metrics));
    modes.forEach(m => put(m.id, plans.picks[m.id].metrics));
    const base = plans.picks.default.metrics;
    T.zone = versus(xa, base, base) && versus(ya, base, base) ? 1 : 0;
    const lead = {};
    modes.forEach(m => {
      const d = T.dots[m.id], pick = plans.picks[m.id], spot = d.x + '|' + d.y;
      if (lead[spot]) {
        // Same point: one label. "=" is the same plan, "/" a different plan with the same two values.
        const first = plans.picks[lead[spot]];
        const same = planKey(first.res.assign) === planKey(pick.res.assign);
        T.labels[lead[spot]].name += (same ? ' = ' : ' / ') + m.label +
          (pick.metrics.unplaced !== first.metrics.unplaced ? ` (${pick.metrics.unplaced} unplaced)` : '');
        return;
      }
      lead[spot] = m.id;
      d.label = 1;
      const notes = [];
      if (pick.metrics.unplaced || base.unplaced) {
        notes.push({
          text: pick.metrics.unplaced ? `${pick.metrics.unplaced} unplaced` : 'all tickets placed',
          word: versus(axisOf('unplaced'), pick.metrics, base).word
        });
      }
      if (m.id !== 'default') {
        [xa, ya].filter(ax => ax.key !== 'unplaced' || !notes.length).forEach(ax => {
          const r = versus(ax, pick.metrics, base);
          if (r) notes.push({ text: `${ax.short}: ${r.text}`, word: r.word });
        });
      }
      T.labels[m.id] = { name: m.label, notes };
    });
    return T;
  }

  function spider(plans, id) {
    const sel = plans.picks[id].metrics, base = plans.picks.default.metrics, isDefault = id === 'default';
    const axes = AXES.filter(ax => ax.get(base) != null && ax.get(sel) != null);
    const cx = 350, cy = 225, R = 130;
    const ang = i => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    const pt = (i, f) => { const r = R * (0.12 + 0.88 * f); return [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))]; };
    const score = (ax, m) => { const r = range(ax, plans.all); return r[0] === r[1] ? 0.5 : toFraction(ax, ax.get(m), { lo: r[0], hi: r[1] }); };
    const shape = m => axes.map((ax, i) => pt(i, score(ax, m)).join(',')).join(' ');
    const rings = [0.25, 0.5, 0.75, 1].map(f => `<circle cx="${cx}" cy="${cy}" r="${R * (0.12 + 0.88 * f)}" fill="none" stroke="#EBE7DF"/>`).join('');
    let spokes = '', marks = '', labels = '';
    axes.forEach((ax, i) => {
      const [ex, ey] = pt(i, 1), c = Math.cos(ang(i)), s = Math.sin(ang(i));
      const lx = cx + (R + 28) * c, ly = cy + (R + 28) * s + (s < -0.3 ? -30 : s > 0.3 ? 14 : -10);
      const r = isDefault ? null : versus(ax, sel, base), color = r ? COLOR[r.word] : INK;
      spokes += `<line x1="${cx}" y1="${cy}" x2="${ex}" y2="${ey}" stroke="#EBE7DF"/>`;
      if (!isDefault) { const [mx, my] = pt(i, score(ax, sel)); marks += `<circle cx="${mx}" cy="${my}" r="5" fill="${color}"/>`; }
      labels += `<text font-size="13" text-anchor="${c < -0.2 ? 'end' : c > 0.2 ? 'start' : 'middle'}">` +
        `<tspan x="${lx}" y="${ly}" font-weight="600" fill="${INK}">${ax.short}</tspan>` +
        `<tspan x="${lx}" dy="18" font-weight="700" fill="${color}">${withUnit(ax, ax.get(sel))}${r ? ' · ' + r.text : ''}</tspan>` +
        (isDefault ? '' : `<tspan x="${lx}" dy="16" font-size="12" fill="#8A857B">Default ${withUnit(ax, ax.get(base))}</tspan>`) + '</text>';
    });
    const dp = shape(base), sp = shape(sel);
    // Green is area gained over Default, red is area lost, white is area both cover.
    const areas = isDefault || sel.unplaced || base.unplaced
      ? `<polygon points="${sp}" fill="#F1EEE8"/>`
      : `<clipPath id="pdInDefault"><polygon points="${dp}"/></clipPath><polygon points="${dp}" fill="#F3C9C3"/>` +
        `<polygon points="${sp}" fill="#C4E3CF"/><polygon points="${sp}" fill="#fff" clip-path="url(#pdInDefault)"/>`;
    return `<svg viewBox="0 0 700 470" width="100%">${areas}${rings}${spokes}` +
      `<polygon points="${dp}" fill="none" stroke="#8A857B" stroke-width="2" stroke-dasharray="6 5"/>` +
      (isDefault ? '' : `<polygon points="${sp}" fill="none" stroke="${INK}" stroke-width="2"/>`) + marks + labels + '</svg>';
  }

  /**
   * Opens the full-screen dialog. Nothing outside it changes until apply.
   * settings: { gain, buffer, tax, multi }; compute(settings) -> PlanModes.compare result; apply(modeId, plan, settings).
   */
  function open({ settings, compute, apply }) {
    const { MODES, planKey } = root.PlanModes;
    const H = root.SprintHorizon;
    const set = Object.assign({}, settings);
    // One sprint rarely finishes a whole epic, so average epic finish would have nothing to show there.
    const axis = { x: set.multi ? 'avg' : 'points', y: 'switches' };
    const labelOf = id => MODES.find(m => m.id === id).label;
    const still = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = document.createElement('canvas').getContext('2d');
    const textW = (txt, font) => { ctx.font = font + ' "Instrument Sans", system-ui, sans-serif'; return ctx.measureText(txt).width; };
    const options = w => AXES.map(a => `<option value="${a.key}"${a.key === axis[w] ? ' selected' : ''}>${w.toUpperCase()}: ${a.label}</option>`).join('');
    const field = (key, label, step, title) => `<label class="field" title="${title}">${label} <input type="number" min="0" step="${step}" value="${set[key]}" data-set="${key}"> d</label>`;

    const dlg = document.createElement('dialog');
    dlg.className = 'pd';
    dlg.setAttribute('aria-label', 'Auto-plan');
    dlg.innerHTML = `
      <div class="cmd">
        <b class="pd-title">Auto-plan</b>
        <div class="cmd-group">${MODES.map(m => `<button data-mode="${m.id}">${m.label}</button>`).join('')}</div>
        <div class="cmd-group">
          ${field('gain', 'Default gain ≥', 0.5, 'Only for Default: switch a teammate to another epic when it finishes at least this many days earlier.')}
          ${field('buffer', 'buffer', 1, 'Extra days after the estimate on every ticket.')}
          ${field('tax', 'switch tax', 1, 'Extra days before a ticket when the previous one on that person is another epic.')}
          <button data-multi></button>
        </div>
        <button class="cmd-end" data-close>Cancel</button>
      </div>
      <div class="pd-axes">
        <select data-axis="x" aria-label="X axis">${options('x')}</select>
        <select data-axis="y" aria-label="Y axis">${options('y')}</select>
        <span>Up and right is always better. Ring = Default, black = a mode's pick, grey = other plans. Click a mode for its card; nothing changes until Apply.</span>
      </div>
      <svg class="pd-plot"></svg>
      <div class="pd-note"></div>
      <dialog class="pd-card"></dialog>`;
    document.body.appendChild(dlg);
    const svg = dlg.querySelector('.pd-plot'), card = dlg.querySelector('.pd-card'), note = dlg.querySelector('.pd-note');
    const multiBtn = dlg.querySelector('[data-multi]');

    let plans = null, V = null, raf = 0, timer = 0;

    function draw() {
      const W = svg.clientWidth, Ht = svg.clientHeight, L = 84, Rt = 40, Tp = 26, B = 66;
      if (!V || !W || !Ht) return;
      const xa = axisOf(V.x.key), ya = axisOf(V.y.key), right = W - Rt, bottom = Ht - B;
      const sx = f => L + f * (right - L), sy = f => bottom - f * (bottom - Tp);
      const px = d => sx(toFraction(xa, d.x, V.x)), py = d => sy(toFraction(ya, d.y, V.y));
      const ticks = (w, d, step, alpha) => {
        const ax = axisOf(d.key);
        let out = '';
        for (let i = Math.ceil(Math.max(0, d.lo) / step); i * step <= d.hi; i++) {
          const v = i * step, o = alpha(v), f = toFraction(ax, v, d), n = Math.round(v * 100) / 100;
          if (o <= 0) continue;
          out += `<g opacity="${o}" fill="#8A857B" font-size="13">` + (w === 'x'
            ? `<line x1="${sx(f)}" y1="${Tp}" x2="${sx(f)}" y2="${bottom}" stroke="#F1EEE8"/><text x="${sx(f)}" y="${bottom + 20}" text-anchor="middle">${n}</text>`
            : `<line x1="${L}" y1="${sy(f)}" x2="${right}" y2="${sy(f)}" stroke="#F1EEE8"/><text x="${L - 10}" y="${sy(f) + 4}" text-anchor="end">${n}</text>`) + '</g>';
        }
        return out;
      };
      const onStep = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-6;
      let grid = '', strips = '', zones = '';
      ['x', 'y'].forEach(w => {
        const d = V[w], old = V.prevStep[w], ghost = V.ghosts[w];
        if (ghost) grid += ticks(w, ghost, ghost.step, () => 1 - V.t) + ticks(w, d, d.step, () => V.t);
        else if (old && old !== d.step) grid += ticks(w, d, d.step, v => (onStep(v, old) ? 1 : V.t)) + ticks(w, d, old, v => (onStep(v, d.step) ? 0 : 1 - V.t));
        else grid += ticks(w, d, d.step, () => 1);
        if (d.strip > 0) {
          strips += `<g opacity="${d.strip}" font-size="12">` + (w === 'x'
            ? `<rect x="${L}" y="${Tp}" width="${sx(STRIP) - L}" height="${bottom - Tp}" fill="#F3F0EA"/><text x="${sx(STRIP / 2)}" y="${bottom - 10}" text-anchor="middle" fill="#6B655A">not all fits</text>`
            : `<rect x="${L}" y="${sy(STRIP)}" width="${right - L}" height="${bottom - sy(STRIP)}" fill="#F3F0EA"/><text x="${right - 10}" y="${bottom - 10}" text-anchor="end" fill="#6B655A">not all fits</text>`) + '</g>';
        }
      });
      if (V.zone > 0) {
        const X = px(V.dots.default), Y = py(V.dots.default), size = (a, b) => Math.max(0, a - b);
        zones = `<g opacity="${V.zone}" font-size="12"><rect x="${X}" y="${Tp}" width="${size(right, X)}" height="${size(Y, Tp)}" fill="${COLOR.better}" fill-opacity="0.08"/>` +
          `<rect x="${L}" y="${Y}" width="${size(X, L)}" height="${size(bottom, Y)}" fill="${COLOR.worse}" fill-opacity="0.07"/>` +
          `<path d="M${X} ${Tp}V${bottom}M${L} ${Y}H${right}" stroke="#8A857B" stroke-dasharray="5 5"/>` +
          `<text x="${right - 10}" y="${Tp + 18}" text-anchor="end" fill="${COLOR.better}">better than Default on both</text>` +
          `<text x="${L + 10 + V.x.strip * (sx(STRIP) - L)}" y="${bottom - 10 - V.y.strip * (bottom - sy(STRIP))}" fill="${COLOR.worse}">worse than Default on both</text></g>`;
      }
      const modeIds = MODES.map(m => m.id);
      const grey = Object.keys(V.dots).filter(id => !modeIds.includes(id))
        .map(id => `<circle cx="${px(V.dots[id])}" cy="${py(V.dots[id])}" r="6" fill="#DDD8CD"/>`).join('');
      // Default goes last, so its ring stays visible when a mode picks the same plan.
      const dots = modeIds.slice().reverse().map(id => {
        const d = V.dots[id];
        const look = id === 'default' ? `fill="#fff" stroke="${INK}" stroke-width="3"${d.unplaced ? ' stroke-dasharray="4 3"' : ''}` : `fill="${INK}"`;
        return `<circle data-mode="${id}" style="cursor:pointer" cx="${px(d)}" cy="${py(d)}" r="10" ${look}/>`;
      }).join('');
      const tags = modeIds.filter(id => V.labels[id] && V.dots[id].label > 0).map(id => {
        const d = V.dots[id], lab = V.labels[id], X = px(d), Y = py(d);
        const w = Math.max(textW(lab.name, '600 13px'), textW(lab.notes.map(n => n.text).join(' · '), '12px'));
        // Slides to the other side of the dot near the right edge. Goes below the dot when there is no room above.
        const flip = Math.min(1, Math.max(0, (X + 16 + w - (right - 60)) / 60));
        const tx = X + 16 - flip * (w + 32), ty = Y < Tp + 50 ? Y + 28 : Y - 34;
        const notes = lab.notes.map(n => `<tspan fill="${COLOR[n.word]}">${n.text}</tspan>`).join('<tspan fill="#8A857B"> · </tspan>');
        return `<text opacity="${d.label}" font-size="13" style="paint-order:stroke;pointer-events:none" stroke="#fff" stroke-width="4" stroke-linejoin="round">` +
          `<tspan x="${tx}" y="${ty}" font-weight="600" fill="${INK}">${lab.name}</tspan>${notes ? `<tspan x="${tx}" dy="16" font-size="12">${notes}</tspan>` : ''}</text>`;
      }).join('');
      const title = ax => `${ax.label}${ax.days ? ' (day)' : ''} · ${goal(ax)} →`;
      const midY = (Tp + bottom) / 2;
      svg.setAttribute('viewBox', `0 0 ${W} ${Ht}`);
      svg.innerHTML = `${zones}${grid}${strips}<path d="M${L} ${Tp}V${bottom}H${right}" fill="none" stroke="#8A857B"/>
        <text x="${(L + right) / 2}" y="${Ht - 14}" font-size="14" text-anchor="middle" fill="${INK}">${title(xa)}</text>
        <text x="22" y="${midY}" font-size="14" text-anchor="middle" fill="${INK}" transform="rotate(-90 22 ${midY})">${title(ya)}</text>
        ${grey}${dots}${tags}`;
    }

    // Tweens in data units, so dots and axis numbers move together. A new change starts from what is on screen.
    function move() {
      const T = layout(plans, axis.x, axis.y, MODES, planKey, V);
      cancelAnimationFrame(raf);
      if (!V) { V = Object.assign(T, { t: 1, ghosts: {}, prevStep: {} }); draw(); return; }
      const A = { x: V.x, y: V.y, zone: V.zone, dots: {} }, ghosts = {}, prevStep = {};
      Object.keys(T.dots).forEach(id => { A.dots[id] = Object.assign({}, V.dots[id]); });
      ['x', 'y'].forEach(w => {
        if (V[w].key === T[w].key) { prevStep[w] = V[w].step; return; }
        // Another measure: dots start where they are on screen, and the old numbers fade out.
        ghosts[w] = V[w];
        Object.values(A.dots).forEach(d => { d[w] = fromFraction(axisOf(T[w].key), toFraction(axisOf(V[w].key), d[w], V[w]), T[w]); });
        A[w] = T[w];
      });
      const t0 = performance.now();
      const frame = now => {
        const raw = still ? 1 : Math.min(1, Math.max(0, now - t0) / TWEEN_MS);
        const t = raw < 0.5 ? 4 * raw ** 3 : 1 - (-2 * raw + 2) ** 3 / 2;
        const mix = (a, b, keys) => keys.reduce((o, k) => { o[k] = lerp(a[k], b[k], t); return o; }, Object.assign({}, b));
        V = { t, ghosts, prevStep, labels: T.labels, zone: lerp(A.zone, T.zone, t), dots: {} };
        ['x', 'y'].forEach(w => { V[w] = mix(A[w], T[w], ['lo', 'hi', 'strip']); });
        Object.keys(T.dots).forEach(id => { V.dots[id] = mix(A.dots[id], T.dots[id], ['x', 'y', 'label']); });
        draw();
        if (raw < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }

    function recalc() {
      clearTimeout(timer);
      timer = 0;
      plans = compute(Object.assign({}, set));
      multiBtn.textContent = `Multi sprint ${set.multi ? 'on' : 'off'}`;
      multiBtn.setAttribute('aria-pressed', !!set.multi);
      const left = MODES.map(m => ({ label: m.label, ids: plans.picks[m.id].res.skipped.map(x => x.id) })).filter(m => m.ids.length);
      const n = set.multi ? H.MAX_SPRINTS : 1;
      note.textContent = left.length ? `Left out of the ${n}-sprint plan: ` +
        left.map(m => `${m.label} ${m.ids.length > 3 ? m.ids.length + ' tickets' : m.ids.join(', ')}`).join(' · ') : '';
      move();
    }

    function openCard(id) {
      if (timer) recalc();
      const plan = plans.picks[id], base = plans.picks.default, isDefault = id === 'default';
      const missing = AXES.filter(ax => ax.get(plan.metrics) == null || ax.get(base.metrics) == null).map(ax => ax.short);
      const how = isDefault ? `gain ${set.gain} d, usual epic order`
        : plan === base ? 'no epic order beats Default for this goal, so this is Default\'s plan'
        : `fixed gain ${plan.gain} d · best epic order ${plan.order.join(' > ')}`;
      const legend = isDefault ? 'Default is what the other modes are compared with.'
        : plan.metrics.unplaced || base.metrics.unplaced
          ? 'A plan leaves tickets out, so only Unplaced tickets and Points done in sprint 1 are rated against Default.'
          : 'Outward is always better. Green = better than Default, red = worse. Dashed line = Default.';
      card.setAttribute('aria-label', labelOf(id));
      card.innerHTML = `<div class="pd-title">${labelOf(id)}</div>
        <div class="pd-sub">${esc(how)} · buffer ${set.buffer} d · tax ${set.tax} d</div>
        ${spider(plans, id)}
        <div class="pd-sub" style="text-align:center">${legend}${missing.length ? ` Not shown, no value here: ${missing.join(', ')}.` : ''}</div>
        <div class="cmd"><button class="cmd-end" data-back>Back</button><button class="primary" data-apply="${id}">Apply ${labelOf(id)}</button></div>`;
      card.showModal();
    }

    dlg.addEventListener('click', e => {
      if (e.target === card) { card.close(); return; }
      const hit = e.target.closest('[data-mode],[data-multi],[data-close],[data-back],[data-apply]');
      if (!hit) return;
      if (hit.dataset.mode) openCard(hit.dataset.mode);
      else if ('multi' in hit.dataset) { set.multi = !set.multi; recalc(); }
      else if ('back' in hit.dataset) card.close();
      else if ('close' in hit.dataset) dlg.close();
      else { const id = hit.dataset.apply, plan = plans.picks[id]; dlg.close(); apply(id, plan, Object.assign({}, set)); }
    });
    dlg.addEventListener('input', e => {
      const key = e.target.dataset.set, v = parseFloat(e.target.value);
      if (!key || !(v >= 0)) return;
      const next = key === 'gain' ? v : H.wholeDays(v);
      if (next === set[key]) return;
      set[key] = next;
      clearTimeout(timer);
      timer = setTimeout(recalc, RECALC_MS);
    });
    dlg.addEventListener('change', e => {
      if (e.target.dataset.set) e.target.value = set[e.target.dataset.set];
      if (e.target.dataset.axis) { axis[e.target.dataset.axis] = e.target.value; move(); }
    });
    // Board shortcuts (undo, Escape) must not reach the board behind the dialog.
    dlg.addEventListener('keydown', e => e.stopPropagation());
    const resize = new ResizeObserver(draw);
    dlg.addEventListener('close', () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      resize.disconnect();
      dlg.remove();
    });

    dlg.showModal();
    resize.observe(svg);
    recalc();
  }

  const api = { AXES, versus, domain, toFraction, layout, spider, open };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlanDiagram = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
