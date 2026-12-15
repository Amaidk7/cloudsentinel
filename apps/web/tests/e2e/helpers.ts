import { expect, type Page } from "@playwright/test";

export const PASSWORD = "demo-password-123"; // the fake dev password from `npm run db:seed`

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** We are on /scans/<id>. Wait until the worker has finished it. */
export async function waitForScanToFinish(page: Page) {
  await expect(page).toHaveURL(/\/scans\/[^/]+$/);
  await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 90_000 });
}
