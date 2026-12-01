import { AI_FEATURE_QUOTAS, quotaRetryAfterSeconds, reserveFeatureRequest } from "./coachRateLimitDomain.js";
import { json } from "./httpUtils.js";

export async function planningQuotaResponse(base44, ownerId, feature) {
  const quota = await reserveFeatureRequest(
    base44.asServiceRole.entities.CoachRequestUsage, ownerId, feature, AI_FEATURE_QUOTAS[feature]
  );
  if (quota.allowed) return null;
  const message = "Request limit reached. Please try again later.";
  return json({ error: message, message }, {
    status: 429,
    headers: { "Retry-After": quotaRetryAfterSeconds(quota.reason) }
  });
}