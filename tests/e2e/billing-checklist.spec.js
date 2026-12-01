import { test, expect } from "@playwright/test";
import { installAuthenticatedBase44, watchPageErrors } from "./support/base44.js";
import { PREMIUM_FEATURES } from "../../base44/shared/premiumDomain.js";

const MONTHLY = "recompone_premium_monthly";
const ANNUAL = "recompone_premium_annual";
const LOCKED = { hasAnyAccess: false, hasBundleAccess: false, testerAccess: false, features: {}, releaseFlags: {}, products: [], sources: [] };
const UNLOCKED = { ...LOCKED, hasAnyAccess: true, hasBundleAccess: true,
  features: Object.fromEntries(Object.values(PREMIUM_FEATURES).map((key) => [key, true])),
  products: ["recompone_premium"], sources: ["apple_store"] };

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const overflow = await page.evaluate(() => ({
    viewport: innerWidth,
    width: document.documentElement.scrollWidth,
    elements: [...document.body.querySelectorAll("*")].map((el) => ({
      tag: el.tagName, className: el.getAttribute("class"), text: el.textContent?.slice(0, 100),
      left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right
    })).filter((el) => el.right > innerWidth + 1 || el.left < -1).slice(-20)
  }));
  console.log("Layout overflow diagnostics:", JSON.stringify(overflow));
  await info.attach("layout-overflow", { contentType: "application/json", body: JSON.stringify(overflow) });
  await info.attach("full-page", { contentType: "image/png", body: await page.screenshot({ fullPage: true }) });
});

// Entirely local: no Apple purchase, entitlement write, or production API call.
async function billing(page, { rejectVerification = false, emptyRestore = false } = {}) {
  const events = [];
  let entitled = false;
  await installAuthenticatedBase44(page, { premiumAccess: LOCKED });
  await page.route("**/functions/getPremiumAccess", (route) => route.fulfill({ json: entitled ? UNLOCKED : LOCKED }));
  await page.route("**/functions/verifyApplePurchase", (route) => {
    events.push({ action: "verify", ...route.request().postDataJSON() });
    if (!rejectVerification) entitled = true;
    return route.fulfill({ status: rejectVerification ? 403 : 200, json: rejectVerification ? { error: "Purchase belongs to another account" } : { ok: true } });
  });
  await page.exposeFunction("recordBillingEvent", (event) => events.push(event));
  await page.addInitScript(({ monthly, annual, empty }) => {
    window.billingCancelled = false;
    window.wixMobileNativeBridge = {
      getProducts: async () => ({ products: [
        { productId: monthly, displayPrice: "$4.99", period: { unit: "month", count: 1 }, freeTrial: null },
        { productId: annual, displayPrice: "$39.99", period: { unit: "year", count: 1 }, freeTrial: { unit: "day", count: 14 } }
      ] }),
      requestPurchase: async (productId, token) => {
        await window.recordBillingEvent({ action: "purchase", productId, token });
        if (window.billingCancelled) throw new Error("Purchase cancelled");
        return { productId, transactionId: "sandbox-local-1" };
      },
      finishTransaction: async (transactionId) => {
        await window.recordBillingEvent({ action: "finish", transactionId });
        return { finished: true };
      },
      restorePurchases: async () => {
        await window.recordBillingEvent({ action: "restore" });
        return { purchases: empty ? [] : [{ productId: monthly, transactionId: "sandbox-local-1" }] };
      }
    };
  }, { monthly: MONTHLY, annual: ANNUAL, empty: emptyRestore });
  return events;
}

for (const label of ["Monthly", "Annual"]) {
  test(`${label} verifies before finishing, unlocks and survives a page reload (simulated store)`, async ({ page }) => {
    const events = await billing(page);
    const clean = watchPageErrors(page);
    await page.goto("/more/premium");
    await page.getByRole("button", { name: `Subscribe ${label}`, exact: true }).click();
    await expect(page.getByText("Premium unlocked", { exact: true })).toBeVisible();
    expect(events.map((event) => event.action)).toEqual(["purchase", "verify", "finish"]);
    expect(events[0].productId).toBe(label === "Monthly" ? MONTHLY : ANNUAL);
    expect(events[0].token).toMatch(/^[0-9a-f-]{36}$/i);
    await expect(page.getByRole("button", { name: "Subscribe Monthly", exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("link", { name: "Open meal planner" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Subscribe Monthly", exact: true })).toHaveCount(0);
    clean();
  });
}

test("cancellation stays locked and can retry without reloading", async ({ page }) => {
  const events = await billing(page);
  await page.goto("/more/premium");
  await page.evaluate(() => { window.billingCancelled = true; });
  await page.getByRole("button", { name: "Subscribe Monthly", exact: true }).click();
  await expect(page.getByText("Purchase not confirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscribe Monthly", exact: true })).toBeEnabled();
  expect(events.map((event) => event.action)).toEqual(["purchase"]);
  await page.evaluate(() => { window.billingCancelled = false; });
  await page.getByRole("button", { name: "Subscribe Monthly", exact: true }).click();
  await expect(page.getByText("Premium unlocked", { exact: true })).toBeVisible();
});

test("rejected purchase verification never finishes or unlocks", async ({ page }) => {
  const events = await billing(page, { rejectVerification: true });
  await page.goto("/more/premium");
  await page.getByRole("button", { name: "Subscribe Monthly", exact: true }).click();
  await expect(page.getByText("Purchase not confirmed", { exact: true })).toBeVisible();
  expect(events.map((event) => event.action)).toEqual(["purchase", "verify"]);
  await expect(page.getByRole("button", { name: "Subscribe Monthly", exact: true })).toBeEnabled();
});

test("restore verifies and finishes without starting a purchase", async ({ page }) => {
  const events = await billing(page);
  await page.goto("/more/premium");
  await page.getByRole("button", { name: "Restore Purchases", exact: true }).click();
  await expect(page.getByText("Premium is active", { exact: true })).toBeVisible();
  expect(events.map((event) => event.action)).toEqual(["restore", "verify", "finish"]);
  await page.getByRole("button", { name: "Restore Purchases", exact: true }).click();
  await expect(page.getByRole("button", { name: "Restore Purchases", exact: true })).toBeEnabled();
  expect(events.map((event) => event.action)).toEqual(["restore", "verify", "finish", "restore", "verify", "finish"]);
  await page.reload();
  await expect(page.getByRole("link", { name: "Open meal planner" })).toBeVisible();
});

for (const emptyRestore of [true, false]) {
  test(`restore with ${emptyRestore ? "no Apple purchase" : "a different app-account purchase"} stays locked and repeatable`, async ({ page }) => {
    const events = await billing(page, { emptyRestore, rejectVerification: !emptyRestore });
    await page.goto("/more/premium");
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.getByRole("button", { name: "Restore Purchases", exact: true }).click();
      await expect(page.getByRole("button", { name: "Restore Purchases", exact: true })).toBeEnabled();
    }
    await expect(page.getByText(emptyRestore ? "No active purchase found" : "Restore could not verify access", { exact: true }).first()).toBeVisible();
    expect(events.filter((event) => event.action === "restore")).toHaveLength(2);
    expect(events.some((event) => event.action === "purchase" || event.action === "finish")).toBe(false);
    await expect(page.getByRole("button", { name: "Subscribe Monthly", exact: true })).toBeEnabled();
  });
}

for (const width of [320, 390]) for (const large of [false, true]) {
  test(`Premium wraps at ${width}px with ${large ? "200%" : "default"} browser text`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 844 });
    await billing(page);
    await page.goto("/more/premium");
    if (large) await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await expect(page.getByText("$39.99", { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { timeout: 5000 }).toBeLessThanOrEqual(width);
    const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth,
      overflowing: [...document.body.querySelectorAll("*")].map((el) => ({ text: el.textContent?.slice(0, 65), right: el.getBoundingClientRect().right })).filter((el) => el.right > innerWidth + 1).slice(-8) }));
    expect(layout.scroll, JSON.stringify(layout)).toBeLessThanOrEqual(layout.width);
    for (const label of ["Monthly", "Annual"]) {
      const card = page.getByLabel(`${label} plan`, { exact: true });
      const title = await card.getByText(label, { exact: true }).boundingBox();
      const price = await card.getByText(label === "Monthly" ? "$4.99" : "$39.99", { exact: true }).boundingBox();
      expect(title.x + title.width <= price.x || title.y + title.height <= price.y).toBe(true);
    }
    const privacy = page.getByRole("link", { name: "Privacy Policy", exact: true });
    await privacy.scrollIntoViewIfNeeded();
    await expect(privacy).toBeInViewport();
    await page.screenshot({ path: `/tmp/recompone-premium-${width}-${large ? "large" : "default"}.png`, fullPage: true });
  });
}

for (const path of ["/today", "/nutrition", "/training", "/progress", "/more"]) {
  test(`free account can use ${path} and reach its last control above navigation`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await installAuthenticatedBase44(page, { premiumAccess: LOCKED });
    const clean = watchPageErrors(page);
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    const last = page.locator("#main-content a:visible, #main-content button:visible, #main-content input:visible").last();
    await expect(last).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => {
      const box = await last.boundingBox();
      const nav = await page.getByRole("navigation", { name: "Primary" }).boundingBox();
      return box.y + box.height <= nav.y + 1;
    }).toBe(true);
    clean();
  });
}
