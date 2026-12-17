import { checkPublicSubmissionRateLimit, isSameOriginSubmission } from "@/lib/publicSubmissionSecurity";
import { canCountVisit, readVisit, saveVisit } from "@/lib/visitorTracking";
import { getKyivToday } from "../../admin/bookings/bookingDateRange";

// No client-supplied events or page data. Only issue a cookie once the
// server has counted the browser, so a failed write can be retried.
export async function POST(request: Request) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const finish = (status: number) => new Response(null, { status, headers });
  if (!isSameOriginSubmission(request)) return finish(403);
  if (!canCountVisit(request)) return finish(204);
  try {
    const visit = readVisit(request);
    if (visit?.day === getKyivToday()) return finish(204);
    if (!visit) {
      const limit = await checkPublicSubmissionRateLimit(request, {
        scope: "new-visitor", maxAttempts: 180, windowMs: 600_000, blockMs: 60_000,
      });
      if (!limit.allowed) return finish(limit.configured ? 429 : 503);
    }
    headers.set("Set-Cookie", await saveVisit(visit?.id));
    return finish(204);
  } catch {
    return finish(503);
  }
}
