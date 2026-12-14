import { test, expect } from '@playwright/test';

test.describe('EduSphere End-to-End Learning Journeys', () => {
  test('Public certificate verification validates seeded credential', async ({ page }) => {
    await page.goto('/verify');
    await expect(page.getByRole('heading', { name: /Verify an EduSphere Certificate/i })).toBeVisible();
    await page.getByRole('button', { name: /Verify/i }).click();
    await expect(page.getByText(/Authentic Verified Credential/i)).toBeVisible();
    await expect(page.getByText(/Maya Patel/i)).toBeVisible();
  });

  test('Learner signs in, explores catalog, views dashboard, and queries Grounded AI Assistant', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Learner \(Maya\)/i }).click();
    await page.getByRole('button', { name: /^Sign In$/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText(/Welcome back, Maya/i)).toBeVisible();
    await expect(page.getByText(/Continue Learning/i)).toBeVisible();

    // Navigate to AI Assistant
    await page.getByRole('link', { name: /AI Assistant & Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard\/ai/);
    await page.getByPlaceholder(/Ask about pgvector/i).fill('Explain pgvector retrieval authorization');
    await page.getByRole('button', { name: /Send to Assistant/i }).click();
    await expect(page.getByText(/Verified Course Sources/i)).toBeVisible();
  });

  test('Administrator signs in and views platform KPIs, users, and AI observability', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Administrator \(Elena\)/i }).click();
    await page.getByRole('button', { name: /^Sign In$/i }).click();

    await expect(page).toHaveURL(/\/dashboard\/admin/);
    await expect(page.getByText(/Administrator Control Center/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: /AI Observability/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /User & Role Management/i })).toBeVisible();
  });
});
