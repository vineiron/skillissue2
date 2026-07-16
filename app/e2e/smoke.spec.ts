// Interactive smoke test of the BUILT app — the "has a human clicked this on
// Windows?" gap, automated: Playwright launches the real Electron binary with
// the real main/preload/renderer and drives the §4 flows. Runs on
// windows-latest + macos-latest in CI.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  // Fixture fleet: one project with one valid skill; isolated userData.
  const base = await mkdtemp(join(tmpdir(), 'si2-e2e-'));
  const project = join(base, 'e2e-proj');
  const skill = join(project, '.agents', 'skills', 'demo-skill');
  await mkdir(skill, { recursive: true });
  await writeFile(
    join(skill, 'SKILL.md'),
    '---\nname: demo-skill\ndescription: Demo. Use when testing.\n---\nBody.',
  );
  const userData = join(base, 'user-data');
  await mkdir(join(userData, 'sidecar'), { recursive: true });
  await writeFile(
    join(userData, 'sidecar', 'projects.json'),
    JSON.stringify({
      version: 1,
      projects: [{ path: project, addedAt: new Date().toISOString() }],
    }),
  );

  app = await electron.launch({
    args: [join(import.meta.dirname, '..', 'out', 'main', 'index.js')],
    env: { ...process.env, SKILLISSUE2_USER_DATA: userData },
  });
  page = await app.firstWindow();
});

test.afterAll(async () => {
  await app?.close();
});

test('fleet dashboard renders the registered project', async () => {
  await expect(page.getByRole('heading', { name: 'Fleet' })).toBeVisible();
  await expect(page.getByText('e2e-proj').first()).toBeVisible();
  await expect(page.getByText(/of 1 project/)).toBeVisible();
});

test('project view lists the skill with its findings', async () => {
  await page.getByText('e2e-proj').first().click();
  await expect(page.getByRole('heading', { name: 'e2e-proj' })).toBeVisible();
  await expect(page.getByText('demo-skill').first()).toBeVisible();
  await expect(page.getByText('universal').first()).toBeVisible();
  // Honest states render: first sight → baseline-unknown + staleness-unknown.
  await expect(page.getByText('baseline-unknown').first()).toBeVisible();
});

test('command palette navigates to Global scope', async () => {
  await page.keyboard.press('ControlOrMeta+k');
  const input = page.getByPlaceholder(/Type a command/);
  await expect(input).toBeVisible();
  await input.fill('Global');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Global scope' })).toBeVisible();
});

test('palette returns to fleet', async () => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder(/Type a command/).fill('Fleet');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Fleet' })).toBeVisible();
});
