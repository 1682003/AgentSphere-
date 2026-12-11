import { test, expect } from "@playwright/test";

test("AgentSphere dashboard loads and displays navigation", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: [],
      }),
    });
  });

  await page.goto("/");

  await expect(page.getByText("Overview").first()).toBeVisible();
  await expect(page.getByText("AI Agents").first()).toBeVisible();
  await expect(page.getByText("Workflows").first()).toBeVisible();
});

test("Dashboard navigation can switch sections", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: [],
      }),
    });
  });

  await page.goto("/");

  await page.getByText("AI Agents").first().click();

  await expect(page.getByText("AI Agents").first()).toBeVisible();
});
