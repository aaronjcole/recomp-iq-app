import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { AI_PHOTO_SCANS_ENABLED, aiPhotoScansUnavailable } from "../../shared/aiPhotoScanRelease.js";
import {
  BODY_COMPOSITION_RESPONSE_SCHEMA,
  BodyCompositionRequestError,
  buildBodyCompositionPrompt,
  normalizeBodyCompositionRequest,
  normalizeBodyCompositionResult
} from "../../shared/bodyCompositionDomain.js";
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
import {
  PhotoReferenceOwnershipError,
  verifyPhotoReferenceOwnership
} from "../../shared/analysisUploadDomain.js";

const MAX_REQUEST_BYTES = 10_000;
const SIGNED_URL_TTL_SECONDS = 300;
const BODY_COMPOSITION_SCAN_DISABLED =
  Deno.env.get("ENABLE_BODY_COMPOSITION_SCAN") !== "true";

function statusOf(error) {
  return error?.status ?? error?.response?.status;
}

function json(body, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { ...init, headers });
}

function safeErrorDetails(error) {
  return {
    status: statusOf(error) ?? null,
    name: typeof error?.name === "string" ? error.name.slice(0, 80) : "Error"
  };
}

async function ownedRecords(base44, entityName, userId, sort, limit) {
  return await base44.entities[entityName].filter(
    { created_by_id: userId },
    sort,
    limit
  );
}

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
    console.error("analyzeBodyComposition auth check failed", safeErrorDetails(error));
    return json({ error: "Could not verify the account" }, { status: 500 });
  }
  if (!user?.id) return json({ error: "Unauthorized" }, { status: 401 });
  if (BODY_COMPOSITION_SCAN_DISABLED) {
    return json({ error: "Body-composition analysis is not enabled for this release" }, { status: 403 });
  }

  let request;
  try {
    request = normalizeBodyCompositionRequest(await req.json());
  } catch (error) {
    if (error instanceof BodyCompositionRequestError || error instanceof SyntaxError) {
      return json({
        error: error instanceof BodyCompositionRequestError
          ? error.message
          : "A JSON request body is required"
      }, { status: 400 });
    }
    console.error("analyzeBodyComposition request parsing failed", safeErrorDetails(error));
    return json({ error: "The request body could not be read" }, { status: 400 });
  }

  try {
    // Premium authorization happens before profile records, photos, or paid inference are touched.
    const entitlements = await loadPremiumAccessRecords(base44, user, { testerEmails: Deno.env.get("PREMIUM_TESTER_EMAILS") });
    const access = resolvePremiumAccess(entitlements);
    if (access.features[PREMIUM_FEATURES.VISUAL_PROGRESS] !== true) {
      return json({ error: "Premium visual progress access is required" }, { status: 403 });
    }

    const [profiles, preferencesList, strategies] = await Promise.all([
      ownedRecords(base44, "UserProfile", user.id, "-created_date", 1),
      ownedRecords(base44, "UserPreferences", user.id, "-created_date", 1),
      ownedRecords(base44, "CurrentStrategy", user.id, "-created_date", 1)
    ]);
    const profile = profiles[0] ?? null;
    const preferences = preferencesList[0] ?? null;
    const strategy = strategies[0] ?? null;
    if (!profile || !strategy) {
      return json({ error: "Complete onboarding before requesting an estimate" }, { status: 409 });
    }
    if (Array.isArray(preferences?.safety_flags) && preferences.safety_flags.length > 0) {
      return json({
        error: "Photo-based estimates are paused while safety guidance is active. Use your progress trends and qualified guidance instead."
      }, { status: 409 });
    }

    // The service role can sign any private file in the app, so every pose is
    // signed only when uploadAnalysisPhoto recorded this account as its
    // uploader. Another user's file_uri is refused (403 below) even if it
    // was learned. This runs before the quota reservation so made-up
    // references cannot burn the per-user or app-wide daily ceilings.
    await verifyPhotoReferenceOwnership(
      base44.asServiceRole.entities.AnalysisUpload,
      user.id,
      Object.values(request.photoRefs)
    );

    // Per-user quota is reserved before any signed link or paid inference, so
    // an entitled account cannot loop this expensive multi-photo vision call.
    const quota = await reserveFeatureRequest(
      base44.asServiceRole.entities.CoachRequestUsage,
      user.id,
      AI_QUOTA_FEATURES.BODY_COMPOSITION,
      AI_FEATURE_QUOTAS[AI_QUOTA_FEATURES.BODY_COMPOSITION]
    );
    if (!quota.allowed) {
      // The SDK reads data.message || data.detail, never data.error, so the
      // user-facing text must also appear under "message" to reach the client.
      const limitMessage = "Body-composition estimate limit reached. Please try again later.";
      return json(
        { error: limitMessage, message: limitMessage },
        {
          status: 429,
          headers: { "Retry-After": quotaRetryAfterSeconds(quota.reason) }
        }
      );
    }

    const fileUrls = await Promise.all(
      ["front", "side", "back"].map(async (pose) => {
        const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
          file_uri: request.photoRefs[pose],
          expires_in: SIGNED_URL_TTL_SECONDS
        });
        if (!signed?.signed_url) throw new Error("Could not create a temporary image link");
        return signed.signed_url;
      })
    );

    const rawResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: buildBodyCompositionPrompt({ profile, strategy }),
      model: "gemini_3_flash",
      file_urls: fileUrls,
      response_json_schema: BODY_COMPOSITION_RESPONSE_SCHEMA
    });
    return json(normalizeBodyCompositionResult(rawResult, profile.current_weight_lbs));
  } catch (error) {
    if (error instanceof PhotoReferenceOwnershipError) {
      const ownershipMessage = "These photos were not uploaded by your account. Add them again.";
      return json({ error: ownershipMessage, message: ownershipMessage }, { status: 403 });
    }
    if (error instanceof BodyCompositionRequestError) {
      return json({ error: error.message }, { status: 502 });
    }
    console.error("analyzeBodyComposition failed", safeErrorDetails(error));
    return json({ error: "The body-composition estimate could not run right now" }, { status: 502 });
  }
}
