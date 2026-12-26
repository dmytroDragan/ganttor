const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');

// A saved plan or a test must never end up on npm.
test('the npm package holds the app and its sample data, nothing else', () => {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8' });
  const shipped = JSON.parse(out)[0].files.map(f => f.path).sort();
  const wanted = ['LICENSE', 'README.md', 'assets/logo-dark.svg', 'assets/logo.svg', 'data/team.json', 'data/tickets.json', 'index.html', 'package.json', 'server.js']
    .concat(fs.readdirSync(path.join(root, 'src')).map(f => 'src/' + f)).sort();
  assert.deepStrictEqual(shipped, wanted);
});
