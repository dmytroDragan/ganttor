const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const files = fs.readdirSync(path.join(root, 'src'));
const uses = {};
files.forEach(f => {
  const text = fs.readFileSync(path.join(root, 'src', f), 'utf8');
  uses[f] = [...text.matchAll(/'\.\/([\w-]+\.js)'/g)].map(m => m[1]);
});

test('no module depends on itself through others', () => {
  const done = new Set();
  const visit = (f, trail) => {
    assert.ok(!trail.includes(f), 'circular dependency: ' + trail.concat(f).join(' → '));
    if (done.has(f)) return;
    uses[f].forEach(d => visit(d, trail.concat(f)));
    done.add(f);
  };
  files.forEach(f => visit(f, []));
});

test('index.html loads every module', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const loaded = [...html.matchAll(/<script src="\.\/src\/([^"]+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(loaded.slice().sort(), files.slice().sort());
});
