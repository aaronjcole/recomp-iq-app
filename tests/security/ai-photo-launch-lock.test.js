import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_PHOTO_SCANS_ENABLED, aiPhotoScansUnavailable } from "../../base44/shared/aiPhotoScanRelease.js";

test("AI photo scans are code-locked off, not configurable by Premium or secrets", () => {
  assert.equal(AI_PHOTO_SCANS_ENABLED, false);
});

for (const name of ["uploadAnalysisPhoto", "analyzeFoodPhoto", "analyzeBodyComposition"]) {
  test(`${name} refuses before SDK initialization or reading any photo/body, even with all secrets true`, async () => {
    const file = new URL(`../../base44/functions/${name}/entry.ts`, import.meta.url);
    const source = readFileSync(file, "utf8")
      .replace(/^import \{ createClientFromRequest \} from .+;$/m,
        'const createClientFromRequest = () => { throw new Error("SDK must not initialize"); };')
      .replace(/from "(\.\.\/\.\.\/shared\/[^"\n]+)"/g,
        (_, path) => `from ${JSON.stringify(new URL(path, file).href)}`)
      .replace(/Deno\.env\.get/g, '(() => "true")');
    const { default: handler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
    for (const method of ["POST", "GET", "PUT"]) {
      const req = new Proxy({ method }, {
        get(target, key) {
          if (key === "method") return target.method;
          throw new Error(`Disabled handler must not read ${String(key)}`);
        }
      });
      const response = await handler(req);
      assert.equal(response.status, method === "POST" ? 403 : 405);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      const body = await response.json();
      assert.equal(body.code, method === "POST" ? "AI_PHOTO_SCANS_COMING_SOON" : "METHOD_NOT_ALLOWED");
      if (method === "POST") assert.match(body.message, /coming soon/i);
    }
  });
}

test("launch refusal contains no file reference or analysis result", async () => {
  const response = aiPhotoScansUnavailable({ method: "POST" });
  assert.deepEqual(Object.keys(await response.json()).sort(), ["code", "error", "message"]);
});

test("both access responses clamp scan flags behind the launch lock", () => {
  for (const [path, flags] of [
    ["../../base44/functions/getPremiumAccess/entry.ts", ["ENABLE_BODY_COMPOSITION_SCAN", "ENABLE_FOOD_PHOTO_SCAN"]],
    ["../../src/lib/PremiumAccessContext.jsx", ["access.releaseFlags?.bodyCompositionScan", "access.releaseFlags?.foodPhotoScan"]]
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    for (const flag of flags) {
      const line = source.split("\n").find((line) => line.includes(flag));
      assert.ok(line?.includes("AI_PHOTO_SCANS_ENABLED &&"), `${flag} must be clamped`);
    }
  }
});
