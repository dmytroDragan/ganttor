#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// Each of these can come from a flag, or else from a file of that name in the folder ganttor is run from.
const DATA = { tickets: 'tickets.json', team: 'team.json', plan: 'sprint-plan.json' };

function usage() {
  console.log(`Usage: ganttor [--tickets <file>] [--team <file>] [--plan <file>]

  --tickets <file>   Backlog (default: ./tickets.json, else the sample backlog)
  --team <file>      Team (default: ./team.json, else the sample team)
  --plan <file>      Saved plan to open (default: ./sprint-plan.json, if there)

Paths may be absolute or relative to the current folder.
PORT env sets the listen port (default 8000).`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      usage();
      process.exit(0);
    }
    const name = a.slice(2);
    if (a.startsWith('--') && Object.prototype.hasOwnProperty.call(DATA, name)) {
      const val = argv[++i];
      if (!val || val.startsWith('-')) {
        console.error(`Missing path after ${a}`);
        usage();
        process.exit(1);
      }
      out[name] = val;
      continue;
    }
    console.error(`Unknown argument: ${a}`);
    usage();
    process.exit(1);
  }
  return out;
}

function resolveDataFile(label, given) {
  const file = path.isAbsolute(given) ? given : path.resolve(process.cwd(), given);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    console.error(`${label} file not found: ${file}`);
    process.exit(1);
  }
  return file;
}

const args = parseArgs(process.argv.slice(2));
const overrides = Object.create(null);
for (const [flag, name] of Object.entries(DATA)) {
  if (args[flag]) overrides['/data/' + name] = resolveDataFile('--' + flag, args[flag]);
  else if (fs.existsSync(name)) overrides['/data/' + name] = path.resolve(name);
}

const vendor = Object.assign(Object.create(null), {
  '/vendor/react.js': path.join(path.dirname(require.resolve('react/package.json')), 'umd', 'react.production.min.js'),
  '/vendor/react-dom.js': path.join(path.dirname(require.resolve('react-dom/package.json')), 'umd', 'react-dom.production.min.js'),
});

http
  .createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch (_) {
      res.writeHead(400);
      res.end('Bad request');
      return;
    }
    const override = overrides[urlPath] || vendor[urlPath];
    let file;
    if (override) {
      file = override;
    } else {
      let rel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      if (rel === path.sep || rel === '.') rel = 'index.html';
      file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
    }

    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(err.code === 'ENOENT' ? 404 : 500);
        res.end(err.code === 'ENOENT' ? 'Not found' : 'Error');
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  })
  // This machine only. The printed address is the numeric one: "localhost" may reach another server on the same port.
  .listen(PORT, '127.0.0.1', () => {
    console.log(`ganttor at http://127.0.0.1:${PORT}/`);
    for (const [url, file] of Object.entries(overrides)) console.log(`  ${path.basename(url)} ← ${file}`);
  });
