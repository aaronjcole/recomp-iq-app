// Shared per-user quotas for every backend function that spends paid LLM
// credits or permanent private storage. Reservations live in the
// CoachRequestUsage entity so the limit is enforced across stateless function
// instances instead of in process memory.

export const COACH_HOURLY_LIMIT = 10;
export const COACH_DAILY_LIMIT = 40;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Rows older than the daily window are pruned only after this extra margin, so
// a function instance whose clock runs ahead of another's can never delete a
// row that the slower instance still counts inside its window.
const PRUNE_MARGIN_MS = HOUR_MS;

// Feature keys partition the reservation pool so one expensive feature cannot
// drain another feature's allowance. Both coach surfaces deliberately share
// the "coach" key: they answer the same conversational request and have always
// drawn from one bucket.
export const AI_QUOTA_FEATURES = {
  COACH: "coach",
  TRAINING_BLOCK: "training_block",
  WEEKLY_AUTOPILOT: "weekly_autopilot",
  MEAL_SWAP: "meal_swap",
  MEAL_PLAN_AI_VARIETY: "meal_plan_ai_variety",
  BODY_COMPOSITION: "body_composition",
  FOOD_PHOTO: "food_photo",
  // Photo uploads are metered apart from the analyses they feed: the SDK
  // cannot delete a private file, so every upload is storage kept for good.
  BODY_COMPOSITION_UPLOAD: "body_composition_upload",
  FOOD_PHOTO_UPLOAD: "food_photo_upload"
};

export const COACH_QUOTA = {
  hourly: COACH_HOURLY_LIMIT,
  daily: COACH_DAILY_LIMIT
};

// The everyday coach is the one paid-inference surface a free account can use,
// and signups are open, so the free allowance is deliberately smaller than the
// paying one. coachReply chooses between them from the account's own stored
// entitlement, never from the request.
export const FREE_COACH_QUOTA = {
  hourly: 5,
  daily: 20
};

// Every quota is sized well above heavy legitimate use of a user-initiated
// action and only tight enough to stop an automated abuse loop.
export const AI_FEATURE_QUOTAS = {
  // A meal plan covers a whole week. Regenerating a few times to land on a
  // rotation the user likes is normal; 15 full-week generations a day is not.
  [AI_QUOTA_FEATURES.MEAL_PLAN_AI_VARIETY]: { hourly: 5, daily: 15 },
  // Three-photo vision call, the most expensive request in the app. Progress
  // photos are a weekly ritual, so this only needs to cover retries for bad
  // lighting or framing.
  [AI_QUOTA_FEATURES.BODY_COMPOSITION]: { hourly: 4, daily: 10 },
  // Per-meal logging: a heavy day is a handful of meals plus retries and
  // plate-by-plate captures, so the ceiling stays high but bounded.
  [AI_QUOTA_FEATURES.FOOD_PHOTO]: { hourly: 20, daily: 60 },
  // The clients upload again on every analysis attempt (three poses for a body
  // scan, one photo for a meal), so each upload quota is 1.5x the analysis
  // quota times photos per attempt: retries reach the analysis limit first,
  // while a script that uploads without analyzing is still capped.
  [AI_QUOTA_FEATURES.BODY_COMPOSITION_UPLOAD]: { hourly: 18, daily: 45 },
  [AI_QUOTA_FEATURES.FOOD_PHOTO_UPLOAD]: { hourly: 30, daily: 90 },
  [AI_QUOTA_FEATURES.TRAINING_BLOCK]: { hourly: 10, daily: 30 },
  [AI_QUOTA_FEATURES.WEEKLY_AUTOPILOT]: { hourly: 12, daily: 40 },
  [AI_QUOTA_FEATURES.MEAL_SWAP]: { hourly: 40, daily: 120 },
  [AI_QUOTA_FEATURES.COACH]: COACH_QUOTA
};

// Whole-app ceilings for one day, enforced on top of the per-account quotas.
// Per-account limits bound what one account can spend, but because anyone can
// create an account they do not bound the app's total bill, so each feature
// also stops accepting work once every account together has used its day.
export const AI_FEATURE_DAILY_CEILINGS = {
  [AI_QUOTA_FEATURES.COACH]: 500,
  [AI_QUOTA_FEATURES.TRAINING_BLOCK]: 500,
  [AI_QUOTA_FEATURES.WEEKLY_AUTOPILOT]: 500,
  [AI_QUOTA_FEATURES.MEAL_SWAP]: 1500,
  [AI_QUOTA_FEATURES.MEAL_PLAN_AI_VARIETY]: 200,
  [AI_QUOTA_FEATURES.BODY_COMPOSITION]: 100,
  [AI_QUOTA_FEATURES.FOOD_PHOTO]: 800,
  // Sized like the per-account upload quotas: 1.5x the analysis ceiling times
  // photos per attempt.
  [AI_QUOTA_FEATURES.BODY_COMPOSITION_UPLOAD]: 450,
  [AI_QUOTA_FEATURES.FOOD_PHOTO_UPLOAD]: 1200
};

function normalizeLimits(limits) {
  const hourly = Number(limits?.hourly);
  const daily = Number(limits?.daily);
  if (!Number.isInteger(hourly) || hourly < 1) return null;
  if (!Number.isInteger(daily) || daily < 1) return null;
  return { hourly, daily };
}

function parseTime(value) {
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

// Whether `row` is counted ahead of `own`. Ordering uses the server-assigned
// created_date, which every concurrent request sees identically. A tie is
// counted ahead on BOTH sides rather than broken by id: two rows created in the
// same millisecond may each miss the other's insert, and an id tie-break would
// then let both rank themselves inside the limit. Counting ties both ways can
// only reject more, never admit more. A row without a usable created_date is
// counted ahead of everyone (fail closed) rather than skipped.
function ranksAhead(row, own) {
  if (row.id === own.id) return false;
  if (row.createdAt === null) return true;
  return row.createdAt <= own.createdAt;
}

/**
 * Decide whether the reservation row `ownId` is inside the hourly and daily
 * limits, given the rows a list returned AFTER that row was written.
 *
 * Rows are ranked by the server-assigned `created_date`, never by a
 * function-computed timestamp, and the request is allowed only when fewer
 * than `limit` rows rank ahead of it in each window (ties count as ahead).
 * `requested_at` only decides window membership; it has no upper bound,
 * because a concurrent row from an instance whose clock runs ahead must still
 * be counted.
 *
 * `truncated` says the list hit its page size, so rows sorted after the last
 * returned one may exist. Anything unexpected - unusable limits, a missing or
 * undated own row, a page that may hide rows tied with it - denies the
 * request so callers fail closed.
 *
 * @param {Array<object>} rows - CoachRequestUsage records for one owner and feature.
 * @param {string} ownId - Server id of this request's reservation row.
 * @param {{ hourly: number, daily: number }} limits - Window ceilings.
 * @param {{ now?: number, truncated?: boolean }} [options]
 * @returns {{ allowed: boolean, reason: null | "hourly" | "daily" | "reservation" }}
 */
export function rankReservation(rows, ownId, limits, { now = Date.now(), truncated = false } = {}) {
  const resolved = normalizeLimits(limits);
  if (!resolved || typeof ownId !== "string" || ownId === "") {
    return { allowed: false, reason: "reservation" };
  }

  const dayStart = now - DAY_MS;
  const hourStart = now - HOUR_MS;
  const usage = (Array.isArray(rows) ? rows : [])
    .filter((row) => typeof row?.id === "string" && row.id !== "")
    .map((row) => ({
      id: row.id,
      createdAt: parseTime(row.created_date),
      // An unparsable requested_at cannot be placed in a window, so it is
      // treated as current and counted in both (fail closed).
      requestedAt: parseTime(row.requested_at) ?? now
    }))
    .filter((row) => row.requestedAt >= dayStart);

  const own = usage.find((row) => row.id === ownId);
  if (!own) {
    // A full page sorted by created_date that does not include our row means
    // at least page-size (> daily) rows rank ahead of it.
    return { allowed: false, reason: truncated ? "daily" : "reservation" };
  }
  if (own.createdAt === null) return { allowed: false, reason: "reservation" };

  // On a full page, rows the server sorted after the last returned one were
  // cut off. If none of those can tie with ours, every row ranked ahead of
  // ours is on the page; otherwise fail closed.
  const latest = Math.max(...usage.map((row) => row.createdAt ?? Number.NEGATIVE_INFINITY));
  if (truncated && latest <= own.createdAt) {
    return { allowed: false, reason: "daily" };
  }

  const ahead = usage.filter((row) => ranksAhead(row, own));
  if (ahead.length >= resolved.daily) {
    return { allowed: false, reason: "daily" };
  }
  if (ahead.filter((row) => row.requestedAt >= hourStart).length >= resolved.hourly) {
    return { allowed: false, reason: "hourly" };
  }
  return { allowed: true, reason: null };
}

/** Retry-After seconds for a rejected quota, as a header-ready string. */
export function quotaRetryAfterSeconds(reason) {
  return reason === "daily" || reason === "ceiling" ? "86400" : "3600";
}

/**
 * Reserve one paid request for a feature and report whether it fits the quota.
 *
 * `usage` is the service-role CoachRequestUsage entity accessor, injected by
 * the caller so this module never imports the SDK.
 *
 * Concurrency: the reservation row is written first and only then are the
 * window's rows listed, oldest created_date first. A request whose list does
 * not yet show another request's row finished its own insert before that row
 * became visible, so the other row's server-assigned created_date is the same
 * or later. Rows strictly earlier are therefore always seen, and same-instant
 * rows count against each other both ways, so of any `limit + 1` requests the
 * one that listed last sees the other `limit` ahead of it: at most `limit` are
 * allowed however many run in parallel. A rejected reservation is deleted so
 * a throttled request does not consume the allowance; an allowed one is kept
 * even if the paid call later fails.
 *
 * @param {object} usage - Service-role CoachRequestUsage entity accessor.
 * @param {string} ownerId - Authenticated account identifier.
 * @param {string} feature - One of AI_QUOTA_FEATURES.
 * @param {{ hourly: number, daily: number }} limits - Window ceilings.
 * @param {number} [now] - Injectable clock for tests.
 */
export async function reserveFeatureRequest(usage, ownerId, feature, limits, now = Date.now()) {
  const resolved = normalizeLimits(limits);
  if (!resolved) return { allowed: false, reason: "reservation" };

  const dayCutoff = new Date(now - DAY_MS).toISOString();

  // Pruning ignores the feature key so expired rows from every feature, and
  // from reservations written before feature keys existed, are cleaned up.
  await usage.deleteMany({
    owner_id: ownerId,
    requested_at: { $lt: new Date(now - DAY_MS - PRUNE_MARGIN_MS).toISOString() }
  });
  const reservation = await usage.create({
    owner_id: ownerId,
    feature,
    request_id: crypto.randomUUID(),
    requested_at: new Date(now).toISOString()
  });
  const ownId = typeof reservation?.id === "string" ? reservation.id : "";
  if (!ownId) return { allowed: false, reason: "reservation" };

  // Ascending created_date, one row more than the daily limit, so the page
  // holds every row ranked ahead of ours unless more than `daily` already are
  // (rankReservation fails closed on a full page).
  const pageSize = resolved.daily + 1;
  const recent = await usage.filter(
    {
      owner_id: ownerId,
      feature,
      requested_at: { $gte: dayCutoff }
    },
    "created_date",
    pageSize
  );

  const quota = rankReservation(recent, ownId, resolved, {
    now,
    truncated: Array.isArray(recent) && recent.length >= pageSize
  });
  if (!quota.allowed) {
    await usage.delete(ownId);
    return quota;
  }

  // This request fits the account's own allowance; it still has to fit the
  // whole-app one, so the same daily window is read across every account (this
  // reservation included): at most `ceiling` rows means the day still has room,
  // `ceiling + 1` rows means it does not.
  //
  // A bounded page stands in for a count because the entity accessor bundled
  // into the function runtime has no count method, while filter is what every
  // other read here already uses. The page is capped at `ceiling + 1` rows, so
  // a busy day never turns one request into an unbounded read.
  const ceiling = AI_FEATURE_DAILY_CEILINGS[feature];
  if (Number.isInteger(ceiling) && ceiling > 0) {
    const window = await usage.filter(
      { feature, requested_at: { $gte: dayCutoff } },
      "created_date",
      ceiling + 1
    );
    if (!Array.isArray(window) || window.length > ceiling) {
      await usage.delete(ownId);
      return { allowed: false, reason: "ceiling" };
    }
  }

  return quota;
}