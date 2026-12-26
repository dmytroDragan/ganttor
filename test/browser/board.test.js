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
const row = (name) => page.locator(`input[value="${name}"]`).locator('xpath=ancestor::div[3]');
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

test('Auto-plan changes nothing until Apply, then Save plan downloads the schedule', async () => {
  await page.getByRole('button', { name: 'Auto-plan' }).click();
  await page.locator('[data-multi]').click();
  await page.locator('[data-mode="default"]').first().click();
  assert.strictEqual(await bar('Dev Rao', 'ORD-306').count(), 0);
  await page.getByRole('button', { name: 'Apply Default' }).click();
  await bar('Dev Rao', 'ORD-306').waitFor();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save plan' }).click()
  ]);
  const plan = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.strictEqual(plan.gantt.length, 18);
  assert.deepStrictEqual(plan.totals.unplannedTickets, []);
});
