import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { getKyivToday } from "../app/admin/bookings/bookingDateRange";
import { ADMIN_SESSION_COOKIE, readCookie } from "./adminSession";
import { env } from "./runtimeEnv";
import { recordVisitorDay } from "./trafficStore";

const cookieName = "__Host-zr_visit";
const bots = /bot\b|crawler|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|preview|monitoring/iu;

export function canCountVisit(request: Request) {
  return (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production")
    && !readCookie(request, ADMIN_SESSION_COOKIE)
    && request.headers.get("dnt") !== "1"
    && request.headers.get("sec-gpc") !== "1"
    && !bots.test(request.headers.get("user-agent") ?? "");
}

function sign(value: string) {
  const key = env.FORM_RATE_LIMIT_SECRET || env.PUBLIC_FORM_RATE_LIMIT_SECRET || env.ADMIN_SESSION_SECRET;
  if (!key) throw new Error("Visitor signing is unavailable");
  return createHmac("sha256", key).update("site-visit:v1:" + value).digest("base64url");
}

// A signed last-visit day lets repeat page loads skip the database entirely.
export function readVisit(request: Request) {
  const raw = readCookie(request, cookieName);
  const match = raw?.match(/^([a-f0-9-]{36})\.(\d{4}-\d{2}-\d{2})\.([\w-]{43})$/u);
  if (!match) return;
  const [, id, day, signature] = match;
  if (timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id + "." + day)))) return { id, day };
}

function visitorHash(id: string) {
  return createHash("sha256").update(id).digest("hex");
}

export async function saveVisit(id: string = randomUUID()) {
  const day = getKyivToday();
  const value = id + "." + day;
  const signedValue = value + "." + sign(value);
  await recordVisitorDay(visitorHash(id), day, false);
  return `${cookieName}=${signedValue}; Max-Age=${62 * 86_400}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

// Only the server's successful save path can set the conversion flag. Never
// pass the form contents, reference or booking ID to the analytics store.
export function trackSavedBooking(request: Request) {
  try {
    if (!canCountVisit(request)) return;
    const visit = readVisit(request);
    if (!visit) return;
    const hash = visitorHash(visit.id);
    const day = getKyivToday();
    after(async () => {
      try {
        await recordVisitorDay(hash, day, true);
      } catch {
        console.warn("visitor_conversion_unavailable");
      }
    });
  } catch {
    // A failure to schedule statistics must never invalidate a saved request.
    console.warn("visitor_conversion_unavailable");
  }
}
