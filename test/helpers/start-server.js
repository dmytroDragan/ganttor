const { spawn } = require('child_process');
const net = require('net');
const path = require('path');

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** Runs server.js on a free port and resolves once it is listening. */
async function startServer({ args = [], cwd } = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'server.js'), ...args], {
    cwd,    env: Object.assign({}, process.env, { PORT: String(port) }), stdio: ['ignore', 'pipe', 'inherit']
  });
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve);
    child.once('exit', code => reject(new Error('server exited with ' + code)));
  });
  return { port, stop: () => child.kill() };
}

module.exports = { startServer };
