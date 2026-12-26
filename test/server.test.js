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

const project = (tickets) => JSON.stringify({ ganttor: 1, tickets: { tickets: [tickets] }, team: { team: [{ name: 'Ann' }] }, plan: { gantt: [] } });

test('the one project file in the folder is served as its parts, fresh on every request', async (t) => {
  const cwd = folder(t, { 'sprint-1.ganttor.json': project('first'), 'tickets.json': '"loose"' });
  const { port, stop } = await startServer({ cwd });
  t.after(stop);
  const part = async (name) => JSON.parse(await get(port, '/data/' + name));
  assert.deepStrictEqual(await part('tickets.json'), { tickets: ['first'] });
  assert.deepStrictEqual(await part('team.json'), { team: [{ name: 'Ann' }] });
  assert.deepStrictEqual(await part('sprint-plan.json'), { gantt: [] });

  fs.writeFileSync(path.join(cwd, 'sprint-1.ganttor.json'), project('saved again'));
  assert.deepStrictEqual(await part('tickets.json'), { tickets: ['saved again'] });
});

test('a flag wins over the project file, and two project files are left to --project', async (t) => {
  const cwd = folder(t, { 'a.ganttor.json': project('a'), 'b.ganttor.json': project('b'), 'mine.json': '"flag"' });
  const none = await startServer({ cwd });
  t.after(none.stop);
  assert.strictEqual(await get(none.port, '/data/tickets.json'), sample('tickets.json'));

  const named = await startServer({ cwd, args: ['--project', 'b.ganttor.json', '--team', 'mine.json'] });
  t.after(named.stop);
  assert.deepStrictEqual(JSON.parse(await get(named.port, '/data/tickets.json')), { tickets: ['b'] });
  assert.strictEqual(await get(named.port, '/data/team.json'), '"flag"');
});
