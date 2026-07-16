import { expect, test } from '@playwright/test';
import { captureRuntimeErrors, waitForAnimationFrames } from './runtimeErrors.js';

test('mobile touch deck stays playable in portrait and landscape', async ({ page }) => {
  const errors = captureRuntimeErrors(page);
  await page.goto('/');

  await expect(page.getByText('WEBGL // LIVE', { exact: true })).toBeVisible();
  await waitForAnimationFrames(page);
  await expect(page.getByText(/Auto-fire armed/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move right' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Charge shot' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Boost' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await page.getByRole('button', { name: 'Launch run' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  const right = page.getByRole('button', { name: 'Move right' });
  const rightBox = await right.boundingBox();
  await page.mouse.move(rightBox.x + rightBox.width / 2, rightBox.y + rightBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Boost' }).tap();
  await page.waitForTimeout(120);
  await expect(page.getByLabel('Boost 1 of 2')).toBeVisible();

  const chargeButton = page.getByRole('button', { name: 'Charge shot' });
  const chargeBox = await chargeButton.boundingBox();
  await page.mouse.move(chargeBox.x + chargeBox.width / 2, chargeBox.y + chargeBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(280);
  const charge = Number(await page.getByRole('progressbar', { name: 'Overcharge weapon' }).getAttribute('aria-valuenow'));
  expect(charge).toBeGreaterThan(0);
  await page.mouse.up();
  await waitForAnimationFrames(page);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('button', { name: 'Move left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Charge shot' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});
