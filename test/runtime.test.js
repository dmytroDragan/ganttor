const assert = require('assert');
const { test } = require('node:test');
const Runtime = require('../src/runtime.js');

test('resolvePath walks own properties and inherited scopes without leaking Object.prototype', () => {
  const root = Object.assign(Object.create(null), { dayPx: 58, b: { left: 12.5, warn: null } });
  const child = Object.assign(Object.create(root), { d: { line: '#EEE' } });

  assert.strictEqual(Runtime.resolvePath(child, 'dayPx'), 58);
  assert.strictEqual(Runtime.resolvePath(child, 'b.left'), 12.5);
  assert.strictEqual(Runtime.resolvePath(child, 'b.warn'), null);
  assert.strictEqual(Runtime.resolvePath(child, 'd.line'), '#EEE');
  assert.strictEqual(Runtime.resolvePath(child, 'b.missing.deep'), undefined);
  assert.strictEqual(Runtime.resolvePath(child, 'constructor'), undefined);
  assert.strictEqual(Runtime.resolvePath(child, 'b.toString'), undefined);
});

test('interpolate preserves raw types for single placeholders and stringifies mixed templates', () => {
  const fn = () => {};
  const scope = Object.assign(Object.create(null), { fn, on: true, x: 42, empty: null });

  assert.strictEqual(Runtime.interpolate('{{ fn }}', scope), fn);
  assert.strictEqual(Runtime.interpolate('{{ on }}', scope), true);
  assert.strictEqual(Runtime.interpolate('{{ x }}', scope), 42);
  assert.strictEqual(Runtime.interpolate('left:{{ x }}px;top:{{ empty }}px', scope), 'left:42px;top:px');
});

test('parseStyle converts CSS declarations to React style objects and keeps custom properties', () => {
  assert.deepStrictEqual(
    Runtime.parseStyle('font-size:12px; background:var(--warn-bg); --x: 1; z-index: 3'),
    { fontSize: '12px', background: 'var(--warn-bg)', '--x': '1', zIndex: '3' }
  );
  assert.deepStrictEqual(Runtime.parseStyle(''), {});
});

test('importantCss appends !important and skips unresolved placeholders', () => {
  assert.strictEqual(
    Runtime.importantCss('background:#F7F4EE;border-color:#D8D2C6 !important'),
    'background:#F7F4EE !important; border-color:#D8D2C6 !important'
  );
  assert.strictEqual(Runtime.importantCss('background:{{ multiHover }}'), '');
});
