// What only a real browser can show: the template renders, native drag and drop works, dialogs and downloads open.
const assert = require('assert');
const fs = require('fs');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { chromium } = require('playwright-core');
const { startServer } = require('../helpers/start-server.js');

let server, browser, page, errors;
before(async () => {
  server = await startServer();
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
  if (browser) await browser.close();
  if (server) server.stop();
});
beforeEach(async () => {
  errors = [];
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => errors.push(e.message));
  // Expected noise: no saved plan on disk (404), and the browser parsing the raw {{ }} template before it renders.
  page.on('console', m => { if (m.type() === 'error' && !/404|\{\{/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.port}/`);
  await ticket('CHK-101').waitFor();
});
afterEach(async () => {
  await page.close();
  assert.deepStrictEqual(errors, [], 'no errors in the browser console');
});

const ticket = (id) => page.locator('[draggable]').filter({ has: page.getByText(id, { exact: true }) });
const row = (name) => page.locator("section").getByText(name, { exact: true }).locator('xpath=ancestor::div[3]');
const track = (name) => row(name).locator('xpath=div[2]');
const bar = (name, id) => track(name).getByText(id, { exact: true });

test('dragging a ready ticket onto a teammate puts a bar on their row, and undo removes it', async () => {
  await ticket('CHK-101').dragTo(track('Maya Okonkwo'));
  await bar('Maya Okonkwo', 'CHK-101').waitFor();
  await page.keyboard.press('ControlOrMeta+z');
  await bar('Maya Okonkwo', 'CHK-101').waitFor({ state: 'detached' });
});

test('dropping on a teammate without the role is refused with the reason', async () => {
  await ticket('PAY-201').dragTo(track('Maya Okonkwo'));
  await page.getByText(/cannot take PAY-201/).waitFor();
  assert.strictEqual(await bar('Maya Okonkwo', 'PAY-201').count(), 0);
});

test('Auto-plan changes nothing until Apply, then the plan can be exported', async () => {
  await page.getByRole('button', { name: 'Auto-plan' }).click();
  await page.locator('[data-multi]').click();
  await page.locator('[data-mode="default"]').first().click();
  assert.strictEqual(await bar('Dev Rao', 'ORD-306').count(), 0);
  await page.getByRole('button', { name: 'Apply Default' }).click();
  await bar('Dev Rao', 'ORD-306').waitFor();

  await page.getByTitle('Open, save and export').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export only the plan' }).click()
  ]);
  const plan = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.strictEqual(plan.gantt.length, 18);
  assert.deepStrictEqual(plan.totals.unplannedTickets, []);
});

test('Open reads a tickets file chosen in the dialog, and the logo loads', async () => {
  const data = JSON.parse(fs.readFileSync('data/tickets.json', 'utf8'));
  data.sprint.name = 'Opened sprint';
  await page.getByTitle('Open, save and export').click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open…' }).click()
  ]);
  await chooser.setFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('button', { name: 'Opened sprint' }).waitFor();
  assert.ok(await page.locator('header img').evaluate(img => img.complete && img.naturalWidth > 0));
  const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.ok((await page.locator('header').textContent()).includes('v' + version));
});

test('Edit team opens the fields, and a click on a day blocks it even over a bar', async () => {
  await ticket('CHK-101').dragTo(track('Maya Okonkwo'));
  await bar('Maya Okonkwo', 'CHK-101').waitFor();
  assert.strictEqual(await page.getByLabel('Name', { exact: true }).count(), 0);
  assert.strictEqual(await page.getByRole('button', { name: 'Add teammate' }).count(), 0);

  await page.getByRole('button', { name: 'Edit team' }).click();
  await page.getByRole('button', { name: 'Add teammate' }).waitFor();
  const day = page.getByRole('button', { name: /^(Block|Free) .* for Maya Okonkwo$/ }).first();
  assert.strictEqual(await day.count(), 0);
  await page.getByRole('button', { name: 'Block days' }).click();
  await day.click();
  await page.getByText('CHK-101 moved to another day').waitFor();
  assert.strictEqual(await day.getAttribute('aria-pressed'), 'true');
  await page.getByLabel('Name', { exact: true }).first().fill('Maya O');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await page.getByRole('button', { name: 'Done editing team' }).click();
  await bar('Maya O', 'CHK-101').waitFor();
  assert.strictEqual(await page.getByLabel('Name', { exact: true }).count(), 0);
});

test('the map and the timeline have the same Edit, − and + buttons', async () => {
  for (const pane of await page.locator('.pane').all()) {
    const names = (await pane.getByRole('button').allTextContents()).map(t => t.trim());
    assert.strictEqual(names[0], 'Edit');
    assert.deepStrictEqual(names.slice(-2), ['−', '+']);
  }
  const width = () => track('Maya Okonkwo').evaluate(el => el.getBoundingClientRect().width);
  const was = await width();
  await page.getByRole('button', { name: 'Zoom into the timeline' }).click();
  await page.getByRole('button', { name: 'Zoom into the timeline' }).click();
  assert.ok(await width() > was);
});

test('leaving Timeline view adds the diagram without detaching the timeline panel', async () => {
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.evaluate(() => {
    window.__detached = 0;
    new MutationObserver(list => list.forEach(m => m.removedNodes.forEach(n => {
      if (n.nodeName === 'SECTION') window.__detached++;
    }))).observe(document.getElementById('main-split'), { childList: true });
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Both' }).and(page.locator('[aria-pressed=true]')).waitFor();
  assert.strictEqual(await page.evaluate(() => window.__detached), 0);
});
