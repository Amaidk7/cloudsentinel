import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { login } from "../e2e/helpers";

const OUT = path.resolve(process.cwd(), "../../docs/screenshots");

async function shot(page: Page, name: string) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(400); // let fonts and charts settle
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

test("README screenshots (synthetic demo data only)", async ({ page }) => {
  await login(page, "demo@cloudsentinel.local");

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await shot(page, "01-overview");

  await page.goto("/findings");
  await expect(page.getByRole("heading", { name: "Findings" })).toBeVisible();
  await shot(page, "02-findings");

  const findings = await (await page.request.get("/api/findings?status=ALL&pageSize=1")).json();
  if (findings.items?.length) {
    await page.goto(`/findings/${findings.items[0].id}`);
    await expect(page.getByText("How to fix it")).toBeVisible();
    await shot(page, "03-finding-detail");
  }

  const scans = await (await page.request.get("/api/scans?pageSize=1")).json();
  if (scans.items?.length) {
    await page.goto(`/scans/${scans.items[0].id}`);
    await expect(page.getByText("Progress log")).toBeVisible();
    await shot(page, "04-scan-progress");
  }

  await page.goto("/inventory");
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
  await shot(page, "05-inventory");

  await page.goto("/remediation");
  await expect(page.getByRole("heading", { name: "Remediation" })).toBeVisible();
  await shot(page, "06-remediation");

  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await shot(page, "07-audit-log");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await shot(page, "08-overview-mobile");
});
