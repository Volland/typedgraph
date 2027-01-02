import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type LaunchOptions, type Locator, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildWeb } from '../build.mjs';
import { buildSite, writeSite } from '../src/build.mjs';
import { LiveProject } from '../src/live.mjs';
import { explorerServer, folderServer, type Assets } from '../src/server.mjs';
import { SHOW_ALL } from '../src/show.js';
import type { Show } from '../src/types.js';
import type { Word } from '../src/words.js';
import { makeProject, portOf, PROJECT, removeProjects, TG, write } from './support/project.js';

const INSTALLED = '/opt/pw-browsers/chromium';
const launch = (options: LaunchOptions = {}): Promise<Browser> => chromium.launch({ ...options, ...(existsSync(INSTALLED) ? { executablePath: INSTALLED } : { channel: 'chrome' }) });
// CI has a browser, so there these tests must run; elsewhere a machine without one leaves them out.
const browser: Browser | null = await launch().catch((e: unknown) => {
  if (process.env.CI) throw e;
  return null;
});
const servers: Server[] = [];
let assets: Assets;

beforeAll(async () => { if (browser) assets = await buildWeb(); });
afterAll(async () => {
  await browser?.close();
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  removeProjects();
});

async function site(root: string, words?: Word[], css = '', show: Show = SHOW_ALL): Promise<string> {
  const server = explorerServer(new LiveProject(root, words, () => show), { ...assets, css: assets.css + css }, null);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://localhost:${portOf(server)}`;
}

const failures: string[] = [];
async function openPage(url: string, options: BrowserContextOptions = {}, from: Browser = browser!): Promise<Page> {
  const page = await (await from.newContext({ viewport: { width: 1400, height: 900 }, ...options })).newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(new URL(url).origin) && !r.url().startsWith('data:')) failures.push(`outside request ${r.url()}`); });
  await page.goto(url);
  await page.waitForSelector('main h1', { state: 'attached' });
  return page;
}
const heading = (page: Page, name: string): Promise<void> => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const CHECK = '/requirements?id=openspec:auth%23Check+token';
const LOG_OUT = '/requirements?id=openspec:auth%23Log+out';

describe.skipIf(!browser)('the pages in a browser', () => {
  let base: string;
  beforeAll(async () => { base = await site(makeProject()); });

  // @tg: verifies:: [[openspec:explorer#Requirement page#Linked requirement]]
  // @lat: [[tests/tg-explorer#Pages#Linked requirement]]
  it('shows each scenario with its tests, and the code', async () => {
    const page = await openPage(base + CHECK);
    const main = page.getByRole('main');
    const scenario = (name: string) => main.locator('.scenario').filter({ has: page.getByRole('heading', { name, exact: true }) });
    expect(await scenario('Valid token').innerText()).toMatch(/lets a valid token in\s+test\/auth\.test\.ts:1/);
    expect(await scenario('Expired token').innerText()).toContain('No test');
    expect(await main.locator('.cards').innerText()).toMatch(/verifyToken\s+src\/auth\.ts:3/);
    expect(await main.innerText()).toContain('openspec/specs/auth/spec.md:8');
    expect(await main.innerText()).toMatch(/Sessions[\s\S]*Found through the code: verifyToken implements both/);
  });

  // @tg: verifies:: [[openspec:explorer#Requirement page#Nothing linked]]
  // @lat: [[tests/tg-explorer#Pages#Nothing linked]]
  it('offers the annotation for a requirement without code', async () => {
    const page = await openPage(base + LOG_OUT, { permissions: ['clipboard-read', 'clipboard-write'] });
    expect(await page.locator('.state').innerText()).toContain('No code linked');
    const box = await page.locator('.todo').boundingBox();
    expect(box!.y).toBeLessThan((await page.getByRole('heading', { name: 'Scenarios' }).boundingBox())!.y);
    await page.getByRole('button', { name: 'Copy line' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`// ${TG} implements:: [[openspec:auth#Log out]]`);
  });

  // @tg: verifies:: [[openspec:explorer#Requirement page#Jump to a part]]
  // @lat: [[tests/tg-explorer#Pages#Jump to a part]]
  it('goes from a count to its part of the page', async () => {
    const page = await openPage(base + CHECK, { viewport: { width: 1280, height: 420 } });
    for (const [count, part] of [['Explained in 1 section', 'Design intent'], ['Code linked in 1 place', 'Implementing code'], ['1 of 3 scenarios have a test', 'Scenarios and their tests']] as const) {
      await page.getByRole('button', { name: count }).click();
      const title = page.getByRole('heading', { name: part });
      expect(await title.evaluate((e) => e === document.activeElement)).toBe(true);
      await expect.poll(() => title.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
    }
    await page.getByRole('button', { name: 'Markdown' }).click();
    await page.getByRole('region', { name: /as Markdown$/ }).waitFor();
    expect(await page.locator('.state button').count()).toBe(0);
  });

  // @tg: verifies:: [[openspec:explorer#Links are not results#Linked test wording]]
  // @lat: [[tests/tg-explorer#Pages#Linked test wording]]
  it('says that scenarios have a test, not that it passes', async () => {
    const root = makeProject({ 'openspec/changes/add-x/specs/auth/spec.md': null, 'test/more.test.ts': `// ${TG} verifies:: [[openspec:auth#Check token#Expired token]]\nit('refuses', () => {});\n` });
    const page = await openPage((await site(root)) + CHECK);
    expect(await page.locator('.state').innerText()).toContain('2 of 2 scenarios have a test');
    expect(await page.getByRole('main').innerText()).not.toMatch(/\bpass(es|ed)?\b|fulfilled/i);
  });

  // @tg: verifies:: [[openspec:explorer#Requirement list#Gaps filter]]
  // @lat: [[tests/tg-explorer#Pages#Gaps filter]]
  it('lists only active requirements with a gap', async () => {
    const root = makeProject({ 'test/audit.test.ts': `// ${TG} verifies:: [[openspec:audit#Refusals logged#Logged]]\nit('logs', () => {});\n` });
    const page = await openPage((await site(root)) + CHECK);
    const list = page.getByRole('navigation', { name: 'Requirements' });
    const groups = (): Promise<string[]> => list.locator('.cap').evaluateAll((g) => g.map((x) => x.querySelector('.group')!.textContent + ' ' + x.querySelector('.count')!.textContent));
    expect(await groups()).toEqual(['audit 1 of 1', 'auth 0 of 2']);
    await list.getByRole('button', { name: 'Gaps' }).click();
    expect(await groups()).toEqual(['auth 2']);
    expect(await list.locator('.tree ul a').evaluateAll((a) => a.map((x) => x.textContent))).toEqual(['Overview', 'Check token', 'Log out'].map((name) => expect.stringContaining(name) as unknown));
    await list.getByRole('button', { name: 'Pending' }).click();
    expect(await groups()).toEqual(['add-x 2']);
  });

  // @tg: verifies:: [[openspec:explorer#Requirement list#Meaning of a count]]
  // @lat: [[tests/tg-explorer#Pages#Meaning of a count]]
  it('explains the count of a capability to the mouse and the keyboard', async () => {
    const page = await openPage(`${base}/requirements`);
    const row = page.locator('.cap').filter({ hasText: 'auth' });
    const tip = row.getByRole('tooltip');
    expect(await tip.isVisible()).toBe(false);
    await row.locator('.count').hover();
    expect(await tip.innerText()).toMatch(/^0 of 2 requirements are complete \(i\.e\. code is linked, and every scenario has a test\)$/);
    await page.mouse.move(900, 400);
    expect(await tip.isVisible()).toBe(false);
    const group = row.getByRole('button', { name: 'auth', exact: true });
    await page.keyboard.press('Tab');
    await group.focus();
    expect(await tip.isVisible()).toBe(true);
    // The count and the arrow open the group too.
    await row.locator('.count').click();
    expect(await group.getAttribute('aria-expanded')).toBe('true');
    await row.click({ position: { x: (await row.boundingBox())!.width - 14, y: 14 } });
    expect(await group.getAttribute('aria-expanded')).toBe('false');
    await page.getByRole('button', { name: 'Gaps' }).click();
    expect(await row.locator('.tip').textContent()).toBe('2 requirements have gaps');
  });

  // @tg: verifies:: [[openspec:explorer#Requirement list#Meaning of a filter]]
  // @lat: [[tests/tg-explorer#Pages#Meaning of a filter]]
  it('says what each filter of the list does', async () => {
    const page = await openPage(`${base}/requirements`);
    const filters = page.getByRole('group', { name: 'Filter' });
    const tip = filters.getByRole('tooltip');
    expect(await tip.count()).toBe(0);
    for (const [name, text] of [['All', /all requirements except the pending/], ['Gaps', /no code linked, or with a scenario that has no test/], ['Pending', /a pending change adds/]] as const) {
      await filters.getByRole('button', { name }).hover();
      await tip.filter({ hasText: text }).waitFor();
    }
    await page.mouse.move(900, 500);
    await tip.waitFor({ state: 'hidden' });
    await page.keyboard.press('Tab');
    await filters.getByRole('button', { name: 'Gaps' }).focus();
    expect(await tip.innerText()).toMatch(/^Shows only requirements with no code/);
  });

  // @tg: verifies:: [[openspec:explorer#Design doc pages#Text around a link]]
  // @lat: [[tests/tg-explorer#Pages#Quote beside a link]]
  it('shows the text around a link of a section that links here', async () => {
    const page = await openPage(`${base}/docs?id=lat.md/auth%23Auth%23Audit`);
    const link = page.locator('.entry').filter({ hasText: 'Motivated by this section' }).getByRole('link');
    const quote = page.getByRole('tooltip');
    await link.hover();
    expect(await quote.count()).toBe(0);
    await quote.waitFor();
    expect(await quote.innerText()).toMatch(/^\s*Decision in lat\.md\/auth\.md\s*A session is a token with an end, .* … Motivated by Audit/);
    expect(await quote.locator('mark').innerText()).toBe('Audit');
    await page.mouse.move(5, 400);
    await quote.waitFor({ state: 'hidden' });
    await page.keyboard.press('Tab');
    await link.focus();
    await quote.waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Entries of the right pane#Beside the link]]
  // @lat: [[tests/tg-explorer#Pages#Entry of the right pane]]
  it('treats a whole entry of the right pane as its link', async () => {
    const page = await openPage(`${base}/docs?id=lat.md/auth%23Auth%23Audit`);
    const side = page.getByRole('complementary');
    const pop = page.locator('#link-pop');
    const beside = async (entry: Locator): Promise<void> => {
      const link = entry.getByRole('link');
      const box = (await entry.boundingBox())!;
      const [x, y] = [box.x + box.width - 4, box.y + box.height - 4];
      await page.mouse.move(x, y);
      await pop.waitFor();
      expect(await link.evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe('underline');
      const p = (await pop.boundingBox())!;
      expect(p.x + p.width <= box.x || p.y >= box.y + box.height || p.y + p.height <= box.y).toBe(true);
      const to = new URL((await link.getAttribute('href'))!, page.url()).href;
      await page.mouse.click(x, y);
      await page.waitForURL(to);
    };
    await beside(side.locator('.entry').filter({ hasText: 'Motivated by this section' }));
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.goto(`${base}${CHECK}&src=src/auth.ts:3`);
    await beside(side.locator('.pairs li').first());
  });

  // @tg: verifies:: [[openspec:explorer#Link previews#Resting on a link]]
  // @lat: [[tests/tg-explorer#Pages#Resting on a link]]
  it('shows what a link leads to, beside it', async () => {
    const page = await openPage((await site(makeProject(), [{ word: 'token', section: 'auth#Sessions' }])) + CHECK);
    const main = page.getByRole('main');
    const pop = page.getByRole('tooltip').and(page.locator('#link-pop'));
    const shows = async (link: Locator, text: RegExp): Promise<void> => {
      await link.hover();
      await pop.filter({ hasText: text }).waitFor();
      expect((await link.getAttribute('aria-describedby'))!.split(' ')).toContain('link-pop');
      const [a, b] = [(await link.boundingBox())!, (await pop.boundingBox())!];
      expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false);
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= 1400 && b.y + b.height <= 900).toBe(true);
    };
    await shows(main.locator('.statement').getByRole('link', { name: 'Sessions', exact: true }), /^\s*Decision in lat\.md\/auth\.md\s*A session is a token/);
    await shows(main.locator('.statement a.word').first(), /^\s*Word in this project\s*A session is a token[\s\S]*Used in \d requirements/);
    await shows(main.locator('.crumb a, .crumbs a').first(), /^\s*Capability · auth\s*Sign-in\.\s*0 of 2 requirements are complete/);
    await shows(page.getByRole('navigation', { name: 'Requirements' }).getByRole('link', { name: /Log out/ }), /Requirement in auth\s*The system SHALL end the session\.\s*No code linked, its scenario has no test/);
    // The name of a capability in the list keeps the explanation of its count.
    const list = page.getByRole('navigation', { name: 'Requirements' });
    const name = list.getByRole('button', { name: 'auth', exact: true });
    await shows(name, /^\s*Capability · auth\s*Sign-in\.\s*0 of 2 requirements are complete/);
    await page.mouse.move(700, 880);
    await pop.waitFor({ state: 'detached' });
    expect(await name.getAttribute('aria-describedby')).toMatch(/^\S+-\d+$/);
    await shows(list.getByRole('link', { name: 'Overview of auth' }), /^\s*Capability · auth\s*Sign-in\./);
    // The pointer can go to the preview, and Esc closes it.
    await pop.hover();
    await page.waitForTimeout(400);
    expect(await pop.count()).toBe(1);
    await page.keyboard.press('Escape');
    expect(await pop.count()).toBe(0);
    await page.getByRole('link', { name: 'Overview', exact: true }).hover();
    await page.waitForTimeout(700);
    expect(await pop.count()).toBe(0);
    const overview = await openPage(base);
    await overview.getByRole('link', { name: 'add-x' }).hover();
    await overview.locator('#link-pop').filter({ hasText: /^\s*Pending change · add-x\s*Adds Remember me\. Changes Check token\.\s*2 requirements/ }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Link previews#On the way to the preview]]
  // @lat: [[tests/tg-explorer#Pages#On the way to the preview]]
  it('keeps a preview while the pointer moves to it, across other links', async () => {
    const page = await openPage(`${base}${CHECK}&src=src/auth.ts:3`);
    const pop = page.locator('#link-pop');
    const open = async (link: Locator): Promise<{ text: string; from: { x: number; y: number }; to: { x: number; y: number } }> => {
      const a = (await link.boundingBox())!;
      const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
      await page.mouse.move(from.x, from.y);
      await pop.waitFor();
      const b = (await pop.boundingBox())!;
      return { text: await pop.innerText(), from, to: { x: b.x + b.width / 2, y: b.y + b.height - 12 } };
    };
    const go = async (from: { x: number; y: number }, to: { x: number; y: number }, steps: number): Promise<void> => {
      for (let i = 1; i <= steps; i++) {
        await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
        await page.waitForTimeout(40);
      }
    };
    const list = page.getByRole('navigation', { name: 'Requirements' });
    for (const link of [list.getByRole('link', { name: 'Overview of auth' }), page.locator('aside .links a, aside .pairs a').first()]) {
      const { text, from, to } = await open(link);
      await go(from, to, 30);
      await page.waitForTimeout(700);
      expect(await pop.innerText()).toBe(text);
      await page.mouse.click(to.x, to.y);
      expect(await pop.count()).toBe(1);
      await page.mouse.move(700, 880);
      await pop.waitFor({ state: 'detached' });
    }
    // Toward the preview, but resting on the next link.
    const { text, from } = await open(list.getByRole('link', { name: 'Overview of auth' }));
    const next = (await list.getByRole('link', { name: /Check token/ }).boundingBox())!;
    await go(from, { x: next.x + next.width - 10, y: next.y + next.height / 2 }, 6);
    await pop.filter({ hasText: 'Requirement in auth' }).waitFor();
    expect(await pop.innerText()).not.toBe(text);
  });

  // @tg: verifies:: [[openspec:explorer#Link previews#First line]]
  // @lat: [[tests/tg-explorer#Pages#First line of a preview]]
  it('starts each preview with what the link leads to and where that is', async () => {
    const page = await openPage(`${base}${CHECK}`);
    const first = async (link: Locator): Promise<string> => {
      await page.mouse.move(700, 895);
      await page.locator('#link-pop').waitFor({ state: 'detached' });
      await link.hover();
      return page.locator('#link-pop b').innerText();
    };
    const main = page.getByRole('main');
    expect(await first(main.locator('.crumbs a').first())).toBe('Capability · auth');
    expect(await first(page.getByRole('navigation', { name: 'Requirements' }).getByRole('link', { name: /Log out/ }))).toBe('Requirement in auth');
    expect(await first(main.getByRole('link', { name: 'verifyToken' }).first())).toBe('Function in src/auth.ts');
    await page.goto(`${base}/docs?id=lat.md/auth%23Auth%23Audit`);
    await heading(page, 'Audit');
    expect(await first(page.locator('.entry').filter({ hasText: 'Motivated by this section' }).getByRole('link'))).toBe('Decision in lat.md/auth.md');
    expect(await first(page.getByRole('navigation', { name: 'Design docs' }).locator('a').first())).toMatch(/^Design doc · lat\.md\//);
  });

  // @tg: verifies:: [[openspec:explorer#Capability page#From the list]]
  // @lat: [[tests/tg-explorer#Pages#Capability page]]
  it('shows a capability as a whole, from its entry in the list', async () => {
    const page = await openPage(base + LOG_OUT);
    const list = page.getByRole('navigation', { name: 'Requirements' });
    const main = page.getByRole('main');
    const entry = list.getByRole('link', { name: 'Overview of auth' });
    expect(await list.locator('.tree ul a').first().innerText()).toBe('Overview');
    await entry.click();
    await heading(page, 'auth');
    expect(new URL(page.url()).searchParams.get('id')).toBe('openspec:auth');
    expect(await entry.getAttribute('aria-current')).toBe('page');
    expect(await main.locator('.crumbs code').innerText()).toBe('openspec/specs/auth/spec.md');
    expect(await main.locator('.state li').allInnerTexts()).toEqual(['Code linked for 1 of 2 requirements', '1 of 4 scenarios have a test', 'Explained in 1 section']);
    await main.getByText('Sign-in.').waitFor();
    expect(await main.locator('h2').allInnerTexts()).toEqual(['Requirements', 'Pending requirements', 'Design intent']);
    expect(await main.locator('.requirements h3').allInnerTexts()).toEqual(['Check token', 'Log out', expect.stringMatching(/^Remember me\s*added by add-x$/)]);
    expect(await main.locator('.requirements li').nth(1).innerText()).toMatch(/Log out\s*The system SHALL end the session\.\s*No code linked\s*Its scenario has no test/);
    await main.getByText('Names this capability in its frontmatter').waitFor();
    // All of an entry is its link.
    const box = (await main.locator('.requirements li').nth(1).boundingBox())!;
    await page.mouse.click(box.x + box.width - 5, box.y + box.height - 5);
    await heading(page, 'Log out');
    await main.locator('.crumbs').getByRole('link', { name: 'auth' }).click();
    await heading(page, 'auth');
    await page.goBack();
    await heading(page, 'Log out');
    const overview = await openPage(base);
    await overview.getByRole('main').getByRole('link', { name: 'auth', exact: true }).click();
    await heading(overview, 'auth');
  });

  // @tg: verifies:: [[openspec:explorer#Capability page#Whole spec as Markdown]]
  // @lat: [[tests/tg-explorer#Pages#Whole spec as Markdown]]
  it('shows the whole spec of a capability as Markdown, with nothing marked', async () => {
    const page = await openPage(`${base}/requirements?id=openspec:auth&view=markdown`);
    const main = page.getByRole('main');
    await main.getByText('# auth Specification').waitFor();
    await main.getByText('### Requirement: Log out').waitFor();
    expect(await main.locator('.marked, .hl, .target').count()).toBe(0);
    expect(await main.locator('.requirements').count()).toBe(0);
  });

  // @tg: verifies:: [[openspec:explorer#Capability page#Only in a change]]
  // @lat: [[tests/tg-explorer#Pages#Capability only in a change]]
  it('shows a capability that only a change has, among the pending ones', async () => {
    const url = await site(makeProject({ 'openspec/changes/add-y/specs/mail/spec.md': '## Purpose\nLetters.\n\n## ADDED Requirements\n\n### Requirement: Send\nThe system SHALL send a letter.\n\n#### Scenario: Sent\n- **WHEN** it is sent\n- **THEN** it arrives\n' }));
    const page = await openPage(`${url}/requirements?id=openspec:mail`);
    await heading(page, 'mail');
    const main = page.getByRole('main');
    await main.getByText('Pending in the change add-y.').waitFor();
    await main.getByText('Letters.').waitFor();
    expect(await main.locator('.state li').allInnerTexts()).toEqual(['Code linked for 0 of 1 requirement', '0 of 1 scenario has a test', 'No design intent linked']);
    await main.getByText('No design doc lists this spec or links to one of its requirements.').waitFor();
    const list = page.getByRole('navigation', { name: 'Requirements' });
    const entry = list.getByRole('link', { name: 'Overview of mail' });
    expect(await entry.getAttribute('aria-current')).toBe('page');
    await entry.hover();
    await page.locator('#link-pop').filter({ hasText: /^\s*Pending capability · mail\s*Letters\.\s*1 pending requirement$/ }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Requirement list#Far down the list]]
  // @lat: [[tests/tg-explorer#Pages#Far down the list]]
  it('brings the entry of the shown page into view', async () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`openspec/specs/a${i}/spec.md`, `# a${i} Specification\n\n## Purpose\nOne.\n\n## Requirements\n\n### Requirement: One\nIt SHALL be.\n\n#### Scenario: Is\n- **WHEN** seen\n- **THEN** it is\n`]));
    const url = await site(makeProject(many));
    for (const id of ['openspec:auth', 'openspec:auth%23Log+out']) {
      const page = await openPage(`${url}/requirements?id=${id}`);
      await page.waitForFunction(() => {
        const box = document.querySelector('.tree [aria-current]')?.getBoundingClientRect();
        return !!box && box.top >= 0 && box.bottom <= innerHeight;
      });
    }
  });

  // @tg: verifies:: [[openspec:explorer#Requirement page#Only untested scenarios]]
  // @lat: [[tests/tg-explorer#Pages#Only untested scenarios]]
  it('shows only the scenarios with or without a test', async () => {
    const page = await openPage(base + LOG_OUT.replace('Log+out', 'Check+token'));
    const names = (): Promise<string[]> => page.locator('.scenario h3').allInnerTexts();
    const all = await names();
    const untested = page.getByRole('button', { name: /^Untested\s*\d/ });
    await untested.click();
    expect(await names()).toEqual(all.filter((n) => n !== 'Valid token'));
    await page.getByRole('button', { name: /^Tested\s*1/ }).click();
    expect(await names()).toEqual(['Valid token']);
    await page.getByRole('button', { name: 'Clear filter' }).click();
    expect(await names()).toEqual(all);
    const none = await openPage(base + LOG_OUT);
    await none.getByRole('button', { name: /^Tested\s*0/ }).click();
    await none.getByText('No scenario has a test yet.').waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Requirement page#Filter stays in place]]
  // @lat: [[tests/tg-explorer#Pages#Filter stays in place]]
  it('leaves the filter of the scenarios where it is when it is used', async () => {
    const page = await openPage(base + LOG_OUT.replace('Log+out', 'Check+token'));
    const chips = page.getByRole('group', { name: 'Show only' }).getByRole('button');
    const places = (): Promise<number[][]> => chips.evaluateAll((all) => all.map((c) => c.getBoundingClientRect()).map((r) => [r.x, r.y, r.width, r.height]));
    const stays = async (): Promise<void> => {
      const before = await places();
      for (const n of [0, 1, 1, 0]) {
        await chips.nth(n).click();
        expect(await places()).toEqual(before);
      }
      await page.getByRole('button', { name: 'Clear filter' }).click();
      expect(await places()).toEqual(before);
    };
    await stays();
    // At the end of the page, a shorter list would pull it down.
    await page.setViewportSize({ width: 1400, height: 420 });
    await page.locator('#scenarios').evaluate((h) => h.scrollIntoView({ block: 'start', behavior: 'instant' }));
    expect(await page.getByRole('main').evaluate((m) => m.scrollTop)).toBeGreaterThan(0);
    await stays();
    await page.setViewportSize({ width: 390, height: 500 });
    await stays();
  });

  // @tg: verifies:: [[openspec:explorer#Requirements behind a figure#Part of the bar]]
  // @lat: [[tests/tg-explorer#Pages#Part of the bar]]
  it('lists the requirements behind a part of the bar', async () => {
    const page = await openPage(base);
    const main = page.getByRole('main');
    const top = async (): Promise<number> => (await main.getByRole('heading', { name: 'Pending changes' }).boundingBox())!.y;
    const before = await top();
    const lacking = main.getByRole('button', { name: '1 lacking both' });
    await lacking.click();
    await main.getByText('Click to set filter').waitFor({ state: 'hidden' });
    await page.mouse.move(700, 880);
    await page.waitForTimeout(200);
    expect(await lacking.getAttribute('aria-pressed')).toBe('true');
    expect(await main.locator('tbody tr').allInnerTexts()).toEqual([expect.stringMatching(/Log out\s+auth\s+None\s+0 of 1/)]);
    expect(await top()).toBe(before);
    await main.getByRole('button', { name: 'Clear filter' }).click();
    await main.getByRole('heading', { name: 'Capabilities with the most gaps' }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Requirements behind a figure#Only rested on]]
  // @lat: [[tests/tg-explorer#Pages#Only rested on]]
  it('lists the requirements behind a figure while the pointer is on it', async () => {
    const page = await openPage(base);
    const main = page.getByRole('main');
    const top = async (): Promise<number> => (await main.getByRole('heading', { name: 'Pending changes' }).boundingBox())!.y;
    const before = await top();
    await main.getByRole('button', { name: '1 lacking both' }).hover();
    await main.getByRole('heading', { name: 'Requirements lacking both' }).waitFor();
    await main.getByText('Click to set filter').waitFor();
    expect(await top()).toBe(before);
    await page.mouse.move(700, 880);
    await main.getByRole('heading', { name: 'Capabilities with the most gaps' }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Copy text#Copied from the page]]
  // @lat: [[tests/tg-explorer#Pages#Copied from the page]]
  it('copies a code block and a path', async () => {
    const root = makeProject({ 'lat.md/how.md': '# How\n\nRun this.\n\n```bash\nnpx tg check\nnpx tg trace\n```\n' });
    const page = await openPage(`${await site(root)}/docs?id=lat.md/how%23How`, { permissions: ['clipboard-read', 'clipboard-write'] });
    const clipboard = (): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
    const button = page.locator('.block button');
    const look = (): Promise<string> => button.evaluate((b) => getComputedStyle(b).backgroundColor);
    expect(await button.evaluate((b) => getComputedStyle(b).opacity)).toBe('0');
    await page.locator('.block pre').hover({ position: { x: 5, y: 5 } });
    await expect.poll(() => button.evaluate((b) => getComputedStyle(b).opacity)).toBe('1');
    const before = await look();
    await button.hover();
    expect(await look()).not.toBe(before);
    await button.click();
    await page.locator('.block').getByText('Copied').waitFor({ state: 'attached' });
    expect((await clipboard()).trim()).toBe('npx tg check\nnpx tg trace');
    await page.goto(new URL(`${CHECK}&src=src/auth.ts:3`, page.url()).href);
    await page.locator('aside .path').getByRole('button', { name: 'Copy path' }).click();
    await expect.poll(clipboard).toMatch(/^src\/auth\.ts/);
  });

  describe('the buttons beside a path', () => {
    const seen = (line: Locator): Promise<string> => line.locator('.tools > span').evaluate((s) => getComputedStyle(s).opacity);
    const names = (line: Locator): Promise<(string | null)[]> => line.locator('.tools :is(a, button)').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    // @tg: verifies:: [[openspec:explorer#Buttons beside a path#Pointer on the line]]
    // @lat: [[tests/tg-explorer#Pages#Pointer on the line]]
    it('show on the line of the path only, and move nothing', async () => {
      const page = await openPage(base + CHECK);
      await page.locator('aside .path').waitFor();
      const lines = page.locator('.at');
      const all = await lines.count();
      expect(all).toBeGreaterThan(3);
      const heights = (): Promise<number[]> => page.locator('.at, .card, .crumbs').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      const before = await heights();
      await page.mouse.move(700, 5);
      for (let i = 0; i < all; i++) await expect.poll(() => seen(lines.nth(i))).toBe('0');
      for (let i = 0; i < all; i++) {
        await lines.nth(i).locator('code').hover({ force: true });
        for (let k = 0; k < all; k++) await expect.poll(() => seen(lines.nth(k))).toBe(k === i ? '1' : '0');
      }
      expect(await heights()).toEqual(before);
      // The rest of a card is not the line of its path.
      await page.locator('.card.place a').first().locator('code, strong').hover({ force: true });
      for (let i = 0; i < all; i++) await expect.poll(() => seen(lines.nth(i))).toBe('0');
    });

    // @tg: verifies:: [[openspec:explorer#Buttons beside a path#No room beside the path]]
    // @lat: [[tests/tg-explorer#Pages#No room beside the path]]
    it('lie over the end of a path that fills its line, and break no line', async () => {
      const page = await openPage(`${base + CHECK}&src=src/auth.ts:3`);
      await page.locator('aside .path').waitFor();
      for (const [at, line, least] of [['.crumbs', '.crumbs', 130], ['.card.place', '.card.place .at', 130], ['aside .path', 'aside .path .at', 90]] as const) {
        const seen = await page.evaluate(([at, line, least]) => {
          const box = document.querySelector<HTMLElement>(at)!;
          const row = document.querySelector<HTMLElement>(line)!;
          const tools = row.querySelector<HTMLElement>('.tools')!;
          const text = document.createRange();
          text.selectNodeContents(row.querySelector('code')!);
          const lines = (): string => [...text.getClientRects()].map((r) => `${r.left} ${r.width}`).join();
          return [...Array(150).keys()].map((i) => {
            box.style.width = `${least + 2 * i}px`;
            const buttons = tools.firstElementChild!.getBoundingClientRect();
            const last = [...text.getClientRects()].at(-1)!;
            const seen = { width: box.style.width, lines: lines(), right: buttons.right - row.getBoundingClientRect().right, gap: buttons.left - last.right, down: Math.abs(buttons.top + buttons.bottom - last.top - last.bottom) / 2 };
            tools.style.display = 'none';
            const without = lines();
            tools.style.display = '';
            return { ...seen, without };
          });
        }, [at, line, least] as const);
        expect(seen.some((s) => s.gap < -5), at).toBe(true);
        expect(seen.some((s) => Math.abs(s.gap) < 1 && s.right < -5), at).toBe(true);
        for (const s of seen) {
          expect(s.lines, `${at} ${s.width}`).toBe(s.without);
          expect(s.right).toBeLessThan(1);
          // In a card, a path over two lines takes the whole width, and the buttons stand at its right.
          if (at === '.crumbs' || !s.lines.includes(',')) expect(s.gap, `${at} ${s.width}`).toBeLessThan(1);
          expect(s.down).toBeLessThan(8);
        }
      }
    });

    // @tg: verifies:: [[openspec:explorer#Buttons beside a path#Button on a card]]
    // @lat: [[tests/tg-explorer#Pages#Button on a card]]
    it('act on their own, and the rest of the card still opens the place', async () => {
      const page = await openPage(base + CHECK, { permissions: ['clipboard-read', 'clipboard-write'] });
      const card = page.locator('.card.place').filter({ hasText: 'verifyToken' });
      const address = page.url();
      await card.getByRole('button', { name: 'Copy path' }).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('src/auth.ts:3');
      expect(page.url()).toBe(address);
      await card.locator('.at code').click({ force: true });
      await expect.poll(() => new URL(page.url()).searchParams.get('src')).toBe('src/auth.ts:3');
    });

    // @tg: verifies:: [[openspec:explorer#Buttons beside a path#Keyboard and touch]]
    // @lat: [[tests/tg-explorer#Pages#Keyboard and touch]]
    it('show for the keyboard, and always on a touch screen', async () => {
      const page = await openPage(base + CHECK);
      const crumbs = page.locator('.crumbs');
      await crumbs.getByRole('link').first().focus();
      expect(await seen(crumbs)).toBe('0');
      await page.keyboard.press('Tab');
      await expect.poll(() => seen(crumbs)).toBe('1');
      const phone = await openPage(base + CHECK, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
      const lines = phone.locator('main .at');
      for (let i = 0; i < await lines.count(); i++) expect(await seen(lines.nth(i))).toBe('1');
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    // @tg: verifies:: [[openspec:explorer#Buttons beside a path#Whole file from the right pane]]
    // @lat: [[tests/tg-explorer#Pages#Whole file from the right pane]]
    it('show the whole file in the right pane, and only there', async () => {
      const page = await openPage(`${base}/docs?id=lat.md/auth%23Auth%23Sessions`);
      const entry = page.locator('aside .entry').filter({ hasText: 'src/auth.ts' }).first();
      expect(await names(entry)).toEqual(['Copy path', 'Show whole file']);
      await entry.getByRole('button', { name: 'Show whole file' }).click();
      await page.locator('aside .path').getByRole('button', { name: 'Show only this part' }).waitFor();
      await page.locator('aside .line .no').getByText('1', { exact: true }).waitFor();
      await page.goto(base + CHECK);
      await page.locator('aside .path').waitFor();
      const lines = page.locator('main .at');
      for (let i = 0; i < await lines.count(); i++) expect(await names(lines.nth(i))).toEqual(['Copy path']);
    });
  });

  // @tg: verifies:: [[openspec:explorer#Source view#Code beside the requirement]]
  // @lat: [[tests/tg-explorer#Pages#Code beside the requirement]]
  it('shows the code beside the requirement, with the other requirement linked', async () => {
    const page = await openPage(base + CHECK);
    await page.getByRole('main').getByRole('link', { name: /lets a valid token in/ }).click();
    await page.getByRole('main').getByRole('link', { name: /^Function verifyToken/ }).click();
    const side = page.getByRole('complementary');
    await side.getByText('Implements this requirement').waitFor();
    expect(await side.locator('.marked .no').allInnerTexts()).toContain('3');
    expect(await side.locator('.lines').innerText()).toContain('// <b>minutes</b>');
    expect(await side.locator('.hljs-keyword').count()).toBeGreaterThan(0);
    expect(await side.locator('.pairs a').allInnerTexts()).toEqual(expect.arrayContaining(['Refusals logged', 'Sessions']));
    await heading(page, 'Check token');
    await side.locator('.pairs').getByRole('link', { name: 'Refusals logged' }).click();
    await heading(page, 'Refusals logged');
  });

  // @tg: verifies:: [[openspec:explorer#Source view#Whole file]]
  // @lat: [[tests/tg-explorer#Pages#Whole file]]
  it('shows the whole file and only the part again', async () => {
    const url = await site(makeProject({ 'src/long.ts': `${'// filler\n'.repeat(200)}// ${TG} implements:: [[openspec:auth#Log out]]\nexport function out() {}\n` }));
    const page = await openPage(`${url}${LOG_OUT}&src=src/long.ts:201`);
    const side = page.getByRole('complementary');
    await side.getByRole('button', { name: 'Show whole file' }).click();
    await expect.poll(() => side.locator('.line').count()).toBeGreaterThan(200);
    await side.getByRole('button', { name: 'Show only this part' }).click();
    await expect.poll(() => side.locator('.line').count()).toBeLessThan(60);
    await side.getByRole('button', { name: 'Show whole file' }).waitFor();
    await page.goto(`${url}/source?at=src/long.ts:201`);
    await expect.poll(() => page.locator('main .line').count()).toBeGreaterThan(200);
    expect(await page.getByRole('button', { name: /^Show (whole|only)/ }).count()).toBe(0);
    await expect.poll(() => page.locator('main .marked').first().evaluate((l) => l.getBoundingClientRect().top < innerHeight)).toBe(true);
  });

  // @tg: verifies:: [[openspec:explorer#Shown declaration#Function in a whole file]]
  // @lat: [[tests/tg-explorer#Pages#Declaration in the whole file]]
  it('marks the declaration in the whole file, below the marks of links', async () => {
    const note = `// ${TG} implements:: [[openspec:auth#Log out]]\n`;
    const url = await site(makeProject({ 'src/two.ts': `${note}export function one() {\n  ${note}  return 1;\n}\n\nexport function two() {}\n${'// filler\n'.repeat(90)}` }));
    const page = await openPage(`${url}${LOG_OUT}&src=src/two.ts:1`);
    const side = page.getByRole('complementary');
    const colors = () => side.locator('.line').evaluateAll((all) => all.map((l) => getComputedStyle(l).backgroundColor));
    await side.locator('.marked').waitFor();
    expect(new Set((await colors()).slice(1)).size).toBe(1);
    await side.getByRole('button', { name: 'Show whole file' }).click();
    await side.locator('.about').first().waitFor();
    const [link, head, inner, body, end, gap, other] = await colors();
    expect(new Set([head, body, end]).size).toBe(1);
    expect(new Set([gap, other]).size).toBe(1);
    expect(inner).toBe(link);
    expect(new Set([link, head, gap]).size).toBe(3);
  });

  // @tg: verifies:: [[openspec:explorer#Links in comments#Preview of an annotation's link]]
  // @lat: [[tests/tg-explorer#Pages#Link in shown code]]
  it('follows a link in shown code and previews it', async () => {
    const page = await openPage(`${base}${CHECK}&src=src/auth.ts:3`);
    const link = page.getByRole('complementary').locator('.line a').first();
    await link.hover();
    await page.locator('#link-pop').getByText(/^Requirement in /).waitFor();
    const name = (await link.innerText()).split('#')[1]!;
    await link.click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Pending requirements#Version in the same view]]
  // @lat: [[tests/tg-explorer#Pages#Version in the same view]]
  it('keeps the view between the current and the pending version', async () => {
    const page = await openPage(base + CHECK);
    const view = page.getByRole('group', { name: 'View as' });
    await view.getByRole('button', { name: 'Markdown' }).click();
    await page.getByRole('link', { name: 'See the pending version' }).click();
    await page.getByRole('region', { name: 'openspec/changes/add-x/specs/auth/spec.md as Markdown' }).waitFor();
    await page.getByRole('link', { name: 'the current version' }).click();
    await page.getByRole('region', { name: 'openspec/specs/auth/spec.md as Markdown' }).waitFor();
    await view.getByRole('button', { name: 'Rendered' }).click();
    await page.getByRole('link', { name: 'See the pending version' }).click();
    await page.getByText('Pending in the change').waitFor();
    await page.getByRole('heading', { name: 'Scenarios and their tests' }).waitFor();
    expect(page.url()).not.toContain('view=');
  });

  // @tg: verifies:: [[openspec:explorer#Markdown view#Switch to Markdown]]
  // @lat: [[tests/tg-explorer#Pages#Switch to Markdown]]
  it('switches a page to its Markdown file and back', async () => {
    const page = await openPage(base + CHECK);
    const view = page.getByRole('group', { name: 'View as' });
    await view.getByRole('button', { name: 'Markdown' }).click();
    const lines = page.getByRole('region', { name: 'openspec/specs/auth/spec.md as Markdown' });
    await lines.waitFor();
    expect(await lines.locator('.marked').first().innerText()).toContain('### Requirement: Check token');
    expect(await lines.locator('.marked').last().innerText()).toContain('the caller is refused');
    expect(page.url()).toContain('view=markdown');
    // The file scrolls in its box to the requirement, and the page around it stays.
    const at = await lines.evaluate((box) => ({
      gap: Math.round(box.querySelector('.marked')!.getBoundingClientRect().top - box.getBoundingClientRect().top),
      left: box.scrollHeight - box.clientHeight - box.scrollTop,
      pane: box.closest('main')!.scrollHeight - box.closest('main')!.clientHeight,
    }));
    expect(at.pane).toBe(0);
    expect(at.gap === 5 || at.left < 2).toBe(true);
    await page.reload();
    await lines.getByRole('link', { name: 'auth#Sessions' }).click();
    await heading(page, 'Sessions');
    await page.goBack();
    await view.getByRole('button', { name: 'Rendered' }).click();
    await page.getByRole('heading', { name: 'Scenarios and their tests' }).waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Links to elements#Link to an element]]
  // @lat: [[tests/tg-explorer#Pages#Link to an element]]
  it('opens a section at the element a link leads to', async () => {
    const filler = 'Some words.\n\n'.repeat(80);
    const page = await openPage(`${await site(makeProject({ 'lat.md/rules.md': `# Rules\n\nSee [[rules#^lockout]].\n\n## Limits\n\nLimits.\n\n${filler}<rule id="lockout">Five tries.</rule>\n\n${filler}` }))}/docs?id=lat.md/rules%23Rules`);
    await page.getByRole('link', { name: 'Limits: lockout' }).click();
    await heading(page, 'Limits');
    const rule = page.getByRole('region', { name: 'Rule lockout' });
    expect(await rule.getAttribute('class')).toContain('target');
    await rule.and(page.locator(':visible')).waitFor();
    expect(await rule.evaluate((e) => Math.round(e.getBoundingClientRect().top - document.querySelector('main')!.getBoundingClientRect().top))).toBe(16);
  });

  // @tg: verifies:: [[openspec:explorer#Links to elements#Element's own link]]
  // @lat: [[tests/tg-explorer#Pages#Own link of an element]]
  it('offers the address of an element', async () => {
    const page = await openPage(`${await site(makeProject({ 'lat.md/rules.md': '# Rules\n\nRules.\n\n<rule id="lockout">Five tries.</rule>\n' }))}/docs?id=lat.md/rules%23Rules`);
    const rule = page.getByRole('region', { name: 'Rule lockout' });
    const own = rule.getByRole('link', { name: /^Link to / });
    const seen = (): Promise<string> => own.evaluate((e) => getComputedStyle(e).opacity);
    await page.mouse.move(0, 0);
    expect(await seen()).toBe('0');
    await rule.hover();
    await expect.poll(seen).toBe('1');
    await own.click();
    await page.waitForFunction(() => document.querySelector('.target'));
    expect(new URL(page.url()).href).toContain('lockout');
    const copy = await openPage(page.url());
    expect(await copy.getByRole('region', { name: 'Rule lockout' }).getAttribute('class')).toContain('target');
  });

  // @lat: [[tests/tg-explorer#Pages#Back in the moment of drawing]]
  it('switches the page that is shown after going back at once', async () => {
    const page = await openPage(base + CHECK);
    // Going back in the moment the other page is drawn, before its effects have run.
    await page.evaluate((back) => {
      const seen = new MutationObserver(() => {
        if (document.querySelector('main h1')?.textContent !== 'Sessions') return;
        seen.disconnect();
        history.replaceState(null, '', back);
        dispatchEvent(new PopStateEvent('popstate'));
      });
      seen.observe(document.body, { childList: true, subtree: true, characterData: true });
    }, CHECK);
    await page.getByRole('main').getByRole('link', { name: /^Sessions/ }).first().click();
    await heading(page, 'Check token');
    await page.getByRole('group', { name: 'View as' }).getByRole('button', { name: 'Markdown' }).click();
    await page.waitForURL(/view=markdown/);
    expect(new URL(page.url()).searchParams.get('id')).toBe('openspec:auth#Check token');
  });

  // @tg: verifies:: [[openspec:explorer#Linked words#Word chosen]]
  // @lat: [[tests/tg-explorer#Pages#Word chosen]]
  it('shows a word beside the page that uses it', async () => {
    const page = await openPage((await site(makeProject(), [{ word: 'token', section: 'auth#Sessions' }])) + CHECK);
    await page.locator('.statement a.word', { hasText: 'token' }).first().click();
    const side = page.getByRole('complementary');
    await side.getByRole('heading', { name: 'token', exact: true }).waitFor();
    expect(await side.innerText()).toContain('A session is a token with an end');
    expect(await side.innerText()).toMatch(/Used in \d requirements[\s\S]*Refusals logged/);
    await heading(page, 'Check token');
    await page.locator('.statement a.word[aria-current=true]').first().waitFor();
    await page.goBack();
    await side.getByText('Implements this requirement').waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Explorer search#Find by name]]
  // @lat: [[tests/tg-explorer#Pages#Find by name]]
  it('opens a requirement with the keyboard alone', async () => {
    const page = await openPage(`${base}/docs`);
    await page.keyboard.press('/');
    await page.keyboard.type('log ou');
    await page.keyboard.press('Enter');
    await heading(page, 'Log out');
    await page.keyboard.press('/');
    const answered = page.waitForResponse((r) => r.url().endsWith('/api/search?q=session'));
    await page.keyboard.type('session');
    await answered;
    await page.getByRole('option', { name: /Session ended/ }).waitFor();
    await page.keyboard.press('ArrowDown');
    const second = page.getByRole('option', { selected: true });
    const title = await second.locator('.hit').innerText();
    await page.keyboard.press('Enter');
    await page.waitForFunction((t) => document.querySelector('main h1')?.textContent === t || document.querySelector('.target h3 a')?.textContent === t, title);
  });

  // @tg: verifies:: [[openspec:explorer#Explorer search#Kind of a hit]]
  // @lat: [[tests/tg-explorer#Pages#Kind of a hit]]
  it('names the kind of each hit and hides the key in use', async () => {
    const page = await openPage(`${await site(makeProject({ 'lat.md/picks.md': '---\ntype: Decision\n---\n# Picks\n\nPicks.\n\n## Log twice\n\nTwice.\n' }))}/docs`);
    const key = page.locator('.search > kbd');
    expect(await key.isVisible()).toBe(true);
    await page.keyboard.press('/');
    expect(await key.isVisible()).toBe(false);
    await page.keyboard.type('log');
    const kinds = page.getByRole('option').locator('.kind');
    await kinds.first().waitFor();
    const words = (await kinds.allInnerTexts()).map((w) => w.trim().toLowerCase());
    expect(words).toEqual(expect.arrayContaining(['decision', 'function']));
    expect(words).not.toContain('symbol');
    expect(words).not.toContain('section');
  });

  // @tg: verifies:: [[openspec:explorer#Full-text search#Way to the text]]
  // @lat: [[tests/tg-explorer#Pages#Way to the text]]
  it('leads from the names to the results in the text', async () => {
    const page = await openPage(`${await site(makeProject(Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`src/audit${n}.ts`, '']))))}/docs`);
    await page.keyboard.press('/');
    await page.keyboard.type('audit');
    const bar = page.getByRole('button', { name: /^In the text \d+ found/ });
    await bar.click();
    await bar.waitFor({ state: 'detached' });
    const first = page.getByRole('group', { name: /^In the text/ }).getByRole('option').first();
    expect(await first.getAttribute('aria-selected')).toBe('true');
    expect(await first.locator('mark').first().innerText()).toBe('audit');
    const [row, list] = [await first.boundingBox(), await page.locator('.hits').boundingBox()];
    expect(row!.y).toBeGreaterThan(list!.y);
    expect(row!.y + row!.height).toBeLessThanOrEqual(list!.y + list!.height);
    await page.keyboard.press('Enter');
    await heading(page, 'Check token');
  });

  // @tg: verifies:: [[openspec:explorer#Icon of what is shown#Title in the right pane]]
  // @lat: [[tests/tg-explorer#Pages#Title in the right pane]]
  it('puts the icon of what is shown before its title in the right pane', async () => {
    const page = await openPage(base + CHECK);
    const main = page.getByRole('main');
    const head = page.locator('aside .about-source');
    for (const [title, kind] of [['verifyToken', 'Function'], ['lets a valid token in', 'Test'], ['Sessions', 'Decision']] as const) {
      await main.locator('a.card, .card a').filter({ hasText: title }).first().click();
      await head.getByRole('heading', { name: title }).getByRole('img', { name: kind }).waitFor();
      const left = await head.evaluate((e) => {
        const text = document.createRange();
        text.selectNodeContents([...e.querySelector('h2')!.childNodes].find((n) => n.nodeType === 3 && n.textContent!.trim())!);
        return [text.getBoundingClientRect().left, e.querySelector('.path code')!.getBoundingClientRect().left];
      });
      expect(Math.abs(left[0]! - left[1]!)).toBeLessThan(1);
    }
  });

  // @tg: verifies:: [[openspec:explorer#Explorer search#Search cleared]]
  // @lat: [[tests/tg-explorer#Pages#Search cleared]]
  it('shows the hits in parts and empties the field', async () => {
    const page = await openPage(`${base}/docs`);
    await page.keyboard.press('/');
    await page.keyboard.type('token');
    const list = page.getByRole('listbox');
    await list.getByRole('group', { name: /^Tests 1 found/ }).waitFor();
    // Past the last hit of a part, the first of the next one.
    const first = await list.getByRole('group').first().getByRole('option').count();
    for (let n = 0; n < first; n++) await page.keyboard.press('ArrowDown');
    expect(await list.getByRole('group').nth(1).getByRole('option').first().getAttribute('aria-selected')).toBe('true');
    await page.getByRole('button', { name: 'Clear search' }).click();
    const field = page.getByRole('combobox');
    expect(await field.inputValue()).toBe('');
    expect(await field.evaluate((e) => e === document.activeElement)).toBe(true);
    await page.keyboard.type('zzz');
    await page.getByText('Nothing matches.').waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Search help#Way to the help]]
  // @lat: [[tests/tg-explorer#Pages#Way to the help]]
  it('opens the search help from the results with the keyboard, and closes it in each way', async () => {
    const page = await openPage(`${base}/docs`);
    const field = page.getByRole('combobox');
    const line = page.getByRole('button', { name: /^Search one kind only.*All operators$/ });
    const help = page.getByRole('dialog', { name: 'Help: Search syntax' });
    const closed = async (): Promise<void> => {
      await help.waitFor({ state: 'detached' });
      expect(await field.evaluate((e) => e === document.activeElement)).toBe(true);
    };
    await page.keyboard.press('/');
    for (const words of ['zzz', 'token']) {
      await field.fill(words);
      await (words === 'zzz' ? page.getByText('Nothing matches.') : page.getByRole('option').first()).waitFor();
      const [results, foot] = [await page.locator('.hits').boundingBox(), await line.boundingBox()];
      expect(Math.abs(results!.y + results!.height - foot!.y - foot!.height)).toBeLessThan(2);
    }
    const height = (await line.boundingBox())!.height;
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await help.waitFor();
    expect(await help.evaluate((e) => e.matches(':modal') && e.contains(document.activeElement))).toBe(true);
    expect(await help.getByRole('heading').allInnerTexts()).toEqual(['Help: Search syntax', 'Type operators', 'Generic operators', 'Good to know']);
    expect(await help.getByText('What it matches').count()).toBe(2);
    expect(await help.locator('.op').last().innerText()).toMatch(/^file:\s+Files of any kind, by name$/);
    const hint = help.getByText('Hint: press Esc to close this dialog');
    expect(await hint.locator('kbd').innerText()).toBe('Esc');
    expect((await hint.boundingBox())!.height).toBe(height);
    // The name of the button is not hidden behind the dialog. A bubble lets the pointer through, so it is no hit by itself.
    await help.getByRole('button', { name: 'Close' }).hover();
    await page.locator('.bubble:popover-open').filter({ hasText: 'Close' }).waitFor();
    await page.keyboard.press('Escape');
    await closed();
    await line.click();
    await help.getByRole('button', { name: 'Close' }).click();
    await closed();
    await line.click();
    await help.getByText('Good to know').click();
    expect(await help.isVisible()).toBe(true);
    await page.mouse.click(20, 400);
    await closed();
    expect(await field.inputValue()).toBe('token');
  });

  // @tg: verifies:: [[openspec:explorer#Search help#Touch screen]]
  // @lat: [[tests/tg-explorer#Pages#Help on a touch screen]]
  it('leaves the hint on Esc out on a touch screen', async () => {
    const page = await openPage(`${base}/docs`, { viewport: { width: 360, height: 700 }, isMobile: true, hasTouch: true });
    await page.getByRole('combobox').tap();
    await page.keyboard.type('token');
    await page.getByRole('button', { name: /All operators$/ }).tap();
    const help = page.getByRole('dialog');
    await help.getByText('Good to know').waitFor();
    expect(await help.getByText('Hint: press').isVisible()).toBe(false);
    const box = (await help.boundingBox())!;
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThan(360);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
    await help.getByRole('button', { name: 'Close' }).tap();
    await help.waitFor({ state: 'detached' });
  });

  // @tg: verifies:: [[openspec:explorer#Operator from the help#Operator chosen]]
  // @lat: [[tests/tg-explorer#Pages#Operator chosen]]
  it('puts an operator from the help before the words, in place of another', async () => {
    const page = await openPage(`${base}/docs`);
    const field = page.getByRole('combobox');
    await page.keyboard.press('/');
    for (const [before, operator, after] of [['token', 'function:', 'function: token'], ['function: token', 'requirement:', 'requirement: token'], ['?generic', 'design:', 'design: ']] as const) {
      await field.fill(before);
      await page.getByRole('button', { name: /All operators$/ }).click();
      await page.getByRole('dialog').getByRole('button', { name: operator }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      expect(await field.inputValue()).toBe(after);
      expect(await field.evaluate((e) => e === document.activeElement)).toBe(true);
      const kind = { 'function:': 'function', 'requirement:': 'requirement', 'design:': 'decision' }[operator];
      await expect.poll(async () => [...new Set(await page.getByRole('option').locator('.kind').allInnerTexts())]).toContain(kind);
    }
  });

  // @tg: verifies:: [[openspec:explorer#Search in the help#Section chosen]]
  // @lat: [[tests/tg-explorer#Pages#Section of the help]]
  it('finds a section of the help and opens the help there', async () => {
    const page = await openPage(`${base}/docs`);
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/search')) asked.push(r.url()); });
    await page.keyboard.press('/');
    await page.keyboard.type('?');
    const part = page.getByRole('group', { name: 'Help 3 found' });
    await part.waitFor();
    expect(await page.getByRole('listbox').getByRole('group').count()).toBe(1);
    await page.keyboard.type('first letters');
    await page.getByRole('group', { name: 'Help 1 found' }).waitFor();
    expect(await page.getByRole('option').locator('mark').allInnerTexts()).toEqual(['first', 'letters']);
    await page.keyboard.press('Enter');
    const title = page.getByRole('dialog').getByRole('heading', { name: 'Good to know' });
    await title.waitFor();
    expect(await title.evaluate((e) => e === document.activeElement)).toBe(true);
    await page.keyboard.press('Escape');
    await page.getByRole('option', { name: /Good to know/ }).click();
    await title.waitFor();
    expect(asked).toEqual([]);
  });

  // @tg: verifies:: [[openspec:explorer#Live files#Annotation added]]
  // @lat: [[tests/tg-explorer#Pages#Annotation added]]
  it('shows a new link without a reload and keeps the scroll position', async () => {
    const paragraphs = Array.from({ length: 60 }, (_, n) => `Paragraph ${n}.\n\n`).join('');
    const root = makeProject({ 'openspec/specs/auth/spec.md': PROJECT['openspec/specs/auth/spec.md']!.replace('SHALL end the session.', `SHALL end the session.\n\n${paragraphs}`) });
    // The status grows by a line when the code is linked, so the text below it moves within the page.
    const grows = '.state { display: block } .state > .gap-text { display: none }';
    const page = await openPage((await site(root, [], grows)) + LOG_OUT);
    const height = (): Promise<number> => page.locator('.state').evaluate((e) => e.clientHeight);
    const line = page.getByText('Paragraph 30.', { exact: true });
    await line.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const before = { height: await height(), top: (await line.boundingBox())!.y };
    write(root, 'src/auth.ts', PROJECT['src/auth.ts']!.replace('export function logOut', `// ${TG} implements:: [[openspec:auth#Log out]]\nexport function logOut`));
    await page.locator('.state').getByText('Code linked in 1 place').waitFor({ timeout: 8000 });
    expect(await height()).toBeGreaterThan(before.height);
    expect(Math.abs((await line.boundingBox())!.y - before.top)).toBeLessThan(2);
  });

  // @tg: verifies:: [[openspec:explorer#Live files#Reading shown]]
  // @lat: [[tests/tg-explorer#Pages#Reading shown]]
  it('says that it is updating while changed files are read', async () => {
    const root = makeProject();
    const page = await openPage((await site(root)) + CHECK);
    const status = page.locator('.live');
    await status.getByText('Up to date with the files').waitFor();
    write(root, 'src/auth.ts', `${PROJECT['src/auth.ts']}\n// more\n`);
    await status.getByText('Updating…').waitFor({ timeout: 8000 });
    await status.getByText('Up to date with the files').waitFor();
    await status.hover();
    await status.getByRole('tooltip').waitFor();
    expect(await status.getByRole('tooltip').innerText()).toMatch(/Changes show up by themselves[\s\S]*Last change loaded just now, at \d/);
  });

  // @tg: verifies:: [[openspec:explorer#Addressable pages#Shared address]]
  // @lat: [[tests/tg-explorer#Pages#Shared address]]
  it('opens the same requirement and source from a copied address, and goes back', async () => {
    const page = await openPage(base + CHECK);
    await page.getByRole('main').getByRole('link', { name: /lets a valid token in/ }).click();
    const side = page.getByRole('complementary');
    await side.getByText('Verifies the scenario Valid token').waitFor();
    const copy = await openPage(page.url());
    await heading(copy, 'Check token');
    await copy.getByRole('complementary').getByText('Verifies the scenario Valid token').waitFor();
    expect(await copy.title()).toMatch(/^Check token · tg-/);
    expect(await (await fetch(base)).text()).toContain('<title>Typed Graph Explorer</title>');
    // The project is known before the requirement, whose answer is held back here.
    let release = (): void => undefined;
    const held = new Promise<void>((done) => (release = done));
    await copy.route('**/api/requirement?*', async (route) => {
      await held;
      await route.continue();
    });
    await copy.reload();
    await copy.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Design docs' }).waitFor();
    expect(await copy.title()).toMatch(/^Typed Graph Explorer · tg-/);
    release();
    await heading(copy, 'Check token');
    expect(await copy.title()).toMatch(/^Check token · tg-/);
    await page.goBack();
    await side.getByText('Implements this requirement').waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Addressable pages#Unknown id]]
  // @lat: [[tests/tg-explorer#Pages#Unknown id]]
  it('suggests the closest requirement for an unknown one', async () => {
    const page = await openPage(`${base}/requirements?id=openspec:auth%23Chek+token`);
    await heading(page, 'Not found');
    await page.getByRole('main').getByRole('link', { name: 'Check token' }).click();
    await heading(page, 'Check token');
    const spec = await openPage(`${base}/requirements?id=openspec:aut`);
    await heading(spec, 'Not found');
    await spec.getByRole('main').getByRole('link', { name: 'auth' }).click();
    await heading(spec, 'auth');
  });

  // @tg: verifies:: [[openspec:explorer#Start command#No OpenSpec requirements]]
  // @lat: [[tests/tg-explorer#Pages#No OpenSpec requirements]]
  it('says that there are no requirements and still shows the docs', async () => {
    const none = Object.fromEntries(Object.keys(PROJECT).filter((k) => /^(openspec|docs|src|test)\//.test(k)).map((k) => [k, null]));
    const url = await site(makeProject({ ...none, 'lat.md/auth.md': '# Auth\n\nHow signing in works.\n' }));
    const page = await openPage(`${url}/requirements`);
    expect(await page.getByRole('main').innerText()).toContain('openspec/specs has no requirements');
    await page.getByRole('link', { name: 'read the design docs' }).click();
    await heading(page, 'Docs');
    await page.getByRole('navigation', { name: 'Design docs' }).getByRole('link', { name: 'auth' }).click();
    await heading(page, 'Auth');
  });

  // @tg: verifies:: [[openspec:explorer#Small screens and assistive use#Phone width]]
  // @lat: [[tests/tg-explorer#Pages#Narrow screens]]
  it('reaches the list, the requirement and the source on a phone', async () => {
    for (const width of [360, 390]) {
      const page = await openPage(`${base}${CHECK}&src=src/auth.ts:3`, { viewport: { width, height: 800 } });
      const fits = async (): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main, aside, .list')].every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
      await page.locator('aside .lines').waitFor();
      await fits();
      await page.getByRole('link', { name: 'Back to Check token' }).click();
      await page.getByRole('main').locator('.statement').waitFor();
      await fits();
      await page.getByRole('button', { name: 'Show requirement list' }).click();
      const list = page.getByRole('navigation', { name: 'Requirements' });
      await fits();
      await list.getByRole('link', { name: /Log out/ }).click();
      await heading(page, 'Log out');
      expect(await list.isVisible()).toBe(false);
      await page.getByRole('link', { name: 'Overview', exact: true }).click();
      await page.getByRole('heading', { name: /requirements (is|are) linked to code and tests/ }).waitFor();
      await fits();
    }
  });

  // @tg: verifies:: [[openspec:explorer#Small screens and assistive use#Search on a phone]]
  // @lat: [[tests/tg-explorer#Pages#Narrow header]]
  it('opens the search over the header on a phone', async () => {
    const wideFont = await site(makeProject(), undefined, 'body { letter-spacing: 2px; }');
    for (const [at, width] of [[base, 360], [base, 390], [wideFont, 360]] as const) {
      const page = await openPage(at + CHECK, { viewport: { width, height: 800 } });
      await heading(page, 'Check token');
      const header = (await page.locator('header').boundingBox())!;
      expect(header.height).toBeLessThan(60);
      const field = page.getByRole('combobox', { name: 'Search' });
      const closed = (await field.boundingBox())!;
      expect(closed.width).toBeLessThan(50);
      await field.click();
      expect((await field.boundingBox())!.width).toBeGreaterThan(width - 20);
      await page.keyboard.type('log o');
      await page.getByRole('option', { name: /Log out auth$/ }).waitFor();
      await page.keyboard.press('Escape');
      expect(await field.boundingBox()).toEqual(closed);
      await page.getByRole('link', { name: 'Design docs' }).click();
      await page.getByRole('button', { name: 'Show section list' }).waitFor();
    }
  });

  // @tg: verifies:: [[openspec:explorer#Design doc pages#From a section to its requirements]]
  // @lat: [[tests/tg-explorer#Pages#Side pane order]]
  it('lists what a section explains and its code above the sections that link to it', async () => {
    const page = await openPage(`${base}/docs?id=${encodeURIComponent('lat.md/auth#Auth#Sessions')}`);
    await heading(page, 'Sessions');
    const side = page.getByRole('complementary');
    const headings = await side.getByRole('heading').allInnerTexts();
    expect(headings[0]).toBe('Requirements it explains');
    expect(headings[1]).toBe('Code that implements it');
    expect(headings.at(-1)).toBe('Sections that link here');
    await side.getByRole('link', { name: 'verifyToken' }).click();
    await side.locator('.lines').waitFor();
  });

  // @tg: verifies:: [[openspec:explorer#Tooltips#Icon button]]
  // @lat: [[tests/tg-explorer#Pages#Icon button named]]
  it('names a button without text in a tooltip, and nothing uses title', async () => {
    for (const width of [390, 1400]) {
      const page = await openPage(base + CHECK, { viewport: { width, height: 800 } });
      await heading(page, 'Check token');
      const bubble = page.locator('.bubble');
      const button = page.getByRole('button', { name: 'Markdown' });
      await button.hover();
      expect(await bubble.count()).toBe(0);
      await bubble.waitFor();
      expect(await bubble.innerText()).toBe('Markdown');
      const [b, r] = [(await button.boundingBox())!, (await bubble.boundingBox())!];
      expect(Math.round(r.y - b.y - b.height)).toBe(8);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
      await bubble.waitFor({ state: 'hidden' });
      await page.mouse.move(150, 790);
      await page.keyboard.press('Tab');
      await button.focus();
      await bubble.waitFor();
      await page.getByRole('button', { name: 'Rendered' }).focus();
      await bubble.filter({ hasText: 'Rendered' }).waitFor();
      await page.mouse.down();
      await bubble.waitFor({ state: 'hidden' });
      await page.mouse.up();
      expect(await page.locator('[title], svg title').count()).toBe(0);
    }
  });

  // @tg: verifies:: [[openspec:explorer#Tooltips#Width of a tooltip]]
  // @lat: [[tests/tg-explorer#Pages#Tooltip width]]
  it('keeps the tooltip of a filter narrow and at its button in a wide list', async () => {
    const page = await openPage(`${base}/requirements`);
    const filters = page.getByRole('group', { name: 'Filter' });
    const grip = (await page.getByRole('separator', { name: 'Width of the list' }).boundingBox())!;
    await page.mouse.move(grip.x + 4, 500);
    await page.mouse.down();
    await page.mouse.move(grip.x + 340, 500, { steps: 4 });
    await page.mouse.up();
    const pane = (await filters.boundingBox())!;
    expect(pane.width).toBeGreaterThan(500);
    for (const name of ['All', 'Gaps', 'Pending']) {
      const button = filters.getByRole('button', { name });
      await button.hover();
      const tip = button.locator('+ .tip');
      await tip.waitFor();
      const [b, r] = [(await button.boundingBox())!, (await tip.boundingBox())!];
      const text = await tip.evaluate((e) => { const s = getComputedStyle(e); return e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); });
      expect(text).toBeLessThanOrEqual(240);
      const middle = b.x + b.width / 2;
      expect(r.x).toBeLessThan(middle - 10);
      expect(r.x + r.width).toBeGreaterThan(middle + 10);
      expect(r.x).toBeGreaterThanOrEqual(pane.x - 1);
      expect(r.x + r.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
    }
  });

  // @tg: verifies:: [[openspec:explorer#Tooltips#Handle of a pane]]
  // @lat: [[tests/tg-explorer#Pages#Handle explained]]
  it('explains the handle of a pane beside the pointer', async () => {
    const page = await openPage(base + CHECK);
    await heading(page, 'Check token');
    for (const name of ['Width of the list', 'Width of the details']) {
      const grip = (await page.getByRole('separator', { name }).boundingBox())!;
      await page.mouse.move(grip.x + 4, 500);
      const bubble = page.locator('.bubble');
      await bubble.waitFor();
      expect(await bubble.innerText()).toBe('Drag to resize, double-click to reset');
      const r = (await bubble.boundingBox())!;
      expect(Math.abs(r.y + r.height / 2 - 500)).toBeLessThan(2);
      expect(r.x).toBeGreaterThan(grip.x);
      expect(r.x + r.width).toBeLessThanOrEqual(1400);
      await page.mouse.move(600, 850);
      await bubble.waitFor({ state: 'hidden' });
    }
  });

  // @tg: verifies:: [[openspec:explorer#Tooltips#Link without a page]]
  // @lat: [[tests/tg-explorer#Pages#Link without a page]]
  it('says that a link has no page, and shows no second box for a link with a preview', async () => {
    const at = await site(makeProject({ 'lat.md/gone.md': '# Gone\n\nSee [[nowhere#Nothing]] and [[auth#Sessions]].\n' }));
    const page = await openPage(`${at}/docs?id=${encodeURIComponent('lat.md/gone#Gone')}`);
    await heading(page, 'Gone');
    await page.locator('.dead').hover();
    await page.locator('.bubble').waitFor();
    expect(await page.locator('.bubble').innerText()).toBe('No page for this link');
    await page.getByRole('main').getByRole('link', { name: 'Sessions' }).hover();
    await page.locator('#link-pop').waitFor();
    expect(await page.locator('.bubble').count()).toBe(0);
  });

  const widthOf = async (page: Page, pane: string): Promise<number> => Math.round((await page.locator(pane).boundingBox())!.width);
  const dragBy = async (page: Page, grip: string, by: number): Promise<void> => {
    const box = (await page.getByRole('separator', { name: grip }).boundingBox())!;
    await page.mouse.move(box.x + 4, 400);
    await page.mouse.down();
    await page.mouse.move(box.x + 4 + by / 2, 400);
    await page.mouse.move(box.x + 4 + by, 400);
    await page.mouse.up();
  };

  // @tg: verifies:: [[openspec:explorer#Scrollbars#Scrollbar comes and goes]]
  // @lat: [[tests/tg-explorer#Pages#Scrollbar comes and goes]]
  it('keeps the text of a pane in place when its scrollbar comes', async () => {
    // Playwright hides scrollbars unless told otherwise.
    const visible = await launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
    try {
      const page = await openPage(`${base}${CHECK}&src=src/auth.ts:3`, {}, visible);
      await heading(page, 'Check token');
      const bar = await page.locator('.panes > .bar').evaluate((e: HTMLElement) => e.offsetWidth - e.clientWidth);
      expect(bar).toBeGreaterThan(0);
      for (const pane of ['.list', 'main', 'aside']) {
        // Where the text may stand, and the free space on its right up to the edge of the pane.
        const look = (): Promise<{ scrolls: boolean; left: number; right: number; free: number }> => page.locator(pane).evaluate((e: HTMLElement) => {
          const inner = e.firstElementChild!.getBoundingClientRect();
          return { scrolls: e.scrollHeight > e.clientHeight, left: inner.left, right: inner.right, free: e.getBoundingClientRect().right - inner.right };
        });
        await page.setViewportSize({ width: 1400, height: 2400 });
        const before = await look();
        await page.setViewportSize({ width: 1400, height: 220 });
        const after = await look();
        expect([before.scrolls, after.scrolls], pane).toEqual([false, true]);
        expect({ ...after, scrolls: false }, pane).toEqual(before);
      }
      const space = await page.locator('.list').evaluate((e) => { const s = getComputedStyle(e); return [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)]; });
      expect(space[1]! + bar).toBe(Math.max(space[0]!, bar));
    } finally {
      await visible.close();
    }
  });

  // @tg: verifies:: [[openspec:explorer#Smooth scrolling#Within a page and to another]]
  // @lat: [[tests/tg-explorer#Pages#Smooth within a page]]
  it('glides to a part of the page, and starts another page at once', async () => {
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      const page = await openPage(base + CHECK, { viewport: { width: 1280, height: 420 }, reducedMotion });
      const main = page.getByRole('main');
      await main.evaluate((e) => {
        const at: number[] = [];
        Object.assign(window, { at });
        e.addEventListener('scroll', () => at.push(e.scrollTop));
      });
      const places = (): Promise<number[]> => page.evaluate(() => (window as unknown as { at: number[] }).at.splice(0));
      await page.getByRole('button', { name: 'Explained in 1 section' }).click();
      const intent = page.getByRole('heading', { name: 'Design intent' });
      await expect.poll(() => intent.evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      await page.waitForTimeout(700);
      const glide = await places();
      if (reducedMotion === 'reduce') expect(glide).toHaveLength(1);
      else expect(glide.length).toBeGreaterThan(2);

      const left = glide.at(-1)!;
      await page.getByRole('navigation', { name: 'Requirements' }).getByRole('link', { name: 'Log out' }).click();
      await heading(page, 'Log out');
      await page.waitForTimeout(300);
      expect((await places()).filter((y) => y > 0)).toEqual([]);
      await page.goBack();
      await heading(page, 'Check token');
      await page.waitForTimeout(300);
      expect(await places()).toEqual([left]);
    }
  });

  /** A project whose three panes are all longer than the window. */
  const long = (): Record<string, string> => {
    const text = Array.from({ length: 40 }, (_, n) => `Paragraph ${n}.\n\n`).join('');
    const code = (name: string, lines: number): string => `${'// filler\n'.repeat(lines)}// ${TG} implements:: [[openspec:auth#Log out]]\nexport function ${name}() {}\n${'// filler\n'.repeat(60)}`;
    return {
      ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`openspec/specs/b${i}/spec.md`, `# b${i} Specification\n\n## Purpose\nOne.\n\n## Requirements\n\n### Requirement: One\nIt SHALL be.\n\n#### Scenario: Is\n- **WHEN** seen\n- **THEN** it is\n`])),
      ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`lat.md/more${i}.md`, `# More ${i}\n\nThis says more.\n${i ? '' : `\n${text}See [[more1#More 1]].\n`}`])),
      'openspec/specs/auth/spec.md': PROJECT['openspec/specs/auth/spec.md']!.replace('SHALL end the session.', `SHALL end the session.\n\n${text}`),
      'src/one.ts': code('one', 60),
      'src/two.ts': code('two', 90),
    };
  };
  const PANES = ['.list', 'main', 'aside'];
  const placed = (page: Page): Promise<number[]> => page.evaluate((all) => all.map((p) => document.querySelector(p)!.scrollTop), PANES);
  const scrollAll = async (page: Page, to: number[]): Promise<void> => {
    await page.evaluate(([all, tops]) => all!.forEach((p, i) => document.querySelector(p as string)!.scrollTo({ top: tops![i] as number, behavior: 'instant' })), [PANES, to] as const);
    expect(await placed(page)).toEqual(to);
  };
  /** Chosen by script, as a click scrolls to its target first. */
  const choose = (what: Locator): Promise<void> => what.evaluate((e: HTMLElement) => e.click());

  // @tg: verifies:: [[openspec:explorer#Independent scrolling#Another source beside the page]]
  // @lat: [[tests/tg-explorer#Pages#Another source moves nothing]]
  it('keeps every pane where it is when another source is chosen', async () => {
    const page = await openPage((await site(makeProject(long()))) + LOG_OUT, { viewport: { width: 1400, height: 500 } });
    const title = page.locator('aside h2').first();
    const cards = page.getByRole('main').locator('.card.place > a');
    await page.locator('aside .marked').waitFor();
    await page.getByRole('button', { name: /^Untested\s*\d/ }).click();
    await scrollAll(page, [150, 300, 80]);
    for (const name of ['two', 'one', 'two']) {
      await choose(cards.filter({ hasText: name }));
      await title.filter({ hasText: name }).waitFor();
      await page.waitForTimeout(200);
      expect(await placed(page), name).toEqual([150, 300, 80]);
    }
    await page.getByRole('button', { name: 'Clear filter' }).waitFor();
    await page.goBack();
    await title.filter({ hasText: 'one' }).waitFor();
    await page.waitForTimeout(200);
    expect(await placed(page)).toEqual([150, 300, 80]);
  });

  // @tg: verifies:: [[openspec:explorer#Independent scrolling#List left alone]]
  // @lat: [[tests/tg-explorer#Pages#List left alone]]
  it('leaves the list where it is when a link opens another page', async () => {
    const url = await site(makeProject(long()));
    const small = { viewport: { width: 1400, height: 500 } };
    const listed = (page: Page): Promise<number[]> => placed(page).then((p) => p.slice(0, 2));
    const specs = await openPage(url + LOG_OUT, small);
    await specs.locator('aside .marked').waitFor();
    await scrollAll(specs, [900, 300, 0]);
    await choose(specs.locator('main .crumbs a'));
    await heading(specs, 'auth');
    await specs.waitForTimeout(200);
    expect(await specs.evaluate(() => [document.querySelector('.list')!.scrollTop, document.querySelector('main')!.scrollTop])).toEqual([900, 0]);

    const docs = await openPage(`${url}/docs?id=lat.md/more0%23More+0`, small);
    await docs.locator('aside').waitFor();
    await docs.evaluate(() => ['.list', 'main'].forEach((p) => document.querySelector(p)!.scrollTo({ top: 200, behavior: 'instant' })));
    await choose(docs.locator('main .text a').first());
    await heading(docs, 'More 1');
    await docs.waitForTimeout(200);
    expect(await listed(docs)).toEqual([200, 0]);
  });

  // @tg: verifies:: [[openspec:explorer#Independent scrolling#Something else in the list]]
  // @lat: [[tests/tg-explorer#Pages#List moves no other pane]]
  it('leaves the page and its source where they are when the list changes', async () => {
    const page = await openPage((await site(makeProject(long()))) + LOG_OUT, { viewport: { width: 1400, height: 500 } });
    await page.locator('aside .marked').waitFor();
    await scrollAll(page, [0, 300, 80]);
    const list = page.getByRole('navigation', { name: 'Requirements' });
    await list.getByRole('button', { name: /^b1\b/ }).click();
    await list.getByRole('button', { name: 'Gaps' }).click();
    await page.waitForTimeout(200);
    expect((await placed(page)).slice(1)).toEqual([300, 80]);
  });

  // @tg: verifies:: [[openspec:explorer#Resizable side panes#Drag]]
  // @lat: [[tests/tg-explorer#Pages#Dragged width]]
  it('resizes both side panes by dragging, and keeps room for the middle', async () => {
    const page = await openPage(base + CHECK);
    await heading(page, 'Check token');
    const [list, side] = [await widthOf(page, '.list'), await widthOf(page, 'aside')];
    await dragBy(page, 'Width of the list', 60);
    expect(await widthOf(page, '.list')).toBe(list + 60);
    expect(await widthOf(page, 'aside')).toBe(side);
    await dragBy(page, 'Width of the details', -80);
    expect(await widthOf(page, 'aside')).toBe(side + 80);
    await dragBy(page, 'Width of the details', -900);
    expect(await widthOf(page, 'main')).toBe(360);
    await dragBy(page, 'Width of the list', -900);
    expect(await widthOf(page, '.list')).toBe(200);
    await page.setViewportSize({ width: 1130, height: 900 });
    expect(await widthOf(page, 'main')).toBe(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  // @tg: verifies:: [[openspec:explorer#Resizable side panes#Reset]]
  // @tg: verifies:: [[openspec:explorer#Resizable side panes#Kept widths]]
  // @lat: [[tests/tg-explorer#Pages#Width kept and reset]]
  it('keeps the widths for other pages and visits, until a double click', async () => {
    const page = await openPage(base + CHECK);
    await heading(page, 'Check token');
    const [list, side] = [await widthOf(page, '.list'), await widthOf(page, 'aside')];
    await dragBy(page, 'Width of the list', 40);
    await dragBy(page, 'Width of the details', -50);
    await page.getByRole('link', { name: 'Design docs' }).click();
    await page.getByRole('navigation', { name: 'Design docs' }).waitFor();
    expect(await widthOf(page, '.list')).toBe(list + 40);
    await page.goto(base + CHECK);
    await heading(page, 'Check token');
    expect(await widthOf(page, '.list')).toBe(list + 40);
    expect(await widthOf(page, 'aside')).toBe(side + 50);
    await page.getByRole('separator', { name: 'Width of the list' }).dblclick();
    expect(await widthOf(page, '.list')).toBe(list);
    expect(await widthOf(page, 'aside')).toBe(side + 50);
    await page.getByRole('separator', { name: 'Width of the details' }).dblclick();
    await page.reload();
    await heading(page, 'Check token');
    expect([await widthOf(page, '.list'), await widthOf(page, 'aside')]).toEqual([list, side]);
  });

  // @tg: verifies:: [[openspec:explorer#Resizable side panes#Keyboard]]
  // @lat: [[tests/tg-explorer#Pages#Width by keyboard]]
  it('resizes a side pane with the arrow keys', async () => {
    const page = await openPage(base + CHECK);
    await heading(page, 'Check token');
    const side = await widthOf(page, 'aside');
    const grip = page.getByRole('separator', { name: 'Width of the details' });
    await grip.focus();
    await page.keyboard.press('ArrowLeft');
    expect(await widthOf(page, 'aside')).toBe(side + 16);
    await expect.poll(() => grip.getAttribute('aria-valuenow')).toBe(String(side + 16));
    await page.keyboard.press('Enter');
    expect(await widthOf(page, 'aside')).toBe(side);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Works in any folder#Below the repository's name]]
  // @tg: verifies:: [[openspec:explorer-static-site#Same pages as dev#Search in a build]]
  // @lat: [[tests/tg-explorer#Pages#Below a path]]
  it('opens a static build in a folder of a host', async () => {
    const host = mkdtempSync(join(tmpdir(), 'tg-host-'));
    try {
      writeSite(join(host, 'repo'), buildSite(new LiveProject(makeProject(), [{ word: 'token' }]).model, assets, '1.2.3').files);
      const server = folderServer(host, null);
      servers.push(server);
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const top = `http://localhost:${portOf(server)}/repo`;
      const page = await openPage(`${top}/`);
      const failed: string[] = [];
      page.on('response', (r) => { if (r.status() >= 400) failed.push(r.url()); });
      page.on('console', (m) => { if (m.type() === 'error') failed.push(m.text()); });
      expect(await page.getByRole('status').first().innerText()).toBe('Static build');
      await page.keyboard.press('/');
      await page.keyboard.type('check tok');
      await page.keyboard.press('Enter');
      await heading(page, 'Check token');
      expect(page.url()).toBe(`${top}/requirements/?id=openspec:auth%23Check+token`);
      await page.keyboard.press('/');
      await page.keyboard.type('?operators');
      await page.getByRole('group', { name: 'Help 3 found' }).waitFor();
      await page.keyboard.press('Escape');
      // A link in rendered text, a word and a card.
      const main = page.getByRole('main');
      expect(await main.getByRole('link', { name: 'Sessions', exact: true }).first().getAttribute('href')).toBe('/repo/docs/?id=lat.md/auth%23Auth%23Sessions');
      await main.locator('a.word').first().hover();
      await page.locator('#link-pop').filter({ hasText: 'Word in this project' }).waitFor();
      await main.locator('a.word').first().click();
      await page.getByRole('complementary').getByRole('heading', { name: 'token' }).waitFor();
      await main.getByRole('link', { name: /lets a valid token in/ }).click();
      await page.getByRole('complementary').getByText('Verifies the scenario Valid token').waitFor();
      const copy = await openPage(page.url());
      await copy.getByRole('complementary').getByText('Verifies the scenario Valid token').waitFor();
      await main.getByRole('link', { name: 'Sessions', exact: true }).first().click();
      await heading(page, 'Sessions');
      await page.goBack();
      await heading(page, 'Check token');
      expect(failed).toEqual([]);
      // Without the slash, as an address may be typed.
      const unknown = await openPage(`${top}/requirements?id=openspec:auth%23Chek+token`);
      await unknown.getByRole('main').getByRole('link', { name: 'Check token' }).click();
      await heading(unknown, 'Check token');
    } finally {
      rmSync(host, { recursive: true, force: true });
    }
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Counts on the page]]
  // @lat: [[tests/tg-explorer#Pages#Counts on the page]]
  it('shows counts for what is only counted, and nothing for what is off', async () => {
    const page = await openPage((await site(makeProject(), [], '', { code: 'stats', test: 'stats', docs: 'stats' })) + CHECK);
    const main = page.getByRole('main');
    const state = (p: Page): Promise<string[]> => p.locator('.state li').allInnerTexts();
    expect(await state(page)).toEqual(['Code linked in 1 place', '1 of 3 scenarios have a test', 'Explained in 1 section']);
    // Only the scenarios have a part of the page to go to.
    expect(await page.locator('.state button').allInnerTexts()).toEqual(['1 of 3 scenarios have a test']);
    expect(await main.locator('.scenario').allInnerTexts()).toEqual([expect.stringMatching(/1 test$/), expect.stringMatching(/No test$/), expect.stringMatching(/No test$/)]);
    expect(await main.locator('.card').count()).toBe(0);
    for (const name of ['Implementing code', 'Design intent']) expect(await main.getByRole('heading', { name }).count()).toBe(0);
    expect(await page.getByRole('complementary').count()).toBe(0);
    expect(await page.getByRole('navigation', { name: 'Views' }).innerText()).not.toContain('Design docs');
    const docs = await openPage(new URL('/docs', page.url()).href);
    expect(await docs.getByRole('main').innerText()).toContain('The design docs are not shown here.');

    const off = await openPage((await site(makeProject(), [], '', { code: 'off', test: 'off', docs: 'off' })) + CHECK);
    await heading(off, 'Check token');
    expect(await state(off)).toEqual([]);
    expect(await off.getByRole('main').innerText()).not.toMatch(/linked|test|explained/i);
    await off.getByRole('link', { name: 'Overview of auth' }).click();
    await heading(off, 'auth');
    expect(await off.getByRole('main').innerText()).not.toMatch(/linked|test|explained|design intent/i);
    await off.getByRole('link', { name: 'Overview', exact: true }).click();
    await off.getByRole('heading', { level: 1, name: /^3 requirements$/ }).waitFor();

    const code = await openPage(await site(makeProject(), [], '', { code: 'full', test: 'off', docs: 'full' }));
    await heading(code, '2 of 3 requirements are linked to code');
    expect(await code.getByRole('main').innerText()).not.toMatch(/scenario|test/i);
  });

  // @lat: [[tests/tg-explorer#Pages#No errors]]
  it('ran every page above without a script error or a request to another host', () => {
    expect(failures).toEqual([]);
  });
});
