"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getKyivToday } from "../admin/bookings/bookingDateRange";

let recordedDay: string | undefined;
let pending = false;

// Count visible public pages only. Prefetches and hidden tabs aren't visits.
export function VisitCounter() {
  const pathname = usePathname();

  useEffect(() => {
    if (/^\/(admin|api|_next|_sites-preview)(\/|$)/.test(pathname)
      || !navigator.cookieEnabled || navigator.doNotTrack === "1"
      || ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl)) return;

    async function visit() {
      if (pending || document.visibilityState !== "visible") return;
      const day = getKyivToday();
      if (day === recordedDay) return;
      pending = true;
      try {
        const response = await fetch("/api/visit", {
          method: "POST", credentials: "same-origin", referrerPolicy: "origin",
          keepalive: true, cache: "no-store",
        });
        if (response.ok) recordedDay = day;
      } catch {
        // A subsequent navigation can retry without interrupting the page.
      } finally {
        pending = false;
      }
    }

    void visit();
    document.addEventListener("visibilitychange", visit);
    return () => document.removeEventListener("visibilitychange", visit);
  }, [pathname]);

  return null;
}
