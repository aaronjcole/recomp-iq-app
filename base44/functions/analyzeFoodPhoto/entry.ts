import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { AI_PHOTO_SCANS_ENABLED, aiPhotoScansUnavailable } from "../../shared/aiPhotoScanRelease.js";
import {
  FOOD_PHOTO_RESPONSE_SCHEMA,
  FOOD_PHOTO_ITEMS_SCHEMA,
  FoodPhotoRequestError,
  buildFoodPhotoPrompt,
  normalizeFoodPhotoResult,
  normalizeFoodPhotoItems
} from "../../shared/foodPhotoDomain.js";
import { json, safeErrorDetails, statusOf } from "../../shared/httpUtils.js";
import {
  PhotoReferenceOwnershipError,
  verifyPhotoReferenceOwnership
} from "../../shared/analysisUploadDomain.js";
import {
  PREMIUM_FEATURES,
  resolvePremiumAccess
} from "../../shared/premiumDomain.js";
import { loadPremiumAccessRecords } from "../../shared/entitlementAccess.js";
import {
  AI_FEATURE_QUOTAS,
  AI_QUOTA_FEATURES,
  quotaRetryAfterSeconds,
  reserveFeatureRequest
} from "../../shared/coachRateLimitDomain.js";

const MAX_REQUEST_BYTES = 4_000;
const SIGNED_URL_TTL_SECONDS = 300;
// Server-side release gate, mirroring ENABLE_BODY_COMPOSITION_SCAN. The UI reads
// the same Secret through getPremiumAccess releaseFlags.foodPhotoScan, but
// hiding the entry point is not enforcement: without this check the flow stays
// reachable by calling the function.
const FOOD_PHOTO_SCAN_DISABLED =
  Deno.env.get("ENABLE_FOOD_PHOTO_SCAN") !== "true";

export default async function(req) {
  if (!AI_PHOTO_SCANS_ENABLED) return aiPhotoScansUnavailable(req);
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
  }
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return json({ error: "Request is too large" }, { status: 413 });
  }

  const base44 = createClientFromRequest(req);
  let user;
  try {
    user = await base44.auth.me();
  } catch (error) {
    if ([401, 403].includes(statusOf(error))) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("analyzeFoodPhoto auth check failed", safeErrorDetails(error));
    return json({ error: "Could not verify the account" }, { status: 500 });
  }
  if (!user?.id) return json({ error: "Unauthorized" }, { status: 401 });
  if (FOOD_PHOTO_SCAN_DISABLED) {
    const disabledMessage = "Food photo estimates are not enabled for this release.";
    return json({ error: disabledMessage, message: disabledMessage }, { status: 403 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "A JSON request body is required" }, { status: 400 });
  }

  const photoUri = typeof body?.photoUri === "string" ? body.photoUri.trim() : "";
  if (!photoUri) {
    return json({ error: "A photo reference is required" }, { status: 400 });
  }
  const responseVersion = body.responseVersion ?? 1;
  if (![1, 2].includes(responseVersion)) return json({ error: "Unsupported photo response version" }, { status: 400 });

  try {
    // Entitlement is checked before the quota reservation, the signed link and
    // the vision call: an account without premium must not consume its own
    // quota, create a link to its photo, or reach paid inference at all.
    // Ordering matters more than the check itself — a gate after
    // reserveFeatureRequest would still bill the request.
    const access = resolvePremiumAccess(await loadPremiumAccessRecords(base44, user, { testerEmails: Deno.env.get("PREMIUM_TESTER_EMAILS") }));
    if (access.features[PREMIUM_FEATURES.FOOD_PHOTO] !== true) {
      // The SDK reads data.message || data.detail, never data.error, so the
      // user-facing text must also appear under "message" to reach the client.
      const lockedMessage = "Food photo estimates are a Premium feature.";
      return json({ error: lockedMessage, message: lockedMessage }, { status: 403 });
    }

    // The service role can sign any private file in the app, so the reference
    // is signed only when uploadAnalysisPhoto recorded this account as its
    // uploader. Another user's file_uri is refused (403 below) even if it
    // was learned. This runs before the quota reservation so a made-up
    // reference cannot burn the per-user or app-wide daily ceilings.
    await verifyPhotoReferenceOwnership(
      base44.asServiceRole.entities.AnalysisUpload,
      user.id,
      [photoUri]
    );

    // The per-user quota is reserved before the signed link and the vision
    // call so a scripted client cannot spend credits in a loop.
    const quota = await reserveFeatureRequest(
      base44.asServiceRole.entities.CoachRequestUsage,
      user.id,
      AI_QUOTA_FEATURES.FOOD_PHOTO,
      AI_FEATURE_QUOTAS[AI_QUOTA_FEATURES.FOOD_PHOTO]
    );
    if (!quota.allowed) {
      // The SDK reads data.message || data.detail, never data.error, so the
      // user-facing text must also appear under "message" to reach the client.
      const limitMessage = "Food photo estimate limit reached. Please try again later.";
      return json(
        { error: limitMessage, message: limitMessage },
        {
          status: 429,
          headers: { "Retry-After": quotaRetryAfterSeconds(quota.reason) }
        }
      );
    }

    // uploadAnalysisPhoto stores the photo in private storage and returns the
    // opaque file_uri the client passes here. The server creates the
    // short-lived signed link and runs the vision LLM call under the service
    // role so the credit-consuming integration never runs from the browser.
    const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri: photoUri,
      expires_in: SIGNED_URL_TTL_SECONDS
    });
    if (!signed?.signed_url) throw new Error("Could not create a temporary image link");

    const rawResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: buildFoodPhotoPrompt(responseVersion),
      model: "gemini_3_flash",
      file_urls: [signed.signed_url],
      response_json_schema: responseVersion === 2 ? FOOD_PHOTO_ITEMS_SCHEMA : FOOD_PHOTO_RESPONSE_SCHEMA
    });
    return json(responseVersion === 2 ? normalizeFoodPhotoItems(rawResult) : normalizeFoodPhotoResult(rawResult));
  } catch (error) {
    if (error instanceof PhotoReferenceOwnershipError) {
      const ownershipMessage = "This photo was not uploaded by your account. Take the photo again.";
      return json({ error: ownershipMessage, message: ownershipMessage }, { status: 403 });
    }
    if (error instanceof FoodPhotoRequestError) {
      return json({ error: error.message }, { status: 502 });
    }
    console.error("analyzeFoodPhoto failed", safeErrorDetails(error));
    return json({ error: "The food photo estimate could not run right now" }, { status: 502 });
  }
}
