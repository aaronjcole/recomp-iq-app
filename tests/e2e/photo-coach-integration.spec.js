import { test, expect } from "@playwright/test";
import { installAuthenticatedBase44, watchPageErrors } from "./support/base44.js";
import { todayStr, addDaysStr } from "../../src/lib/loggingDateUtils.js";
const PAST = addDaysStr(todayStr(), -1);

test("a direct photo-component entry is coming soon with no file chooser or paid request", async ({ page }) => {
  await installAuthenticatedBase44(page);
  const noErrors=watchPageErrors(page);
  let calls=0;
  page.on("request", request => { if (/uploadAnalysisPhoto|analyzeFoodPhoto|InvokeLLM|UploadPrivateFile/.test(request.url())) calls++; });
  await page.goto("/tests/e2e/fixtures/food-photo.html");
  await expect(page.getByRole("heading", { name: "AI food-photo scans" })).toBeVisible();
  await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Estimate macros" })).toHaveCount(0);
  expect(calls).toBe(0);
  expect(await page.evaluate(()=>window.photoResults)).toEqual([]);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "AI food-photo scans" })).toHaveCount(0);
  noErrors();
});

test("Coach facts and requests use the selected historical date without auto-spending a request", async ({ page }) => {
  const {entities}=await installAuthenticatedBase44(page);
  let body;
  await page.route("**/functions/coachReply",route=>{body=route.request().postDataJSON();return route.fulfill({json:{messageId:"dated-coach",actionable:false,reply:{summary:"Selected-day response",actions:["Review portions"]}}});});
  await page.goto(`/more/coach?date=${PAST}&topic=protein`);
  const facts=page.getByLabel("Selected-day nutrition facts");
  await expect(facts).toContainText(`${entities.DailyLog.find(row=>row.date===PAST).protein_g}g protein logged`);
  await expect(page.getByRole("textbox",{name:"Message your coach"})).toHaveValue(/How am I doing on protein/);
  expect(body).toBeUndefined();
  await page.getByRole("button",{name:"Send message"}).click();
  await expect(page.getByText("Selected-day response",{exact:true})).toBeVisible();
  expect(body.referenceDate).toBe(PAST);
});
