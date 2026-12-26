/**
 * The page's component: state, user actions and messages. What an action does to the plan is in board.js,
 * the files are in plan-file.js, and what the template shows is in graph-view.js, gantt-view.js, guide-view.js and chrome-view.js.
 */
(function (root) {
  root.GanttorApp = (DCLogic) => class Component extends DCLogic {
    SPRINT = { name: 'Sprint 24 — Checkout Revamp', start: '2026-08-10', days: 10 };

    EPICS = [
      { id: 'CHK', name: 'Checkout Flow Rebuild', hue: 255, priority: 'highest' },
      { id: 'PAY', name: 'Payments Service', hue: 155, priority: 'high' },
      { id: 'ORD', name: 'Order Confirmation', hue: 65, priority: 'medium' }
    ];

    SIZES = { 1: { t: 'XS', d: 1 }, 2: { t: 'S', d: 2 }, 3: { t: 'M', d: 3 }, 5: { t: 'M', d: 5 }, 8: { t: 'L', d: 8 } };

    TICKETS = [
      { id: 'CHK-101', epic: 'CHK', title: 'Design token audit', pts: 1, deps: [] },
      { id: 'CHK-102', epic: 'CHK', title: 'Cart summary component', pts: 3, deps: ['CHK-101'], roles: ['frontend'] },
      { id: 'CHK-103', epic: 'CHK', title: 'Address form + validation', pts: 5, deps: ['CHK-101'], roles: ['frontend'] },
      { id: 'CHK-104', epic: 'CHK', title: 'Payment step UI', pts: 5, deps: ['G1'], roles: ['frontend'] },
      { id: 'CHK-105', epic: 'CHK', title: 'Review & place order', pts: 3, deps: ['CHK-103', 'CHK-104'], roles: ['frontend'] },
      { id: 'CHK-106', epic: 'CHK', title: 'Responsive pass', pts: 2, deps: ['CHK-105'], roles: ['frontend'] },
      { id: 'PAY-201', epic: 'PAY', title: 'Tokenization contract', pts: 2, deps: [], roles: ['backend'] },
      { id: 'PAY-202', epic: 'PAY', title: 'Card vault integration', pts: 8, deps: ['PAY-201'], features: ['payments'], roles: ['backend'] },
      { id: 'PAY-205', epic: 'PAY', title: 'Idempotency keys', pts: 2, deps: ['PAY-201'], roles: ['backend'] },
      { id: 'PAY-203', epic: 'PAY', title: '3-D Secure challenge', pts: 5, deps: ['PAY-202'], features: ['payments', '3ds'], roles: ['backend'] },
      { id: 'PAY-204', epic: 'PAY', title: 'Refund endpoint', pts: 3, deps: ['PAY-202'], features: ['payments'], roles: ['backend'] },
      { id: 'PAY-206', epic: 'PAY', title: 'Failure retry policy', pts: 3, deps: ['PAY-203', 'PAY-205'], features: ['3ds'], roles: ['backend'] },
      { id: 'ORD-301', epic: 'ORD', title: 'Order event schema', pts: 1, deps: [], roles: ['backend'] },
      { id: 'ORD-302', epic: 'ORD', title: 'Confirmation email', pts: 2, deps: ['ORD-301'], roles: ['backend'] },
      { id: 'ORD-303', epic: 'ORD', title: 'Receipt PDF service', pts: 5, deps: ['ORD-301', 'PAY-204'], roles: ['backend'] },
      { id: 'ORD-304', epic: 'ORD', title: 'Order status webhook', pts: 3, deps: ['ORD-301', 'PAY-206'], roles: ['backend'] },
      { id: 'ORD-305', epic: 'ORD', title: 'Post-purchase upsell', pts: 2, deps: ['CHK-105'], features: ['upsell'], roles: ['frontend'] },
      { id: 'ORD-306', epic: 'ORD', title: 'E2E happy-path suite', pts: 8, deps: ['CHK-106', 'ORD-304'], roles: ['qa'] }
    ];

    GATES = [
      { id: 'G1', title: 'Checkout ready', deps: ['CHK-102', 'PAY-201'] }
    ];

    AVATARS = ['oklch(0.62 0.13 255)', 'oklch(0.62 0.13 155)', 'oklch(0.62 0.13 65)', 'oklch(0.62 0.13 320)', 'oklch(0.62 0.13 200)', 'oklch(0.62 0.13 20)'];

    ROLE_CATALOG = ['frontend', 'backend', 'qa'];

    state = {
      people: [
        { id: 'p1', name: 'Maya Okonkwo', roles: ['frontend'], cap: 21, blocks: [] },
        { id: 'p2', name: 'Liam Petrov', roles: ['backend'], cap: 26, blocks: [] },
        { id: 'p3', name: 'Sofia Reyes', roles: ['frontend', 'backend'], cap: 18, blocks: [] },
        { id: 'p4', name: 'Dev Rao', roles: ['qa'], cap: 13, blocks: [] }
      ],
      assign: {},
      past: [], future: [],
      toast: null, dragId: null, overRow: null, hover: null, shake: null,
      source: 'built-in sample data', planFile: null,
      view: 'split', // 'map' | 'split' | 'plan'
      menu: null, // the open menu in the header or a pane
      guide: false,
      guideStep: 1,
      graphWidthPx: 640,
      resizingSplit: false,
      multiSprint: false,
      featureFlags: {},
      autoPlanOpts: Object.assign({}, AutoPlan.DEFAULTS),
      scheduleOpts: { taskBufferDays: 0, epicTaxDays: 0 },
      constraints: Constraints.normalize(),
      constraintsOpen: false,
      autoRun: null, // last Auto-plan on this board: { mode, ids } with the tickets it placed
      ganttDayPx: 58,
      graphZoom: 1,
      ganttAxis: 'team',
      graphEdit: false,
      teamEdit: false,
      blockEdit: false,
      pendingParent: null,
      createTicketOpen: false,
      createDraft: null,
      createPersonOpen: false,
      createPersonDraft: null
    };

    nextPid = 5;

    async loadData() {
      const grab = async (url) => {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(url + ' → ' + res.status);
        return res.json();
      };
      const [tk, tm, pkg] = await Promise.allSettled([grab('./data/tickets.json'), grab('./data/team.json'), grab('./package.json')]);
      const got = [];
      if (tk.value) { this.useBacklog(PlanFile.readBacklog(tk.value, this.SPRINT)); got.push('tickets.json'); }
      if (tm.value) { this.useTeam(PlanFile.readTeam(tm.value)); got.push('team.json'); }
      this.setState({
        version: pkg.value && pkg.value.version ? 'v' + pkg.value.version : '',
        source: got.length ? got.join(' · ') : 'built-in sample data (files not readable)'
      });
      if (got.length < 2) this.say('warn', 'Could not read ' + (got.includes('tickets.json') ? 'team.json' : 'tickets.json') + ' — using built-in data');
      try {
        const plan = await grab('./data/sprint-plan.json');
        // Skip auto-load if the user already edited the board while fetches were in flight.
        if (plan && !Object.keys(this.state.assign).length && !this.state.past.length) {
          this.applyPlan(plan, 'sprint-plan.json');
        }
      } catch (_) { /* optional — absent or unreadable plan is fine */ }
      this.markSaved();
      this.warnIfCycles();
      this.forceUpdate();
    }

    useBacklog(d) {
      this.SPRINT = d.sprint;
      this.GATES = d.gates;
      if (d.epics) this.EPICS = d.epics;
      if (d.sizes) this.SIZES = d.sizes;
      if (d.tickets) this.TICKETS = d.tickets;
      this.setState(d.settings);
    }

    useTeam(d) {
      if (d.roles) this.ROLE_CATALOG = d.roles;
      if (!d.people) return;
      this.nextPid = this.maxNextPid(d.people);
      this.setState({ people: d.people });
    }

    openFile = () => {
      this.setState({ menu: null });
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = 'application/json,.json';
      input.onchange = () => this.openFiles([...input.files]);
      input.click();
    };

    /** Which parts the chosen files hold, and the names of those that are not ganttor files. */
    async readFiles(files) {
      const got = {}, bad = [];
      for (const f of files) {
        let parts = {};
        try { parts = ProjectFile.parts(JSON.parse(await f.text())); } catch (_) { /* reported below */ }
        if (!Object.keys(parts).length) bad.push(f.name);
        Object.assign(got, parts);
      }
      return { got, bad };
    }

    // Any mix of project, tickets, team and plan files. New tickets or a new team start a fresh history;
    // a plan on its own is one undo step.
    async openFiles(files) {
      if (!files.length) return;
      const { got, bad } = await this.readFiles(files);
      if (bad.length) { this.say('error', `Not a ganttor file: ${bad.join(', ')}`); return; }
      const name = files.map(f => f.name).join(', ');
      if (!got.tickets && !got.team) this.applyPlan(got.plan, name);
      else if (!this.openFresh(got, name)) return;
      this._file = null;
      this.setState({ savedIn: null });
      this.markSaved();
      this.warnIfCycles();
    }

    /** New tickets or a new team. Returns false when the user keeps their unsaved changes instead. */
    openFresh(got, name) {
      if (this.isDirty() && !window.confirm(`Open ${name}? Your unsaved changes will be lost.`)) return false;
      const plan = got.plan || this.keptPlan(!!got.team);
      if (got.tickets) this.useBacklog(PlanFile.readBacklog(got.tickets, this.SPRINT));
      if (got.team) this.useTeam(PlanFile.readTeam(got.team));
      this.setState({ assign: {}, featureFlags: {}, autoRun: null, pendingParent: null, source: name, planFile: null });
      this.say('ok', `Opened ${name}`);
      if (plan) this.applyPlan(plan, name);
      if (plan && !got.plan) {
        this.setState({ planFile: null });
        if (this.state.toast.kind === 'ok') this.say('ok', `Opened ${name} · the plan stays`);
      }
      this.setState({ past: [], future: [] });
      return true;
    }

    /** The current board as a plan, to lay over newly opened tickets or people where they still exist. */
    keptPlan(newTeam) {
      const cur = this.planData();
      if (!cur.gantt.length) return null;
      return {
        gantt: cur.gantt, capacityPlan: newTeam ? [] : cur.capacityPlan, featureFlags: cur.featureFlags,
        sprint: { multiSprint: cur.sprint.multiSprint, crossSprint: cur.sprint.crossSprint }
      };
    }

    planData() {
      return PlanFile.writePlan(this.board(), this.SPRINT, this.rules());
    }

    // The settings the board was planned with go along, so the plan reopens as it was.
    projectData() {
      const s = this.state;
      const sprint = Object.assign({}, this.SPRINT, {
        constraints: s.constraints,
        autoPlan: Object.assign({}, this.SPRINT.autoPlan, s.autoPlanOpts),
        schedule: { taskBufferDays: s.scheduleOpts.taskBufferDays || 0, epicTaxDays: s.scheduleOpts.epicTaxDays || 0 }
      });
      return ProjectFile.build({
        tickets: GraphEdit.exportTickets(sprint, this.SIZES, this.EPICS, this.TICKETS, this.GATES),
        team: { roles: this.ROLE_CATALOG, team: s.people.map(p => ({ id: p.id, name: p.name, roles: p.roles, capacity: p.cap, blocks: p.blocks })) },
        plan: this.planData()
      });
    }

    markSaved() { this._saved = JSON.stringify(this.projectData()); this.forceUpdate(); }
    isDirty() { return this._saved != null && this._saved !== JSON.stringify(this.projectData()); }

    // Where the browser can write files, the first Save asks for a place and later ones update that file. Elsewhere it downloads.
    saveProject = async () => {
      this.setState({ menu: null });
      const data = this.projectData();
      let name = ProjectFile.fileName(this.SPRINT.name);
      if (window.showSaveFilePicker) {
        try {
          name = await this.writeProject(name, data);
        } catch (err) {
          if (err.name !== 'AbortError') this.say('error', `Could not save: ${err.message}`);
          return;
        }
      } else this.download(name, data);
      this._saved = JSON.stringify(data);
      this.setState({ savedIn: name });
      this.say('ok', `Saved ${name}`);
    };

    async writeProject(suggestedName, data) {
      const file = this._file || await window.showSaveFilePicker({ suggestedName, types: [{ description: 'ganttor project', accept: { 'application/json': ['.json'] } }] });
      const out = await file.createWritable();
      await out.write(JSON.stringify(data, null, 2));
      await out.close();
      this._file = file;
      return file.name;
    }

    applyPlan(data, filename) {
      const r = PlanFile.readPlan(data, this.board(), this.SPRINT, (sprint) => this.rules(sprint));
      if (r.error) { this.say('error', `${filename} ${r.error}`); return; }
      this.SPRINT = r.sprint;
      this.nextPid = this.maxNextPid(r.patch.people);
      this.commit(() => r.patch);
      this.setState({ planFile: filename });
      const n = Object.keys(r.patch.assign).length;
      this.say(r.skipped.length || r.gone.length ? 'warn' : 'ok',
        `Loaded ${n} scheduled ticket${n === 1 ? '' : 's'} from ${filename}${r.skipped.length ? ` · skipped ${r.skipped.join(', ')}` : ''}${r.gone.length ? ` · no longer fit: ${r.gone.join(', ')}` : ''}`);
    }

    savePlan = () => {
      const plan = this.planData(), n = plan.gantt.length;
      this.download('sprint-plan.json', Object.assign({ generatedAt: new Date().toISOString() }, plan));
      this.setState({ menu: null });
      this.say('ok', `Exported sprint-plan.json — ${n} scheduled ticket${n === 1 ? '' : 's'}`);
    };

    download(name, json) {
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    componentDidMount() {
      this.loadData().catch(() => this.setState({ source: 'built-in sample data (load failed)' }));
      this._key = (e) => {
        if (e.key === 'Escape') { this.onEscape(e); return; }
        this.onShortcut(e);
      };
      window.addEventListener('keydown', this._key);
      this._closeMenu = (e) => { if (this.state.menu && !e.target.closest('.pop')) this.setState({ menu: null }); };
      document.addEventListener('pointerdown', this._closeMenu);
      const hasFiles = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
      this._fileOver = (e) => { if (hasFiles(e)) e.preventDefault(); };
      this._fileDrop = (e) => { if (hasFiles(e)) { e.preventDefault(); this.openFiles([...e.dataTransfer.files]); } };
      window.addEventListener('dragover', this._fileOver);
      window.addEventListener('drop', this._fileDrop);
      this._onResize = () => { if (this.state.view === 'map') this.forceUpdate(); };
      window.addEventListener('resize', this._onResize);
    }
    componentWillUnmount() {
      window.removeEventListener('keydown', this._key);
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('pointerdown', this._closeMenu);
      window.removeEventListener('dragover', this._fileOver);
      window.removeEventListener('drop', this._fileDrop);
      this.endSplitDrag(true);
      clearTimeout(this._tt);
      clearTimeout(this._st);
    }

    /** Escape closes the topmost thing that is open. */
    onEscape(e) {
      const s = this.state;
      const open = [
        [s.menu, () => this.setState({ menu: null })],
        [s.createTicketOpen, () => this.closeCreateTicket()],
        [s.createPersonOpen, () => this.closeCreatePerson()],
        [s.constraintsOpen, () => this.toggleConstraints()],
        [s.pendingParent, () => this.setState({ pendingParent: null })],
        [s.view !== 'split' && !s.guide, () => this.setView('split')]
      ].find(([is]) => is);
      if (!open) return;
      e.preventDefault();
      open[1]();
    }

    onShortcut(e) {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); this.saveProject(); return; }
      if (!meta || e.key.toLowerCase() !== 'z') return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) this.redo(); else this.undo();
    }

    clampGraphWidth(px, rowW, barW = 6, gMin = 280, tMin = 320) {
      const max = Math.max(gMin, (rowW || 0) - tMin - barW);
      return Math.min(Math.max(px, gMin), max);
    }

    endSplitDrag = (fromUnmount) => {
      if (!this._splitting) return;
      this._splitting = false;
      this._splitRow = null;
      window.removeEventListener('pointermove', this._onSplitMove);
      window.removeEventListener('pointerup', this._onSplitUp);
      window.removeEventListener('pointercancel', this._onSplitUp);
      if (typeof document !== 'undefined') {
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
      if (!fromUnmount) this.setState({ resizingSplit: false });
    };

    _onSplitMove = (e) => {
      if (!this._splitting || !this._splitRow) return;
      const rect = this._splitRow.getBoundingClientRect();
      const w = this.clampGraphWidth(e.clientX - rect.left, rect.width);
      this.setState({ graphWidthPx: w });
    };

    _onSplitUp = () => { this.endSplitDrag(); };

    onSplitPointerDown = (e) => {
      e.preventDefault();
      const row = typeof document !== 'undefined' ? document.getElementById('main-split') : null;
      if (!row) return;
      this._splitRow = row;
      this._splitting = true;
      this.setState({ resizingSplit: true });
      if (e.currentTarget && e.currentTarget.setPointerCapture && e.pointerId != null) {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
      }
      window.addEventListener('pointermove', this._onSplitMove);
      window.addEventListener('pointerup', this._onSplitUp);
      window.addEventListener('pointercancel', this._onSplitUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    };

    /** The board as src/board.js takes it. */
    board(s = this.state) {
      return {
        tickets: this.TICKETS, gates: this.GATES, epics: this.EPICS, people: s.people, assign: s.assign,
        multiSprint: s.multiSprint, featureFlags: s.featureFlags, scheduleOpts: s.scheduleOpts,
        autoPlanOpts: s.autoPlanOpts, autoRun: s.autoRun
      };
    }

    rules(sprint = this.SPRINT) {
      return {
        start: sprint.start || '2026-08-10',
        sprintDays: this.sprintDays(sprint),
        daysOf: (pts) => this.days(pts),
        strict: this.props.strictDependencies ?? true
      };
    }

    visibleTickets() {
      return Board.visible(this.board()).tickets;
    }

    gateRecord(id) {
      return (this.GATES || []).find(g => g.id === id) || null;
    }

    sourceTicket(id) { return this.TICKETS.find(t => t.id === id); }

    ticket(id) {
      return this.visibleTickets().find(t => t.id === id) || this.sourceTicket(id);
    }
    epic(id) { return this.EPICS.find(e => e.id === id); }

    raiseTicketPriority(id) {
      if (!this.state.graphEdit) return;
      const result = EpicPriority.raiseTickets(this.TICKETS, this.GATES, this.EPICS, [id]);
      if (!result.changed) return;
      const extra = result.also.length ? ` · ${result.also.join(', ')} raised` : '';
      this.applyGraphEdit(result.tickets, null, `${id} → ${result.label}${extra}`);
    }

    raiseEpicPriority(id) {
      if (!this.state.graphEdit) return;
      const result = EpicPriority.raiseEpic(this.TICKETS, this.GATES, this.EPICS, id);
      if (!result.changed) return;
      const name = (this.epic(id) && this.epic(id).name) || id;
      const extra = result.also.length ? ` · ${result.also.join(', ')} raised` : '';
      this.applyGraphEdit(result.tickets, null, `${name} → ${result.label}${extra}`, { epics: result.epics });
    }

    lowerTicketPriority(id) {
      if (!this.state.graphEdit) return;
      const result = EpicPriority.lowerTickets(this.TICKETS, this.GATES, this.EPICS, [id]);
      if (!result.changed) return;
      const extra = result.also.length ? ` · ${result.also.join(', ')} lowered` : '';
      this.applyGraphEdit(result.tickets, null, `${id} → ${result.label}${extra}`);
    }

    lowerEpicPriority(id) {
      if (!this.state.graphEdit) return;
      const result = EpicPriority.lowerEpic(this.TICKETS, this.GATES, this.EPICS, id);
      if (!result.changed) return;
      const name = (this.epic(id) && this.epic(id).name) || id;
      const extra = result.also.length ? ` · ${result.also.join(', ')} lowered` : '';
      this.applyGraphEdit(result.tickets, null, `${name} → ${result.label}${extra}`, { epics: result.epics });
    }

    priorityView(epicId) {
      const ep = this.epic(epicId);
      const v = EpicPriority.view(ep && ep.priority);
      const name = (ep && ep.name) || epicId;
      const editing = !!this.state.graphEdit;
      const capped = v.id === 'highest';
      const floored = v.id === 'lowest';
      return {
        priPaths: v.paths,
        priLabel: editing && !capped ? name + ', ' + v.label + ' — raise' : name + ', ' + v.label,
        showPriStep: editing,
        priDownLabel: 'Lower ' + name,
        priDownColor: floored ? '#BDB6A9' : '#514C43',
        priDownCursor: floored ? 'default' : 'pointer',
        onPriority: (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (editing) this.raiseEpicPriority(epicId);
        },
        onPriorityDown: (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (editing) this.lowerEpicPriority(epicId);
        }
      };
    }
    days(pts) { const s = this.SIZES[pts]; return s ? s.d : pts; }
    sprintDays(sprint = this.SPRINT) { return Math.max(3, sprint.days ?? this.props.sprintDays ?? 10); }

    maxNextPid(people) {
      let m = 0;
      (people || []).forEach(p => {
        const n = parseInt(String(p.id || '').replace(/^p/i, ''), 10);
        if (!isNaN(n)) m = Math.max(m, n);
      });
      return m + 1;
    }

    say(kind, msg, opts) {
      clearTimeout(this._tt);
      this._tt = null;
      const sticky = !!(opts && opts.sticky);
      this.setState({ toast: { kind, msg, sticky } });
      if (!sticky) this._tt = setTimeout(() => this.setState({ toast: null }), 3000);
    }

    dismissToast = () => {
      clearTimeout(this._tt);
      this._tt = null;
      this.setState({ toast: null });
    };

    warnIfCycles(tickets, gates) {
      const cycles = GraphEdit.findCycles(tickets || this.TICKETS, gates || this.GATES);
      if (!cycles.length) return false;
      this.say('warn', GraphEdit.formatCycles(cycles), { sticky: true });
      return true;
    }

    commit(fn) {
      this.setState(s => {
        const snap = Board.snapshot(this.board(s));
        const patch = fn(s) || {};
        if (patch.tickets) this.TICKETS = patch.tickets;
        if (patch.gates) this.GATES = Board.cloneGates(patch.gates);
        if (patch.epics) this.EPICS = patch.epics;
        const rest = Object.assign({}, patch);
        delete rest.tickets;
        delete rest.gates;
        delete rest.epics;
        return Object.assign({ past: [...s.past, snap].slice(-80), future: [] }, rest);
      });
    }

    keptSelection(pending, tickets) {
      return pending && (tickets || []).some(t => t.id === pending) ? pending : null;
    }

    /** One step through history. `from` and `to` are 'past' and 'future', or the other way round. */
    travel(from, to, done) {
      const snap = this.state[from][this.state[from].length - 1];
      this.setState(s => {
        const here = Board.snapshot(this.board(s));
        const { tickets, gates, epics, ...board } = Board.snapshot(snap);
        this.TICKETS = tickets;
        this.GATES = gates;
        this.EPICS = epics;
        this.nextPid = this.maxNextPid(board.people);
        return Object.assign(board, {
          [from]: s[from].slice(0, -1),
          [to]: [...s[to], here],
          pendingParent: this.keptSelection(s.pendingParent, tickets)
        });
      });
      if (!this.warnIfCycles()) this.say('info', done);
    }

    undo = () => {
      if (!this.state.past.length) { this.say('info', 'Nothing to undo'); return; }
      this.travel('past', 'future', 'Undone');
    };

    redo = () => {
      if (!this.state.future.length) { this.say('info', 'Nothing to redo'); return; }
      this.travel('future', 'past', 'Redone');
    };

    // The map stretches to its measured width, so it needs a second pass once the new layout is on screen.
    setView(view) {
      this.setState({ view, menu: null }, () => requestAnimationFrame(() => this.forceUpdate()));
    }

    toggleMenu(name) { this.setState(s => ({ menu: s.menu === name ? null : name })); }

    GUIDE = [
      { id: 'backlog', label: 'Shape the backlog', view: 'map' },
      { id: 'team', label: 'Set up the team', view: 'plan' },
      { id: 'checkMap', label: 'Check the map', view: 'map' },
      { id: 'plan', label: 'Plan the work', view: 'split' },
      { id: 'checkPlan', label: 'Check the plan', view: 'split' },
      { id: 'save', label: 'Save or open' }
    ];

    openStep(n) {
      if (this.GUIDE[n - 1].view !== 'map' && this.state.graphEdit) this.toggleGraphEdit();
      if (this.GUIDE[n - 1].id !== 'team') this.setState({ teamEdit: false });
      this.setState({ guide: true, guideStep: n });
      this.setView(this.GUIDE[n - 1].view || this.state.view);
    }

    toggleGuide = () => {
      if (!this.state.guide) { this.openStep(this.state.guideStep); return; }
      this.setState({ guide: false });
      this.setView('split');
    };

    toggleGraphEdit = () => {
      this.setState(s => {
        const graphEdit = !s.graphEdit;
        return {
          graphEdit,
          pendingParent: null,
          createTicketOpen: graphEdit ? s.createTicketOpen : false,
          createDraft: graphEdit ? s.createDraft : null
        };
      });
    };

    toggleTeamEdit = () => {
      this.setState(s => (s.teamEdit ? { teamEdit: false } : { teamEdit: true, blockEdit: false, ganttAxis: 'team' }));
    };

    toggleBlockEdit = () => { this.setState(s => ({ blockEdit: s.teamEdit && !s.blockEdit })); };

    sizeKeys() {
      return Object.keys(this.SIZES || {})
        .map(k => +k)
        .filter(n => !isNaN(n))
        .sort((a, b) => a - b);
    }

    openCreateTicket = () => {
      if (!this.state.graphEdit) return;
      const epic = (this.EPICS[0] && this.EPICS[0].id) || '';
      const suggestedId = GraphEdit.suggestTicketId(this.TICKETS, epic);
      const keys = this.sizeKeys();
      this.setState({
        createTicketOpen: true,
        createDraft: {
          id: suggestedId,
          suggestedId,
          epic,
          title: '',
          pts: keys[0] || 1,
          roles: {},
          features: {},
          deps: {}
        }
      });
    };

    closeCreateTicket = () => {
      this.setState({ createTicketOpen: false, createDraft: null });
    };

    stopCreateTicketBubble = (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
    };

    patchCreateDraft(patch) {
      this.setState(s => {
        if (!s.createDraft) return null;
        return { createDraft: Object.assign({}, s.createDraft, patch) };
      });
    }

    onCreateEpic = (e) => {
      const epic = e && e.target ? e.target.value : '';
      this.setState(s => {
        const d = s.createDraft;
        if (!d) return null;
        const next = Object.assign({}, d, { epic });
        if (d.id === d.suggestedId) {
          const suggestedId = GraphEdit.suggestTicketId(this.TICKETS, epic);
          next.suggestedId = suggestedId;
          next.id = suggestedId;
        }
        return { createDraft: next };
      });
    };

    onCreateId = (e) => {
      this.patchCreateDraft({ id: e && e.target ? e.target.value : '' });
    };

    onCreateTitle = (e) => {
      this.patchCreateDraft({ title: e && e.target ? e.target.value : '' });
    };

    onCreatePts = (e) => {
      const v = e && e.target ? +e.target.value : 1;
      this.patchCreateDraft({ pts: isNaN(v) ? 1 : v });
    };

    toggleCreateFlag(field, name, on) {
      this.setState(s => {
        const d = s.createDraft;
        if (!d) return null;
        const map = Object.assign({}, d[field] || {});
        map[name] = !!on;
        const next = Object.assign({}, d);
        next[field] = map;
        return { createDraft: next };
      });
    }

    submitCreateTicket = () => {
      const d = this.state.createDraft;
      if (!d) return;
      const pick = (map) => Object.keys(map || {}).filter(k => map[k]);
      const { tickets, error } = GraphEdit.createTicket(this.TICKETS, {
        id: d.id,
        epic: d.epic,
        title: d.title,
        pts: d.pts,
        roles: pick(d.roles),
        features: pick(d.features),
        deps: pick(d.deps)
      }, {
        epicIds: this.EPICS.map(e => e.id),
        sizeKeys: this.sizeKeys()
      });
      if (error) { this.say('error', error); return; }
      const id = String(d.id || '').trim();
      this.closeCreateTicket();
      this.applyGraphEdit(tickets, null, `Created ${id}`);
    };

    onGraphBgClick = () => {
      if (this.state.pendingParent) this.setState({ pendingParent: null });
    };

    onScheduleDays(key, raw) {
      const v = SprintHorizon.wholeDays(raw);
      const s = this.state;
      if (v === ((s.scheduleOpts && s.scheduleOpts[key]) || 0)) return;
      const [name, setting] = key === 'taskBufferDays' ? ['Buffer', 'buffer'] : ['Switch tax', 'tax'];
      if (s.autoRun) { this.replan({ [setting]: v }, `${name} ${v}d`); return; }
      const { gone, ...patch } = Board.reschedule(this.board(), this.rules(), { [key]: v });
      this.commit(() => patch);
      if (gone.length) this.say('warn', `${name} ${v}d · ${gone.join(', ')} left the board`);
      else this.say('ok', `${name} ${v}d`);
    }

    applyGraphEdit(nextTickets, addedDep, okMsg, extra) {
      const patch = Object.assign({ gates: this.GATES, assign: this.state.assign }, extra, { tickets: nextTickets });
      const { assign, returned } = Board.refresh(Object.assign(this.board(), patch), this.rules(), addedDep);
      this.commit(() => Object.assign(patch, { assign }));
      if (this.warnIfCycles(nextTickets)) return;
      if (returned.length) {
        this.say('info', `${okMsg} · ${returned.join(', ')} returned to the graph`);
      } else {
        this.say('ok', okMsg);
      }
    }

    splitSelected() {
      const id = this.state.pendingParent;
      if (!id) return;
      const { tickets, gates, error, firstId, secondId } = GraphEdit.splitTicket(this.TICKETS, id, this.SIZES, this.GATES);
      if (error) { this.say('error', error); return; }
      const assign = Object.assign({}, this.state.assign);
      if (assign[id]) {
        assign[firstId] = assign[id];
        delete assign[id];
      }
      this.applyGraphEdit(tickets, null, `Split ${id} → ${firstId} + ${secondId}`, {
        assign: assign,
        gates: gates,
        pendingParent: firstId
      });
    }

    makeGate() {
      const id = this.state.pendingParent;
      const src = this.sourceTicket(id);
      if (!src || !(src.deps || []).length) return;
      const title = window.prompt('Gate title', 'Gate');
      if (title == null) return;
      const name = title.trim();
      if (!name) { this.say('error', 'A gate needs a title'); return; }
      const r = GraphEdit.createGate(this.TICKETS, this.GATES, id, name);
      if (r.error === 'cycle') { this.say('error', 'Would cycle'); return; }
      if (r.error) { this.say('error', r.error); return; }
      this.applyGraphEdit(r.tickets, null, `${name} replaces ${id}'s dependencies`, { gates: r.gates, pendingParent: null });
    }

    onGraphTicketClick(id) {
      const pending = this.state.pendingParent;
      const pendingIsGate = !!(pending && this.gateRecord(pending));
      const targetIsGate = !!this.gateRecord(id);
      if (!pending) {
        this.setState({ pendingParent: id });
        this.say('info', targetIsGate ? `${id} selected · click a ticket that needs it` : `${id} selected · click a child`);
        return;
      }
      if (pending === id) {
        this.setState({ pendingParent: null });
        this.say('info', 'Selection cleared');
        return;
      }
      if (pendingIsGate && targetIsGate) {
        this.say('info', 'Select a ticket that needs this gate');
        return;
      }
      const parentId = targetIsGate ? id : (pendingIsGate ? pending : pending);
      const childId = targetIsGate ? pending : id;
      if (targetIsGate && pendingIsGate) return;
      const { tickets: next, error } = GraphEdit.addDep(this.TICKETS, parentId, childId, this.GATES);
      if (error === 'self') { this.say('error', 'Cannot depend on itself'); return; }
      if (error === 'cycle') { this.say('error', `Would cycle: ${pending} → … → ${id}`); return; }
      if (error === 'duplicate') { this.say('info', 'Already depends'); return; }
      this.setState({ pendingParent: null });
      this.applyGraphEdit(next, { parentId: parentId, childId: childId }, `${childId} now needs ${parentId}`);
    }

    stepEstimate(id, dir) {
      const t = this.ticket(id);
      if (!t) return;
      const nextPts = GraphEdit.stepPts(t.pts, this.SIZES, dir);
      if (nextPts === t.pts) return;
      const next = GraphEdit.setPts(this.TICKETS, id, nextPts);
      this.applyGraphEdit(next, null, `${id} → ${nextPts} pts`);
    }

    onEdgeClick(parentId, childId, e) {
      if (e) { e.stopPropagation(); e.preventDefault(); }
      if (!this.state.graphEdit) return;
      const gate = this.gateRecord(childId);
      if (gate) {
        if ((gate.deps || []).indexOf(parentId) < 0) {
          this.say('info', 'Bridged dependency — re-enable features to edit');
          return;
        }
        const gates = Board.cloneGates(this.GATES).map(g => g.id === childId
          ? Object.assign({}, g, { deps: g.deps.filter(d => d !== parentId) })
          : g);
        this.applyGraphEdit(this.TICKETS, null, `${childId} no longer needs ${parentId}`, { gates });
        return;
      }
      const src = this.sourceTicket(childId);
      if (!src || (src.deps || []).indexOf(parentId) < 0) {
        this.say('info', 'Bridged dependency — re-enable features to edit');
        return;
      }
      const next = GraphEdit.removeDep(this.TICKETS, parentId, childId);
      this.applyGraphEdit(next, null, `${childId} no longer needs ${parentId}`);
    }

    downloadTickets = () => {
      const all = this.TICKETS;
      const sprint = Object.assign({}, this.SPRINT, { constraints: this.state.constraints });
      this.download('tickets.json', GraphEdit.exportTickets(sprint, this.SIZES, this.EPICS, all, this.GATES));
      this.setState({ menu: null });
      this.say('ok', `Exported tickets.json — ${all.length} ticket${all.length === 1 ? '' : 's'}`);
    };

    clearAll = () => {
      this.setState({ menu: null });
      if (!Object.keys(this.state.assign).length) { this.say('info', 'Board is already empty'); return; }
      this.commit(() => ({ assign: {}, autoRun: null }));
      this.say('info', 'Board cleared — ⌘Z to bring it back');
    };

    toggleConstraints = () => { this.setState(s => ({ constraintsOpen: !s.constraintsOpen })); };
    resetConstraints = () => { this.setState({ constraints: Constraints.normalize() }); };
    setAllConstraints(on) {
      this.setState(s => {
        const next = {};
        Object.keys(s.constraints).forEach(k => { next[k] = Object.assign({}, s.constraints[k], { on }); });
        return { constraints: next };
      });
    }
    allConstraints = () => this.setAllConstraints(true);
    noConstraints = () => this.setAllConstraints(false);
    setConstraint(kind, patch) {
      this.setState(s => ({
        constraints: Object.assign({}, s.constraints, { [kind]: Object.assign({}, s.constraints[kind], patch) })
      }));
    }

    autoPlan = () => {
      PlanDiagram.open({
        settings: this.planSettings(),
        compute: (set) => Board.autoPlans(this.board(), this.rules(), set),
        apply: (mode, plan, set) => this.applyAutoPlan(mode, plan, set)
      });
    };

    planSettings() {
      const s = this.state;
      return {
        gain: s.autoPlanOpts.switchGainDays,
        buffer: (s.scheduleOpts && s.scheduleOpts.taskBufferDays) || 0,
        tax: (s.scheduleOpts && s.scheduleOpts.epicTaxDays) || 0,
        multi: !!s.multiSprint
      };
    }

    // A header setting changed on an auto-planned board: run the same mode again with it.
    replan(patch, note) {
      const set = Object.assign(this.planSettings(), patch);
      const mode = this.state.autoRun.mode;
      this.applyAutoPlan(mode, Board.autoPlans(this.board(), this.rules(), set).picks[mode], set, note);
    }

    onGainDays = (e) => {
      const v = parseFloat(e.target.value);
      if (!(v >= 0) || v === this.state.autoPlanOpts.switchGainDays) return;
      this.replan({ gain: v }, `Gain ${v}d`);
    };

    skipNote(skipped) {
      const more = skipped.length > 3 ? `, +${skipped.length - 3} more` : '';
      return skipped.length
        ? ` · ${skipped.length} left: ${skipped.slice(0, 3).map(x => `${x.id} (${x.hint})`).join(', ')}${more}`
        : '';
    }

    applyAutoPlan(mode, plan, set, note) {
      const s = this.state;
      const { planned, skipped, assign } = plan.res;
      const left = this.skipNote(skipped);
      const was = s.scheduleOpts || {};
      const changed = set.buffer !== (was.taskBufferDays || 0) || set.tax !== (was.epicTaxDays || 0) || set.multi !== !!s.multiSprint || !!note;
      const autoPlanOpts = Object.assign({}, s.autoPlanOpts, { switchGainDays: set.gain });
      if (!planned.length && !changed) {
        this.setState({ autoPlanOpts });
        this.say('info', skipped.length ? `Auto-plan placed nothing${left}` : 'No unassigned tickets to auto-plan');
        return;
      }
      const placed = new Set(planned.concat(s.autoRun ? s.autoRun.ids : []));
      const autoRun = { mode, ids: Object.keys(assign).filter(id => placed.has(id)) };
      this.commit(() => ({ assign, multiSprint: set.multi, scheduleOpts: Object.assign({}, was, { taskBufferDays: set.buffer, epicTaxDays: set.tax }), autoPlanOpts, autoRun }));
      const name = PlanModes.MODES.find(m => m.id === mode).label;
      this.say(skipped.length ? 'warn' : 'ok', `${note ? note + ' · ' : ''}${name}: planned ${planned.length} ticket${planned.length === 1 ? '' : 's'}${left}`);
    }

    toggleMultiSprint = () => {
      const s = this.state;
      if (!s.multiSprint) {
        this.commit(() => ({ multiSprint: true }));
        this.say('info', 'Multi sprint on — tickets that cannot fit shift to the next sprint');
        return;
      }
      const assign = Board.firstSprintOnly(this.board(), this.rules());
      const n = Object.keys(s.assign).length - Object.keys(assign).length;
      this.commit(() => ({ multiSprint: false, assign }));
      this.say('info', n ? `Multi sprint off — ${n} ticket${n === 1 ? '' : 's'} returned to the graph` : 'Multi sprint off');
    };

    // Crossing changes only placement. Turning it on keeps every ticket where it is.
    // Turning it off re-packs, so a ticket that needed the crossing leaves the board and is named.
    toggleCrossSprint = () => {
      const on = !(this.state.scheduleOpts && this.state.scheduleOpts.crossSprint);
      const { gone, scheduleOpts, assign } = Board.reschedule(this.board(), this.rules(), { crossSprint: on });
      if (on) {
        this.commit(() => ({ scheduleOpts }));
        this.say('info', 'Sprint crossing on — a ticket may end in the next sprint');
        return;
      }
      this.commit(() => ({ scheduleOpts, assign }));
      if (gone.length) this.say('warn', `Sprint crossing off · ${gone.join(', ')} left the board`);
      else this.say('ok', 'Sprint crossing off');
    };

    zoomOut = () => {
      this.setState(s => ({ ganttDayPx: SprintHorizon.stepDayPx(s.ganttDayPx, -1) }));
    };
    zoomIn = () => {
      this.setState(s => ({ ganttDayPx: SprintHorizon.stepDayPx(s.ganttDayPx, 1) }));
    };
    showTeamAxis = () => { this.setState({ ganttAxis: 'team' }); };
    showEpicAxis = () => { this.setState({ ganttAxis: 'epic', teamEdit: false }); };
    graphZoomOut = () => {
      this.setState(s => ({ graphZoom: SprintHorizon.stepGraphZoom(s.graphZoom, -1) }));
    };
    graphZoomIn = () => {
      this.setState(s => ({ graphZoom: SprintHorizon.stepGraphZoom(s.graphZoom, 1) }));
    };

    plan(t, pid) {
      return Board.plan(this.board(), this.rules(), t, pid);
    }

    setFeatureFlag = (name, on) => {
      this.commit(s => Board.setFeature(this.board(s), this.rules(), name, on));
      this.say('ok', on ? `Feature “${name}” on` : `Feature “${name}” off`);
    };

    drop = (pid) => {
      const t = this.ticket(this.state.dragId);
      this.setState({ overRow: null, dragId: null });
      if (!t || this.state.assign[t.id]) return;
      const r = this.plan(t, pid);
      if (r.error) {
        this.say('error', r.error);
        clearTimeout(this._st);
        this.setState({ shake: pid });
        this._st = setTimeout(() => this.setState({ shake: null }), 520);
        return;
      }
      const p = this.state.people.find(x => x.id === pid);
      this.commit(s => ({
        assign: Object.assign({}, s.assign, { [t.id]: SprintHorizon.take(pid, r) }),
        autoRun: s.autoRun && { mode: s.autoRun.mode, ids: s.autoRun.ids.filter(id => id !== t.id) }
      }));
      const when = SprintHorizon.dayLabel(r.start, this.sprintDays());
      this.say(r.warn ? 'warn' : 'ok', `${t.id} → ${p.name.trim().split(' ')[0]}, ${when}${r.warn ? ' · dependency not scheduled yet' : ''}`);
    };

    unassign(id) {
      const { assign, removed } = Board.unassign(this.board(), this.rules(), id);
      this.commit(() => ({ assign }));
      const extra = [...removed].filter(x => x !== id);
      this.say('info', extra.length
        ? `${id} returned to the graph · also ${extra.join(', ')}`
        : `${id} returned to the graph`);
    }

    addPerson = () => {
      if (!this.state.teamEdit) return;
      this.setState({ createPersonOpen: true, createPersonDraft: { name: 'New teammate', roles: {} } });
    };

    closeCreatePerson = () => {
      this.setState({ createPersonOpen: false, createPersonDraft: null });
    };

    onCreatePersonName = (e) => {
      const name = e && e.target ? e.target.value : '';
      this.setState(s => s.createPersonDraft
        ? { createPersonDraft: Object.assign({}, s.createPersonDraft, { name }) }
        : null);
    };

    toggleCreatePersonRole(name, on) {
      this.setState(s => {
        const d = s.createPersonDraft;
        if (!d) return null;
        const roles = Object.assign({}, d.roles);
        roles[name] = !!on;
        return { createPersonDraft: Object.assign({}, d, { roles }) };
      });
    }

    submitCreatePerson = () => {
      const d = this.state.createPersonDraft;
      if (!d) return;
      const id = 'p' + (this.nextPid++);
      const name = String(d.name || '').trim() || 'New teammate';
      const roles = Object.keys(d.roles).filter(k => d.roles[k]);
      this.closeCreatePerson();
      this.commit(s => ({ people: [...s.people, { id, name, roles, cap: 20, blocks: [] }] }));
      this.say('info', 'Teammate added — set their capacity');
    };

    editPerson(pid, patch) {
      if (!this.state.teamEdit) return;
      this.commit(s => ({ people: s.people.map(p => (p.id === pid ? Object.assign({}, p, patch) : p)) }));
    }

    /** Roles and blocked days decide what a person can take, so the board is checked again. */
    changePerson(pid, patch) {
      if (!this.state.teamEdit) return;
      const { people, assign, gone, moved } = Board.changePerson(this.board(), this.rules(), pid, patch);
      this.commit(() => ({ people, assign }));
      const notes = [];
      if (gone.length) notes.push(`${gone.join(', ')} left the board`);
      if (moved.length) notes.push(`${moved.join(', ')} moved to another day`);
      if (notes.length) this.say(gone.length ? 'warn' : 'info', notes.join(' · '));
    }

    togglePersonRole(p, name, on) {
      const others = (p.roles || []).filter(r => r !== name);
      this.changePerson(p.id, { roles: on ? [...others, name] : others });
    }

    removePerson(pid) {
      if (!this.state.teamEdit) return;
      this.commit(s => Board.removePerson(this.board(s), this.rules(), pid));
      this.say('info', 'Teammate removed — their tickets went back to the graph');
    }

    initials(name) {
      const parts = name.trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return '—';
      return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    /** The graph's geometry, spread over the screen in the Map view when not zoomed. */
    graph(tickets, gates) {
      const g = GraphLayout.layout({ tickets, gates, epics: this.EPICS, scale: this.props.nodeScale ?? 1 });
      if (this.state.view !== 'map' || (this.state.graphZoom || 1) !== 1) return g;
      const el = document.getElementById('graph-scroll');
      const padX = 44; // matches padding: 0 22px on the scroll container
      return GraphLayout.stretch(g, el ? el.clientWidth - padX : 0);
    }

    /** Everything the views need for one render, worked out once. */
    model() {
      const s = this.state;
      const board = this.board();
      const rules = this.rules();
      const { tickets, gates } = Board.visible(board);
      const sprint = rules.sprintDays;
      const sprints = Board.shownSprints(board, rules);
      const dates = SprintHorizon.workingDays(rules.start, sprint * sprints);
      const isos = dates.map(SprintHorizon.isoDate);
      const planDates = Board.planDates(board, rules);
      const placed = { assign: s.assign, people: s.people, gates, dates: planDates };
      const ticketOf = (id) => tickets.find(t => t.id === id) || this.sourceTicket(id);
      const depFinish = (id) => {
        const dep = SprintHorizon.dependencyEnd(id, placed);
        return dep.unmet.length ? null : dep.end;
      };
      const priority = EpicPriority.audit(this.TICKETS, this.GATES, this.EPICS);
      const levelOf = (id) => EpicPriority.ofTicket(this.sourceTicket(id), this.EPICS).label;
      const found = Constraints.analyze({
        config: s.constraints, tickets, gates, people: s.people, assign: s.assign, sprintDays: sprint,
        daysOf: rules.daysOf, dates: planDates, priority: { problem: priority.problem, levelOf }
      });
      const showOf = {};
      Constraints.KINDS.forEach(k => { showOf[k.id] = k.show; });
      return {
        state: s, hover: s.hover, source: { tickets: this.TICKETS }, epics: this.EPICS, sizes: this.SIZES,
        roleCatalog: this.ROLE_CATALOG || [], tickets, gates, graph: this.graph(tickets, gates),
        sprint, sprints, totalDays: sprint * sprints, dates, isos, dayPx: s.ganttDayPx || 58,
        ticketOf, depFinish, depMet: (id) => depFinish(id) != null, priority, levelOf, found,
        showOf, shown: (where, id) => found.filter(f => showOf[f.kind] === where && f.id === id),
        late: (id) => {
          const bad = Board.unmetDeps(ticketOf(id), s.assign[id].start, placed);
          return bad.length ? `Overlaps or precedes ${bad.join(', ')}` : null;
        },
        usedBy: (pid) => Object.keys(s.assign).filter(id => s.assign[id].personId === pid).reduce((n, id) => n + ticketOf(id).pts, 0),
        capOf: (p) => SprintHorizon.horizonCap(p, sprints, sprint, isos),
        hueOf: (epicId) => (this.epic(epicId) || {}).hue ?? 40,
        avatar: (i) => this.AVATARS[i % this.AVATARS.length],
        initials: (name) => this.initials(name)
      };
    }

    renderVals() {
      const m = this.model();
      return Object.assign({ sprintName: this.SPRINT.name, appVersion: this.state.version || '' },
        GraphView.view(m, this), GanttView.view(m, this), GuideView.view(m, this), ChromeView.view(m, this));
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
