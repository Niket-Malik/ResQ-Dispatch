import { test, expect } from "@playwright/test";

// Start the local application first. Tests add synthetic records to its active scenario.
test.beforeEach(async ({ page }) => {
  const isStateResponse = (response: { url(): string }) =>
    new URL(response.url()).pathname === "/api/state";
  const anonymousState = page.waitForResponse(isStateResponse);
  await page.goto("/");
  expect((await anonymousState).status()).toBe(401);
  const signIn = page.getByRole("button", {
    name: "Sign in to command center",
  });
  await expect(signIn).toBeVisible();
  await page.getByLabel("Username", { exact: true }).fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("ResQ-Demo-2026!");
  const login = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/auth/login",
  );
  const authenticatedState = page.waitForResponse(isStateResponse);
  await signIn.click();
  expect((await login).status()).toBe(200);
  expect((await authenticatedState).status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Emergency Command Center" }),
  ).toBeVisible();
});

test("all operational workspaces render", async ({ page }) => {
  for (const name of [
    "Incidents",
    "Dispatch Planner",
    "Resources",
    "Shelters",
    "Route Planning",
    "OS Algorithm Lab",
    "Simulation",
    "Analytics",
    "Reports",
    "Audit Logs",
    "Administration",
  ]) {
    await page
      .locator(".nav-rail")
      .getByRole("button", { name, exact: true })
      .click();
    await expect(page.locator(".workspace-heading h2")).toHaveText(name);
  }
});

test("queue search and map selection update details", async ({ page }) => {
  const card = page.locator(".incident-card").first();
  const id = (await card.locator(".mono").innerText()).trim();
  await page.getByLabel("Search incidents", { exact: true }).fill(id);
  await expect(page.locator(".incident-card")).toHaveCount(1);
  await page.locator(".incident-card").click();
  await expect(page.locator(".detail-heading .mono")).toHaveText(id);
  await expect(page.locator(`.map-marker[aria-label$="${id}"]`)).toBeVisible();
});

test("create and validate a new synthetic incident", async ({ page }) => {
  const simulationToggle = page.getByRole("button", {
    name: "Play or pause simulation",
    exact: true,
  });
  if ((await simulationToggle.getAttribute("title")) === "Pause simulation") {
    await simulationToggle.click();
    await expect(simulationToggle).toHaveAttribute("title", "Start simulation");
  }
  await page
    .getByRole("button", { name: "Create incident", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Description", { exact: true })
    .fill(
      "Automated synthetic test: medical assessment requested at community center.",
    );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create incident", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".detail-heading")).toContainText(
    "Automated synthetic test",
  );
  await page.getByRole("button", { name: "Triage", exact: true }).click();
  for (const next of ["Validating", "Triaged", "Pending"]) {
    await page
      .getByRole("button", { name: "Advance validation", exact: true })
      .click();
    await expect(page.locator(".lifecycle .current")).toHaveText(next);
  }
  await expect(
    page.getByRole("button", { name: "Continue to dispatch", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".triage-status")).toContainText(
    "Validation is complete",
  );
  await page
    .getByRole("button", { name: "Continue to dispatch", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Generate dispatch plan", exact: true }),
  ).toBeVisible();
});

test("actual C++ scheduling produces a Gantt chart", async ({ page }) => {
  await page
    .getByRole("button", { name: "OS Algorithm Lab", exact: true })
    .click();
  await page.getByRole("button", { name: "Run policy on scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Computed Gantt timeline" }),
  ).toBeVisible();
  await expect(
    page.locator(".gantt-row").first().locator("i").first(),
  ).toBeVisible();
  await expect(page.locator(".stat-row")).toContainText("AVG WAIT");
});

test("approve a feasible response and release its resources", async ({
  page,
}) => {
  await page
    .getByLabel("Status filter", { exact: true })
    .selectOption("PENDING");
  await page.locator(".incident-card").first().click();
  await page
    .getByRole("button", { name: "Generate recommendation", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Approve dispatch", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Approve dispatch", exact: true })
    .click();
  const status = page.getByLabel("Incident lifecycle status", { exact: true });
  await expect(status).toHaveValue("ASSIGNED");
  await page.getByRole("button", { name: "Triage", exact: true }).click();
  await page
    .getByRole("button", { name: "Escalate incident", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restart validation", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "release that team and all reserved resources",
  );
  await page
    .getByRole("button", { name: "Keep current response", exact: true })
    .click();
  await expect(page.locator(".triage-status .badge")).toHaveText("Escalated");
  await page
    .getByRole("button", { name: "Restart validation", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm restart validation", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".triage-status .badge")).toHaveText("Validating");
  for (const next of ["Triaged", "Pending"]) {
    await page
      .getByRole("button", { name: "Advance validation", exact: true })
      .click();
    await expect(page.locator(".lifecycle .current")).toHaveText(next);
  }
  await page
    .getByRole("button", { name: "Continue to dispatch", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Generate dispatch plan", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Approve dispatch", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Approve dispatch", exact: true })
    .click();
  await expect(status).toHaveValue("ASSIGNED");
  for (const next of ["EN_ROUTE", "ON_SITE", "COMPLETED"]) {
    await status.selectOption(next);
    await expect(status).toHaveValue(next);
    if (next === "ON_SITE") {
      await page.getByRole("button", { name: "Triage", exact: true }).click();
      await expect(page.locator(".triage-status")).toContainText("On Site");
      await expect(
        page.getByRole("button", {
          name: "View response progress",
          exact: true,
        }),
      ).toBeEnabled();
      await page
        .getByRole("button", { name: "View response progress", exact: true })
        .click();
      await expect(status).toHaveValue("ON_SITE");
    }
  }
});

test("shelter allocation updates occupied capacity", async ({ page }) => {
  await page.getByRole("button", { name: "Shelters", exact: true }).click();
  const before = Number(
    await page.locator(".stat-card").nth(1).locator("strong").innerText(),
  );
  await page
    .getByRole("button", { name: "Allocate a group", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Group identifier", { exact: true })
    .fill("browser-test-" + Date.now());
  await page.getByLabel("People", { exact: true }).fill("2");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".stat-card").nth(1).locator("strong")).toHaveText(
    String(before + 2),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const assignments = page.getByRole("region", { name: "Active shelter assignments" });
  await expect(assignments).toBeVisible();
  await assignments.focus();
  await expect(assignments).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("all non-scheduling labs calculate their inputs", async ({ page }) => {
  await page
    .getByRole("button", { name: "OS Algorithm Lab", exact: true })
    .click();
  for (const name of [
    "Banker safety",
    "Deadlock",
    "Memory allocation",
    "Disk scheduling",
    "Synchronization",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page
      .getByRole("button", { name: "Run C++ engine", exact: true })
      .click();
    await expect(page.locator(".algorithm-visual")).toContainText("C++17");
    await expect(page.locator(".result-json").first()).not.toBeEmpty();
  }
});

test("server simulation pauses and single-steps", async ({ page }) => {
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(".stat-card").first()).toContainText("Running");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.locator(".stat-card").first()).toContainText("Paused");
  const before = Number(
    (
      await page.locator(".stat-card").nth(1).locator("strong").innerText()
    ).replace(" s", ""),
  );
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await expect
    .poll(async () =>
      Number(
        (
          await page.locator(".stat-card").nth(1).locator("strong").innerText()
        ).replace(" s", ""),
      ),
    )
    .toBeGreaterThan(before);
});

test("CSV report downloads from persisted records", async ({ page }) => {
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  expect(await download.failure()).toBeNull();
});

test("persistent incidents survive a browser reload", async ({ page }) => {
  const id = await page
    .locator(".incident-card")
    .first()
    .locator(".mono")
    .innerText();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Emergency Command Center" }),
  ).toBeVisible();
  await page.getByLabel("Search incidents", { exact: true }).fill(id);
  await expect(page.locator(".incident-card")).toHaveCount(1);
});

test("selected historical incident has a marker and routes follow selection", async ({ page }) => {
  const initial = await page.request.get("/api/state");
  const state = await initial.json();
  const created = await page.request.post("/api/incidents", {
    data: { title: "Historical map regression", node_id: "N40" },
  });
  expect(created.status()).toBe(201);
  const historical = await created.json();
  const closed = await page.request.post("/api/incidents/" + historical.id + "/transition", {
    data: { status: "CANCELLED" },
  });
  expect(closed.ok()).toBeTruthy();
  await page.reload();
  const search = page.getByLabel("Search incidents", { exact: true });
  await search.fill(historical.id);
  await page.locator(".incident-card").click();
  await expect(page.locator('.map-marker[aria-label$="' + historical.id + '"]')).toBeVisible();
  await page.locator(".detail-panel").getByRole("button", { name: "Route", exact: true }).click();
  await page.getByRole("button", { name: "Calculate route", exact: true }).click();
  await expect(page.locator(".route-summary")).toContainText("Route calculated");
  await expect(page.getByTestId("selected-incident-route")).toBeVisible();
  const other = state.incidents.find((incident: any) =>
    incident.id !== historical.id && incident.arrival_time <= state.simulation.clock
  );
  await search.fill(other.id);
  await page.locator(".incident-card").click();
  await expect(page.getByTestId("selected-incident-route")).toHaveCount(0);
  await page.locator(".detail-panel").getByRole("button", { name: "Route", exact: true }).click();
  await expect(page.locator(".route-summary")).toHaveCount(0);
});

test("keyboard map selection and mobile timeline remain usable", async ({ page }) => {
  const marker = page.locator('.map-marker[aria-label^="Select "]').last();
  const incidentId = (await marker.getAttribute("aria-label"))?.split(" ").at(-1);
  expect(incidentId).toBeTruthy();
  await marker.focus();
  await expect(marker).toBeFocused();
  await marker.press("Space");
  await expect(page.locator(".detail-heading .mono")).toHaveText(incidentId!);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "OS Algorithm Lab", exact: true }).click();
  await page.getByRole("button", { name: "Run policy on scenario" }).click();
  const timeline = page.getByRole("region", { name: "Scheduling timeline" });
  await expect(timeline).toBeVisible();
  await timeline.focus();
  await expect(timeline).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("analytics charts and what-if comparison render computed data", async ({ page }) => {
  await page.locator(".nav-rail").getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
  await expect(page.locator(".recharts-pie-sector path").first()).toBeVisible();
  await page.getByRole("button", { name: "Compare scenario", exact: true }).click();
  const result = page.getByRole("region", { name: "JSON result" });
  await expect(result).toContainText('"baseline"');
  await expect(result).toContainText('"modified"');
});
