/**
 * Opens the real page logic without a browser: runs the scripts index.html lists, in that order,
 * then evaluates its inline component the way runtime.js does. Drive it through `vals()`,
 * the same values and handlers the template renders.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.join(__dirname, '..', '..');

/** `files` overrides what a data URL returns, e.g. { './data/sprint-plan.json': plan }. */
async function openApp({ root = REPO, files = {}, props = {} } = {}) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const downloads = [];
  const listeners = {};
  let blob = null;

  globalThis.window = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
    prompt: () => 'Test gate',
    confirm: () => true
  };
  globalThis.document = {
    getElementById: () => null,
    addEventListener() {},
    removeEventListener() {},
    createElement: () => ({ click() { downloads.push({ name: this.download, blob }); }, remove() {} }),
    body: { appendChild() {}, style: {} }
  };
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.setTimeout = () => 0; // toasts never expire, so a test can read them
  URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
  URL.revokeObjectURL = () => {};
  globalThis.fetch = async (url) => {
    if (files[url]) return { ok: true, json: async () => JSON.parse(JSON.stringify(files[url])) };
    const file = path.join(root, url);
    if (!fs.existsSync(file)) return { ok: false, status: 404 };
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };

  for (const [, src] of html.matchAll(/<script src="\.\/(src\/[^"]+)"/g)) {
    vm.runInThisContext(fs.readFileSync(path.join(root, src), 'utf8'), { filename: src });
  }

  class DCLogic {
    constructor(p) { this.props = p; this.state = {}; }
    setState(update, cb) {
      const patch = typeof update === 'function' ? update(this.state) : update;
      this.state = Object.assign({}, this.state, patch);
      if (cb) cb();
    }
    forceUpdate() {}
  }
  const inline = /<script[^>]*data-dc-script[^>]*>([\s\S]*?)<\/script>/.exec(html)[1];
  const Component = new Function('DCLogic', inline + '\n;return Component;')(DCLogic);
  const app = new Component(props);
  app.componentDidMount = app.componentDidMount.bind(app);
  const load = app.loadData.bind(app);
  let loaded;
  app.loadData = () => (loaded = load());
  app.componentDidMount();
  await loaded;

  const vals = () => app.renderVals();
  return {
    app,
    vals,
    node: (id) => vals().nodes.find(n => n.id === id),
    bar: (id) => vals().rows.flatMap(r => r.bars).find(b => b.id === id),
    rule: (label) => vals().planRules.find(r => r.label === label),
    /** Choose files with Open. `files` is { name: json }. */
    open: (files) => app.openFiles(Object.entries(files).map(([name, json]) => ({ name, text: async () => JSON.stringify(json) }))),
    toast: () => vals().toast,
    drag(id, personId) {
      this.node(id).onDragStart({ dataTransfer: {}, preventDefault() {} });
      const over = { preventDefault() {}, dataTransfer: {} };
      vals().rows.find(r => r.id === personId).onDragOver(over);
      vals().rows.find(r => r.id === personId).onDrop(over);
    },
    /** Click Auto-plan, then Apply on one mode, with optional settings changed on the diagram. */
    autoPlan(mode = 'default', change = {}) {
      globalThis.PlanDiagram.open = ({ settings, compute, apply }) => {
        const set = Object.assign({}, settings, change);
        apply(mode, compute(set).picks[mode], set);
      };
      vals().autoPlan();
    },
    press: (key, mods = {}) => listeners.keydown(Object.assign({ key, preventDefault() {}, target: {} }, mods)),
    async saved() {
      const d = downloads[downloads.length - 1];
      return { name: d.name, json: JSON.parse(await d.blob.text()) };
    }
  };
}

module.exports = { openApp };
