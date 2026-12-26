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

function usage() {
  console.log(`Usage: node server.js [--team <file>] [--tickets <file>]

  --team <file>      Serve this file as /data/team.json (default: data/team.json)
  --tickets <file>   Serve this file as /data/tickets.json (default: data/tickets.json)

Paths may be absolute or relative to the current working directory.
PORT env sets the listen port (default 8000).`);
}

function parseArgs(argv) {
  const out = { team: null, tickets: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      usage();
      process.exit(0);
    }
    if (a === '--team' || a === '--tickets') {
      const val = argv[++i];
      if (!val || val.startsWith('-')) {
        console.error(`Missing path after ${a}`);
        usage();
        process.exit(1);
      }
      if (a === '--team') out.team = val;
      else out.tickets = val;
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
if (args.team) overrides['/data/team.json'] = resolveDataFile('--team', args.team);
if (args.tickets) overrides['/data/tickets.json'] = resolveDataFile('--tickets', args.tickets);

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
  .listen(PORT, () => {
    console.log(`ganttor at http://localhost:${PORT}/`);
    if (overrides['/data/team.json']) {
      console.log(`  team    ← ${overrides['/data/team.json']}`);
    }
    if (overrides['/data/tickets.json']) {
      console.log(`  tickets ← ${overrides['/data/tickets.json']}`);
    }
  });
