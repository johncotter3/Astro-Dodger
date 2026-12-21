import { expect, test } from '@playwright/test';
import { captureRuntimeErrors, readWebGlSignal, waitForAnimationFrames } from './runtimeErrors.js';

test('desktop flight flow renders, responds to controls, and persists preferences', async ({ page }) => {
  const errors = captureRuntimeErrors(page);
  await page.goto('/');

  await expect(page).toHaveTitle(/Astro Dodger/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://johncotter.io/astro-dodger/');
  await expect(page.getByRole('heading', { name: 'Astro Dodger' })).toBeVisible();
  await expect(page.getByText('WEBGL // LIVE', { exact: true })).toBeVisible();
  await waitForAnimationFrames(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveJSProperty('width', 920);
  await expect(page.locator('canvas')).toHaveJSProperty('height', 640);
  // A software WebGL context may clear the buffer before a single frame read.
  await expect(async () => {
    const frame = await readWebGlSignal(page.locator('canvas'));
    expect(frame.available).toBe(true);
    expect(frame.opaqueSamples).toBeGreaterThan(1_000);
    expect(frame.brightnessRange).toBeGreaterThan(20);
  }).toPass({ timeout: 5000 });
  expect(errors).toEqual([]);

  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.getByLabel('Boost 2 of 2')).toBeVisible();
  await expect(page.getByText('ARMED', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);

  await page.keyboard.press('p');
  await expect(page.getByRole('heading', { name: 'Suspended' })).toBeVisible();
  await page.keyboard.press('P');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();

  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('w');
  await page.keyboard.down('Space');
  await page.waitForTimeout(320);
  await expect(page.getByLabel('Boost 1 of 2')).toBeVisible();
  const charge = Number(await page.getByRole('progressbar', { name: 'Overcharge weapon' }).getAttribute('aria-valuenow'));
  expect(charge).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowRight');
  await waitForAnimationFrames(page);
  const meter = page.getByRole('progressbar', { name: 'Overcharge weapon' });
  await expect.poll(async () => Number((await meter.getAttribute('aria-valuenow')) ?? NaN)).toBeLessThan(100);
  await page.waitForTimeout(1_300);
  expect(errors).toEqual([]);

  await page.getByRole('button', { name: 'Mute sound' }).click();
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toContainText('SND / OFF');
  await page.reload();
  await expect(page.getByText('WEBGL // LIVE', { exact: true })).toBeVisible();
  await waitForAnimationFrames(page);
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});
