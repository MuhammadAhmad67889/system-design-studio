/*
 * Phase 6 verification (worker script, distinct name so it cannot
 * overwrite a coordinator script): exercises the new Phase 6
 * surfaces on a production build at desktop 1280 and phone 390,
 * light and dark. Run: pnpm build && pnpm start -p 3106, then
 * node scripts/verify-6-worker.mjs (base http://localhost:3106).
 * Screenshots land in ~/workspace/system-design-studio-video/upgrade/2.0/phase-6/.
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.P6_BASE ?? 'http://localhost:3106';
const OUT = path.join(
  process.env.HOME ?? '~',
  'workspace/system-design-studio-video/upgrade/2.0/phase-6',
);
fs.mkdirSync(OUT, { recursive: true });

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const failedRequests = [];
page.on('requestfailed', (r) => failedRequests.push(r.url()));

async function noOverflow(label) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { sw: doc.scrollWidth, cw: doc.clientWidth };
  });
  check(`${label}: no horizontal overflow`, overflow.sw <= overflow.cw + 1, `${overflow.sw} vs ${overflow.cw}`);
}

async function setTheme(dark) {
  await page.evaluate((d) => {
    document.documentElement.classList.toggle('dark', d);
    document.documentElement.classList.toggle('light', !d);
    try {
      localStorage.setItem('sds-theme', d ? 'dark' : 'light');
    } catch {}
  }, dark);
  await page.waitForTimeout(200);
}

async function goto(url) {
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
}

const shot = (name) => page.screenshot({ path: path.join(OUT, name) });

// 1. Lesson with new fields: l14 (caching, has simulation link)
await goto('/learn/l14');
check('lesson l14 loads', await page.locator('h1').first().textContent().then((t) => (t ?? '').includes('Caching')));
check('lesson shows plain-words section', (await page.getByText('In plain words').count()) > 0);
check('lesson shows trade-offs', (await page.getByText('Advantages').count()) > 0);
check('lesson shows common mistakes', (await page.getByText('Common mistakes').count()) > 0);
check('lesson shows knowledge check', (await page.getByText('Check your understanding').count()) > 0);
check('lesson shows practical exercise', (await page.getByText(/Try it yourself/).count()) > 0);
check('lesson shows Playground link', (await page.getByText('Try it in the Playground').count()) > 0);
await shot('lesson-l14-desktop-dark.png');
// Complete the knowledge check: pick the right answer for l14 (option C, "500 per second")
const options = page.locator('section[aria-label="Knowledge check"] button');
await options.nth(2).click();
await page.waitForTimeout(300);
check('knowledge check: correct answer accepted', (await page.getByText('Correct.').count()) > 0);
await noOverflow('lesson l14 desktop dark');

// 2. Simulation deep-link: lesson link lands on Playground with cache-miss active
await page.locator('a[href="/playground?scenario=cache-miss"]').first().click();
await page.waitForTimeout(800);
const scenarioText = await page.locator('text=Scenario: cache-miss').count();
check('deep-link lands on Playground with cache-miss active', scenarioText > 0);
const pickerValue = await page.locator('#playground-scenario').inputValue().catch(() => '');
check('scenario picker shows cache-miss', pickerValue === 'cache-miss', pickerValue);
await shot('playground-cache-miss-desktop-dark.png');
await noOverflow('playground desktop dark');

// 3. New case study: ride-sharing, failure scenarios + scaling strategies
await goto('/case-studies/ride-sharing');
check('ride-sharing loads', (await page.locator('h1').first().textContent())?.includes('Ride-Sharing') ?? false);
check('case study shows failure scenarios', (await page.getByText('10. Failure scenarios').count()) > 0);
check('case study shows scaling strategies', (await page.getByText('11. Scaling strategies').count()) > 0);
check('case study shows cost considerations', (await page.getByText('12. Cost considerations').count()) > 0);
check('case study shows non-functional requirements', (await page.getByText('9. Non-functional requirements').count()) > 0);
check('case study has no prices', !(await page.locator('body').innerText()).match(/\$\s?\d/));
await shot('case-study-ride-sharing-desktop-dark.png');
await noOverflow('case study desktop dark');

// 4. New calculator: cache sizing with known inputs
await goto('/calculator?tool=cache-sizing');
check('cache sizing tool loads', (await page.locator('h1').first().textContent())?.includes('Cache Sizing') ?? false);
const calcText = await page.locator('body').innerText();
check('cache sizing shows 12.5 GB memory needed', calcText.includes('Cache memory needed') && calcText.includes('12.5'));
await shot('calculator-cache-sizing-desktop-dark.png');
await noOverflow('calculator desktop dark');
// Availability tool known output: 99.9% -> 525.6 min/year
await goto('/calculator?tool=availability-downtime');
const bodyText = await page.locator('body').innerText();
check('availability: 525.6 minutes per year shown', bodyText.includes('525.6'));

// 5. New cheatsheet: message queues
await goto('/cheatsheets/message-queues');
check('message queues cheatsheet loads', (await page.locator('h1').first().textContent())?.includes('Message Queues') ?? false);
check('cheatsheet shows dead-letter queue section', (await page.getByText('The dead-letter queue').count()) > 0);
await shot('cheatsheet-message-queues-desktop-dark.png');
await noOverflow('cheatsheet desktop dark');

// 6. Lab loads on desktop (the direction flow runs at phone width
//    below: on desktop the canvas column is narrow and the right-hand
//    nodes sit under the side panel, a pre-existing layout quirk, so
//    their handles are not reachable there).
await goto('/labs/lab-1');
check('lab-1 loads', (await page.locator('h1').first().textContent())?.includes('Trace a Request') ?? false);
await shot('lab-1-desktop-dark.png');
await noOverflow('lab-1 desktop dark');

// Light theme + phone 390 pass
await setTheme(false);
await page.setViewportSize({ width: 390, height: 844 });
for (const [url, label] of [
  ['/learn/l14', 'lesson l14 phone light'],
  ['/playground?scenario=cache-miss', 'playground phone light'],
  ['/case-studies/ride-sharing', 'case study phone light'],
  ['/calculator?tool=cache-sizing', 'calculator phone light'],
  ['/cheatsheets/message-queues', 'cheatsheet phone light'],
  ['/labs/lab-1', 'lab phone light'],
]) {
  await goto(url);
  await noOverflow(label);
}
await goto('/learn/l14');
await shot('lesson-l14-phone-light.png');
await goto('/case-studies/ride-sharing');
await shot('case-study-ride-sharing-phone-light.png');

// 7. Lab direction check at phone width (390px): a reversed edge
//    must fail, the corrected edge must pass. Starter has Users, App
//    Server, Database and no edges; handles are top (target) and
//    bottom (source). Zoom out first so both nodes fit the pane.
await page.setViewportSize({ width: 390, height: 844 });
await goto('/labs/lab-1');
await page.getByRole('button', { name: 'Load starter' }).click();
await page.waitForTimeout(500);
for (let i = 0; i < 3; i++) {
  await page.locator('.react-flow__controls-button').nth(1).click();
  await page.waitForTimeout(300);
}
const dragEdge = async (fromNode, fromKind, toNode, toKind) => {
  // locator.dragTo performs the pointer drag React Flow needs; a
  // manual mouse drag did not land the connection in this shell.
  await page
    .locator(`.react-flow__node[data-id="${fromNode}"] .react-flow__handle-${fromKind}`)
    .first()
    .dragTo(
      page.locator(`.react-flow__node[data-id="${toNode}"] .react-flow__handle-${toKind}`).first(),
      // Force skips the actionability scroll-into-view, which moves
      // the canvas and makes the handle miss in this shell.
      { force: true },
    );
  await page.waitForTimeout(600);
};
const passingText = () => page.getByText(/checks passing/).first().textContent();
// Reversed edge: App Server -> Users. The client-to-server check must still fail.
await dragEdge('server', 'bottom', 'users', 'top');
check('lab reversed edge does not pass the client-to-server check', (await passingText())?.startsWith('0 of 2') ?? false, (await passingText()) ?? '');
// Delete the reversed edge (delete key is Backspace on this canvas),
// then draw the correct one: Users -> App Server.
await page.locator('.react-flow__edge').first().click({ force: true });
await page.keyboard.press('Backspace');
await page.waitForTimeout(400);
check('lab reversed edge deleted', (await page.locator('.react-flow__edge').count()) === 0);
await dragEdge('users', 'bottom', 'server', 'top');
check('lab corrected edge passes the client-to-server check', (await passingText())?.startsWith('1 of 2') ?? false, (await passingText()) ?? '');
await shot('lab-1-direction-phone-light.png');
await noOverflow('lab-1 direction phone light');

// Dark phone pass on two key pages
await setTheme(true);
await goto('/playground?scenario=queue-congestion');
check('queue-congestion deep-link active', (await page.locator('text=Scenario: queue-congestion').count()) > 0);
await noOverflow('playground phone dark');

check('zero console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
check('zero failed requests', failedRequests.length === 0, failedRequests.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) process.exit(1);
