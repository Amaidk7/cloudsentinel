import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("a viewer can look but cannot act", async ({ page }) => {
  await login(page, "viewer@cloudsentinel.local");

  await page.goto("/cloud-accounts");
  await expect(page.getByText("Your role cannot start scans.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Start scan/ })).toHaveCount(0);

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/forbidden/);
  await expect(page.getByRole("heading", { name: /do not have access/ })).toBeVisible();
});

test("another organization cannot open our finding or see our resources", async ({ browser, baseURL }) => {
  // Person from the demo organization: find a real finding id
  const ownerContext = await browser.newContext({ baseURL });
  const owner = await ownerContext.newPage();
  await login(owner, "demo@cloudsentinel.local");
  const list = await owner.request.get("/api/findings?status=ALL&pageSize=1");
  expect(list.ok()).toBeTruthy();
  const { items } = await list.json();
  expect(items.length).toBeGreaterThan(0); // test 01 ran a scan
  const findingId: string = items[0].id;

  // Person from a different organization
  const otherContext = await browser.newContext({ baseURL });
  const other = await otherContext.newPage();
  await login(other, "other@cloudsentinel.local");

  const api = await other.request.get(`/api/findings/${findingId}`);
  expect(api.status()).toBe(404); // not 403: we do not even confirm that it exists

  await other.goto(`/findings/${findingId}`);
  await expect(other.getByText("This page could not be found.")).toBeVisible();

  await other.goto("/inventory");
  await expect(other.getByText("other-company-secret-bucket")).toBeVisible();
  await expect(other.getByText("demo-customer-records")).toHaveCount(0);

  await ownerContext.close();
  await otherContext.close();
});
