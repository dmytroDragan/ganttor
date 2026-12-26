const fs = require('fs');
const path = require('path');
const globals = require('globals');

// Every src file publishes one global (root.Name = ...), and the others may use it.
const src = path.join(__dirname, 'src');
const published = fs.readdirSync(src).flatMap(f =>
  [...fs.readFileSync(path.join(src, f), 'utf8').matchAll(/^\s*root\.(\w+) = /gm)].map(m => m[1]));

module.exports = [
  { ignores: ['support.js', 'node_modules/', '.cursor/'] },
  {
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    // Older functions over the limit are listed in eslint-suppressions.json. Fix one, then run
    // `npm run lint -- --prune-suppressions`. Do not add new ones.
    rules: { complexity: ['error', 15], 'no-undef': 'error', 'no-unused-vars': ['error', { caughtErrors: 'none' }] }
  },
  {
    files: ['src/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...Object.fromEntries(published.map(n => [n, 'readonly'])), module: 'readonly', require: 'readonly' }
    }
  },
  { files: ['test/**/*.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }
];
