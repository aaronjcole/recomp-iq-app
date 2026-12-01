import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import {
  MealPlanRequestError,
  buildMealSwap,
  normalizeSwapRequest
} from '../../shared/adaptiveMealPlanDomain.js';
import { json, readBoundedJson, safeErrorDetails, statusOf } from "../../shared/httpUtils.js";
import { AI_QUOTA_FEATURES } from "../../shared/coachRateLimitDomain.js";
import { planningQuotaResponse } from "../../shared/planningRequestLimit.js";
import { PREMIUM_FEATURES, resolvePremiumAccess } from "../../shared/premiumDomain.js";
import { loadPremiumAccessRecords } from "../../shared/entitlementAccess.js";
import { ownedQuery } from "../../shared/ownerScope.js";

// The SDK reads data.message || data.detail, never data.error, so user-facing
// text is sent under both keys.
function failure(message, status) {
  return json({ error: message, message }, { status });
}

export default async function(req) {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
  }
  const maxBytes = 8_000;
  if (Number(req.headers.get("content-length")) > maxBytes) return failure("Request is too large", 413);

  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => {
      if ([401, 403].includes(statusOf(error))) return null;
      throw error;
    });
    if (!user?.id) return failure("Unauthorized", 401);

    // Same Premium gate as generateAdaptiveMealPlan, checked before the body is
    // read. A failed entitlement read throws into the 500 below (fails closed).
    const entitlements = await loadPremiumAccessRecords(base44, user, { testerEmails: Deno.env.get("PREMIUM_TESTER_EMAILS") });
    if (resolvePremiumAccess(entitlements).features[PREMIUM_FEATURES.MEAL_PLANNING] !== true) {
      return failure("Premium meal planning access is required", 403);
    }

    // Swaps are keyed by slot and the replaced meal's calories, so AI-variety
    // meals (ids outside the catalog) can be swapped too.
    const body = await readBoundedJson(req, maxBytes);
    if (body.status) return failure(body.message, body.status);
    let request;
    try {
      request = normalizeSwapRequest(body.value);
    } catch (error) {
      if (error instanceof MealPlanRequestError) return failure(error.message, 400);
      throw error;
    }

    const limited = await planningQuotaResponse(base44, user.id, AI_QUOTA_FEATURES.MEAL_SWAP);
    if (limited) return limited;
    const [preferences] = await base44.entities.UserPreferences.filter(ownedQuery(user.id), "-created_date", 1);
    if (Array.isArray(preferences?.safety_flags) && preferences.safety_flags.length > 0) {
      return failure("Meal planning is paused while safety guidance is active. Review your plan with a qualified professional.", 409);
    }
    const meal = buildMealSwap(request);
    if (!meal) {
      return failure('No compatible swap available for this meal', 404);
    }
    return json({ meal });
  } catch (error) {
    console.error("swapAdaptiveMeal failed", safeErrorDetails(error));
    return failure("The meal could not be swapped right now", 500);
  }
}