const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { test } = require('node:test');
const { startServer } = require('./helpers/start-server.js');

// fetch() would normalise a bad path before sending it.
const status = (port, path) => new Promise((resolve, reject) => {
  http.get({ port, path }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
});

test('a malformed URL gets 400 and the server keeps serving', async (t) => {
  const { port, stop } = await startServer();
  t.after(stop);
  assert.strictEqual(await status(port, '/%'), 400);
  assert.strictEqual(await status(port, '/'), 200);
  assert.strictEqual(await status(port, '/vendor/react.js'), 200);
  assert.strictEqual(await status(port, '/vendor/react-dom.js'), 200);
  assert.strictEqual(await status(port, '/missing.js'), 404);
});

const get = (port, url) => new Promise((resolve, reject) => {
  http.get({ port, path: url }, res => {
    let body = '';
    res.on('data', d => { body += d; });
    res.on('end', () => resolve(res.statusCode === 200 ? body : res.statusCode));
  }).on('error', reject);
});

const folder = (t, files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ganttor-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  Object.entries(files).forEach(([name, text]) => fs.writeFileSync(path.join(dir, name), text));
  return dir;
};

const sample = (name) => fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8');

test('files in the folder it is run from replace the samples, and a flag wins over them', async (t) => {
  const cwd = folder(t, { 'tickets.json': '"mine"', 'team.json': '"mine"', 'sprint-plan.json': '"mine"', 'other.json': '"flag"' });
  const { port, stop } = await startServer({ cwd, args: ['--team', 'other.json'] });
  t.after(stop);
  assert.strictEqual(await get(port, '/data/tickets.json'), '"mine"');
  assert.strictEqual(await get(port, '/data/team.json'), '"flag"');
  assert.strictEqual(await get(port, '/data/sprint-plan.json'), '"mine"');
});

test('a folder without files gets the sample data, and --plan names a plan file', async (t) => {
  const cwd = folder(t, { 'week.json': '"week"' });
  const plain = await startServer({ cwd });
  t.after(plain.stop);
  assert.strictEqual(await get(plain.port, '/data/tickets.json'), sample('tickets.json'));
  assert.strictEqual(await get(plain.port, '/data/team.json'), sample('team.json'));

  const planned = await startServer({ cwd, args: ['--plan', 'week.json'] });
  t.after(planned.stop);
  assert.strictEqual(await get(planned.port, '/data/sprint-plan.json'), '"week"');
});

const outside = Object.values(os.networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal);

test('other machines cannot reach the server', { skip: !outside && 'no network interface' }, async (t) => {
  const { port, stop } = await startServer();
  t.after(stop);
  await assert.rejects(new Promise((resolve, reject) => {
    http.get({ host: outside.address, port, path: '/' }, resolve).on('error', reject);
  }), /ECONNREFUSED/);
});
