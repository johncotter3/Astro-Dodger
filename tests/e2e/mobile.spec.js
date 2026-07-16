import { expect, test } from '@playwright/test';
import { captureRuntimeErrors, waitForAnimationFrames } from './runtimeErrors.js';

test('mobile touch deck stays playable in portrait and landscape', async ({ page }) => {
  const errors = captureRuntimeErrors(page);
  await page.goto('/');

  await expect(page.getByText('Touch deck armed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move right' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Shoot' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dash' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await page.getByRole('button', { name: 'Launch run' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Move right' }).tap();
  await page.getByRole('button', { name: 'Shoot' }).tap();
  await page.getByRole('button', { name: 'Dash' }).tap();
  await waitForAnimationFrames(page);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('button', { name: 'Move left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Shoot' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});
