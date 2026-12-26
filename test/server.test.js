const assert = require('assert');
const http = require('http');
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
