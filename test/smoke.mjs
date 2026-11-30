// Renders the home and register pages against a fixture copy of the database at fixed dates.
// Run: node test/smoke.mjs   (needs playwright; scripts/check.sh installs it)
import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const registerHtml = fs.readFileSync(path.join(root, 'site/register/index.html'), 'utf8');
const homeHtml = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const siteFile = (f) => fs.readFileSync(path.join(root, 'site', f), 'utf8');
const csv = (f) => { const [h, ...r] = fs.readFileSync(path.join(root, 'data', f), 'utf8').trim().split('\n'); const c = h.split(','); return r.map(x => Object.fromEntries(x.split(',').map((v, i) => [c[i], v]))); };
const now = Date.now();
const fx = {
  em_candidates: csv('candidates.csv').map(c => ({ ...c, seed: +c.seed })),
  em_rounds: [{ id: 'live', name: 'Live round', opens_at: new Date(now - 36e5).toISOString(), closes_at: new Date(now + 36e5 * 50).toISOString(), sort: 1 },
              { id: 'done', name: 'Closed round', opens_at: new Date(now - 36e5 * 200).toISOString(), closes_at: new Date(now - 36e5 * 10).toISOString(), sort: 0 }],
  em_matchups: [{ id: 'l1', round_id: 'live', a_id: 'gavinnewsom', b_id: 'rokhanna', sort: 1 }, { id: 'l2', round_id: 'live', a_id: 'jdvance', b_id: 'randpaul', sort: 2 }, { id: 'd1', round_id: 'done', a_id: 'alexandriaocasiocortez', b_id: 'andybeshear', sort: 1 }],
  em_tallies: [{ matchup_id: 'l1', a_votes: 12, b_votes: 8 }, { matchup_id: 'l2', a_votes: 0, b_votes: 0 }, { matchup_id: 'd1', a_votes: 40, b_votes: 55 }],
  em_registration_count: [{ total: 42, state: null }],
};
const srv = http.createServer((q, s) => {
  const pathname = new URL(q.url, 'http://localhost').pathname;
  if (pathname === '/register/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(registerHtml); }
  else if (pathname === '/home/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(homeHtml); }
  else if (['/home/groups.json', '/home/results.json'].includes(pathname)) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(siteFile(pathname.slice(6))); }
  else if (pathname === '/home/style.css' || pathname === '/style.css') { s.writeHead(200, { 'content-type': 'text/css' }); s.end(siteFile('style.css')); }
  else if (/\.(ico|png)$/.test(pathname)) { s.writeHead(204); s.end(); }
  else { s.writeHead(404); s.end(); }
}).listen(8790);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = []; const posts = [];
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.route('**/rest/v1/**', async (route) => {
  const u = new URL(route.request().url()); const t = u.pathname.split('/').pop();
  if (route.request().method() === 'POST') { posts.push(JSON.parse(route.request().postData())); fx.em_tallies[0].a_votes++; return route.fulfill({ status: 201, body: '' }); }
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fx[t] || []) });
});
const fail = (m) => { console.error('FAIL ' + m); process.exitCode = 1; };
// Test register page at 390px
await page.goto('http://localhost:8790/register/'); await page.waitForSelector('.state-opt');
if ((await page.locator('.state-opt').count()) !== 51) fail('should show all 51 states');
if ((await page.locator('h1').textContent()).includes('Make your vote count') === false) fail('register page should have h1');
const stateCount = await page.locator('#count').textContent(); if (!stateCount.includes('42')) fail('count should show 42, got ' + stateCount);
const wideReg = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth); if (wideReg) fail('horizontal scroll at 390px on register page');

// Home page follows the calendar: before launch it counts down to Dec 8 and shows December's three groups.
const home = await ctx.newPage();
home.on('pageerror', e => errors.push(e.message));
await home.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fx[new URL(route.request().url()).pathname.split('/').pop()] || []) }));
await home.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
const at = async (iso) => { await home.clock.setFixedTime(new Date(iso)); await home.goto('http://localhost:8790/home/'); await home.evaluate(() => window.emWeekReady); };
await at('2026-11-29T21:30:00-06:00');
let sub = await home.locator('#wk-sub').textContent();
if (!sub.startsWith('December · Groups 1 to 3 · Dec 8 – Jan 3 · comments open Tue, Dec 8')) fail('pre-launch sub wrong: ' + sub);
if (!(await home.locator('#cd-line').textContent()).startsWith('until voting opens')) fail('pre-launch countdown label wrong');
if (!/^\d+d \d\dh \d\dm$/.test(await home.locator('#cd').textContent())) fail('countdown not running');
for (const side of ['blue', 'red']) { const n = await home.locator('#wk-cards .gcard.' + side).count(); if (n !== 3) fail('December should show 3 ' + side + ' groups, got ' + n); }
for (const side of ['blue', 'red']) { const n = await home.locator('#wk-cards .gcard.' + side + ' li[data-id]').count(); if (n !== 12) fail('December ' + side + ' should list 12 names, got ' + n); }
if (!(await home.locator('#wk-cards').textContent()).includes('Gavin Newsom')) fail('December should include Gavin Newsom (group 3)');
let status = await home.locator('#schedule tbody tr td:last-child').allTextContents();
if (status.join(',') !== 'Opens Dec 8,Upcoming,Upcoming,Upcoming') fail('pre-launch schedule status wrong: ' + status.join(','));
await home.waitForFunction(() => !document.getElementById('reg-line').hidden, null, { timeout: 5000 }).catch(() => {});
const reg = await home.locator('#reg-line').textContent(); if (reg !== '42 people say they registered through Election Madness') fail('home counter wording: ' + reg);
if (await home.locator('#reg-line').isHidden()) fail('registration line should show at 42');
if (await home.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) fail('horizontal scroll at 390px on home page');
await home.screenshot({ path: path.join(root, 'test/shots/home-prelaunch-phone.png'), fullPage: true });
// Mid-January: December is closed, January's groups 4 to 6 are live, and the countdown runs to Jan 31.
await at('2027-01-10T12:00:00-06:00');
sub = await home.locator('#wk-sub').textContent();
if (!sub.startsWith('January · Groups 4 to 6 · Jan 4 – 31 · comments count until Jan 31, 9 PM CT')) fail('January sub wrong: ' + sub);
if (!(await home.locator('#cd-line').textContent()).startsWith("until January's groups close")) fail('January countdown label wrong');
status = await home.locator('#schedule tbody tr td:last-child').allTextContents();
if (status.join(',') !== 'Closed,Voting now,Upcoming,Upcoming') fail('January schedule status wrong: ' + status.join(','));
if (!(await home.locator('#standings .empty').first().textContent()).startsWith("December's groups are closed")) fail('standings note wrong');
// A single self-report stays hidden.
fx.em_registration_count = [{ total: 1, state: null }];
await at('2027-01-10T12:00:00-06:00'); await home.waitForTimeout(300);
if (!(await home.locator('#reg-line').isHidden())) fail('registration line should hide below 10');

if (errors.length) fail('console errors: ' + errors.join(' | '));
console.log(process.exitCode ? 'smoke FAILED' : 'smoke ok'); await browser.close(); srv.close();
