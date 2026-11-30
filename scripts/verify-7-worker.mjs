/*
 * Phase 7 verification (worker script, distinct name so it cannot
 * overwrite a coordinator script): exercises the new Phase 7
 * surfaces on a production build at desktop 1280 and phone 390,
 * light and dark. Run: pnpm build && pnpm start -p 3125, then
 * node scripts/verify-7-worker.mjs (base http://localhost:3125).
 * Screenshots land in ~/workspace/system-design-studio-video/upgrade/2.0/phase-7/.
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.P7_BASE ?? 'http://localhost:3125';
const OUT = path.join(
  process.env.HOME ?? '~',
  'workspace/system-design-studio-video/upgrade/2.0/phase-7',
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

function clearPageErrors() {
  errors.length = 0;
  failedRequests.length = 0;
}

function checkClean(label) {
  check(`${label}: zero console/page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  check(`${label}: zero failed requests`, failedRequests.length === 0, failedRequests.slice(0, 3).join(' | '));
  clearPageErrors();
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

// --- 1. Assistant: explain in demo mode (desktop dark) ---
await goto('/assistant');
check('assistant loads', (await page.locator('h1').first().textContent())?.includes('AI Assistant') ?? false);
check('assistant labels itself demo', (await page.getByText('Demo mode: this assistant answers from the built-in guide').count()) > 0);
await page.getByRole('button', { name: 'Ask', exact: true }).click();
await page.waitForTimeout(1500);
const explainText = await page.locator('body').innerText();
check('assistant explain answers the load balancer question', explainText.includes('Load Balancer') && explainText.includes('Spreads incoming requests'));
check('assistant answer carries the demo badge', (await page.getByText('Demo mode', { exact: true }).count()) > 0);
await shot('assistant-explain-desktop-dark.png');
await noOverflow('assistant desktop dark');
checkClean('assistant explain desktop dark');

// --- 2. Assistant: generate + review before import + import ---
await page.getByRole('button', { name: 'Generate a design' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Generate', exact: true }).click();
await page.waitForTimeout(1500);
check('generation shows the review-before-import step', (await page.getByText('Review before it lands on the canvas').count()) > 0);
const genText = await page.locator('body').innerText();
check('generated spec lists chat components', genText.includes('Chat') || genText.includes('chat'));
await page.getByRole('button', { name: 'Import to the Design Lab' }).click();
await page.waitForTimeout(500);
check('import confirms with a Design Lab link', (await page.getByText('Open it in the Design Lab').count()) > 0);
await shot('assistant-generate-desktop-dark.png');
// Review the imported project
await page.getByRole('button', { name: 'Review a design' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Review this design' }).click();
await page.waitForTimeout(1500);
const reviewText = await page.locator('body').innerText();
check('assistant review runs on the imported design', reviewText.includes('components and') && reviewText.includes('validation engine found'));
await noOverflow('assistant desktop dark after review');
checkClean('assistant generate+review desktop dark');

// --- 3. Assistant: simulation Q&A from a real Playground run ---
await goto('/playground');
await page.waitForTimeout(9000);
const playgroundText = await page.locator('body').innerText();
check('playground run advanced before the snapshot', /t=\d+\.\ds/.test(playgroundText), playgroundText.match(/t=\d+\.\ds/)?.[0] ?? 'no clock found');
await goto('/assistant');
await page.getByRole('button', { name: 'Simulation Q&A' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Load the current Playground run' }).click();
await page.waitForTimeout(800);
const simNote = await page.locator('body').innerText();
check('simulation snapshot loads from the Playground run', simNote.includes('Loaded the'));
await page.locator('input').last().fill('Why did latency increase?');
await page.getByRole('button', { name: 'Ask', exact: true }).click();
await page.waitForTimeout(1500);
const simAnswer = await page.locator('body').innerText();
check('simulation Q&A answers from the snapshot numbers', simAnswer.includes('latency is') && simAnswer.includes('ms'));
await shot('assistant-simulation-desktop-dark.png');
await noOverflow('assistant simulation desktop dark');
checkClean('assistant simulation desktop dark');

// --- 4. Interview Arena list (desktop dark) ---
await goto('/interview-arena');
check('arena lists 10 problems', (await page.locator('a[href^="/interview-arena/"]').count()) >= 10);
const arenaText = await page.locator('body').innerText();
check('arena shows the transparent rubric', arenaText.includes('The rubric, in full') && arenaText.includes('Requirement understanding') && arenaText.includes('Technical trade-offs'));
check('arena says it is not a real interview', arenaText.includes('never presented as equivalent to a real interview'));
check('arena has Expert problems', (await page.getByText('Expert', { exact: true }).count()) >= 3);
await shot('arena-desktop-dark.png');
await noOverflow('arena desktop dark');
checkClean('arena desktop dark');

// --- 5. Arena problem: starter, trade-off, evaluation ---
await goto('/interview-arena/rate-limiter');
check('rate limiter problem loads', (await page.locator('h1').first().textContent())?.includes('Rate Limiter') ?? false);
check('problem shows requirements and scale', (await page.getByText('Requirements').count()) > 0 && (await page.getByText('Scale assumptions').count()) > 0);
await page.getByRole('button', { name: 'Open the starter in the Design Lab' }).click();
await page.waitForTimeout(500);
check('starter opens with a canvas link', (await page.getByText('Go to the starter on the canvas').count()) > 0);
await page.getByLabel('Write a trade-off').fill('A token bucket trades burstiness for simplicity: bursts pass, but the limit is easy to reason about.');
await page.getByRole('button', { name: 'Add this trade-off' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Evaluate this design' }).click();
await page.waitForTimeout(800);
const evalText = await page.locator('body').innerText();
check('arena evaluation scores out of 20 with evidence', /Result: \d+ of 20 points/.test(evalText) && evalText.includes('Scalability:'));
check('arena evaluation persists the session note', evalText.includes('Evaluated'));
await shot('arena-rate-limiter-desktop-dark.png');
await noOverflow('arena problem desktop dark');
checkClean('arena problem desktop dark');

// --- 6. Cost calculator (desktop dark) ---
await goto('/calculator/cost');
const costText = await page.locator('body').innerText();
check('cost page shows the dated illustrative dataset', costText.includes('2026-11-30') && costText.includes('Illustrative estimates'));
check('cost page computes monthly, annual, per-million', costText.includes('Monthly cost') && costText.includes('Annual cost') && costText.includes('Cost per million requests'));
check('cost page breaks down by service', costText.includes('Cost by service') && costText.includes('Compute'));
await page.getByRole('button', { name: 'Fill architecture A from this demand' }).click();
await page.waitForTimeout(500);
const filledText = await page.locator('body').innerText();
check('cost demand fill reports servers and storage', filledText.includes('Filled from the demand above'));
await page.getByRole('button', { name: 'Compare A and B' }).click();
await page.waitForTimeout(500);
const compareText = await page.locator('body').innerText();
check('cost comparison names the cheaper side and the difference', /cheaper by \$/.test(compareText) || compareText.includes('cost the same'));
check('cost comparison checks provisioning against demand', compareText.includes('under-provisioned') || compareText.includes('enough to carry the peak load'));
await shot('cost-desktop-dark.png');
await noOverflow('cost desktop dark');
checkClean('cost desktop dark');

// --- 7. Light theme + phone checks ---
await setTheme(false);
await goto('/assistant');
await shot('assistant-explain-desktop-light.png');
await noOverflow('assistant desktop light');
checkClean('assistant desktop light');
await goto('/interview-arena');
await shot('arena-desktop-light.png');
await noOverflow('arena desktop light');
checkClean('arena desktop light');
await goto('/calculator/cost');
await shot('cost-desktop-light.png');
await noOverflow('cost desktop light');
checkClean('cost desktop light');

await page.setViewportSize({ width: 390, height: 844 });
await setTheme(true);
await goto('/assistant');
await shot('assistant-phone-dark.png');
await noOverflow('assistant phone dark');
checkClean('assistant phone dark');
await goto('/interview-arena/video-streaming');
check('expert problem shows the Expert badge', (await page.getByText('Expert', { exact: true }).count()) > 0);
await shot('arena-video-streaming-phone-dark.png');
await noOverflow('arena phone dark');
checkClean('arena phone dark');
await goto('/calculator/cost');
await shot('cost-phone-dark.png');
await noOverflow('cost phone dark');
checkClean('cost phone dark');
await setTheme(false);
await goto('/interview-arena');
await shot('arena-phone-light.png');
await noOverflow('arena phone light');
checkClean('arena phone light');

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.name} — ${f.detail}`);
  process.exit(1);
}
