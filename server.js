#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8000;
const ProjectFile = require('./src/project-file.js');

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

// Each of these can come from a flag, the project file, or a file of that name in the folder ganttor is run from.
const DATA = { tickets: 'tickets.json', team: 'team.json', plan: 'sprint-plan.json' };
const FLAGS = ['project', ...Object.keys(DATA)];

function usage() {
  console.log(`Usage: ganttor [--project <file>] [--tickets <file>] [--team <file>] [--plan <file>]

  --project <file>   Project file holding all three (default: the one *.ganttor.json here)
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
    if (a.startsWith('--') && FLAGS.includes(name)) {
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

function onlyProjectHere() {
  const found = fs.readdirSync('.').filter(f => f.endsWith('.ganttor.json'));
  if (found.length > 1) console.error(`Several project files here. Pick one with --project: ${found.join(', ')}`);
  return found.length === 1 ? path.resolve(found[0]) : null;
}

const readParts = (file) => ProjectFile.parts(JSON.parse(fs.readFileSync(file, 'utf8')));

function projectParts(file) {
  if (!file) return {};
  let parts = {};
  try { parts = readParts(file); } catch (_) { /* reported below */ }
  if (Object.keys(parts).length) return parts;
  console.error(`Not a ganttor file: ${file}`);
  process.exit(1);
}

// What is served instead of the files under data/: { file }, or { file, part } for a part of the project file.
function dataSources(args) {
  const project = args.project ? resolveDataFile('--project', args.project) : onlyProjectHere();
  const inProject = projectParts(project);
  const out = Object.create(null);
  for (const [name, fileName] of Object.entries(DATA)) {
    let source = null;
    if (args[name]) source = { file: resolveDataFile('--' + name, args[name]) };
    else if (inProject[name]) source = { file: project, part: name };
    else if (fs.existsSync(fileName)) source = { file: path.resolve(fileName) };
    if (source) out['/data/' + fileName] = source;
  }
  return out;
}

const overrides = dataSources(parseArgs(process.argv.slice(2)));

const vendor = Object.assign(Object.create(null), {
  '/vendor/react.js': path.join(path.dirname(require.resolve('react/package.json')), 'umd', 'react.production.min.js'),
  '/vendor/react-dom.js': path.join(path.dirname(require.resolve('react-dom/package.json')), 'umd', 'react-dom.production.min.js'),
});

// Read again on each request, so a reload shows what was last saved.
function sendPart(res, { file, part }) {
  let body;
  try {
    body = JSON.stringify(readParts(file)[part]);
  } catch (_) { /* reported below */ }
  res.writeHead(body ? 200 : 500, { 'Content-Type': TYPES['.json'] });
  res.end(body || 'Error');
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
    const override = overrides[urlPath];
    if (override && override.part) {
      sendPart(res, override);
      return;
    }
    let file = override ? override.file : vendor[urlPath];
    if (!file) {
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
    for (const [url, { file }] of Object.entries(overrides)) console.log(`  ${path.basename(url)} ← ${file}`);
  });
