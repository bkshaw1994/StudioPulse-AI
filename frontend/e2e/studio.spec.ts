import { test, expect } from "@playwright/test";

test.describe("StudioPulse AI v2 Smoke Suite", () => {
  test("login and registration views render cleanly", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading")).toBeVisible();
    await page.goto("/register");
    await expect(page.getByRole("heading")).toBeVisible();
  });

  test("unauthenticated visits to analytics and studio routes redirect to login", async ({ page }) => {
    for (const route of [
      "/dashboard",
      "/channel-analytics",
      "/video-analytics",
      "/thumbnail-studio",
      "/youtube-publish",
      "/settings",
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
  });
});
