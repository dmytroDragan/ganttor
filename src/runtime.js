/**
 * Clean-room React 18 runtime for the <x-dc> template in index.html.
 * Supports <helmet>, <sc-if>, <sc-for>, {{ dotted.path }} placeholders,
 * style-hover/style-focus/style-active pseudo rules, and the DCLogic base class.
 */
(function (root) {
  const ATTR_MAP = {
    class: 'className', for: 'htmlFor', spellcheck: 'spellCheck', tabindex: 'tabIndex',
    readonly: 'readOnly', maxlength: 'maxLength', viewbox: 'viewBox',
    'stroke-width': 'strokeWidth', 'stroke-dasharray': 'strokeDasharray',
    'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin',
    onclick: 'onClick', onchange: 'onChange', oninput: 'onInput',
    ondragstart: 'onDragStart', ondragend: 'onDragEnd', ondragover: 'onDragOver',
    ondragleave: 'onDragLeave', ondrop: 'onDrop', onmouseenter: 'onMouseEnter',
    onmouseleave: 'onMouseLeave', onpointerdown: 'onPointerDown', onpointermove: 'onPointerMove',
    onpointerup: 'onPointerUp', onkeydown: 'onKeyDown', onkeyup: 'onKeyUp',
    onfocus: 'onFocus', onblur: 'onBlur', onsubmit: 'onSubmit'
  };
  const PSEUDO = [
    ['style-hover', ':hover'],
    ['style-focus', ':focus'],
    ['style-active', ':active']
  ];
  const SINGLE_EXPR = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  const ANY_EXPR = /\{\{\s*([^}]+?)\s*\}\}/g;
  const SPLIT_EXPR = /(\{\{\s*[^}]+?\s*\}\})/g;
  const hasOwn = Object.prototype.hasOwnProperty;

  function lookupRoot(scope, key) {
    let cur = scope;
    while (cur && cur !== Object.prototype) {
      if (hasOwn.call(cur, key)) return cur[key];
      cur = Object.getPrototypeOf(cur);
    }
    return undefined;
  }

  function resolvePath(scope, expr) {
    const parts = String(expr || '').trim().split('.');
    let cur = lookupRoot(scope, parts[0]);
    for (let i = 1; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object' || !hasOwn.call(cur, parts[i])) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function interpolate(raw, scope) {
    const single = SINGLE_EXPR.exec(raw);
    if (single) return resolvePath(scope, single[1]);
    return raw.replace(ANY_EXPR, (_, expr) => {
      const val = resolvePath(scope, expr);
      return val == null ? '' : String(val);
    });
  }

  function parseStyle(cssText) {
    const out = {};
    if (!cssText) return out;
    const parts = String(cssText).split(';');
    for (let i = 0; i < parts.length; i++) {
      const colon = parts[i].indexOf(':');
      if (colon < 0) continue;
      const key = parts[i].slice(0, colon).trim();
      const val = parts[i].slice(colon + 1).trim();
      if (!key || !val) continue;
      const prop = key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      out[prop] = val;
    }
    return out;
  }

  function importantCss(cssText) {
    return String(cssText || '')
      .split(';')
      .map(s => s.trim())
      .filter(s => s && !s.includes('{{'))
      .map(s => (/!important\s*$/i.test(s) ? s : s + ' !important'))
      .join('; ');
  }

  function stripBraces(raw) {
    const m = SINGLE_EXPR.exec(raw || '');
    return m ? m[1].trim() : String(raw || '').trim();
  }

  function compileText(text) {
    if (!text.includes('{{')) return text;
    const parts = [];
    const tokens = text.split(SPLIT_EXPR);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      const m = SINGLE_EXPR.exec(tok);
      parts.push(m ? { expr: m[1].trim() } : tok);
    }
    return { kind: 'text', parts };
  }

  function collectPseudo(el, ctx) {
    let cls = null;
    for (let i = 0; i < PSEUDO.length; i++) {
      const [attr, pseudo] = PSEUDO[i];
      const raw = el.getAttribute(attr);
      if (!raw) continue;
      const decls = importantCss(raw);
      if (!decls) continue;
      if (!cls) cls = 'dc-s' + (ctx.seq++);
      ctx.rules.push(`.${cls}${pseudo} { ${decls} }`);
    }
    return cls;
  }

  function compileAttrs(el) {
    const attrs = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      const low = a.name.toLowerCase();
      if (low.startsWith('hint-placeholder-') || low.startsWith('style-')) continue;
      const name = ATTR_MAP[low] || a.name;
      const dynamic = a.value.includes('{{');
      const staticStyle = name === 'style' && !dynamic ? parseStyle(a.value) : null;
      attrs.push({ name, raw: a.value, dynamic, staticStyle });
    }
    return attrs;
  }

  function compileChildren(el, ctx) {
    const out = [];
    for (let c = el.firstChild; c; c = c.nextSibling) {
      const compiled = compileNode(c, ctx);
      if (compiled !== null) out.push(compiled);
    }
    return out;
  }

  function compileNode(node, ctx) {
    if (node.nodeType === 3) return compileText(node.nodeValue);
    if (node.nodeType !== 1) return null;
    const tag = node.tagName.toLowerCase();
    if (tag === 'helmet') return null;
    if (tag === 'sc-if') {
      return { kind: 'if', expr: stripBraces(node.getAttribute('value')), children: compileChildren(node, ctx) };
    }
    if (tag === 'sc-for') {
      return {
        kind: 'for',
        expr: stripBraces(node.getAttribute('list')),
        as: node.getAttribute('as'),
        children: compileChildren(node, ctx)
      };
    }
    return {
      kind: 'el',
      tag,
      stateClass: collectPseudo(node, ctx),
      attrs: compileAttrs(node),
      children: compileChildren(node, ctx)
    };
  }

  function assignAttr(props, a, tag, scope) {
    if (a.staticStyle) { props.style = a.staticStyle; return; }
    const val = a.dynamic ? interpolate(a.raw, scope) : a.raw;
    if (a.name === 'style') { props.style = parseStyle(val); return; }
    if (a.name === 'checked') { props.checked = !!val; return; }
    if (a.name === 'value' && (tag === 'input' || tag === 'select')) { props.value = val == null ? '' : val; return; }
    if (a.name === 'className') { if (val) props.className = String(val); return; }
    if (val !== undefined) props[a.name] = val;
  }

  function buildProps(node, scope, key) {
    const props = key == null ? {} : { key };
    for (let i = 0; i < node.attrs.length; i++) assignAttr(props, node.attrs[i], node.tag, scope);
    if (node.stateClass) {
      props.className = props.className ? props.className + ' ' + node.stateClass : node.stateClass;
    }
    return props;
  }

  function renderText(R, node, scope, key) {
    const out = [];
    for (let i = 0; i < node.parts.length; i++) {
      const p = node.parts[i];
      if (typeof p === 'string') { out.push(p); continue; }
      const val = resolvePath(scope, p.expr);
      out.push(R.createElement('span', { key: `${key}-t${i}` }, val == null ? '' : String(val)));
    }
    return out;
  }

  function renderList(R, nodes, scope, prefix) {
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      const rendered = renderNode(R, nodes[i], scope, `${prefix}-${i}`);
      if (Array.isArray(rendered)) {
        for (let j = 0; j < rendered.length; j++) out.push(rendered[j]);
      } else if (rendered !== null && rendered !== undefined) {
        out.push(rendered);
      }
    }
    return out;
  }

  function renderNode(R, node, scope, key) {
    if (typeof node === 'string') return node;
    if (node.kind === 'text') return renderText(R, node, scope, key);
    if (node.kind === 'if') {
      if (!resolvePath(scope, node.expr)) return null;
      return R.createElement(R.Fragment, { key }, ...renderList(R, node.children, scope, key));
    }
    if (node.kind === 'for') {
      const list = resolvePath(scope, node.expr);
      if (!Array.isArray(list) || !list.length) return null;
      return list.map((item, idx) => {
        const sub = Object.assign(Object.create(scope), { [node.as]: item });
        return R.createElement(R.Fragment, { key: `${key}-i${idx}` }, ...renderList(R, node.children, sub, `${key}-i${idx}`));
      });
    }
    const props = buildProps(node, scope, key);
    if (!node.children.length) return R.createElement(node.tag, props);
    return R.createElement(node.tag, props, ...renderList(R, node.children, scope, key));
  }

  function readDefaults(scriptEl) {
    const raw = scriptEl.getAttribute('data-props');
    if (!raw) return {};
    const spec = JSON.parse(raw);
    const out = {};
    Object.keys(spec).forEach(k => {
      if (spec[k] && hasOwn.call(spec[k], 'default')) out[k] = spec[k].default;
    });
    return out;
  }

  function moveHelmet(tplEl) {
    const helmet = tplEl.querySelector('helmet');
    if (!helmet) return;
    while (helmet.firstChild) document.head.appendChild(helmet.firstChild);
    helmet.remove();
  }

  function makeLogicClass() {
    return class DCLogic {
      constructor(props) {
        this.props = props;
        this.state = {};
        this._schedule = null;
      }
      setState(update, cb) {
        const patch = typeof update === 'function' ? update(this.state, this.props) : update;
        if (patch == null) { if (cb) cb(); return; }
        this.state = Object.assign({}, this.state, patch);
        if (this._schedule) this._schedule(cb);
      }
      forceUpdate(cb) {
        if (this._schedule) this._schedule(cb);
      }
    };
  }

  function mount() {
    const R = root.React;
    const RDOM = root.ReactDOM;
    const tplEl = document.querySelector('x-dc');
    const scriptEl = document.querySelector('script[data-dc-script]');
    if (!R || !RDOM || !tplEl || !scriptEl) return;

    moveHelmet(tplEl);
    const ctx = { seq: 0, rules: [] };
    const tree = compileChildren(tplEl, ctx);
    if (ctx.rules.length) {
      const style = document.createElement('style');
      style.textContent = ctx.rules.join('\n');
      document.head.appendChild(style);
    }

    const defaults = readDefaults(scriptEl);
    const DCLogic = makeLogicClass();
    const LogicComponent = new Function('DCLogic', scriptEl.textContent + '\n;return Component;')(DCLogic);

    class Host extends R.Component {
      constructor(props) {
        super(props);
        this.logic = new LogicComponent(props);
        this._mounted = false;
        this.logic._schedule = (cb) => { if (this._mounted) this.forceUpdate(cb); };
      }
      componentDidMount() {
        this._mounted = true;
        if (typeof this.logic.componentDidMount === 'function') this.logic.componentDidMount();
      }
      componentWillUnmount() {
        this._mounted = false;
        if (typeof this.logic.componentWillUnmount === 'function') this.logic.componentWillUnmount();
      }
      render() {
        const vals = this.logic.renderVals() || {};
        const scope = Object.assign(Object.create(null), vals);
        return R.createElement('div', null, ...renderList(R, tree, scope, 'r'));
      }
    }

    const container = document.createElement('div');
    container.id = 'dc-root';
    tplEl.replaceWith(container);
    RDOM.createRoot(container).render(R.createElement(Host, defaults));
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && root.React && root.ReactDOM) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
  }

  const api = { resolvePath, interpolate, parseStyle, importantCss, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Runtime = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
