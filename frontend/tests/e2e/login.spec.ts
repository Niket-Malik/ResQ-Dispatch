import { expect, test } from "@playwright/test";

test("sign-in succeeds while the initial anonymous state request is pending", async ({ page }) => {
  let releaseAnonymousResponse!: () => void;
  const holdResponse = new Promise<void>((resolve) => {
    releaseAnonymousResponse = resolve;
  });
  let capturedAnonymousResponse!: () => void;
  const anonymousCaptured = new Promise<void>((resolve) => {
    capturedAnonymousResponse = resolve;
  });
  let first = true;
  await page.route("**/api/state", async (route) => {
    if (!first) return route.continue();
    first = false;
    const anonymous = await route.fetch();
    expect(anonymous.status()).toBe(401);
    capturedAnonymousResponse();
    await holdResponse;
    await route.fulfill({ response: anonymous });
  });

  try {
    await page.goto("/");
    await anonymousCaptured;
    await page.getByLabel("Username", { exact: true }).fill("admin");
    await page.getByLabel("Password", { exact: true }).fill("ResQ-Demo-2026!");
    const login = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/auth/login"
    );
    await page.getByRole("button", { name: "Sign in to command center" }).click();
    expect((await login).status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Emergency Command Center" })).toBeVisible();
  } finally {
    releaseAnonymousResponse();
  }
});
