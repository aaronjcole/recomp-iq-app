// Launch lock: neither environment secrets, Premium nor tester access may
// enable image analysis until the replacement data flow passes privacy review.
// Re-enabling requires a reviewed code change as well as the existing gates.
export const AI_PHOTO_SCANS_ENABLED = false;
export const AI_PHOTO_SCANS_MESSAGE = "AI photo scans are coming soon. No scan photos can be uploaded or analyzed in this release.";

export function aiPhotoScansUnavailable(req) {
  const post = req.method === "POST";
  return Response.json({
    error: post ? AI_PHOTO_SCANS_MESSAGE : "Method not allowed",
    message: post ? AI_PHOTO_SCANS_MESSAGE : "Method not allowed",
    code: post ? "AI_PHOTO_SCANS_COMING_SOON" : "METHOD_NOT_ALLOWED"
  }, {
    status: post ? 403 : 405,
    headers: { "Cache-Control": "no-store", ...(!post ? { Allow: "POST" } : {}) }
  });
}
