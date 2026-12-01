import { test as base, expect, _electron as electron } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { VaultData } from '../../shared/types';

interface Session { app: ElectronApplication; page: Page; directory: string; restart: () => Promise<void> }
function environment(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return env;
}
const test = base.extend<{ vault: Session }>({
  vault: async ({}, use) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'data-vault-e2e-'));
    const errors: string[] = [];
    const launch = async (): Promise<{ app: ElectronApplication; page: Page }> => {
      const env = environment();
      const app = await electron.launch({ args: [path.join(__dirname, '../..'), `--vault-data-dir=${directory}`], env,
        ...(process.env.DATA_VAULT_TEST_EXECUTABLE ? { executablePath: process.env.DATA_VAULT_TEST_EXECUTABLE } : {}) });
      const page = await app.firstWindow();
      page.on('pageerror', error => errors.push(error.message));
      await expect(page.locator('#save-status')).toHaveText('All changes saved locally');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Personal');
      return { app, page };
    };
    const initial = await launch();
    const vault: Session = { ...initial, directory, restart: async () => {
      await vault.app.close();
      const env = environment();
      vault.app = await electron.launch({ args: [path.join(__dirname, '../..'), `--vault-data-dir=${directory}`], env,
        ...(process.env.DATA_VAULT_TEST_EXECUTABLE ? { executablePath: process.env.DATA_VAULT_TEST_EXECUTABLE } : {}) });
      vault.page = await vault.app.firstWindow();
      vault.page.on('pageerror', error => errors.push(error.message));
      await expect(vault.page.locator('#entries')).toBeVisible();
    } };
    try { await use(vault); expect(errors).toEqual([]); }
    finally { await vault.app.close(); fs.rmSync(directory, { recursive: true, force: true }); }
  }
});

async function profileOption(page: Page, option: 'Rename profile' | 'Delete profile'): Promise<void> {
  await page.getByRole('button', { name: 'Profile options', exact: true }).click();
  await page.getByRole('button', { name: option, exact: true }).click();
}
async function entryOption(page: Page, key: string, action: 'Edit' | 'Delete'): Promise<void> {
  await page.getByRole('button', { name: `Options for ${key}`, exact: true }).click();
  await page.getByRole('button', { name: `${action} ${key}`, exact: true }).click();
}
async function addEntry(page: Page, key: string, value: string, hidden = false): Promise<void> {
  await page.getByRole('button', { name: 'Add entry', exact: true }).click();
  await page.getByLabel('Key', { exact: true }).fill(key);
  await page.getByLabel('Value', { exact: true }).fill(value);
  if (hidden) await page.getByLabel('Value visibility', { exact: true }).selectOption('hidden');
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
}

test('profile and entry CRUD, exact clipboard copying, search, and restart persistence', async ({ vault }) => {
  let page = vault.page;
  await page.getByRole('button', { name: 'New profile', exact: true }).click();
  await page.getByLabel('Profile name', { exact: true }).fill('Development');
  await page.getByRole('button', { name: 'Create profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Development');
  const value = '  https://example.test/api\nsecond line 世界  ';
  await addEntry(page, 'API_URL', value);
  const copy = page.getByRole('button', { name: 'Copy value for API_URL', exact: true });
  await copy.click();
  await expect(page.getByRole('status')).toContainText('Copied API_URL');
  await expect.poll(() => vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(value);
  await vault.app.evaluate(({ clipboard }) => clipboard.writeText('unchanged'));
  await entryOption(page, 'API_URL', 'Edit');
  expect(await vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('unchanged');
  await page.getByLabel('Value', { exact: true }).fill('https://updated.test');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(copy).toContainText('https://updated.test');
  await copy.focus(); await page.keyboard.press('Enter');
  await expect.poll(() => vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://updated.test');

  await addEntry(page, 'API_URL', 'duplicate');
  await expect(page.getByRole('alert')).toHaveText('This key already exists in the profile.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await addEntry(page, '<script>alert(1)</script>', '<img src=x onerror=alert(1)>');
  await expect(page.locator('#entries script, #entries img')).toHaveCount(0);
  await expect(page.locator('#entries li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Search entries', exact: true }).click();
  await page.getByRole('searchbox').fill('updated.test');
  await expect(page.locator('#entries li')).toHaveCount(1);
  await page.getByRole('searchbox').fill('no-match');
  await expect(page.getByText('No matching entries')).toBeVisible();
  await page.getByRole('button', { name: 'Close search', exact: true }).click();

  await profileOption(page, 'Rename profile');
  await page.getByLabel('Profile name', { exact: true }).fill('Production');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Production');
  await vault.restart(); page = vault.page;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Production');
  await expect(page.locator('#entries li')).toHaveCount(2);
  const saved = JSON.parse(fs.readFileSync(path.join(vault.directory, 'vault.json'), 'utf8')) as VaultData;
  expect(saved.profiles[1].entries[0].value).toBe('https://updated.test');
  await entryOption(page, 'API_URL', 'Delete');
  await page.getByRole('button', { name: 'Delete entry', exact: true }).click();
  await expect(page.locator('#entries li')).toHaveCount(1);
  await profileOption(page, 'Delete profile');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Personal');
  await expect(page.locator('#entries li')).toHaveCount(0);
  await profileOption(page, 'Delete profile');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your vault');
  await page.getByRole('button', { name: 'Create a profile', exact: true }).click();
  await page.getByLabel('Profile name', { exact: true }).fill('Fresh start');
  await page.getByRole('button', { name: 'Create profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fresh start');
});

test('hidden values stay masked during creation, editing, copying, and restart', async ({ vault }, testInfo) => {
  let page = vault.page;
  const value = '  sample-secret\nsecond line  ';
  await addEntry(page, 'PASSWORD', value, true);
  const copy = page.getByRole('button', { name: 'Copy value for PASSWORD', exact: true });
  await expect(copy.locator('.value-text')).toHaveText('••••••••');
  expect(await page.locator('#entries').innerHTML()).not.toContain('sample-secret');
  await copy.click();
  await expect.poll(() => vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(value);
  await page.getByRole('button', { name: 'Search entries', exact: true }).click();
  await page.getByRole('searchbox').fill('sample-secret');
  await expect(page.locator('#entries li')).toHaveCount(0);
  await page.getByRole('searchbox').fill('PASSWORD'); await expect(copy).toBeVisible();
  await page.getByRole('button', { name: 'Close search', exact: true }).click();
  await entryOption(page, 'PASSWORD', 'Edit');
  await expect(page.getByLabel('Value visibility', { exact: true })).toHaveValue('hidden');
  await expect(page.getByLabel('Value', { exact: true })).toHaveValue(value);
  await expect.poll(() => page.getByLabel('Value', { exact: true }).evaluate(element => getComputedStyle(element).getPropertyValue('-webkit-text-security'))).toBe('disc');
  await page.screenshot({ path: testInfo.outputPath('hidden-editor.png') });
  await page.getByRole('button', { name: 'Show value', exact: true }).click();
  await expect.poll(() => page.getByLabel('Value', { exact: true }).evaluate(element => getComputedStyle(element).getPropertyValue('-webkit-text-security'))).toBe('none');
  const updated = 'updated-secret\n with whitespace  ';
  await page.getByLabel('Value', { exact: true }).fill(updated);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(copy.locator('.value-text')).toHaveText('••••••••');
  await vault.restart(); page = vault.page;
  const restoredCopy = page.getByRole('button', { name: 'Copy value for PASSWORD', exact: true });
  await expect(restoredCopy.locator('.value-text')).toHaveText('••••••••');
  await restoredCopy.click();
  await expect.poll(() => vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(updated);
  await entryOption(page, 'PASSWORD', 'Edit');
  await expect(page.getByRole('button', { name: 'Show value', exact: true })).toBeVisible();
  await page.getByLabel('Value visibility', { exact: true }).selectOption('visible');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(restoredCopy).toContainText('updated-secret');
  await page.getByRole('button', { name: 'Add entry', exact: true }).click();
  await expect(page.getByLabel('Value visibility', { exact: true })).toHaveValue('visible');
  await expect(page.locator('input[type="checkbox"]')).toHaveCount(0);
});

test('reference list layout, native keep-on-top mode, compact editing, and full-window restore', async ({ vault }, testInfo) => {
  const page = vault.page;
  for (const [key, value] of [
    ['Quick Tool', 'https://tools.example.com'], ['Prompts', 'Your next good idea starts here.'],
    ['Clipboard', 'Ready when you need it.'], ['Prepare several resume cover letter templates', 'Keep the useful things close.'],
    ['API_TOKEN', 'sample-token'], ['Default region', 'eu-west-2'], ['Notes', 'Everything in its own place.']
  ]) await addEntry(page, key, value, key === 'API_TOKEN');
  await expect(page.locator('#entries li')).toHaveCount(7);
  await expect(page.locator('input[type="checkbox"], [data-icon="star"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'require' in window || 'process' in window)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('full-window.png') });
  const bounds = await vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  // Search is cleared when entering the pinned list so hidden filters cannot omit entries.
  await page.getByRole('button', { name: 'Search entries', exact: true }).click();
  await page.getByRole('searchbox').fill('Quick Tool');
  await expect(page.locator('#entries li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Keep on top', exact: true }).click();
  await expect(page.locator('body')).toHaveClass('compact');
  expect(await vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop())).toBe(true);
  await expect(page.locator('.sidebar')).toBeHidden();
  await expect(page.getByRole('searchbox')).toBeHidden();
  await expect(page.locator('.list-status')).toBeHidden();
  await expect(page.locator('#entries li')).toHaveCount(7);
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole('button', { name: 'Add entry', exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('keep-on-top.png') });
  const copy = page.getByRole('button', { name: 'Copy value for Quick Tool', exact: true });
  await copy.focus(); await page.keyboard.press('Space');
  await expect.poll(() => vault.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://tools.example.com');
  await entryOption(page, 'Quick Tool', 'Edit');
  await page.getByLabel('Value', { exact: true }).fill('https://updated-tool.example.com');
  await expect(page.getByRole('dialog')).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('compact-editor.png') });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(copy).toContainText('https://updated-tool.example.com');
  await page.getByRole('button', { name: 'Restore full window', exact: true }).click();
  await expect(page.locator('body')).not.toHaveClass('compact');
  expect(await vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop())).toBe(false);
  expect(await vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds())).toEqual(bounds);
  await expect(page.locator('.sidebar')).toBeVisible();
  await vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 480));
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole('button', { name: 'Add entry', exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('small-full-window.png') });
  // Restoring from compact mode also preserves a maximized full window.
  await page.getByRole('button', { name: 'Maximize window', exact: true }).click();
  await expect.poll(() => vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())).toBe(true);
  await page.getByRole('button', { name: 'Keep on top', exact: true }).click();
  await expect(page.locator('body')).toHaveClass('compact');
  await page.getByRole('button', { name: 'Restore full window', exact: true }).click();
  await expect.poll(() => vault.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())).toBe(true);
});
