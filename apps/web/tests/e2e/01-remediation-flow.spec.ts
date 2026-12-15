import { expect, test } from "@playwright/test";
import { login, waitForScanToFinish } from "./helpers";

const TITLE = "S3 public access is not fully blocked";

test("scan -> finding -> assign -> fix -> re-scan -> verified resolved", async ({ page }) => {
  test.setTimeout(300_000);
  await login(page, "demo@cloudsentinel.local");

  // 0. start from a known state: remove simulated fixes from earlier runs
  await page.goto("/settings");
  await page.getByLabel(/I understand/).check();
  await page.getByRole("button", { name: "Reset demo cloud" }).click();
  await expect(page.getByText(/Demo cloud reset/)).toBeVisible();

  // 1. run a full scan and wait for the worker to finish it
  await page.goto("/cloud-accounts");
  await page.getByRole("button", { name: "Start scan", exact: true }).click();
  await waitForScanToFinish(page);

  // 2. open the public-bucket finding
  await page.goto("/findings");
  await page.getByRole("row")
  .filter({ hasText: "demo-customer-records" })
  .getByRole("link", { name: TITLE, exact: true })
  .click();
  await expect(page).toHaveURL(/\/findings\/[^/]+$/);
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  const findingUrl = page.url();

  // 3. assign it to the analyst
  await page.getByLabel("Assign to").selectOption({ label: "Ana Analyst (analyst)" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("status").getByText("Assigned to Ana Analyst.")).toBeVisible();

  // 4. "fix" it in the demo cloud and say so
  await page.getByRole("button", { name: "Apply fix in demo cloud" }).click();
  await expect(page.getByRole("status").getByText(/Fix applied in the demo cloud/)).toBeVisible();
  await page.getByRole("button", { name: /I fixed this/ }).click();
  await expect(page.getByText(/Fix submitted\. Waiting for a re-scan/)).toBeVisible();

  // 5. the fix is NOT trusted until a scan confirms it
  await page.getByRole("button", { name: "Re-scan to verify" }).click();
  await waitForScanToFinish(page);

  // 6. the finding is now resolved, with proof in its history
  await page.goto(findingUrl);
  await expect(page.getByText("A scan verified that this is fixed.")).toBeVisible();
  await expect(page.getByText("Verified: the rule passed on a re-scan.").first()).toBeVisible();
});
